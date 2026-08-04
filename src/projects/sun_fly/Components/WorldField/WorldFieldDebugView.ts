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
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
} from "three";
import { options } from "../../options";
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
    private readonly _tmpRootShift = new Vector3();
    private readonly _tmpTextureCenterField = new Vector2();
    private _rebuildStateKey = "";
    constructor(worldField: WorldField) {
        super();
        this.name = "WorldFieldDebugView";
        this.worldField = worldField;
        this.add(this._gridGroup, this._centerGroup, this._localGroup, this._sampleGroup, this._startGroup, this._textureGroup);
    }

    update() {
        const { debugShowGrid, debugShowCenterChunk, debugShowLocalBounds, debugShowSamples, debugShowStartPoints, debugShowTexture } = this.worldField.chunkConfig;
        const isVisible = debugShowGrid || debugShowCenterChunk || debugShowLocalBounds || debugShowSamples || debugShowStartPoints || debugShowTexture;

        this.visible = isVisible;
        if (!isVisible) return;

        this._updateRootTransform();

        const nextStateKey = this._getStateKey();
        if (nextStateKey !== this._rebuildStateKey) {
            this._rebuild();
            this._rebuildStateKey = nextStateKey;
        }
    }

    private _rebuild() {
        this._clearGroup(this._gridGroup);
        this._clearGroup(this._centerGroup);
        this._clearGroup(this._localGroup);
        this._clearGroup(this._sampleGroup);
        this._clearGroup(this._startGroup);
        this._clearGroup(this._textureGroup);

        const baseY = Math.abs(this.worldField.amplitude) + 0.08;

        if (this.worldField.chunkConfig.debugShowGrid) {
            if (this.worldField.activeChunks.size > 0) {
                this.worldField.activeChunks.forEach(chunk => {
                    this._gridGroup.add(this._makeChunkRect(chunk, baseY, "#2fd0ff", 0.012));
                    this._gridGroup.add(this._make_sphere(
                        this._fieldToLocalPosition(chunk.centerX, chunk.centerZ, baseY),
                        0.05,
                        "#2fd0ff"
                    ));
                });
            } else {
                this._buildPlannedGrid(baseY);
            }
        }

        if (this.worldField.chunkConfig.debugShowStartPoints) {
            this.worldField.activeChunks.forEach(chunk => {
                const half = chunk.size * 0.5;
                this._startGroup.add(this._make_sphere(
                    this._fieldToLocalPosition(chunk.centerX - half, chunk.centerZ - half, baseY + 0.12),
                    0.045,
                    "#ff4477"
                ));
            });
        }

        if (this.worldField.chunkConfig.debugShowCenterChunk) {
            const centerChunk = this.worldField.getCenterChunk();
            if (centerChunk) {
                const centerPos = this._fieldToLocalPosition(centerChunk.centerX, centerChunk.centerZ, baseY);
                this._centerGroup.add(this._makeChunkRect(centerChunk, baseY + 0.015, "#ff9a1f", 0.018));
                this._centerGroup.add(this._make_fline(
                    centerPos,
                    centerPos.clone().add(new Vector3(0, 0.45, 0)),
                    "#ff9a1f",
                    0.016
                ));
                this._centerGroup.add(this._make_sphere(centerPos.clone().add(new Vector3(0, 0.48, 0)), 0.07, "#ff9a1f"));
            } else {
                const size = Math.max(0.25, Number(this.worldField.chunkConfig.chunkSize) || 1);
                const centerPos = new Vector3(0, baseY + 0.015, 0);
                this._centerGroup.add(this._makeRectByCenter(centerPos, size, "#ff9a1f", 0.018));
                this._centerGroup.add(this._make_sphere(centerPos.clone().add(new Vector3(0, 0.2, 0)), 0.07, "#ff9a1f"));
            }
        }

        if (this.worldField.chunkConfig.debugShowLocalBounds) {
            this._localGroup.add(this._makeRectByCenter(
                new Vector3(0, baseY + 0.03, 0),
                this.worldField.chunkConfig.chunkSize,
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
            const previewCenterField = this.worldField.getHeightTextureCenterField(this._tmpTextureCenterField);
            const previewCenter = this._fieldToLocalPosition(
                previewCenterField.x,
                previewCenterField.y,
                Math.abs(this.worldField.amplitude) * 2.5 + 0.35,
            );
            const material = new ShaderMaterial({
                uniforms: {
                    uTexture_height: { value: this.worldField.heightTexture },
                    uTexture_ring_offset: { value: new Vector2() },
                    uTexture_window_chunks: { value: 1 },
                    uTexture_chunk_resolution: { value: 1 },
                    uOpacity: { value: 0.42 },
                },
                vertexShader: `
                    varying vec2 vPreviewUv;
                    void main() {
                        vPreviewUv = uv;
                        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                    }
                `,
                fragmentShader: `
                    uniform sampler2D uTexture_height;
                    uniform vec2 uTexture_ring_offset;
                    uniform float uTexture_window_chunks;
                    uniform float uTexture_chunk_resolution;
                    uniform float uOpacity;
                    varying vec2 vPreviewUv;
                    void main() {
                        float n = max(1.0, floor(uTexture_window_chunks + 0.5));
                        float slots = n + 1.0;
                        float r = max(1.0, floor(uTexture_chunk_resolution + 0.5));
                        vec2 grid = clamp(vPreviewUv, vec2(0.0), vec2(1.0)) * n * r;
                        vec2 logicalChunk = min(floor(grid / r), vec2(n - 1.0));
                        vec2 localGrid = grid - logicalChunk * r;
                        vec2 physicalChunk = mod(logicalChunk + uTexture_ring_offset, vec2(slots));
                        vec2 physicalGrid = physicalChunk * (r + 1.0) + localGrid;
                        vec2 atlasUv = (physicalGrid + vec2(0.5)) / (slots * (r + 1.0));
                        float heightValue = texture2D(uTexture_height, atlasUv).r;
                        gl_FragColor = vec4(vec3(heightValue), uOpacity);
                    }
                `,
                transparent: true,
                side: DoubleSide,
                depthTest: true,
                depthWrite: false,
            });
            this.worldField.bindMaterialUniforms(material);
            const preview = new Mesh(
                new PlaneGeometry(textureSize, textureSize, 1, 1),
                material,
            );
            preview.rotateX(-Math.PI * 0.5);
            preview.position.copy(previewCenter);
            this._textureGroup.add(preview);
        }
    }

    private _makeChunkRect(chunk: WorldFieldChunk, y: number, color: ColorRepresentation, radius: number) {
        const center = this._fieldToLocalPosition(chunk.centerX, chunk.centerZ, y);
        return this._makeRectByCenter(center, chunk.size, color, radius);
    }

    private _buildPlannedGrid(y: number) {
        const config = this.worldField.chunkConfig;
        const size = Math.max(0.25, Number(config.chunkSize) || 1);
        const window = Math.max(1, Math.round(Number(config.ch_size) || 1));
        const radius = Math.floor(window * 0.5);
        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const center = new Vector3(x * size, y, z * size);
                this._gridGroup.add(this._makeRectByCenter(center, size, "#2fd0ff", 0.012));
            }
        }
    }

    private _updateRootTransform() {
        const shift = this.worldField.getDataFieldShiftWorld(1, this._tmpRootShift);
        this.position.set(
            this.worldField.origin.x + shift.x,
            this.worldField.origin.y,
            this.worldField.origin.z + shift.z,
        );
    }

    private _fieldToLocalPosition(fieldX: number, fieldZ: number, y = 0) {
        return new Vector3(fieldX, y, fieldZ);
    }

    private _getStateKey() {
        const cfg = this.worldField.chunkConfig;
        const lineScale = Math.max(0.05, Number(options.base?.debugDraw?.line_w) || 1);
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const chunkKey = Array.from(this.worldField.activeChunks.values())
            .map(chunk => `${chunk.key}:${chunk.revision}`)
            .join(",");
        return [
            cfg.enabled ? 1 : 0,
            cfg.debugShowGrid ? 1 : 0,
            cfg.debugShowCenterChunk ? 1 : 0,
            cfg.debugShowLocalBounds ? 1 : 0,
            cfg.debugShowSamples ? 1 : 0,
            cfg.debugShowStartPoints ? 1 : 0,
            cfg.debugShowTexture ? 1 : 0,
            cfg.chunkSize,
            cfg.chunkResolution,
            this.worldField.amplitude.toFixed(6),
            this.worldField.heightTexture?.uuid ?? "no-texture",
            this.worldField.heightTextureSize.toFixed(6),
            lineScale.toFixed(6),
            circleScale.toFixed(6),
            chunkKey,
        ].join("|");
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
        const lineScale = Math.max(0.05, Number(options.base?.debugDraw?.line_w) || 1);
        const finalRadius = radius * lineScale;
        const direction = new Vector3().copy(to).sub(from);
        const position = new Vector3().copy(from).add(direction.clone().multiplyScalar(0.5));
        const geometry = new CylinderGeometry(finalRadius, finalRadius, direction.length(), 6);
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
        const circleScale = Math.max(0.05, Number(options.base?.debugDraw?.circle_s) || 1);
        const mesh = new Mesh(
            new SphereGeometry(radius * circleScale, 10, 8),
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
                const worldY = chunk.sampleHeightWorld(fieldX, fieldZ) + 0.04;
                this._sampleGroup.add(this._make_sphere(
                    this._fieldToLocalPosition(fieldX, fieldZ, worldY),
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

    dispose() {
        this._clearGroup(this._gridGroup);
        this._clearGroup(this._centerGroup);
        this._clearGroup(this._localGroup);
        this._clearGroup(this._sampleGroup);
        this._clearGroup(this._startGroup);
        this._clearGroup(this._textureGroup);
        this.removeFromParent();
        this._rebuildStateKey = "";
    }
}
