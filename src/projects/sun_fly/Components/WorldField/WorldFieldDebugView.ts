import {
    Color,
    ColorRepresentation,
    CylinderGeometry,
    DoubleSide,
    Group,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    PlaneGeometry,
    SphereGeometry,
    Vector3,
} from "three";
import { conf_many } from "../../config";
import { WorldField } from "./WorldField";
import { WorldFieldChunk } from "./WorldFieldChunk";

export class WorldFieldDebugView extends Group {
    readonly worldField: WorldField
    private readonly _gridGroup = new Group();
    private readonly _centerGroup = new Group();
    private readonly _localGroup = new Group();
    private readonly _sampleGroup = new Group();
    private readonly _startGroup = new Group();
    private readonly _textureGroup = new Group();
    private readonly _tmpCorners = [
        new Vector3(),
        new Vector3(),
        new Vector3(),
        new Vector3(),
    ];

    constructor(worldField: WorldField) {
        super();
        this.name = "WorldFieldDebugView";
        this.worldField = worldField;
        this.add(this._gridGroup, this._centerGroup, this._localGroup, this._sampleGroup, this._startGroup, this._textureGroup);
    }

    update() {
        const { debugShowGrid, debugShowCenterChunk, debugShowLocalBounds, debugShowSamples, debugShowStartPoints, debugShowTexture, enabled } = this.worldField.chunkConfig;
        const isVisible = enabled && (debugShowGrid || debugShowCenterChunk || debugShowLocalBounds || debugShowSamples || debugShowStartPoints || debugShowTexture);

        this.visible = isVisible;
        if (!isVisible) return;

        this._rebuild();
    }

    private _rebuild() {
        this._clearGroup(this._gridGroup);
        this._clearGroup(this._centerGroup);
        this._clearGroup(this._localGroup);
        this._clearGroup(this._sampleGroup);
        this._clearGroup(this._startGroup);
        this._clearGroup(this._textureGroup);

        const baseY = this.worldField.origin.y + Math.abs(this.worldField.amplitude) + 0.08;

        if (this.worldField.chunkConfig.debugShowGrid) {
            this.worldField.activeChunks.forEach(chunk => {
                this._gridGroup.add(this._makeChunkRect(chunk, baseY, "#2fd0ff", 0.012));
                this._gridGroup.add(this._make_sphere(
                    this.worldField.fieldToWorldPosition(chunk.centerX, chunk.centerZ, baseY),
                    0.05,
                    "#2fd0ff"
                ));
            });
        }

        if (this.worldField.chunkConfig.debugShowStartPoints) {
            this.worldField.activeChunks.forEach(chunk => {
                const half = chunk.size * 0.5;
                this._startGroup.add(this._make_sphere(
                    this.worldField.fieldToWorldPosition(chunk.centerX - half, chunk.centerZ - half, baseY + 0.12),
                    0.045,
                    "#ff4477"
                ));
            });
        }

        if (this.worldField.chunkConfig.debugShowCenterChunk) {
            const centerChunk = this.worldField.getCenterChunk();
            if (centerChunk) {
                const centerPos = this.worldField.fieldToWorldPosition(centerChunk.centerX, centerChunk.centerZ, baseY);
                this._centerGroup.add(this._makeChunkRect(centerChunk, baseY + 0.015, "#ff9a1f", 0.018));
                this._centerGroup.add(this._make_fline(
                    centerPos,
                    centerPos.clone().add(new Vector3(0, 0.45, 0)),
                    "#ff9a1f",
                    0.016
                ));
                this._centerGroup.add(this._make_sphere(centerPos.clone().add(new Vector3(0, 0.48, 0)), 0.07, "#ff9a1f"));
            }
        }

        if (this.worldField.chunkConfig.debugShowLocalBounds) {
            this._localGroup.add(this._makeRectByCenter(
                this.worldField.origin.clone().setY(baseY + 0.03),
                conf_many.width_plane,
                "#43ff6a",
                0.014
            ));
        }

        if (this.worldField.chunkConfig.debugShowSamples) {
            const centerChunk = this.worldField.getCenterChunk();
            if (centerChunk) {
                this._buildChunkSamples(centerChunk, baseY + 0.16);
            }
        }

        if (this.worldField.chunkConfig.debugShowTexture && this.worldField.heightTexture) {
            const textureSize = Math.max(1, this.worldField.heightTextureSize);
            const previewCenter = this.worldField.getHeightTextureCenterWorld(
                this.worldField.origin.y + Math.abs(this.worldField.amplitude) * 2.5 + 0.35,
            );
            const preview = new Mesh(
                new PlaneGeometry(textureSize, textureSize, 1, 1),
                new MeshBasicMaterial({
                    map: this.worldField.heightTexture,
                    transparent: true,
                    opacity: 0.9,
                    side: DoubleSide,
                    depthTest: false,
                })
            );
            preview.rotateX(-Math.PI * 0.5);
            preview.position.copy(previewCenter);
            this._textureGroup.add(preview);
        }
    }

