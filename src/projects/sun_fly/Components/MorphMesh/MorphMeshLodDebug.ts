import {
    DoubleSide,
    Group,
    InstancedMesh,
    Matrix4,
    MeshBasicMaterial,
    PlaneGeometry,
    Quaternion,
    Vector3,
} from "three";

import { MORPH_MESH_LOD_COLORS } from "./MorphMeshGuiMeta";
import { MorphMeshLodBand } from "./MorphMeshLodConfig";

type MorphMeshLodDebugSector = {
    position: { x: number; z: number };
    visible: boolean;
    userData: {
        morphLodBand?: MorphMeshLodBand;
    };
};

export type MorphMeshLodDebugInput = {
    chunkSize: number;
    amplitude: number;
    sectors: readonly MorphMeshLodDebugSector[];
};

const BANDS: MorphMeshLodBand[] = ["near", "mid", "far"];

export class MorphMeshLodDebug extends Group {
    private _geometry: PlaneGeometry | null = null;
    private readonly _meshes: Partial<Record<MorphMeshLodBand, InstancedMesh>> = {};
    private readonly _materials: Partial<Record<MorphMeshLodBand, MeshBasicMaterial>> = {};
    private _capacityKey = "";
    private readonly _position = new Vector3();
    private readonly _scale = new Vector3();
    private readonly _rotation = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI * 0.5);
    private readonly _matrix = new Matrix4();

    constructor() {
        super();
        this.name = "MorphMeshLodDebug";
    }

    sync(input: MorphMeshLodDebugInput) {
        const chunkSize = Math.max(0.25, Number(input.chunkSize) || 0.25);
        const amplitude = Math.abs(Number(input.amplitude) || 0);
        this.visible = true;
        this._ensureMeshes(input.sectors);

        const counts: Record<MorphMeshLodBand, number> = {
            near: 0,
            mid: 0,
            far: 0,
        };
        const planeSize = Math.max(0.01, chunkSize * 0.92);
        const y = amplitude + 0.12;
        this._scale.set(planeSize, planeSize, 1);

        // Как в Grass debug: три непересекающихся instanced area draw call.
        // Берём только реальные visible-сектора после player-camera frustum test.
        input.sectors.forEach((sector) => {
            if (!sector.visible) return;
            const band = sector.userData.morphLodBand;
            if (!band) return;
            const mesh = this._meshes[band];
            if (!mesh) return;

            const index = counts[band]++;
            this._position.set(sector.position.x, y, sector.position.z);
            this._matrix.compose(this._position, this._rotation, this._scale);
            mesh.setMatrixAt(index, this._matrix);
        });

        BANDS.forEach((band) => {
            const mesh = this._meshes[band];
            if (!mesh) return;
            mesh.count = counts[band];
            mesh.instanceMatrix.needsUpdate = true;
        });
    }

    hide() {
        this.visible = false;
    }

    dispose() {
        this._disposeMeshes();
        this.removeFromParent();
    }

    private _ensureMeshes(sectors: readonly MorphMeshLodDebugSector[]) {
        const capacities: Record<MorphMeshLodBand, number> = {
            near: 0,
            mid: 0,
            far: 0,
        };
        sectors.forEach((sector) => {
            const band = sector.userData.morphLodBand;
            if (band) capacities[band]++;
        });
        const nextKey = BANDS.map((band) => `${band}:${capacities[band]}`).join("|");
        if (this._geometry && this._capacityKey === nextKey) return;

        this._disposeMeshes();
        this._geometry = new PlaneGeometry(1, 1, 1, 1);
        BANDS.forEach((band) => {
            const capacity = capacities[band];
            if (capacity <= 0 || !this._geometry) return;
            const material = new MeshBasicMaterial({
                color: MORPH_MESH_LOD_COLORS[band],
                transparent: true,
                opacity: 0.24,
                depthTest: false,
                depthWrite: false,
                side: DoubleSide,
            });
            const mesh = new InstancedMesh(this._geometry, material, capacity);
            mesh.name = `MorphMeshLodDebug_${band}`;
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.renderOrder = 1000;
            this._materials[band] = material;
            this._meshes[band] = mesh;
            this.add(mesh);
        });
        this._capacityKey = nextKey;
    }

    private _disposeMeshes() {
        BANDS.forEach((band) => {
            const mesh = this._meshes[band];
            mesh?.removeFromParent();
            mesh?.dispose();
            this._materials[band]?.dispose();
            delete this._meshes[band];
            delete this._materials[band];
        });
        this._geometry?.dispose();
        this._geometry = null;
        this._capacityKey = "";
    }
}
