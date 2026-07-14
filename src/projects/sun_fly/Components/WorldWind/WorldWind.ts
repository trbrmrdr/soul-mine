import { Camera, Group, Vector2, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import options from "../../options";
import type {
    DebugMapWorldOverlayContext,
    DebugMapWorldOverlayProvider,
} from "../DebugMap/DebugMapDock";
import type { WorldField } from "../WorldField/WorldField";
import {
    applyWorldWindConfigInPlace,
    createWorldWindConfig,
    type WorldWindConfig,
    type WorldWindConsumerId,
    type WorldWindLegacyConfig,
} from "./WorldWindConfig";
import {
    WORLD_WIND_BRANCH_COLORS,
    WORLD_WIND_DEBUG_COLORS,
} from "./WorldWindGuiMeta";
import {
    initWorldWindGUI,
    type WorldWindGuiHandle,
    type WorldWindGuiRegisterTarget,
} from "./WorldWindGui";
import { WorldWindDebugRenderer } from "./WorldWindDebugRenderer";
import { WorldWindParticleRenderer } from "./WorldWindParticleRenderer";
import {
    createWorldWindSample,
    WorldWindSystem,
    type WorldWindSample,
} from "./WorldWindSystem";

export const WORLD_WIND_CONFIG_KEY = "world_wind_config_v1";

export type WorldWindQuickPatch = {
    enabled?: boolean;
    direction?: number;
    speed?: number;
    verticalSpeed?: number;
    gustEnabled?: boolean;
    gustAmount?: number;
    visualizationEnabled?: boolean;
    visualizationCount?: number;
    visualizationDensity?: number;
    debugEnabled?: boolean;
    debugMap?: boolean;
};

export type WorldWindResolvedState = {
    readonly velocity: Vector3;
    directionToDeg: number;
    horizontalSpeed: number;
    verticalSpeed: number;
};

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function degreesToVelocity(directionToDeg: number, speed: number, out: Vector3) {
    const radians = directionToDeg * DEG_TO_RAD;
    return out.set(Math.cos(radians) * speed, 0, Math.sin(radians) * speed);
}

/**
 * Canonical project owner for volumetric wind.
 *
 * The old Morph/Grass/Cloud values remain local branch inputs. This class owns
 * the shared world-space field, persistence and visualization, but never writes
 * resolved values back into those local configs.
 */
export class WorldWind extends Group {
    readonly system: WorldWindSystem;
    readonly config: WorldWindConfig;
    readonly particleRenderer: WorldWindParticleRenderer;
    readonly debugRenderer: WorldWindDebugRenderer;

    private readonly _listeners = new Set<() => void>();
    private readonly _anchorWorld = new Vector3();
    private _cloudSliceHeight = 0;
    private _guiHandle: WorldWindGuiHandle | null = null;
    private readonly _legacySource: WorldWindLegacyConfig | null;
    private readonly _surfaceField = new Vector2();
    private readonly _logicalSamplePosition = new Vector3();
    private readonly _sampleContext: { surfaceDensity01?: number } = {};
    private readonly _localVelocity = new Vector3();
    private readonly _resolvedVelocity = new Vector3();
    private readonly _resolvedState: WorldWindResolvedState = {
        velocity: this._resolvedVelocity,
        directionToDeg: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
    };
    private readonly _mapPosition = new Vector3();
    private readonly _mapPoint = new Vector2();
    private readonly _mapSample = createWorldWindSample();
    private readonly _mapVector = new Vector3();
    private readonly _mapVolume = new Vector3();
    private readonly _debugMapProvider: DebugMapWorldOverlayProvider;

    constructor(
        readonly worldField: WorldField,
        legacySource: WorldWindLegacyConfig | null = null,
    ) {
        super();
        this.name = "WorldWind";
        this._legacySource = legacySource;

        const stored = options.Get(WORLD_WIND_CONFIG_KEY, null) as Partial<WorldWindConfig> | null;
        this.system = new WorldWindSystem(stored ?? undefined, legacySource);
        this.config = this.system.config;
        this.particleRenderer = new WorldWindParticleRenderer(this.system);
        this.debugRenderer = new WorldWindDebugRenderer(this.system);
        this.add(this.particleRenderer, this.debugRenderer);

        // Persist migration once. Existing saves keep their values, while a new
        // save receives the legacy direction/speed as its initial Base Air.
        options.Set(WORLD_WIND_CONFIG_KEY, this.config);

        this._debugMapProvider = {
            id: "world-wind",
            title: "World Wind",
            order: 40,
            isEnabled: () => this.config.enabled
                && this.config.debug.enabled
                && this.config.debug.map_enabled,
            draw: (context) => this._drawDebugMap(context),
            legendLines: () => [
                `WW ${this.config.debug.source} · ${this.config.debug.slice} slice`,
                `Sky ${this.config.consumers.cloud.mode} · Ground ${this.config.consumers.grass.mode}/${this.config.consumers.surface.mode}`,
                `Character ${this.config.consumers.spirit.mode} · Trees ${this.config.consumers.trees.mode} · Particles ${this.config.consumers.particles.mode}`,
            ],
        };
    }

    get debugMapProvider() {
        return this._debugMapProvider;
    }

    subscribeConfig(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    beginFrame(deltaSeconds: number, elapsedSeconds?: number) {
        return this.system.beginFrame(deltaSeconds, elapsedSeconds);
    }

    update(
        anchorWorld: Vector3 | null | undefined,
        camera: Camera | null | undefined,
        deltaSeconds = 0,
        cloudSliceHeight?: number,
    ) {
        if (anchorWorld) this._anchorWorld.copy(anchorWorld);
        if (Number.isFinite(cloudSliceHeight)) this._cloudSliceHeight = Number(cloudSliceHeight);
        this.particleRenderer.update(this.worldField, this._anchorWorld, camera, deltaSeconds);
        this.debugRenderer.update(
            this.worldField,
            this._anchorWorld,
            camera,
            deltaSeconds,
            this._cloudSliceHeight,
        );
    }

    sampleWorld(position: Vector3, out: WorldWindSample = this.system.sample) {
        const surfaceDensity = this._sampleSurfaceDensity(position);
        if (surfaceDensity == null) {
            delete this._sampleContext.surfaceDensity01;
        } else {
            this._sampleContext.surfaceDensity01 = surfaceDensity;
        }
        return this.system.sampleWorld(
            this._toLogicalFieldPosition(position),
            out,
            this._sampleContext,
        );
    }

    resolveConsumer(
        consumerId: WorldWindConsumerId,
        localVelocity: Vector3,
        position: Vector3,
        out: Vector3 = this.system.consumerVelocity,
    ) {
        const surfaceDensity = this._sampleSurfaceDensity(position);
        if (surfaceDensity == null) {
            delete this._sampleContext.surfaceDensity01;
        } else {
            this._sampleContext.surfaceDensity01 = surfaceDensity;
        }
        return this.system.resolveConsumer(
            consumerId,
            localVelocity,
            this._toLogicalFieldPosition(position),
            out,
            this._sampleContext,
        );
    }

    resolveDirectionalConsumer(
        consumerId: WorldWindConsumerId,
        localDirectionToDeg: number,
        localSpeed: number,
        position: Vector3,
        out: WorldWindResolvedState = this._resolvedState,
    ) {
        degreesToVelocity(localDirectionToDeg, Math.max(0, localSpeed), this._localVelocity);
        this.resolveConsumer(consumerId, this._localVelocity, position, out.velocity);
        out.horizontalSpeed = Math.hypot(out.velocity.x, out.velocity.z);
        out.verticalSpeed = out.velocity.y;
        if (out.horizontalSpeed > 1e-7) {
            out.directionToDeg = Math.atan2(out.velocity.z, out.velocity.x) * RAD_TO_DEG;
        } else {
            out.directionToDeg = localDirectionToDeg;
        }
        return out;
    }

    applyQuickPatch(patch: WorldWindQuickPatch, commit = true) {
        if (patch.enabled != null) this.config.enabled = patch.enabled;
        if (patch.direction != null) this.config.base.direction_to_deg = patch.direction;
        if (patch.speed != null) this.config.base.speed = patch.speed;
        if (patch.verticalSpeed != null) this.config.base.vertical_speed = patch.verticalSpeed;
        if (patch.gustEnabled != null) this.config.gust.enabled = patch.gustEnabled;
        if (patch.gustAmount != null) this.config.gust.strength = patch.gustAmount;
        if (patch.visualizationEnabled != null) {
            this.config.visualization.enabled = patch.visualizationEnabled;
        }
        if (patch.visualizationCount != null) {
            this.config.visualization.count = patch.visualizationCount;
            this.config.visualization.quality = "custom";
        }
        if (patch.visualizationDensity != null) {
            this.config.visualization.density_response = patch.visualizationDensity;
        }
        if (patch.debugEnabled != null) this.config.debug.enabled = patch.debugEnabled;
        if (patch.debugMap != null) {
            this.config.debug.map_enabled = patch.debugMap;
            if (patch.debugMap) this.config.debug.enabled = true;
        }
        this.commitConfig(commit);
    }

    resetConfig() {
        applyWorldWindConfigInPlace(
            this.config,
            createWorldWindConfig(this._legacySource),
            this._legacySource,
        );
        this.system.applyConfig(this.config, this._legacySource);
        this.system.resetIntegration();
        this.particleRenderer.commitLayout();
        options.Set(WORLD_WIND_CONFIG_KEY, this.config);
        this._emit();
    }

    commitConfig(commit = true) {
        this.system.applyConfig(this.config, this._legacySource);
        if (commit) {
            this.particleRenderer.commitLayout();
            options.Set(WORLD_WIND_CONFIG_KEY, this.config);
        }
        this._emit();
    }

    /** Installs the one canonical World Wind UI owner. */
    initGUI(
        parentFolder: FolderApi,
        parentAncestors: FolderApi[] = [],
        navigationRoot: FolderApi = parentFolder,
        registerTarget?: WorldWindGuiRegisterTarget,
    ) {
        if (!this._guiHandle) {
            this._guiHandle = initWorldWindGUI({
                parent: parentFolder,
                parentAncestors,
                navigationRoot,
                config: this.config,
                getDefaults: () => createWorldWindConfig(this._legacySource),
                runtimeModel: this.system.runtime as unknown as Record<string, any>,
                onChange: (change) => {
                    if (!change.commit) this.commitConfig(false);
                },
                onCommit: () => this.commitConfig(true),
                onReset: () => this.commitConfig(true),
                registerTarget,
            });
        }
        return this._guiHandle.folder;
    }

    dispose() {
        this._guiHandle?.dispose();
        this._guiHandle = null;
        this.particleRenderer.dispose();
        this.debugRenderer.dispose();
        this._listeners.clear();
        this.removeFromParent();
        this.clear();
    }

    private _emit() {
        this._listeners.forEach(listener => listener());
    }

    private _sampleSurfaceDensity(position: Vector3) {
        if (!this.worldField.isGroundHeightMaskEnabled()) return null;
        this.worldField.worldToFieldPosition(position, this._surfaceField);
        return this.worldField.sampleGroundHeightMaskAtField(
            this._surfaceField.x,
            this._surfaceField.y,
        );
    }

    /** Converts render/scene coordinates into the canonical logical WorldField domain. */
    private _toLogicalFieldPosition(position: Vector3) {
        this.worldField.worldToFieldPosition(position, this._surfaceField);
        return this._logicalSamplePosition.set(
            this._surfaceField.x,
            position.y - this.worldField.origin.y,
            this._surfaceField.y,
        );
    }

    private _drawDebugMap(context: DebugMapWorldOverlayContext) {
        const config = this.config.debug;
        const grid = Math.max(1, config.grid_xz | 0);
        const cell = context.worldSize / grid;
        const mapCell = context.size / grid;
        const ctx = context.ctx;
        const color = this._debugSourceColor();

        ctx.save();
        ctx.lineCap = "round";
        for (let z = 0; z < grid; z += 1) {
            const fieldZ = context.centerFieldZ + (z + 0.5 - grid * 0.5) * cell;
            for (let x = 0; x < grid; x += 1) {
                const fieldX = context.centerFieldX + (x + 0.5 - grid * 0.5) * cell;
                const y = this._resolveMapSliceHeight(context, fieldX, fieldZ);
                context.worldField.fieldToWorldPosition(fieldX, fieldZ, y, this._mapPosition);
                this.sampleWorld(this._mapPosition, this._mapSample);
                this._selectDebugVector(this._mapSample, this._mapVector);
                context.fieldToMap(fieldX, fieldZ, this._mapPoint);

                const density = clamp(this._mapSample.density01, 0, 1);
                const strength = clamp(this._mapSample.strength01, 0, 1);
                const radius = Math.max(1, mapCell * (0.07 + density * 0.13));
                ctx.fillStyle = `rgba(112,227,154,${(0.04 + density * 0.18).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(this._mapPoint.x, this._mapPoint.y, radius, 0, Math.PI * 2);
                ctx.fill();

                const length = mapCell * config.vector_scale * (0.12 + strength * 0.34);
                const horizontal = Math.hypot(this._mapVector.x, this._mapVector.z);
                if (horizontal <= 1e-8 || length <= 0) continue;
                const dx = this._mapVector.x / horizontal * length;
                const dy = -this._mapVector.z / horizontal * length;
                ctx.strokeStyle = color;
                ctx.globalAlpha = 0.35 + density * 0.65;
                ctx.lineWidth = Math.max(1, mapCell * 0.045);
                ctx.beginPath();
                ctx.moveTo(this._mapPoint.x - dx * 0.35, this._mapPoint.y - dy * 0.35);
                ctx.lineTo(this._mapPoint.x + dx * 0.65, this._mapPoint.y + dy * 0.65);
                ctx.stroke();
            }
        }
        this._drawBranchRose(context);
        ctx.restore();
    }

    private _resolveMapSliceHeight(
        context: DebugMapWorldOverlayContext,
        fieldX: number,
        fieldZ: number,
    ) {
        const slice = this.config.debug.slice;
        if (slice === "ground") {
            return context.worldField.origin.y
                + context.worldField.sampleHeightField(fieldX, fieldZ)
                + 0.15;
        }
        if (slice === "cloud") {
            return this._cloudSliceHeight || this._anchorWorld.y + 12;
        }
        if (slice === "custom") return this.config.debug.slice_height;
        return this._anchorWorld.y;
    }

    private _selectDebugVector(sample: WorldWindSample, out: Vector3) {
        const source = this.config.debug.source;
        if (source === "base") return out.copy(sample.base);
        if (source === "volume") {
            return out.copy(sample.gust).add(sample.noise).add(sample.density);
        }
        if (source === "difference") return out.copy(sample.final).sub(sample.base);
        return out.copy(sample.final);
    }

    private _debugSourceColor() {
        const source = this.config.debug.source;
        if (source === "base") return WORLD_WIND_DEBUG_COLORS.base;
        if (source === "volume") return WORLD_WIND_DEBUG_COLORS.noise;
        if (source === "difference") return WORLD_WIND_DEBUG_COLORS.difference;
        return WORLD_WIND_DEBUG_COLORS.resolved;
    }

    private _drawBranchRose(context: DebugMapWorldOverlayContext) {
        context.fieldToMap(context.centerFieldX, context.centerFieldZ, this._mapPoint);
        const modes = [
            ["cloud", WORLD_WIND_BRANCH_COLORS.sky],
            ["grass", WORLD_WIND_BRANCH_COLORS.ground],
            ["spirit", WORLD_WIND_BRANCH_COLORS.character],
            ["trees", WORLD_WIND_BRANCH_COLORS.vegetation],
            ["particles", WORLD_WIND_BRANCH_COLORS.particles],
        ] as const;
        const baseLength = Math.max(4, context.size * 0.045);
        const ctx = context.ctx;
        modes.forEach(([id, color], index) => {
            const consumer = this.config.consumers[id];
            if (consumer.mode === "off") return;
            const angle = (index / modes.length) * Math.PI * 2 - Math.PI * 0.5;
            const response = consumer.mode === "local"
                ? 0.35
                : clamp(consumer.response * (consumer.mode === "blend" ? consumer.mix : 1), 0.2, 2);
            ctx.globalAlpha = consumer.mode === "local" ? 0.45 : 0.9;
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(this._mapPoint.x, this._mapPoint.y);
            ctx.lineTo(
                this._mapPoint.x + Math.cos(angle) * baseLength * response,
                this._mapPoint.y + Math.sin(angle) * baseLength * response,
            );
            ctx.stroke();
        });
    }
}

export default WorldWind;