    private _makeChunkRect(chunk: WorldFieldChunk, y: number, color: ColorRepresentation, radius: number) {
        const center = this.worldField.fieldToWorldPosition(chunk.centerX, chunk.centerZ, y);
        return this._makeRectByCenter(center, chunk.size, color, radius);
    }

    private _makeRectByCenter(center: Vector3, size: number, color: ColorRepresentation, radius: number) {
        const half = size * 0.5;
        const a = this._tmpCorners[0].copy(center).add(new Vector3(-half, 0, -half));
        const b = this._tmpCorners[1].copy(center).add(new Vector3(half, 0, -half));
        const c = this._tmpCorners[2].copy(center).add(new Vector3(half, 0, half));
        const d = this._tmpCorners[3].copy(center).add(new Vector3(-half, 0, half));

        const group = new Group();
        group.add(this._make_fline(a, b, color, radius));
        group.add(this._make_fline(b, c, color, radius));
        group.add(this._make_fline(c, d, color, radius));
        group.add(this._make_fline(d, a, color, radius));
        return group;
    }

    private _make_fline(from: Vector3, to: Vector3, color: ColorRepresentation, radius = 0.01) {
        const direction = new Vector3().copy(to).sub(from);
        const position = new Vector3().copy(from).add(direction.clone().multiplyScalar(0.5));
        const geometry = new CylinderGeometry(radius, radius, direction.length(), 6);
        const material = new MeshBasicMaterial({
            color,
            depthTest: false,
            transparent: true,
            opacity: 0.95,
        });
        const cylinder = new Mesh(geometry, material);
        cylinder.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize());
        cylinder.position.copy(position);
        return cylinder;
    }

    private _make_sphere(pos: Vector3, radius: number, color: ColorRepresentation) {
        const mesh = new Mesh(
            new SphereGeometry(radius, 10, 8),
            new MeshBasicMaterial({
                color: new Color(color),
                depthTest: false,
                transparent: true,
                opacity: 0.95,
            })
        );
        mesh.position.copy(pos);
        return mesh;
    }

    private _buildChunkSamples(chunk: WorldFieldChunk, y: number) {
        const step = Math.max(1, Math.floor(chunk.resolution / 16));
        const half = chunk.size * 0.5;

        for (let iz = 0; iz <= chunk.resolution; iz += step) {
            for (let ix = 0; ix <= chunk.resolution; ix += step) {
                const fieldX = chunk.centerX - half + ix * chunk.px;
                const fieldZ = chunk.centerZ - half + iz * chunk.px;
                const worldY = this.worldField.origin.y + chunk.sampleHeightWorld(fieldX, fieldZ) + 0.04;
                this._sampleGroup.add(this._make_sphere(
                    this.worldField.fieldToWorldPosition(fieldX, fieldZ, worldY),
                    0.018,
                    "#ffffff"
                ));
            }
        }
    }

    private _clearGroup(group: Group) {
        while (group.children.length) {
            const child = group.children[group.children.length - 1];
            group.remove(child);
            this._disposeObject(child);
        }
    }

    private _disposeObject(obj: Object3D) {
        obj.traverse((it: Object3D) => {
            //@ts-ignore
            it.geometry?.dispose?.();
            //@ts-ignore
            if (Array.isArray(it.material)) {
                //@ts-ignore
                it.material.forEach(material => material?.dispose?.());
                return;
            }
            //@ts-ignore
            it.material?.dispose?.();
        });
    }
}
