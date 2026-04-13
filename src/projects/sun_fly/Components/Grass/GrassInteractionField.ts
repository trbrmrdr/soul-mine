import {
    ClampToEdgeWrapping,
    DataTexture,
    DoubleSide,
    Group,
    HalfFloatType,
    LinearFilter,
    Mesh,
    OrthographicCamera,
    PlaneGeometry,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Texture,
    UnsignedByteType,
    Vector2,
    Vector3,
    WebGLRenderTarget,
    WebGLRenderer,
} from "three";
import type { GrassInteractionState } from "../Hero/Hero";
import type { WorldField } from "../WorldField/WorldField";
import type { GrassTrailConfig, GrassTrailPreviewMode } from "./GrassTrailConfig";


const makeEmptyTexture = () => {
    // Нулевая карта кодирует отсутствие следа:
    // направление по центру (0.5, 0.5), сила и возраст события = 0.
    const texture = new DataTexture(new Uint8Array([128, 128, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
    texture.needsUpdate = true;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    return texture;
};

const PREVIEW_MODE_INDEX: Record<GrassTrailPreviewMode, number> = {
    applied: 0,
    direction: 1,
    stored: 2,
    peak: 2,
    age: 3,
    time_left: 4,
    raw: 5,
};

export class GrassInteractionField {
    private readonly _emptyTexture = makeEmptyTexture();
    private readonly _scene = new Scene();
    private readonly _camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly _updateMaterial = new ShaderMaterial({
        uniforms: {
            uPrevTexture: { value: this._emptyTexture as Texture },
            uSegmentStart: { value: new Vector2() },
            uSegmentEnd: { value: new Vector2() },
            uHasSegment: { value: 0 },
            uWindowSize: { value: 1 },
            uDelta: { value: 0 },
            uOpenTime: { value: 0.18 },
            uCloseTime: { value: 3.5 },
            uRadius: { value: 0.65 },
            uSoftness: { value: 0.22 },
            uScatter: { value: 0.12 },
            uCenterBack: { value: 0.015 },
            uReactHeight: { value: 0.35 },
            uHeightAboveSurface: { value: 0 },
            uTime: { value: 0 },
        },
        vertexShader: `
        varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`,
        fragmentShader: `
precision highp float;

${require("./../shaders/helper/ease.glsl")}

${require("./../shaders/grass/iteraction_update_frag.glsl")}`,
        depthTest: false,
        depthWrite: false,
    });
    private readonly _quad = new Mesh(new PlaneGeometry(2, 2, 1, 1), this._updateMaterial);
    private readonly _previewMaterial = new ShaderMaterial({
        uniforms: {
            uTexture: { value: this._emptyTexture as Texture },
            uTexelSize: { value: new Vector2(1, 1) },
            uOpacity: { value: 1.0 },
            uOpenTime: { value: 0.18 },
            uCloseTime: { value: 3.5 },
            uMode: { value: 0 },
        },
        vertexShader: `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
        fragmentShader: `
precision highp float;

${require("./../shaders/helper/ease.glsl")}
${require("./../shaders/grass/iteraction_prev_frag.glsl")}`,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: DoubleSide,
    });
    private readonly _previewMesh = new Mesh(new PlaneGeometry(1, 1, 1, 1), this._previewMaterial);
    private readonly _tmpPreviewShift = new Vector3();
    private readonly _tmpCurrent = new Vector2();
    private readonly _tmpCurrentWrapped = new Vector2();
    private readonly _tmpPrev = new Vector2();
    private readonly _tmpSegmentStart = new Vector2();
    private readonly _tmpSegmentEnd = new Vector2();
    private readonly _tmpSegmentDir = new Vector2(0, 1);

    private _targets: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
    private _activeIndex = 0;
    private _hasFrame = false;
    private _resolution = 0;
    private _windowSize = 1;
    private _prevHeroLocal: Vector2 | null = null;
    private _lastContactDir = new Vector2(0, 1);

    constructor(private readonly _host: Group) {
        this._quad.frustumCulled = false;
        this._scene.add(this._quad);

        this._previewMesh.visible = false;
        this._previewMesh.frustumCulled = false;
        // Для debug-plane держим ту же ориентацию оси Z, что и у локального окна травы.
        this._previewMesh.rotation.x = Math.PI * 0.5;
        this._host.add(this._previewMesh);
    }

    get texture() {
        if (!this._targets || !this._hasFrame) {
            return this._emptyTexture;
        }
        return this._targets[this._activeIndex].texture;
    }

    reset() {
        this._hasFrame = false;
        this._prevHeroLocal = null;
        this._lastContactDir.set(0, 1);
        this._previewMesh.visible = false;
    }

    dispose() {
        this._targets?.[0].dispose();
        this._targets?.[1].dispose();
        this._quad.geometry.dispose();
        this._previewMesh.geometry.dispose();
        this._updateMaterial.dispose();
        this._previewMaterial.dispose();
        this._previewMesh.removeFromParent();
        this._emptyTexture.dispose();
    }

    update(
        renderer: WebGLRenderer,
        delta: number,
        elapsed: number,
        interactionState: GrassInteractionState | null,
        worldField: WorldField,
        windowSize: number,
        interactionConfig: GrassTrailConfig,
    ) {
        const safeWindow = Math.max(1, Number(windowSize) || 1);
        const safeResolution = this._normalizeResolution(interactionConfig?.resolution);

        if (!interactionConfig?.enabled || !interactionState) {
            this.reset();
            return;
        }

        if (!this._targets || this._resolution !== safeResolution) {
            this._rebuildTargets(safeResolution);
        }


        if (Math.abs(this._windowSize - safeWindow) > 0.0001) {
            this._windowSize = safeWindow;
            this._hasFrame = false;
            this._prevHeroLocal = null;
        }

        this._toFieldLocal(worldField, interactionState.position, this._tmpCurrentWrapped);

        if (!this._prevHeroLocal) {
            this._prevHeroLocal = this._tmpCurrentWrapped.clone();
        }

        // Trail-state хранится в surface field coords, а не в "видимом локальном окне".
        // Поэтому нам больше не нужно адвектить весь кадр единой flow-дельтой:
        // достаточно связать предыдущую и текущую точки контакта в одном и том же домене поля.
        this._tmpPrev.copy(this._prevHeroLocal);
        this._tmpCurrent.copy(this._tmpCurrentWrapped);
        this._unwrapSegment(this._tmpPrev, this._tmpCurrent, this._windowSize);

        const motionLen = this._tmpCurrent.distanceTo(this._tmpPrev);
        const hasMotion = motionLen > 0.0001;
        this._tmpSegmentDir.set(interactionState.forward.x, interactionState.forward.z);
        if (this._tmpSegmentDir.lengthSq() > 0.0000001) {
            this._tmpSegmentDir.normalize();
            this._lastContactDir.copy(this._tmpSegmentDir);
        } else if (hasMotion) {
            this._tmpSegmentDir.copy(this._tmpCurrent).sub(this._tmpPrev).normalize();
            this._lastContactDir.copy(this._tmpSegmentDir);
        } else {
            this._tmpSegmentDir.copy(this._lastContactDir);
            if (this._tmpSegmentDir.lengthSq() <= 0.0000001) {
                this._tmpSegmentDir.set(0, 1);
                this._lastContactDir.copy(this._tmpSegmentDir);
            }
        }

        const contactRadius = Math.max(0.01, Number(interactionConfig.radius) || 0.01);
        const holdHalfLen = Math.max(0.04, contactRadius * 0.32);

        // Пока герой движется, пишем именно swept path между прошлым и текущим contact point.
        // Если герой стоит, вместо "клина вперёд" держим компактный footprint давления под маской.
        if (hasMotion) {
            this._tmpSegmentStart.copy(this._tmpPrev);
            this._tmpSegmentEnd.copy(this._tmpCurrent);
        } else {
            this._tmpSegmentStart.copy(this._tmpCurrent).addScaledVector(this._tmpSegmentDir, -holdHalfLen);
            this._tmpSegmentEnd.copy(this._tmpCurrent).addScaledVector(this._tmpSegmentDir, holdHalfLen);
        }

        const sourceTexture = (!this._targets || !this._hasFrame)
            ? this._emptyTexture
            : this._targets[this._activeIndex].texture;
        const target = this._targets![1 - this._activeIndex];

        this._updateMaterial.uniforms.uPrevTexture.value = sourceTexture;
        this._updateMaterial.uniforms.uSegmentStart.value.copy(this._tmpSegmentStart);
        this._updateMaterial.uniforms.uSegmentEnd.value.copy(this._tmpSegmentEnd);
        // Контакт существует и в покое: трава под текущей маской должна оставаться примятой,
        // но вне этой маски пиксели обязаны жить только по своему real-time age.
        this._updateMaterial.uniforms.uHasSegment.value = 1;
        this._updateMaterial.uniforms.uWindowSize.value = this._windowSize;
        this._updateMaterial.uniforms.uDelta.value = Math.max(0.0, Number(delta) || 0.0);
        this._updateMaterial.uniforms.uOpenTime.value = interactionConfig.open;
        this._updateMaterial.uniforms.uCloseTime.value = interactionConfig.close;
        this._updateMaterial.uniforms.uRadius.value = interactionConfig.radius;
        this._updateMaterial.uniforms.uSoftness.value = interactionConfig.softness;
        this._updateMaterial.uniforms.uScatter.value = interactionConfig.scatter;
        this._updateMaterial.uniforms.uCenterBack.value = interactionConfig.center_back;
        this._updateMaterial.uniforms.uReactHeight.value = interactionConfig.react_height;
        this._updateMaterial.uniforms.uHeightAboveSurface.value = Math.max(0, Number(interactionState.heightAboveSurface) || 0);
        this._updateMaterial.uniforms.uTime.value = Math.max(0.0, Number(elapsed) || 0.0);

        const prevTarget = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.render(this._scene, this._camera);
        renderer.setRenderTarget(prevTarget);

        this._activeIndex = 1 - this._activeIndex;
        this._hasFrame = true;
        // Следующий кадр начинается из wrapped field-coord текущего контакта.
        this._prevHeroLocal.copy(this._tmpCurrentWrapped);

        this._syncPreview(worldField, interactionState.position, interactionConfig, this._windowSize);
    }

    private _syncPreview(worldField: WorldField, heroPos: Vector3, interactionConfig: GrassTrailConfig, windowSize: number) {
        const showPreview = interactionConfig.preview.enabled === true;
        if (!showPreview) {
            this._previewMesh.visible = false;
            return;
        }

        this._previewMaterial.uniforms.uTexture.value = this.texture;
        this._previewMaterial.uniforms.uTexelSize.value.set(
            1 / Math.max(1, this._resolution),
            1 / Math.max(1, this._resolution),
        );
        this._previewMaterial.uniforms.uOpacity.value = interactionConfig.preview.opacity;
        this._previewMaterial.uniforms.uOpenTime.value = interactionConfig.open;
        this._previewMaterial.uniforms.uCloseTime.value = interactionConfig.close;
        this._previewMaterial.uniforms.uMode.value = PREVIEW_MODE_INDEX[interactionConfig.preview.mode] ?? 0;

        worldField.getFieldShiftWorld(1, this._tmpPreviewShift);
        this._previewMesh.visible = true;
        this._previewMesh.scale.set(windowSize, windowSize, 1);
        this._previewMesh.position.set(
            this._tmpPreviewShift.x,
            heroPos.y + interactionConfig.preview.height - this._host.position.y,
            this._tmpPreviewShift.z,
        );
    }

    private _normalizeResolution(value: unknown) {
        const n = Math.round(Number(value) || 256);
        return Math.max(32, Math.min(1024, n));
    }

    private _rebuildTargets(resolution: number) {
        this._targets?.[0].dispose();
        this._targets?.[1].dispose();

        const createTarget = () => {
            const target = new WebGLRenderTarget(resolution, resolution, {
                format: RGBAFormat,
                type: HalfFloatType,
                depthBuffer: false,
                stencilBuffer: false,
            });
            target.texture.wrapS = ClampToEdgeWrapping;
            target.texture.wrapT = ClampToEdgeWrapping;
            target.texture.minFilter = LinearFilter;
            target.texture.magFilter = LinearFilter;
            target.texture.generateMipmaps = false;
            return target;
        };

        this._targets = [createTarget(), createTarget()];
        this._resolution = resolution;
        this._activeIndex = 0;
        this._hasFrame = false;
        this._prevHeroLocal = null;
        this._lastContactDir.set(0, 1);
    }

    private _toFieldLocal(worldField: WorldField, posWorld: Vector3, target: Vector2) {
        worldField.worldToFieldPosition(posWorld, target);
        this._wrapVectorToWindow(target, this._windowSize, target);
        return target;
    }

    private _wrapVectorToWindow(value: Vector2, windowSize: number, target: Vector2) {
        target.set(
            this._wrapToWindow(value.x, windowSize),
            this._wrapToWindow(value.y, windowSize),
        );
        return target;
    }

    private _wrapToWindow(value: number, windowSize: number) {
        const size = Math.max(0.0001, windowSize);
        const half = size * 0.5;
        return ((((value + half) % size) + size) % size) - half;
    }

    private _unwrapSegment(from: Vector2, to: Vector2, windowSize: number) {
        const half = windowSize * 0.5;
        let dx = to.x - from.x;
        let dy = to.y - from.y;

        if (dx > half) dx -= windowSize;
        if (dx < -half) dx += windowSize;
        if (dy > half) dy -= windowSize;
        if (dy < -half) dy += windowSize;

        to.set(from.x + dx, from.y + dy);
    }
}
