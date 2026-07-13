import {
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
} from "three";

export type ChunkLayerTraceBand = {
    id: string;
    outerWindow: number;
    color: string | number;
};

/** Lightweight planned-layout view. It never creates production instances. */
export class ChunkLayerTraceView extends Group {
    private readonly _geometry = new BufferGeometry();
    private readonly _material = new LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
        depthWrite: false,
    });
    private readonly _lines = new LineSegments(this._geometry, this._material);
    private _stateKey = "";

    constructor(name: string) {
        super();
        this.name = name;
        this._lines.name = `${name}:Lines`;
        this._lines.frustumCulled = false;
        this._lines.renderOrder = 1000;
        this.add(this._lines);
        this.visible = false;
    }

    update(enabled: boolean, chunkSize: number, bands: readonly ChunkLayerTraceBand[], y = 0.1) {
        this.visible = enabled;
        if (!enabled) return;
        const normalizedBands = bands
            .map((band) => ({ ...band, outerWindow: Math.max(1, Math.round(band.outerWindow)) }))
            .sort((a, b) => a.outerWindow - b.outerWindow);
        const safeSize = Math.max(0.01, Number(chunkSize) || 1);
        const stateKey = [safeSize, y, ...normalizedBands.map((band) => `${band.id}:${band.outerWindow}:${band.color}`)].join("|");
        if (stateKey === this._stateKey) return;
        this._stateKey = stateKey;

        const positions: number[] = [];
        const colors: number[] = [];
        const farWindow = normalizedBands[normalizedBands.length - 1]?.outerWindow ?? 1;
        const radius = Math.floor(farWindow * 0.5);
        const half = safeSize * 0.5;
        const push = (ax: number, az: number, bx: number, bz: number, color: Color) => {
            positions.push(ax, y, az, bx, y, bz);
            colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
        };
        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const distance = Math.max(Math.abs(x), Math.abs(z));
                const band = normalizedBands.find((candidate) => distance <= Math.floor(candidate.outerWindow * 0.5))
                    ?? normalizedBands[normalizedBands.length - 1];
                if (!band) continue;
                const color = new Color(band.color);
                const cx = x * safeSize;
                const cz = z * safeSize;
                push(cx - half, cz - half, cx + half, cz - half, color);
                push(cx + half, cz - half, cx + half, cz + half, color);
                push(cx + half, cz + half, cx - half, cz + half, color);
                push(cx - half, cz + half, cx - half, cz - half, color);
            }
        }
        this._geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        this._geometry.computeBoundingSphere();
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this.removeFromParent();
    }
}
