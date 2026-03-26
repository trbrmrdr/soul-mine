import { Camera, Color, DoubleSide, Mesh, ShaderMaterial, Vector2, Vector3 } from "three";
import * as THREE from 'three';

import { normalizeMorphMeshSurfaceConfig, windowModeToSize, WorldChunkWindowMode } from "../../config";
import { monkeyPatch } from "../../../../helper/ShaderHelpers";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { Hero } from "../Hero/Hero";
import PlaneGeometry from "../../../../helper/PLaneGeometry";
import options from "../../options";
import { WorldField } from "../WorldField/WorldField";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";


export class MorphMesh extends THREE.Group {
    get shaderMat() {
        return (this.mesh?.material as ShaderMaterial) ?? (this._surfaceMaterials[0] as ShaderMaterial);
    }

    boxDebug: Mesh | null = null
    readonly worldField: WorldField

    dPosMap_time: THREE.Vector2
    fieldOffset: THREE.Vector2
    
    mesh: Mesh | null = null
    private _surfaceMeshes: Mesh[] = []
    private _surfaceMaterials: ShaderMaterial[] = []
    private _surfaceStateKey = ""
    private _surfaceDirty = true
    private _lastChunkSize = -1
    private _lastChunkWindowMode: WorldChunkWindowMode | null = null
    private _lastSurfaceWindowMode: WorldChunkWindowMode | null = null

    config = {
        enable: true,
        surface: normalizeMorphMeshSurfaceConfig(null),
        shaderMat: {
            dTime: -1,
            wirframe: false,
            diffuse: '#1978d1',
            roughness: 0.5,
            metalness: 0.1,
            amplitude: 0.4,
            frequency: 0.5,
            speed: new THREE.Vector2(0, .5),

            cameraDens: 1.52,
            cameraDensDepth: 0.75,
            cameraDensSize: 1,
            cameraRad: 3.03,

            uDistortionFrequency: 1.5,
            uDistortionStrength: 0.65,
            uDisplacementFrequency: 2.120,
            uDisplacementStrength: 0.152,
        }
    };

     saveConfig() {
        options.Set('morphMesh_config', this.config);
    }

    private _normalizeSurfaceConfigInPlace(surface = this.config.surface) {
        Object.assign(this.config.surface, normalizeMorphMeshSurfaceConfig(surface));
    }

    private _applyStoredConfigInPlace(storedConfig: any) {
        if (!storedConfig || typeof storedConfig !== 'object') return;

        this.config.enable = storedConfig.enable ?? this.config.enable;
        this._normalizeSurfaceConfigInPlace(storedConfig.surface);

        const nextShaderConfig = storedConfig.shaderMat ?? {};
        const speed = this.config.shaderMat.speed;

        Object.assign(this.config.shaderMat, nextShaderConfig);
        speed.set(
            nextShaderConfig.speed?.x ?? speed.x,
            nextShaderConfig.speed?.y ?? speed.y
        );
        this.config.shaderMat.speed = speed;
    }



    constructor(worldField: WorldField | null = null) {
        super()
        this.worldField = worldField ?? new WorldField();
        // Сохраняем публичные ссылки для совместимости с текущим кодом.
        this.fieldOffset = this.worldField.fieldOffset;
        this.dPosMap_time = this.worldField.dPosMapTime;

        const storedConfig = options.Read('morphMesh_config', this.config, true);
        this._applyStoredConfigInPlace(storedConfig);
        this._normalizeSurfaceConfigInPlace();

        this.position.x = this._getMainChunkSize() * 0.3;
        this._rebuildSurfaceMeshes(true);
        this._applyShaderConfigToMaterials();

        this.boxDebug = new Mesh(
            new THREE.BoxGeometry(2, 2, 2),
            new THREE.MeshStandardMaterial({ color: "#ff4500" })
        );
        this.boxDebug.castShadow = true;
        this.boxDebug.position.set(-20, 0, 0);
        //@ts-ignore
        this.boxDebug.avail = true;
        this.boxDebug.visible = false;
        this.add(this.boxDebug);

        this.syncFieldState();
    }

