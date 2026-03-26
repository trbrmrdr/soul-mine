import {
    ClampToEdgeWrapping,
    DataTexture,
    DoubleSide,
    Group,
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

const FULLSCREEN_VERTEX_SHADER = `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const UPDATE_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D uPrevTexture;
uniform vec2 uSegmentStart;
uniform vec2 uSegmentEnd;
uniform vec2 uFlowDelta;
uniform float uHasSegment;
uniform float uWindowSize;
uniform float uDelta;
uniform float uTrailFadeSpeed;
uniform float uOpenSpeed;
uniform float uCloseSpeed;
uniform float uRadius;
uniform float uSoftness;
uniform float uScatter;
uniform float uTime;

float hash12(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 encodeDir(vec2 dir) {
    return dir * 0.5 + 0.5;
}

vec2 decodeDir(vec2 enc) {
    return enc * 2.0 - 1.0;
}

vec4 samplePrev(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4(0.5, 0.5, 0.0, 0.0);
    }
    return texture2D(uPrevTexture, uv);
}

vec3 sampleStroke(vec2 pos, vec2 from, vec2 to) {
    vec2 seg = to - from;
    float segLen2Raw = dot(seg, seg);
    vec2 nearest = from;
    vec2 delta = pos - nearest;
    float dist = length(delta);
    vec2 side = dist > 0.0001 ? delta / dist : vec2(0.0, 1.0);

    if (segLen2Raw > 0.000001) {
        float segLen2 = max(segLen2Raw, 0.0001);
        float t = clamp(dot(pos - from, seg) / segLen2, 0.0, 1.0);
        nearest = from + seg * t;
        delta = pos - nearest;
        dist = length(delta);

        side = dist > 0.0001
            ? delta / dist
            : normalize(vec2(-seg.y, seg.x));
    }

    float jitter = (hash12(pos * 0.21 + vec2(uTime * 0.13, -uTime * 0.17)) - 0.5) * 2.0;
    float radius = max(0.001, uRadius + jitter * uRadius * uScatter);
    float mask = 1.0 - smoothstep(radius, radius + max(0.001, uSoftness), dist);

    return vec3(side * 0.5 + 0.5, mask);
}

void main() {
    // Trail-карта живёт в собственном interaction-окне и не циклическая.
    // Сначала переносим предыдущий кадр на дельту прокрутки мира,
    // а затем добавляем новый штамп героя.
    vec2 flowUv = abs(uWindowSize) > 0.0001
        ? uFlowDelta / uWindowSize
        : vec2(0.0);
    vec4 prev = samplePrev(vUv - flowUv);
    vec2 prevDir = decodeDir(prev.xy);
    float prevBend = prev.z;
    float prevTrail = prev.w;

    // A-канал отвечает за "змейку" пути, а B-канал хранит уже саму силу изгиба травы.
    float trailFade = exp(-max(0.0, uTrailFadeSpeed) * max(0.0, uDelta));
    float bendFade = exp(-max(0.0, uCloseSpeed) * max(0.0, uDelta));

    prevTrail *= trailFade;
    prevBend *= bendFade;

    vec2 pos = (vUv - 0.5) * uWindowSize;
    vec3 bestStroke = vec3(0.5, 0.5, 0.0);

    if (uHasSegment > 0.5) {
        bestStroke = sampleStroke(pos, uSegmentStart, uSegmentEnd);
    }

    float stamp = bestStroke.z;
    vec2 stampDir = decodeDir(bestStroke.xy);
    float stampDirLen = length(stampDir);
    if (stampDirLen > 0.01) {
        stampDir /= stampDirLen;
    } else {
        stampDir = vec2(0.0, 0.0);
    }

    // Скорость набора изгиба отделена от длины хвоста, чтобы путь можно было держать
    // длинным, но сам отклик травы делать быстрым или наоборот.
    float openBlend = 1.0 - exp(-max(0.0, uOpenSpeed) * stamp * max(0.0, uDelta));
    float nextBend = clamp(mix(prevBend, 1.0, openBlend), 0.0, 1.0);
    nextBend = max(prevBend, nextBend);
    float nextTrail = max(prevTrail, stamp);

    vec2 nextDir = prevDir;
    if (stamp > 0.001) {
        if (length(nextDir) <= 0.01) {
            nextDir = stampDir;
        } else if (length(stampDir) > 0.01) {
            float dirBlend = clamp(stamp * (0.25 + max(0.0, uOpenSpeed) * max(0.0, uDelta)), 0.0, 1.0);
            nextDir = normalize(mix(nextDir, stampDir, dirBlend));
        }
    }

    if (length(nextDir) <= 0.01) {
        nextDir = vec2(0.0, 0.0);
    }

    gl_FragColor = vec4(encodeDir(nextDir), nextBend, nextTrail);
}
`;

const PREVIEW_FRAGMENT_SHADER = `
precision mediump float;

varying vec2 vUv;

uniform sampler2D uTexture;
uniform float uOpacity;

void main() {
    vec4 data = texture2D(uTexture, vUv);
    vec2 dir = data.xy * 2.0 - 1.0;
    float bend = clamp(data.z, 0.0, 1.0);
    float trail = clamp(data.w, 0.0, 1.0);

    vec3 base = vec3(0.015, 0.02, 0.03);
    vec3 trailColor = mix(base, vec3(0.08, 0.72, 1.0), trail);
    vec3 bendColor = mix(trailColor, vec3(1.0, 0.52, 0.12), bend);
    vec3 dirTint = 0.5 + 0.5 * vec3(dir.x, 0.0, dir.y);

    vec3 color = mix(trailColor, bendColor, bend);
    color += dirTint * bend * 0.2;

    float alpha = max(trail * 0.8, bend);
    if (alpha <= 0.001) {
        discard;
    }

    gl_FragColor = vec4(color, alpha * uOpacity);
}
`;

const makeEmptyTexture = () => {
    // Нулевая карта кодирует отсутствие следа:
    // направление по центру (0.5, 0.5), сила и путь = 0.
    const texture = new DataTexture(new Uint8Array([128, 128, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
    texture.needsUpdate = true;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    return texture;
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
            uFlowDelta: { value: new Vector2() },
            uHasSegment: { value: 0 },
            uWindowSize: { value: 1 },
            uDelta: { value: 0 },
            uTrailFadeSpeed: { value: 0.4 },
            uOpenSpeed: { value: 7.0 },
            uCloseSpeed: { value: 1.3 },
            uRadius: { value: 0.65 },
            uSoftness: { value: 0.22 },
            uScatter: { value: 0.12 },
            uTime: { value: 0 },
        },
        vertexShader: FULLSCREEN_VERTEX_SHADER,
        fragmentShader: UPDATE_FRAGMENT_SHADER,
        depthTest: false,
        depthWrite: false,
    });
    private readonly _quad = new Mesh(new PlaneGeometry(2, 2, 1, 1), this._updateMaterial);
    private readonly _previewMaterial = new ShaderMaterial({
        uniforms: {
            uTexture: { value: this._emptyTexture as Texture },
            uOpacity: { value: 0.9 },
        },
        vertexShader: `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
        fragmentShader: PREVIEW_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: DoubleSide,
    });
    private readonly _previewMesh = new Mesh(new PlaneGeometry(1, 1, 1, 1), this._previewMaterial);
    private readonly _tmpCurrent = new Vector2();
    private readonly _tmpPrev = new Vector2();
    private readonly _tmpFlow = new Vector2();
    private readonly _tmpFlowPrev = new Vector2();
    private readonly _tmpFlowDelta = new Vector2();

    private _targets: [WebGLRenderTarget, WebGLRenderTarget] | null = null;
    private _activeIndex = 0;
    private _hasFrame = false;
    private _resolution = 0;
    private _windowSize = 1;
    private _prevHeroLocal: Vector2 | null = null;
    private _prevFlowLocal: Vector2 | null = null;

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
        this._prevFlowLocal = null;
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
        heroPos: Vector3 | null,
        flowOffsetWorld: Vector2,
        windowSize: number,
        interactionConfig: any,
    ) {
        const safeWindow = Math.max(1, Number(windowSize) || 1);
        const safeResolution = this._normalizeResolution(interactionConfig?.resolution);

        if (!interactionConfig?.enabled || !heroPos) {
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
            this._prevFlowLocal = null;
        }

        this._toVisibleLocal(heroPos, this._tmpCurrent);
        this._wrapVectorToWindow(flowOffsetWorld, this._windowSize, this._tmpFlow);

        if (!this._prevHeroLocal) {
            this._prevHeroLocal = this._tmpCurrent.clone();
        }
        if (!this._prevFlowLocal) {
            this._prevFlowLocal = this._tmpFlow.clone();
        }

        this._tmpPrev.copy(this._prevHeroLocal);
        this._tmpFlowPrev.copy(this._prevFlowLocal);
        this._tmpFlowDelta.copy(this._tmpFlow);
        this._unwrapSegment(this._tmpFlowPrev, this._tmpFlowDelta, this._windowSize);
        this._tmpFlowDelta.sub(this._tmpFlowPrev);

        const sourceTexture = (!this._targets || !this._hasFrame)
            ? this._emptyTexture
            : this._targets[this._activeIndex].texture;
        const target = this._targets![1 - this._activeIndex];

        this._updateMaterial.uniforms.uPrevTexture.value = sourceTexture;
        this._updateMaterial.uniforms.uSegmentStart.value.copy(this._tmpPrev);
        this._updateMaterial.uniforms.uSegmentEnd.value.copy(this._tmpCurrent);
        this._updateMaterial.uniforms.uFlowDelta.value.copy(this._tmpFlowDelta);
        // В WORLD_SCROLL герой может стоять в одной и той же видимой точке,
        // а новый след рождается из движения самого мира.
        // Поэтому при ненулевом flowDelta всё равно ставим штамп под героем.
        const hasHeroSegment = this._tmpPrev.distanceToSquared(this._tmpCurrent) > 0.0000001;
        const hasFlowShift = this._tmpFlowDelta.lengthSq() > 0.0000001;
        this._updateMaterial.uniforms.uHasSegment.value = (hasHeroSegment || hasFlowShift) ? 1 : 0;
        this._updateMaterial.uniforms.uWindowSize.value = this._windowSize;
        this._updateMaterial.uniforms.uDelta.value = Math.max(0.0, Number(delta) || 0.0);
        this._updateMaterial.uniforms.uTrailFadeSpeed.value = this._resolveTrailFadeSpeed(interactionConfig);
        this._updateMaterial.uniforms.uOpenSpeed.value = Math.max(0.0, Number(interactionConfig?.openSpeed) || 0.0);
        this._updateMaterial.uniforms.uCloseSpeed.value = Math.max(0.0, Number(interactionConfig?.closeSpeed) || 0.0);
        this._updateMaterial.uniforms.uRadius.value = Math.max(0.001, Number(interactionConfig?.radius) || 0.001);
        this._updateMaterial.uniforms.uSoftness.value = Math.max(0.001, Number(interactionConfig?.softness) || 0.001);
        this._updateMaterial.uniforms.uScatter.value = Math.max(0.0, Number(interactionConfig?.scatter) || 0.0);
        this._updateMaterial.uniforms.uTime.value = Math.max(0.0, Number(elapsed) || 0.0);

        const prevTarget = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.render(this._scene, this._camera);
        renderer.setRenderTarget(prevTarget);

        this._activeIndex = 1 - this._activeIndex;
        this._hasFrame = true;
        // Сохраняем предыдущую точку уже в локально-циклическом пространстве окна травы,
        // чтобы путь продолжал рисоваться корректно даже при WORLD_SCROLL и wrap поля.
        this._prevHeroLocal.copy(this._tmpCurrent);
        this._prevFlowLocal.copy(this._tmpFlow);

        this._syncPreview(heroPos, interactionConfig, this._windowSize);
    }

    private _syncPreview(heroPos: Vector3, interactionConfig: any, windowSize: number) {
        const showPreview = interactionConfig?.preview === true;
        if (!showPreview) {
            this._previewMesh.visible = false;
            return;
        }

        const previewHeight = Number(interactionConfig?.previewHeight);
        const previewOpacity = Number(interactionConfig?.previewOpacity);

        this._previewMaterial.uniforms.uTexture.value = this.texture;
        this._previewMaterial.uniforms.uOpacity.value = Number.isFinite(previewOpacity)
            ? Math.max(0.05, Math.min(1.0, previewOpacity))
            : 0.92;

        this._previewMesh.visible = true;
        this._previewMesh.scale.set(windowSize, windowSize, 1);
        this._previewMesh.position.set(
            0,
            heroPos.y + (Number.isFinite(previewHeight) ? previewHeight : 1.25) - this._host.position.y,
            0,
        );
    }

    private _resolveTrailFadeSpeed(interactionConfig: any) {
        const length = Number(interactionConfig?.trailLength);
        const eraseSpeed = Number(interactionConfig?.eraseSpeed);
        const safeLength = Number.isFinite(length)
            ? Math.max(0.05, Math.min(60, length))
            : 3.5;
        const safeErase = Number.isFinite(eraseSpeed)
            ? Math.max(0.01, Math.min(20, eraseSpeed))
            : 1.0;
        return safeErase / safeLength;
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
                type: UnsignedByteType,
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
        this._prevFlowLocal = null;
    }

    private _toVisibleLocal(posWorld: Vector3, target: Vector2) {
        target.set(
            posWorld.x - this._host.position.x,
            posWorld.z - this._host.position.z,
        );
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
