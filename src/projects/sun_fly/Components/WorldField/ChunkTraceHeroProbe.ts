import {
    BufferGeometry,
    Color,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

import type { ConfigDescriptionItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { ChunkLayerField } from "./ChunkLayerControl";
import {
    ChunkTraceGeometryBuilder,
    forEachChunkTraceBoundary,
} from "./ChunkTraceGeometry";
import {
    CHUNK_TRACE_HERO_PROBE_ALPHA,
    CHUNK_TRACE_HERO_PROBE_INTERSECTION_ALPHA,
} from "./ChunkTierColors";

/**
 * Deterministic presentation-domain одного окна/куска контента владельца.
 * Центр задан в том же parent-local frame, что и Hero Probe. Half-size хранится
 * в клетках topology, поэтому domain не зависит от render-host transform и
 * пригоден для будущих нескольких surface-доменов (ground + islands).
 */
export type ChunkTraceHeroProbeDomainBand = {
    id: string;
    centerX: number;
    centerY: number;
    centerZ: number;
    halfSizeCellsX: number;
    /** `undefined` означает surface-domain без отдельной вертикальной policy. */
    halfSizeCellsY?: number;
    halfSizeCellsZ: number;
    /** Сила пересечения: 1 для real, пониженная для inert, 0 для unavailable. */
    alpha?: number;
};

/**
 * Presentation-only Domain seam. Bounds обязаны происходить из стабильного
 * authored/window source; retained records и Camera не являются domain.
 */
export type ChunkTraceHeroProbeDomain = {
    revision: string | number;
    bands: readonly ChunkTraceHeroProbeDomainBand[];
};

/** Additive hero-centric view state; production residency его не читает. */
export type ChunkTraceHeroProbeInput = {
    enabled: boolean;
    /** Invalid ProductionFocus hides the probe without mutating requested state. */
    valid: boolean;
    centerX: number;
    centerY: number;
    centerZ: number;
    /** Multiplies material opacity; geometry/state key не меняет. */
    opacityScale?: number;
    /** Optional deterministic owner domain; без него используются owner windows. */
    domain?: ChunkTraceHeroProbeDomain;
};

export type ChunkTraceHeroProbeTopologyBand = {
    id: string;
    /** Полное нечётное окно topology в клетках. */
    window: number;
    color: string | number;
    /** Inert topology сохраняет пониженную альфу и при пересечении. */
    alpha?: number;
};

export type ChunkTraceHeroProbeVerticalLevel = {
    id: string;
    /** Симметричный порог `|delta Y|` вокруг Hero, world units. */
    height: number;
    /** XZ footprint уровня. */
    window: number;
    color: string | number;
    alpha?: number;
};

export type ChunkTraceHeroProbeTopology = {
    kind: "surface" | "volume";
    cellSize: number;
    bands: readonly ChunkTraceHeroProbeTopologyBand[];
    verticalLevels?: readonly ChunkTraceHeroProbeVerticalLevel[];
    /** Только topology/config revision; continuous transform сюда не входит. */
    revision: string | number;
};

export type ChunkTraceHeroProbeMetrics = {
    geometryUploads: number;
    bufferAllocations: number;
};

type ResolvedDomainBand = {
    id: string;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    alpha: number;
};

const EPSILON = 0.000001;

const finiteOrZero = (value: number) => (
    Number.isFinite(Number(value)) ? Number(value) : 0
);

const clamp01 = (value: number, fallback = 1) => {
    const numeric = Number(value);
    return Number.isFinite(numeric)
        ? Math.max(0, Math.min(1, numeric))
        : fallback;
};

const normalizeWindow = (value: number) => {
    const rounded = Math.max(1, Math.round(Number(value) || 1));
    return (rounded & 1) === 0 ? rounded + 1 : rounded;
};

const normalizeZoneId = (id: string) => id === "fit" ? "mid" : id;

/**
 * One-shot config migration: a new explicit boolean always wins; otherwise
 * legacy Grid Anchor `hero` becomes the additive probe request.
 */
export const normalizeChunkTraceHeroProbe = (
    value: unknown,
    legacyGridAnchor: unknown,
    fallback = false,
): boolean => {
    if (typeof value === "boolean") return value;
    return legacyGridAnchor === "hero" ? true : fallback;
};

export const createChunkTraceHeroProbeField = (args: {
    model: Record<string, any>;
    key: string;
    onChange: (event?: { last?: boolean }) => void;
    disabled?: () => boolean;
    disabledReason?: () => string;
}): ChunkLayerField => ({
    id: "debug_hero_probe",
    label: "Hero Probe (Решётка у героя)",
    model: args.model,
    key: args.key,
    kind: "boolean",
    disabled: args.disabled,
    disabledReason: args.disabledReason,
    onChange: args.onChange,
});

export const CHUNK_TRACE_HERO_PROBE_INFO: ConfigDescriptionItem = {
    name: "Hero Probe",
    label: "Решётка у героя",
    desc: "Строит вокруг canonical Hero бледную topology текущего владельца и насыщает только её пересечение с deterministic owner domain. Primary world/content trace остаётся на месте; движение Probe меняет transform, а domain-перекраска — pooled RGBA-буфер только по state key.",
    bullets: [
        "Surface-owner показывает XZ-сетку и симметричные пороги |ΔY|; volume-owner — полную XYZ-решётку его окон.",
        "Domain по умолчанию — реальные owner windows. Будущий ground/island composition передаёт несколько authored domains, не меняя hero-якорь Probe.",
        "Retained records, Camera, residency, seeds, lifecycle и production instances Probe не читает и не создаёт.",
        "Без валидного ProductionFocus Probe скрыт; requested owner config сохраняется. Root D Off не выполняет update/rebuild.",
    ],
    showInInfo: false,
};

/**
 * Hero-centric owner topology with deterministic domain-intersection alpha.
 * Geometry принадлежит только presentation projection: production buffers и
 * lifecycle не переиспользуются и не мутируются.
 */
export class ChunkTraceHeroProbeProjection extends Group {
    readonly lines: LineSegments;
    readonly geometry = new BufferGeometry();
    private readonly _material: LineBasicMaterial;
    private readonly _source: LineSegments;
    private readonly _builder = new ChunkTraceGeometryBuilder();
    private readonly _color = new Color();
    private readonly _splitPoints: number[] = [];
    private _geometryKey = "";
    private readonly _metrics: ChunkTraceHeroProbeMetrics = {
        geometryUploads: 0,
        bufferAllocations: 0,
    };

    constructor(source: LineSegments, name: string) {
        super();
        this.name = name;
        this._source = source;
        const sourceMaterial = source.material;
        if (!(sourceMaterial instanceof LineBasicMaterial)) {
            throw new Error(`${name}: Hero Probe requires LineBasicMaterial`);
        }
        this._material = sourceMaterial.clone();
        this._material.name = `${name}:Material`;
        this._material.vertexColors = true;
        this._material.transparent = true;
        this.lines = new LineSegments(this.geometry, this._material);
        this.lines.name = `${name}:Lines`;
        this.lines.frustumCulled = false;
        this.lines.renderOrder = source.renderOrder;
        this.lines.userData.bloom = false;
        this.add(this.lines);
        this.visible = false;
    }

    update(
        input: ChunkTraceHeroProbeInput | null | undefined,
        primaryCenterX: number,
        primaryCenterY: number,
        primaryCenterZ: number,
        topology: ChunkTraceHeroProbeTopology,
    ) {
        if (!input || input.enabled !== true || input.valid !== true) {
            this.visible = false;
            return;
        }

        const heroX = finiteOrZero(input.centerX);
        const heroY = finiteOrZero(input.centerY);
        const heroZ = finiteOrZero(input.centerZ);
        this.visible = true;
        this.position.set(
            heroX - finiteOrZero(primaryCenterX),
            heroY - finiteOrZero(primaryCenterY),
            heroZ - finiteOrZero(primaryCenterZ),
        );
        this._syncMaterial(input.opacityScale);

        const cellSize = Math.max(0.01, Number(topology.cellSize) || 1);
        const domains = this._resolveDomains(
            input,
            topology,
            cellSize,
            finiteOrZero(primaryCenterX),
            finiteOrZero(primaryCenterY),
            finiteOrZero(primaryCenterZ),
            heroX,
            heroY,
            heroZ,
        );
        const geometryKey = this._getGeometryKey(
            topology,
            cellSize,
            domains,
            input.domain?.revision ?? "owner-windows",
        );
        if (geometryKey === this._geometryKey) return;
        this._geometryKey = geometryKey;

        this._builder.begin(4);
        if (topology.kind === "surface") {
            this._writeSurface(topology, cellSize, domains);
        } else {
            this._writeVolume(topology, cellSize, domains);
        }
        const commit = this._builder.commit(this.geometry);
        this._metrics.geometryUploads += 1;
        if (commit.allocated) this._metrics.bufferAllocations += 1;
    }

    getMetrics(): Readonly<ChunkTraceHeroProbeMetrics> {
        return this._metrics;
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this.geometry.dispose();
        this._material.dispose();
        this.removeFromParent();
    }

    private _syncMaterial(opacityScale: number | undefined) {
        const sourceMaterial = this._source.material;
        if (!(sourceMaterial instanceof LineBasicMaterial)) return;
        this._material.copy(sourceMaterial);
        this._material.name = `${this.name}:Material`;
        this._material.vertexColors = true;
        this._material.transparent = true;
        this._material.opacity *= clamp01(opacityScale as number, 1);
        this.lines.renderOrder = this._source.renderOrder;
    }

    private _resolveDomains(
        input: ChunkTraceHeroProbeInput,
        topology: ChunkTraceHeroProbeTopology,
        cellSize: number,
        primaryCenterX: number,
        primaryCenterY: number,
        primaryCenterZ: number,
        heroX: number,
        heroY: number,
        heroZ: number,
    ): ResolvedDomainBand[] {
        const source = input.domain?.bands;
        if (source) {
            return source.map((band) => this._resolveDomainBand(
                band,
                cellSize,
                heroX,
                heroY,
                heroZ,
            ));
        }

        const levels = topology.verticalLevels ?? [];
        return topology.bands.map((band) => {
            const window = normalizeWindow(band.window);
            let halfSizeCellsY: number | undefined;
            if (topology.kind === "volume") {
                halfSizeCellsY = window * 0.5;
            } else if (levels.length > 0) {
                const zoneId = normalizeZoneId(band.id);
                const level = levels.find((candidate) => (
                    normalizeZoneId(candidate.id) === zoneId
                )) ?? levels[levels.length - 1];
                halfSizeCellsY = Math.max(0, Number(level.height) || 0) / cellSize;
            }
            return this._resolveDomainBand({
                id: band.id,
                centerX: primaryCenterX,
                centerY: primaryCenterY,
                centerZ: primaryCenterZ,
                halfSizeCellsX: window * 0.5,
                halfSizeCellsY,
                halfSizeCellsZ: window * 0.5,
                alpha: band.alpha,
            }, cellSize, heroX, heroY, heroZ);
        });
    }

    private _resolveDomainBand(
        band: ChunkTraceHeroProbeDomainBand,
        cellSize: number,
        heroX: number,
        heroY: number,
        heroZ: number,
    ): ResolvedDomainBand {
        // Domain center is latched to the Probe lattice in whole cells. Thus
        // continuous Hero/host motion is transform-only; only a cell crossing
        // changes the intersection state key and repaints RGBA.
        const offsetCellX = Math.round((finiteOrZero(band.centerX) - heroX) / cellSize);
        const offsetCellY = Math.round((finiteOrZero(band.centerY) - heroY) / cellSize);
        const offsetCellZ = Math.round((finiteOrZero(band.centerZ) - heroZ) / cellSize);
        const halfX = Math.max(0, Number(band.halfSizeCellsX) || 0) * cellSize;
        const halfZ = Math.max(0, Number(band.halfSizeCellsZ) || 0) * cellSize;
        const hasY = Number.isFinite(Number(band.halfSizeCellsY));
        const halfY = hasY
            ? Math.max(0, Number(band.halfSizeCellsY) || 0) * cellSize
            : Number.POSITIVE_INFINITY;
        const centerX = offsetCellX * cellSize;
        const centerY = offsetCellY * cellSize;
        const centerZ = offsetCellZ * cellSize;
        return {
            id: band.id,
            minX: centerX - halfX,
            maxX: centerX + halfX,
            minY: hasY ? centerY - halfY : Number.NEGATIVE_INFINITY,
            maxY: hasY ? centerY + halfY : Number.POSITIVE_INFINITY,
            minZ: centerZ - halfZ,
            maxZ: centerZ + halfZ,
            alpha: clamp01(band.alpha as number, 1),
        };
    }

    private _getGeometryKey(
        topology: ChunkTraceHeroProbeTopology,
        cellSize: number,
        domains: readonly ResolvedDomainBand[],
        domainRevision: string | number,
    ) {
        let key = `${topology.kind}|${cellSize.toFixed(6)}|${String(topology.revision)}`
            + `|domain:${String(domainRevision)}`;
        topology.bands.forEach((band) => {
            key += `|b:${band.id}:${normalizeWindow(band.window)}:${band.color}:${band.alpha ?? 1}`;
        });
        (topology.verticalLevels ?? []).forEach((level) => {
            key += `|v:${level.id}:${Math.max(0, Number(level.height) || 0).toFixed(6)}`
                + `:${normalizeWindow(level.window)}:${level.color}:${level.alpha ?? 1}`;
        });
        domains.forEach((band) => {
            key += `|d:${band.id}:${band.minX.toFixed(4)}:${band.maxX.toFixed(4)}`
                + `:${Number.isFinite(band.minY) ? band.minY.toFixed(4) : "*"}`
                + `:${Number.isFinite(band.maxY) ? band.maxY.toFixed(4) : "*"}`
                + `:${band.minZ.toFixed(4)}:${band.maxZ.toFixed(4)}:${band.alpha.toFixed(4)}`;
        });
        return key;
    }

    private _writeSurface(
        topology: ChunkTraceHeroProbeTopology,
        cellSize: number,
        domains: readonly ResolvedDomainBand[],
    ) {
        const bands = [...topology.bands].sort((a, b) => (
            normalizeWindow(a.window) - normalizeWindow(b.window)
        ));
        const outerWindow = normalizeWindow(bands[bands.length - 1]?.window ?? 1);
        const radius = Math.floor(outerWindow * 0.5);
        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const distance = Math.max(Math.abs(x), Math.abs(z));
                const band = bands.find((candidate) => (
                    distance <= Math.floor(normalizeWindow(candidate.window) * 0.5)
                )) ?? bands[bands.length - 1];
                if (!band) continue;
                this._color.set(band.color as string);
                const half = cellSize * 0.5;
                const x0 = x * cellSize - half;
                const x1 = x * cellSize + half;
                const z0 = z * cellSize - half;
                const z1 = z * cellSize + half;
                const alpha = clamp01(band.alpha as number, 1);
                this._writeSegment(x0, 0, z0, x1, 0, z0, this._color, alpha, domains);
                this._writeSegment(x1, 0, z0, x1, 0, z1, this._color, alpha, domains);
                this._writeSegment(x1, 0, z1, x0, 0, z1, this._color, alpha, domains);
                this._writeSegment(x0, 0, z1, x0, 0, z0, this._color, alpha, domains);
            }
        }

        // Surface topology around Hero includes the real absolute vertical
        // policy: symmetric |delta Y| thresholds, not fake XYZ cells.
        (topology.verticalLevels ?? []).forEach((level) => {
            const halfXZ = normalizeWindow(level.window) * cellSize * 0.5;
            const halfY = Math.max(0, Number(level.height) || 0);
            if (halfY <= 0) return;
            this._color.set(level.color as string);
            const alpha = clamp01(level.alpha as number, 1);
            this._writeBox(
                -halfXZ, -halfY, -halfXZ,
                halfXZ, halfY, halfXZ,
                this._color,
                alpha,
                domains,
            );
            // XY/ZY threshold cross-sections at both |delta Y| boundaries.
            this._writeSegment(-halfXZ, halfY, 0, halfXZ, halfY, 0, this._color, alpha, domains);
            this._writeSegment(0, halfY, -halfXZ, 0, halfY, halfXZ, this._color, alpha, domains);
            this._writeSegment(-halfXZ, -halfY, 0, halfXZ, -halfY, 0, this._color, alpha, domains);
            this._writeSegment(0, -halfY, -halfXZ, 0, -halfY, halfXZ, this._color, alpha, domains);
        });
    }

    private _writeVolume(
        topology: ChunkTraceHeroProbeTopology,
        cellSize: number,
        domains: readonly ResolvedDomainBand[],
    ) {
        const bands = [...topology.bands].sort((a, b) => (
            normalizeWindow(a.window) - normalizeWindow(b.window)
        ));
        const outerWindow = normalizeWindow(bands[bands.length - 1]?.window ?? 1);
        const radius = Math.floor(outerWindow * 0.5);
        const coordinates: number[] = [];
        forEachChunkTraceBoundary(-radius, radius, (boundary) => {
            coordinates.push((boundary - 0.5) * cellSize);
        });
        bands.forEach((band) => {
            const half = normalizeWindow(band.window) * cellSize * 0.5;
            coordinates.push(-half, half);
        });
        coordinates.sort((a, b) => a - b);
        for (let index = coordinates.length - 1; index > 0; index--) {
            if (Math.abs(coordinates[index] - coordinates[index - 1]) <= EPSILON) {
                coordinates.splice(index, 1);
            }
        }

        for (let yIndex = 0; yIndex < coordinates.length; yIndex++) {
            const y = coordinates[yIndex];
            for (let zIndex = 0; zIndex < coordinates.length; zIndex++) {
                const z = coordinates[zIndex];
                for (let xIndex = 0; xIndex < coordinates.length - 1; xIndex++) {
                    this._writeVolumeSegment(
                        coordinates[xIndex], y, z,
                        coordinates[xIndex + 1], y, z,
                        bands,
                        cellSize,
                        domains,
                    );
                }
            }
        }
        for (let xIndex = 0; xIndex < coordinates.length; xIndex++) {
            const x = coordinates[xIndex];
            for (let zIndex = 0; zIndex < coordinates.length; zIndex++) {
                const z = coordinates[zIndex];
                for (let yIndex = 0; yIndex < coordinates.length - 1; yIndex++) {
                    this._writeVolumeSegment(
                        x, coordinates[yIndex], z,
                        x, coordinates[yIndex + 1], z,
                        bands,
                        cellSize,
                        domains,
                    );
                }
            }
        }
        for (let xIndex = 0; xIndex < coordinates.length; xIndex++) {
            const x = coordinates[xIndex];
            for (let yIndex = 0; yIndex < coordinates.length; yIndex++) {
                const y = coordinates[yIndex];
                for (let zIndex = 0; zIndex < coordinates.length - 1; zIndex++) {
                    this._writeVolumeSegment(
                        x, y, coordinates[zIndex],
                        x, y, coordinates[zIndex + 1],
                        bands,
                        cellSize,
                        domains,
                    );
                }
            }
        }
    }

    private _writeVolumeSegment(
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        bands: readonly ChunkTraceHeroProbeTopologyBand[],
        cellSize: number,
        domains: readonly ResolvedDomainBand[],
    ) {
        const mx = (ax + bx) * 0.5;
        const my = (ay + by) * 0.5;
        const mz = (az + bz) * 0.5;
        const distance = Math.max(Math.abs(mx), Math.abs(my), Math.abs(mz));
        const band = bands.find((candidate) => (
            distance <= normalizeWindow(candidate.window) * 0.5 * cellSize + EPSILON
        )) ?? bands[bands.length - 1];
        if (!band) return;
        this._color.set(band.color as string);
        this._writeSegment(
            ax, ay, az,
            bx, by, bz,
            this._color,
            clamp01(band.alpha as number, 1),
            domains,
        );
    }

    private _writeBox(
        minX: number, minY: number, minZ: number,
        maxX: number, maxY: number, maxZ: number,
        color: Color,
        topologyAlpha: number,
        domains: readonly ResolvedDomainBand[],
    ) {
        this._writeSegment(minX, minY, minZ, maxX, minY, minZ, color, topologyAlpha, domains);
        this._writeSegment(minX, minY, maxZ, maxX, minY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(minX, maxY, minZ, maxX, maxY, minZ, color, topologyAlpha, domains);
        this._writeSegment(minX, maxY, maxZ, maxX, maxY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(minX, minY, minZ, minX, maxY, minZ, color, topologyAlpha, domains);
        this._writeSegment(maxX, minY, minZ, maxX, maxY, minZ, color, topologyAlpha, domains);
        this._writeSegment(minX, minY, maxZ, minX, maxY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(maxX, minY, maxZ, maxX, maxY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(minX, minY, minZ, minX, minY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(maxX, minY, minZ, maxX, minY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(minX, maxY, minZ, minX, maxY, maxZ, color, topologyAlpha, domains);
        this._writeSegment(maxX, maxY, minZ, maxX, maxY, maxZ, color, topologyAlpha, domains);
    }

    private _writeSegment(
        ax: number, ay: number, az: number,
        bx: number, by: number, bz: number,
        color: Color,
        topologyAlpha: number,
        domains: readonly ResolvedDomainBand[],
    ) {
        const dx = Math.abs(bx - ax);
        const dy = Math.abs(by - ay);
        const dz = Math.abs(bz - az);
        const varyingAxes = Number(dx > EPSILON) + Number(dy > EPSILON) + Number(dz > EPSILON);
        if (varyingAxes !== 1 || domains.length === 0) {
            const domainAlpha = domains.length === 0
                ? 0
                : this._resolveDomainAlpha((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5, domains);
            this._builder.segment(
                ax, ay, az,
                bx, by, bz,
                color,
                this._resolvePresentationAlpha(topologyAlpha, domainAlpha),
            );
            return;
        }

        const axis = dx > EPSILON ? 0 : dy > EPSILON ? 1 : 2;
        const start = axis === 0 ? ax : axis === 1 ? ay : az;
        const end = axis === 0 ? bx : axis === 1 ? by : bz;
        const min = Math.min(start, end);
        const max = Math.max(start, end);
        const points = this._splitPoints;
        points.length = 0;
        points.push(min, max);
        domains.forEach((domain) => {
            const fixedInside = axis === 0
                ? this._inside(ay, domain.minY, domain.maxY)
                    && this._inside(az, domain.minZ, domain.maxZ)
                : axis === 1
                    ? this._inside(ax, domain.minX, domain.maxX)
                        && this._inside(az, domain.minZ, domain.maxZ)
                    : this._inside(ax, domain.minX, domain.maxX)
                        && this._inside(ay, domain.minY, domain.maxY);
            if (!fixedInside) return;
            const domainMin = axis === 0 ? domain.minX : axis === 1 ? domain.minY : domain.minZ;
            const domainMax = axis === 0 ? domain.maxX : axis === 1 ? domain.maxY : domain.maxZ;
            if (Number.isFinite(domainMin) && domainMin > min + EPSILON && domainMin < max - EPSILON) {
                points.push(domainMin);
            }
            if (Number.isFinite(domainMax) && domainMax > min + EPSILON && domainMax < max - EPSILON) {
                points.push(domainMax);
            }
        });
        points.sort((a, b) => a - b);
        for (let index = points.length - 1; index > 0; index--) {
            if (Math.abs(points[index] - points[index - 1]) <= EPSILON) points.splice(index, 1);
        }
        for (let index = 0; index < points.length - 1; index++) {
            const a = points[index];
            const b = points[index + 1];
            if (b - a <= EPSILON) continue;
            const midpoint = (a + b) * 0.5;
            const mx = axis === 0 ? midpoint : ax;
            const my = axis === 1 ? midpoint : ay;
            const mz = axis === 2 ? midpoint : az;
            const domainAlpha = this._resolveDomainAlpha(mx, my, mz, domains);
            this._builder.segment(
                axis === 0 ? a : ax,
                axis === 1 ? a : ay,
                axis === 2 ? a : az,
                axis === 0 ? b : bx,
                axis === 1 ? b : by,
                axis === 2 ? b : bz,
                color,
                this._resolvePresentationAlpha(topologyAlpha, domainAlpha),
            );
        }
    }

    private _resolveDomainAlpha(
        x: number,
        y: number,
        z: number,
        domains: readonly ResolvedDomainBand[],
    ) {
        let result = 0;
        domains.forEach((domain) => {
            if (this._inside(x, domain.minX, domain.maxX)
                && this._inside(y, domain.minY, domain.maxY)
                && this._inside(z, domain.minZ, domain.maxZ)) {
                result = Math.max(result, domain.alpha);
            }
        });
        return result;
    }

    private _resolvePresentationAlpha(topologyAlpha: number, domainAlpha: number) {
        const topologyStrength = clamp01(topologyAlpha, 1);
        const base = CHUNK_TRACE_HERO_PROBE_ALPHA * topologyStrength;
        const intersection = CHUNK_TRACE_HERO_PROBE_INTERSECTION_ALPHA * topologyStrength;
        return base + (intersection - base) * clamp01(domainAlpha, 0);
    }

    private _inside(value: number, min: number, max: number) {
        return value >= min - EPSILON && value <= max + EPSILON;
    }
}