    private _getMainChunkSize() {
        return Math.max(1, Number(this.worldField.chunkConfig.chunkSize) || 1);
    }

    private _getRenderWindowSize() {
        const wanted = windowModeToSize(this.config.surface.renderWindowMode);
        const available = windowModeToSize(this.worldField.chunkConfig.windowMode);
        return Math.max(1, Math.min(wanted, available));
    }

    private _getSurfaceStateKey() {
        return [
            this._getMainChunkSize().toFixed(6),
            this._getRenderWindowSize(),
            this.config.surface.centerResolution,
            this.config.surface.outerResolution,
        ].join("|");
    }

    private _getTransitionEdge(x: number, z: number) {
        if (x === 1 && z === 0) return "left" as const;
        if (x === -1 && z === 0) return "right" as const;
        if (x === 0 && z === 1) return "bottom" as const;
        if (x === 0 && z === -1) return "top" as const;
        return null;
    }

    private _getRegularNormalStep(chunkSize: number, resolution: number) {
        const step = chunkSize / Math.max(1, resolution);
        return new Vector2(step, step);
    }

    private _transformTransitionPoint(x: number, z: number, edge: "left" | "right" | "top" | "bottom") {
        if (edge === "right") return { x: -x, z };
        if (edge === "top") return { x: z, z: -x };
        if (edge === "bottom") return { x: -z, z: x };
        return { x, z };
    }

    private _buildAxisSamples(size: number, segments: number) {
        const safeSegments = Math.max(1, Math.floor(segments));
        const half = size * 0.5;
        const ret: number[] = [];
        for (let i = 0; i <= safeSegments; i++) {
            ret.push(-half + (size * i) / safeSegments);
        }
        return ret;
    }

    private _appendTransitionStripIndices(
        indices: number[],
        denseAxis: number[],
        denseIndices: number[],
        coarseAxis: number[],
        coarseIndices: number[],
    ) {
        const eps = 0.000001;
        let denseI = 0;
        let coarseI = 0;

        while (denseI < denseAxis.length - 1 || coarseI < coarseAxis.length - 1) {
            const nextDense = denseI < denseAxis.length - 1 ? denseAxis[denseI + 1] : Number.POSITIVE_INFINITY;
            const nextCoarse = coarseI < coarseAxis.length - 1 ? coarseAxis[coarseI + 1] : Number.POSITIVE_INFINITY;

            if (Math.abs(nextDense - nextCoarse) <= eps) {
                indices.push(denseIndices[denseI], denseIndices[denseI + 1], coarseIndices[coarseI]);
                indices.push(denseIndices[denseI + 1], coarseIndices[coarseI + 1], coarseIndices[coarseI]);
                denseI++;
                coarseI++;
                continue;
            }

            if (nextDense < nextCoarse) {
                indices.push(denseIndices[denseI], denseIndices[denseI + 1], coarseIndices[coarseI]);
                denseI++;
                continue;
            }

            indices.push(denseIndices[denseI], coarseIndices[coarseI + 1], coarseIndices[coarseI]);
            coarseI++;
        }
    }

    private _createTransitionSectorGeometry(
        chunkSize: number,
        outerResolution: number,
        centerResolution: number,
        edge: "left" | "right" | "top" | "bottom",
    ) {
        const half = chunkSize * 0.5;
        const coarseSegments = Math.max(1, Math.floor(outerResolution));
        const denseSegments = Math.max(coarseSegments, Math.floor(centerResolution));
        const coarseStep = chunkSize / coarseSegments;
        const denseAxis = this._buildAxisSamples(chunkSize, denseSegments);
        const coarseAxis = this._buildAxisSamples(chunkSize, coarseSegments);

        const geometry = new THREE.BufferGeometry();
        const positions: number[] = [];
        const normals: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];

        const pushVertex = (baseX: number, baseZ: number) => {
            const { x, z } = this._transformTransitionPoint(baseX, baseZ, edge);
            positions.push(x, 0, z);
            normals.push(0, 1, 0);
            uvs.push((x + half) / chunkSize, 1.0 - ((z + half) / chunkSize));
            return positions.length / 3 - 1;
        };

        const denseEdge = denseAxis.map(axis => pushVertex(-half, axis));
        const coarseColumns: number[][] = [];

        for (let column = 1; column <= coarseSegments; column++) {
            const x = -half + column * coarseStep;
            coarseColumns.push(coarseAxis.map(axis => pushVertex(x, axis)));
        }

        this._appendTransitionStripIndices(indices, denseAxis, denseEdge, coarseAxis, coarseColumns[0]);

        for (let column = 0; column < coarseColumns.length - 1; column++) {
            const leftColumn = coarseColumns[column];
            const rightColumn = coarseColumns[column + 1];
            for (let row = 0; row < coarseSegments; row++) {
                const a = leftColumn[row];
                const b = leftColumn[row + 1];
                const c = rightColumn[row + 1];
                const d = rightColumn[row];
                indices.push(a, b, d);
                indices.push(b, c, d);
            }
        }

        geometry.setIndex(indices);
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        return geometry;
    }

    private _disposeSurfaceMeshes() {
        this._surfaceMeshes.forEach(mesh => {
            this.remove(mesh);
            mesh.geometry?.dispose();
            const mat = mesh.material as ShaderMaterial;
            mat?.dispose();
        });
        this._surfaceMeshes = [];
        this._surfaceMaterials = [];
        this.mesh = null;
    }

    private _rebuildSurfaceMeshes(force = false) {
        this._normalizeSurfaceConfigInPlace();
        const nextStateKey = this._getSurfaceStateKey();
        if (!force && this._surfaceStateKey === nextStateKey && this._surfaceMeshes.length > 0) return;

        this._disposeSurfaceMeshes();

        const chunkSize = this._getMainChunkSize();
        const windowSize = this._getRenderWindowSize();
        const radius = Math.floor(windowSize * 0.5);
        const centerResolution = Math.max(2, Math.floor(this.config.surface.centerResolution));
        const outerResolution = Math.max(2, Math.floor(this.config.surface.outerResolution));
        const centerStep = chunkSize / centerResolution;
        const outerStep = chunkSize / outerResolution;
        this.position.x = chunkSize * 0.3;

        for (let z = -radius; z <= radius; z++) {
            for (let x = -radius; x <= radius; x++) {
                const isCenter = x === 0 && z === 0;
                const fieldOffset = new Vector2(x * chunkSize, z * chunkSize);
                const transitionEdge = !isCenter && centerResolution !== outerResolution ? this._getTransitionEdge(x, z) : null;

                let geometry: THREE.BufferGeometry;
                let normalStep: Vector2;

                if (isCenter) {
                    geometry = new PlaneGeometry(chunkSize, chunkSize, centerResolution, centerResolution, true);
                    normalStep = this._getRegularNormalStep(chunkSize, centerResolution);
                } else if (transitionEdge) {
                    geometry = this._createTransitionSectorGeometry(chunkSize, outerResolution, centerResolution, transitionEdge);
                    if (transitionEdge === "left" || transitionEdge === "right") {
                        normalStep = new Vector2(Math.min(centerStep, outerStep), outerStep);
                    } else {
                        normalStep = new Vector2(outerStep, Math.min(centerStep, outerStep));
                    }
                } else {
                    geometry = new PlaneGeometry(chunkSize, chunkSize, outerResolution, outerResolution, true);
                    normalStep = this._getRegularNormalStep(chunkSize, outerResolution);
                }

                const material = this._createSurfaceMaterial(normalStep, fieldOffset);
                const sectorMesh = new Mesh(geometry, material);
                sectorMesh.position.set(fieldOffset.x, 0, fieldOffset.y);
                sectorMesh.visible = this.config.enable;

                this._surfaceMeshes.push(sectorMesh);
                this._surfaceMaterials.push(material);
                this.add(sectorMesh);

                if (isCenter) {
                    this.mesh = sectorMesh;
                }
            }
        }

        if (!this.mesh && this._surfaceMeshes.length > 0) {
            this.mesh = this._surfaceMeshes[0];
        }

        this._surfaceStateKey = nextStateKey;
        this._surfaceDirty = false;
        this._lastChunkSize = this._getMainChunkSize();
        this._lastChunkWindowMode = this.worldField.chunkConfig.windowMode;
        this._lastSurfaceWindowMode = this.config.surface.renderWindowMode;
    }

    private _ensureSurfaceLayout() {
        const chunkSize = this._getMainChunkSize();
        const chunkWindowMode = this.worldField.chunkConfig.windowMode;
        const surfaceWindowMode = this.config.surface.renderWindowMode;
        const nextStateKey = this._getSurfaceStateKey();
        if (nextStateKey !== this._surfaceStateKey) {
            this._surfaceDirty = true;
        }

        if (this._surfaceDirty ||
            chunkSize !== this._lastChunkSize ||
            chunkWindowMode !== this._lastChunkWindowMode ||
            surfaceWindowMode !== this._lastSurfaceWindowMode ||
            this._surfaceMeshes.length === 0) {
            this._rebuildSurfaceMeshes(true);
        }
    }

    private _createSurfaceMaterial(normalSampleStep: Vector2, meshFieldOffset: Vector2) {
        const shader = this.config.shaderMat;

        const uniforms = {
            ...THREE.UniformsUtils.clone(THREE.ShaderLib.physical.uniforms),
            ...({
                time: { value: 0 },
                amplitude: { value: shader.amplitude },
                frequency: { value: shader.frequency },
                speed: { value: shader.speed.clone() },
                uFieldOffset: { value: new THREE.Vector2() },
                uDPosMap_time: { value: new THREE.Vector2() },
                confCamera_target: { value: new Vector3() },
                uDpos: { value: new Vector3(-5, -0.02, 0) },
            } as WorldFieldUniforms),
            ...({
                uTexture_height: { value: null },
                uTexture_size: { value: 0 },
                uTexture_px: { value: 0 },
                uTexture_offset: { value: new THREE.Vector2() },
                uMeshFieldOffset: { value: meshFieldOffset.clone() },
            } as WorldFieldHeightTextureUniforms),
            diffuse: { value: new Color(shader.diffuse) },
            roughness: { value: shader.roughness },
            metalness: { value: shader.metalness },
            cameraDens: { value: shader.cameraDens },
            cameraDensDepth: { value: shader.cameraDensDepth },
            cameraDensSize: { value: shader.cameraDensSize },
            cameraRad: { value: shader.cameraRad },
            cameraPos: { value: new Vector3() },
            target: { value: new Vector3() },
            uDistortionFrequency: { value: shader.uDistortionFrequency },
            uDistortionStrength: { value: shader.uDistortionStrength },
            uDisplacementFrequency: { value: shader.uDisplacementFrequency },
            uDisplacementStrength: { value: shader.uDisplacementStrength },
            // Для точной нормали в vertex-шейдере для каждого сектора.
            uNormalSampleStep: { value: normalSampleStep },
        };

        return new ShaderMaterial({
            lights: true,
            side: DoubleSide,
            wireframe: shader.wirframe === true,
            defines: {
                STANDARD: '',
                PHYSICAL: '',
            },
            uniforms,
            vertexShader: monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
                header: `
uniform vec2 uNormalSampleStep;
// adapted from http://tonfilm.blogspot.com/2007/01/calculate-normals-in-shader.html

${require('./../shaders/MorphMesh/noise.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}
${require('./../shaders/WorldField/field_core.glsl')}
${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}

float displaceLight(vec3 pos){
    return getPosInMesh(vec2(pos.x, pos.z));
}
`,
                main: `
    vec3 displacedPosition = position + normal * displaceLight(position);
    vec3 neighbourX = position + vec3(uNormalSampleStep.x, 0.0, 0.0);
    vec3 neighbourZ = position + vec3(0.0, 0.0, uNormalSampleStep.y);
    vec3 displacedNeighbourX = neighbourX + normal * displaceLight(neighbourX);
    vec3 displacedNeighbourZ = neighbourZ + normal * displaceLight(neighbourZ);

    vec3 displacedTangent = displacedNeighbourX - displacedPosition;
    vec3 displacedBitangent = displacedNeighbourZ - displacedPosition;
    vec3 displacedNormal = normalize(cross(displacedBitangent, displacedTangent));
`,
                '#include <defaultnormal_vertex>': THREE.ShaderChunk.defaultnormal_vertex.replace(
                    'vec3 transformedNormal = objectNormal;',
                    `vec3 transformedNormal = displacedNormal;`
                ),
                '#include <displacementmap_vertex>': `
        transformed = displacedPosition;`,
            }),
            fragmentShader: THREE.ShaderChunk.meshphysical_frag,
        });
    }

    private _setMeshesVisible(value: boolean) {
        this._surfaceMeshes.forEach(mesh => {
            mesh.visible = value;
        });
    }

    private _forEachSurfaceMaterial(cb: (mat: ShaderMaterial) => void) {
        this._surfaceMaterials.forEach(mat => cb(mat));
    }

    private _copyVector2Uniform(uniformValue: any, value: Vector2) {
        if (!uniformValue) return;
        if (uniformValue.copy) {
            uniformValue.copy(value);
            return;
        }
        uniformValue.x = value.x;
        uniformValue.y = value.y;
    }

    private _applyShaderConfigToMaterials() {
        this._forEachSurfaceMaterial(material => {
            if (material.wireframe !== this.config.shaderMat.wirframe) {
                material.wireframe = this.config.shaderMat.wirframe;
                material.needsUpdate = true;
            }

            const uniforms = material.uniforms;
            uniforms.diffuse.value.set(this.config.shaderMat.diffuse);
            uniforms.roughness.value = this.config.shaderMat.roughness;
            if (uniforms.metalness) uniforms.metalness.value = this.config.shaderMat.metalness;
            uniforms.amplitude.value = this.config.shaderMat.amplitude;
            uniforms.frequency.value = this.config.shaderMat.frequency;
            this._copyVector2Uniform(uniforms.speed.value, this.config.shaderMat.speed);

            uniforms.cameraDens.value = this.config.shaderMat.cameraDens;
            uniforms.cameraDensDepth.value = this.config.shaderMat.cameraDensDepth;
            uniforms.cameraDensSize.value = this.config.shaderMat.cameraDensSize;
            uniforms.cameraRad.value = this.config.shaderMat.cameraRad;

            uniforms.uDistortionFrequency.value = this.config.shaderMat.uDistortionFrequency;
            uniforms.uDistortionStrength.value = this.config.shaderMat.uDistortionStrength;
            uniforms.uDisplacementFrequency.value = this.config.shaderMat.uDisplacementFrequency;
            uniforms.uDisplacementStrength.value = this.config.shaderMat.uDisplacementStrength;
        });
    }

    private _readShaderConfigFromMaterial() {
        const mat = this.shaderMat;
        if (!mat) return;

        this.config.shaderMat.diffuse = "#" + mat.uniforms.diffuse.value.getHexString();
        this.config.shaderMat.roughness = mat.uniforms.roughness.value;
        this.config.shaderMat.metalness = mat.uniforms.metalness?.value ?? this.config.shaderMat.metalness;
        this.config.shaderMat.amplitude = mat.uniforms.amplitude.value;
        this.config.shaderMat.frequency = mat.uniforms.frequency.value;
        this.config.shaderMat.speed.copy((mat.uniforms.speed.value as Vector2));

        this.config.shaderMat.cameraDens = mat.uniforms.cameraDens.value;
        this.config.shaderMat.cameraDensDepth = mat.uniforms.cameraDensDepth.value;
        this.config.shaderMat.cameraDensSize = mat.uniforms.cameraDensSize.value;
        this.config.shaderMat.cameraRad = mat.uniforms.cameraRad.value;

        this.config.shaderMat.uDistortionFrequency = mat.uniforms.uDistortionFrequency.value;
        this.config.shaderMat.uDistortionStrength = mat.uniforms.uDistortionStrength.value;
        this.config.shaderMat.uDisplacementFrequency = mat.uniforms.uDisplacementFrequency.value;
        this.config.shaderMat.uDisplacementStrength = mat.uniforms.uDisplacementStrength.value;
    }

    _line: THREE.Line | null = null;
    _prevRenderer: THREE.WebGLRenderer | null = null
    getPosMaxIn(_from: Vector3, _to: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        const from = _from;
        const to = _to;
        const n = to.clone().sub(from).normalize();
        const len = to.distanceTo(from);
        const sampleCount = Math.max(
            2,
            (len / this._getMainChunkSize()) * Math.max(1, this.config.surface.centerResolution)
        );

        let maxY = this.getPosInMesh(to);
        const ret = [maxY.clone()];

        const dt = len / sampleCount;
        for (let i = dt; i < len; i += dt) {
            const dvIt = n.clone().multiplyScalar(i);
            const t = from.clone().add(dvIt);
            const thisM = this.getPosInMesh(t);
            ret.push(thisM.clone());
            if (thisM.y > maxY.y) {
                maxY = thisM.clone();
            }
        }

        return { arr: ret, maxY }
    }

    convertToMesh(pos: Vector3) {
        const local = pos.clone();
        this.worldToLocal(local);

        const size = Math.max(1, this.worldField.heightTextureSize || this._getMainChunkSize() * this._getRenderWindowSize());
        const resolution = Math.max(1, Math.round(1 / Math.max(0.0000001, this.worldField.heightTexturePx || 0)));

        const tmp = new Vector3(local.x, local.z, 0)
            .add(new Vector3(size / 2, size / 2, 0))
            .multiplyScalar(1 / size)
            .multiplyScalar(resolution);

        const texX = Math.round(tmp.x);
        const texZ = Math.round(resolution - tmp.y);
        return new Vector3(texX, 0, texZ);
    }

    groundPoints: Vector3[] = []
    count_sector = 4
    half_count_sector = Math.round(this.count_sector * 0.5)
    getPosInMeshOne(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        return this.worldField.samplePointWorld(pos);
    }

    getPosInMeshBatch(points: Vector3[], renderer: THREE.WebGLRenderer = this._prevRenderer) {
        return points.map(point => this.worldField.samplePointWorld(point));
    }

    _raycaster = new THREE.Raycaster();
    _iterSec = [];
    _intersec: Vector3 | null = null;
    getPosInMesh(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer): Vector3 {
        return this.getPosInMeshOne(pos, renderer);
    }

    sampleHeight(posWorld: Vector3): number {
        return this.worldField.sampleHeightWorld(posWorld);
    }

    sampleNormal(posWorld: Vector3, eps = 0.5): Vector3 {
        return this.worldField.sampleNormalWorld(posWorld, eps);
    }

    wrapFieldOffset() {
        this.worldField.wrapFieldOffset();
    }

    applyScroll(move: Vector3) {
        this.worldField.applyScroll(move);
        this.syncFieldState();
    }

    syncFieldState() {
        this._ensureSurfaceLayout();
        this._syncWorldFieldState();
        this.worldField.updateSurfaceTexture();
        this._forEachSurfaceMaterial(material => this.worldField.bindMaterialUniforms(material));
    }

    getFieldShiftWorld(mult = 1): Vector3 {
        return this.worldField.getFieldShiftWorld(mult);
    }

    private _syncWorldFieldState() {
        const mat = this.shaderMat;
        if (!mat) return;

        const amplitudeUniform = Number(mat.uniforms.amplitude.value);
        const frequencyUniform = Number(mat.uniforms.frequency.value);
        const timeUniform = Number(mat.uniforms.time.value);
        const speedUniform = (mat.uniforms.speed.value as THREE.Vector2) ?? this.config.shaderMat.speed;
        const confTarget = (mat.uniforms.confCamera_target.value as THREE.Vector3) ?? new THREE.Vector3();

        this.worldField.sync({
            amplitude: Number.isFinite(amplitudeUniform) ? amplitudeUniform : this.config.shaderMat.amplitude,
            frequency: Number.isFinite(frequencyUniform) ? frequencyUniform : this.config.shaderMat.frequency,
            speed: speedUniform,
            time: Number.isFinite(timeUniform) ? timeUniform : 0,
            confCameraTarget: confTarget,
            fieldOffset: this.fieldOffset,
            origin: this.position,
        });
    }

    tmpCameraPos = new Vector3()

    prepareFrameState(elapsed: number, hero: Hero, camera: Camera, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        this._prevRenderer = renderer;
        this._ensureSurfaceLayout();
        this._setMeshesVisible(this.config.enable);

        const target = objV3Get(hero?.confCamera.target).clone();
        const time = this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : elapsed;

        this._forEachSurfaceMaterial(material => {
            material.uniforms.confCamera_target.value.copy(target);
            material.uniforms.time.value = time;
            material.uniforms.cameraPos.value.copy(this.tmpCameraPos);
        });

        this._applyShaderConfigToMaterials();
        this.syncFieldState();
    }

    draw(renderer: THREE.WebGLRenderer, elapsed: number, hero: Hero, camera: Camera) {
        this.prepareFrameState(elapsed, hero, camera, renderer);
    }

    update_uniform() {
        this._applyShaderConfigToMaterials();
        this.syncFieldState();
        this.saveConfig();
    }

    initGUI() {
        const folderWaver = options.gui.addFolder({
            title: "MorphMesh",
            expanded: false
        });

        const update_uniform = () => { this.update_uniform() };
        const rebuildSurfaceGeometry = () => {
            this._surfaceDirty = true;
            this._ensureSurfaceLayout();
            this._applyShaderConfigToMaterials();
            this.syncFieldState();
            this.saveConfig();
        };

        folderWaver.addInput(this.config, 'enable').on('change', update_uniform);
        folderWaver.addInput(this.config.shaderMat, 'wirframe').on('change', () => {
            this._forEachSurfaceMaterial(material => {
                material.wireframe = this.config.shaderMat.wirframe;
            });
            update_uniform();
        });

        folderWaver.addInput(this.config.surface, 'renderWindowMode', {
            label: "surface window",
            options: {
                "1x1": "1x1",
                "3x3": "3x3",
                "5x5": "5x5",
                "7x7": "7x7",
            },
        }).on('change', rebuildSurfaceGeometry);
        folderWaver.addInput(this.config.surface, 'centerResolution', {
            label: "center res",
            min: 8,
            max: 300,
            step: 1,
        }).on('change', rebuildSurfaceGeometry);
        folderWaver.addInput(this.config.surface, 'outerResolution', {
            label: "outer res",
            min: 1,
            max: 200,
            step: 1,
        }).on('change', rebuildSurfaceGeometry);

        folderWaver.addInput(this.config.shaderMat, 'dTime', { step: 0.001, min: -1, max: 100, }).on('change', update_uniform);
        folderWaver.addInput(this.config.shaderMat, 'metalness', { label: 'metalness', min: 0, max: 1 }).on('change', update_uniform);
        folderWaver.addInput(this.config.shaderMat, 'roughness', { label: 'roughness', min: 0, max: 1 }).on('change', update_uniform);
        folderWaver.addInput(this.config.shaderMat, 'amplitude', { label: 'amplitude', min: 0, max: 3 }).on('change', update_uniform);
        folderWaver.addInput(this.config.shaderMat, 'frequency', { label: 'frequency', min: 0, max: 1.25 }).on('change', update_uniform);
        folderWaver.addInput(this.config.shaderMat, 'speed', { label: 'speed', min: 0, max: 2 }).on('change', update_uniform);
    }
}
