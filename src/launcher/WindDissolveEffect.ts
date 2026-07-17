import {
    CanvasTexture,
    Color,
    LinearFilter,
    Mesh,
    OrthographicCamera,
    PlaneGeometry,
    Scene,
    ShaderMaterial,
    SRGBColorSpace,
    Vector2,
    WebGLRenderer,
} from "three";
import {
    normalizeWindDissolveConfig,
    resolveWindDissolveTimeline,
    windDissolveDirectionVector,
    windDissolveProgressAt,
    type WindDissolveConfig,
    type WindDissolveMode,
} from "./WindDissolveMath";

export type WindDissolveCompletionStatus = "completed" | "cancelled" | "failed";

export type WindDissolveCompletion = {
    status: WindDissolveCompletionStatus;
    reason?: string;
};

export type WindDissolvePlayOptions = {
    oldSnapshot: HTMLCanvasElement;
    newSnapshot?: HTMLCanvasElement | null;
    mode?: WindDissolveMode;
    config?: Partial<WindDissolveConfig> | null;
    holdFinalFrame?: boolean;
    onProgress?: (progress: number) => void;
    onComplete?: (completion: WindDissolveCompletion) => void;
    onFallback?: (reason: string) => void;
};

export type WindDissolvePlayResult = {
    handled: boolean;
    durationMs: number;
    reason?: string;
    finished: Promise<WindDissolveCompletion>;
};

export type WindDissolveEffectOptions = {
    parent?: HTMLElement | null;
    className?: string;
    zIndex?: number;
    maxDpr?: number;
    requestFrame?: (callback: FrameRequestCallback) => number;
    cancelFrame?: (frameId: number) => void;
};

type PreparedPlayOptions = Omit<WindDissolvePlayOptions, "mode" | "config"> & {
    mode: WindDissolveMode;
    config: WindDissolveConfig;
};

type ActivePlayback = {
    token: number;
    options: PreparedPlayOptions;
    resolve: (completion: WindDissolveCompletion) => void;
    startedAt: number | null;
};

const VERTEX_SHADER = `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform sampler2D uOldTexture;
uniform sampler2D uNewTexture;
uniform vec2 uOldResolution;
uniform vec2 uNewResolution;
uniform vec2 uOutputResolution;
uniform vec2 uDirection;
uniform vec3 uEdgeColor;
uniform float uMode;
uniform float uProgress;
uniform float uOldDissolve;
uniform float uNewReveal;
uniform float uSpeed;
uniform float uNoiseScale;
uniform float uTurbulence;
uniform float uSmear;
uniform float uEdgeSoftness;

varying vec2 vUv;

float hash21(vec2 point) {
    vec3 p3 = fract(vec3(point.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 point) {
    vec2 cell = floor(point);
    vec2 local = fract(point);
    vec2 blend = local * local * (3.0 - 2.0 * local);
    float a = hash21(cell);
    float b = hash21(cell + vec2(1.0, 0.0));
    float c = hash21(cell + vec2(0.0, 1.0));
    float d = hash21(cell + vec2(1.0, 1.0));
    return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
}

float flowNoise(vec2 point) {
    float value = 0.0;
    float amplitude = 0.55;
    mat2 octave = mat2(1.72, 1.21, -1.21, 1.72);
    for (int index = 0; index < 4; index++) {
        value += amplitude * valueNoise(point);
        point = octave * point + vec2(7.17, 3.41);
        amplitude *= 0.5;
    }
    return value / 1.03125;
}

vec2 coverUv(vec2 uv, vec2 textureResolution) {
    float textureAspect = textureResolution.x / max(textureResolution.y, 1.0);
    float outputAspect = uOutputResolution.x / max(uOutputResolution.y, 1.0);
    vec2 scale = vec2(1.0);
    if (textureAspect > outputAspect) {
        scale.x = outputAspect / textureAspect;
    } else {
        scale.y = textureAspect / outputAspect;
    }
    return clamp((uv - 0.5) * scale + 0.5, 0.0, 1.0);
}

void main() {
    vec2 direction = normalize(uDirection);
    vec2 perpendicular = vec2(-direction.y, direction.x);
    vec2 centered = vUv - 0.5;
    float flowTime = uProgress * uSpeed;
    vec2 noiseUv = centered * uNoiseScale
        + direction * flowTime * 0.27
        + perpendicular * sin(flowTime * 0.71) * 0.13;
    float primaryNoise = flowNoise(noiseUv);
    float detailNoise = flowNoise(noiseUv * 2.17 + vec2(4.3, 9.1));
    float directionalField = clamp(dot(centered, direction) * 0.78 + 0.5, 0.0, 1.0);
    float turbulentField = clamp(primaryNoise * 0.78 + detailNoise * 0.22, 0.0, 1.0);
    float field = clamp(mix(directionalField, turbulentField, uTurbulence), 0.0, 1.0);

    float softness = max(0.001, uEdgeSoftness);
    float oldThreshold = mix(-softness * 2.0, 1.0 + softness * 2.0, uOldDissolve);
    float newThreshold = mix(-softness * 2.0, 1.0 + softness * 2.0, uNewReveal);
    float oldMask = smoothstep(oldThreshold - softness, oldThreshold + softness, field);
    float newMask = 1.0 - smoothstep(newThreshold - softness, newThreshold + softness, field);

    float oldWarp = uSmear * uOldDissolve * (0.34 + primaryNoise * 0.66);
    float newWarp = uSmear * (1.0 - uNewReveal) * (0.34 + detailNoise * 0.66);
    vec2 transverseWarp = perpendicular * (detailNoise - 0.5) * uSmear * uTurbulence * 0.34;
    vec2 oldUv = coverUv(vUv - direction * oldWarp + transverseWarp, uOldResolution);
    vec2 newUv = coverUv(vUv + direction * newWarp - transverseWarp, uNewResolution);
    vec4 oldColor = texture2D(uOldTexture, oldUv);
    vec4 newColor = texture2D(uNewTexture, newUv);

    vec4 result;
    if (uMode < 0.5) {
        result = oldColor * oldMask;
    } else if (uMode < 1.5) {
        result = mix(oldColor, newColor, newMask);
    } else {
        result = newColor * newMask;
    }

    float oldEdge = 1.0 - smoothstep(softness, softness * 2.8, abs(field - oldThreshold));
    float newEdge = 1.0 - smoothstep(softness, softness * 2.8, abs(field - newThreshold));
    float edgeActivity = 4.0 * uProgress * (1.0 - uProgress);
    float edge = uMode < 0.5 ? oldEdge : max(oldEdge, newEdge);
    result.rgb = mix(result.rgb, uEdgeColor, clamp(edge * edgeActivity * 0.82, 0.0, 1.0));
    gl_FragColor = result;
    #include <colorspace_fragment>
}
`;

function isSnapshotCanvas(value: unknown): value is HTMLCanvasElement {
    if (!value || typeof value !== "object") return false;
    const canvas = value as HTMLCanvasElement;
    return Number.isFinite(canvas.width) && canvas.width > 0
        && Number.isFinite(canvas.height) && canvas.height > 0
        && typeof canvas.getContext === "function";
}

function resolvedCompletion(
    status: WindDissolveCompletionStatus,
    reason?: string,
): Promise<WindDissolveCompletion> {
    return Promise.resolve(reason ? { status, reason } : { status });
}

export class WindDissolveEffect {
    private readonly _options: WindDissolveEffectOptions;
    private _renderer: WebGLRenderer | null = null;
    private _scene: Scene | null = null;
    private _camera: OrthographicCamera | null = null;
    private _geometry: PlaneGeometry | null = null;
    private _material: ShaderMaterial | null = null;
    private _oldTexture: CanvasTexture | null = null;
    private _newTexture: CanvasTexture | null = null;
    private _active: ActivePlayback | null = null;
    private _lastOptions: PreparedPlayOptions | null = null;
    private _frameId: number | null = null;
    private _token = 0;
    private _holdingFinalFrame = false;
    private _disposed = false;
    private _unavailableReason: string | null = null;

    constructor(options: WindDissolveEffectOptions = {}) {
        this._options = options;
    }

    play(options: WindDissolvePlayOptions): WindDissolvePlayResult {
        const mode = options.mode ?? (options.newSnapshot ? "old-to-new" : "out");
        const config = normalizeWindDissolveConfig(options.config);
        const prepared: PreparedPlayOptions = { ...options, mode, config };

        if (this._disposed) return this._fallback(prepared, "effect-disposed");
        if (!isSnapshotCanvas(prepared.oldSnapshot)) {
            return this._fallback(prepared, "old-snapshot-unavailable");
        }
        if (mode !== "out" && !isSnapshotCanvas(prepared.newSnapshot)) {
            return this._fallback(prepared, "new-snapshot-unavailable");
        }
        if (!this._ensureRuntime()) {
            return this._fallback(prepared, this._unavailableReason ?? "webgl-unavailable");
        }

        this.cancel("restarted");
        this._lastOptions = prepared;
        try {
            this._prepareTextures(prepared);
            this._resize(prepared.oldSnapshot);
            this._applyConfig(prepared);
        } catch (error) {
            const reason = `snapshot-upload-failed: ${this._errorMessage(error)}`;
            this._hideAndReleaseFrame();
            return this._fallback(prepared, reason);
        }

        const token = ++this._token;
        let resolveCompletion = (_completion: WindDissolveCompletion) => undefined;
        const finished = new Promise<WindDissolveCompletion>((resolve) => {
            resolveCompletion = resolve;
        });
        this._active = {
            token,
            options: prepared,
            resolve: resolveCompletion,
            startedAt: null,
        };
        this._holdingFinalFrame = false;
        this._show();
        this._renderProgress(0, prepared);
        this._notifyProgress(prepared, 0);

        try {
            this._frameId = this._requestFrame((timestamp) => this._tick(token, timestamp));
        } catch (error) {
            const reason = `animation-frame-unavailable: ${this._errorMessage(error)}`;
            this._finish("failed", reason);
            this._notifyFallback(prepared.onFallback, reason);
            return {
                handled: false,
                durationMs: 0,
                reason,
                finished,
            };
        }

        return {
            handled: true,
            durationMs: config.lifetimeMs,
            finished,
        };
    }

    restart(configPatch: Partial<WindDissolveConfig> = {}): WindDissolvePlayResult {
        if (!this._lastOptions) {
            return {
                handled: false,
                durationMs: 0,
                reason: "no-snapshot-to-restart",
                finished: resolvedCompletion("failed", "no-snapshot-to-restart"),
            };
        }
        return this.play({
            ...this._lastOptions,
            config: {
                ...this._lastOptions.config,
                ...configPatch,
            },
        });
    }

    cancel(reason = "cancelled") {
        const hadPlayback = Boolean(this._active || this._holdingFinalFrame);
        this._token += 1;
        this._cancelScheduledFrame();
        if (this._active) {
            const active = this._active;
            this._active = null;
            const completion: WindDissolveCompletion = { status: "cancelled", reason };
            active.resolve(completion);
            this._notifyComplete(active.options, completion);
        }
        this._hideAndReleaseFrame();
        return hadPlayback;
    }

    dispose() {
        if (this._disposed) return;
        this.cancel("disposed");
        const canvas = this._renderer?.domElement;
        canvas?.removeEventListener("webglcontextlost", this._handleContextLost);
        this._geometry?.dispose();
        this._material?.dispose();
        if (this._renderer) {
            this._renderer.dispose();
            this._renderer.forceContextLoss();
            this._renderer.domElement.remove();
        }
        this._renderer = null;
        this._scene = null;
        this._camera = null;
        this._geometry = null;
        this._material = null;
        this._lastOptions = null;
        this._disposed = true;
    }

    private _tick(token: number, timestamp: number) {
        const active = this._active;
        if (!active || active.token !== token || token !== this._token) return;
        if (active.startedAt === null) active.startedAt = timestamp;
        const progress = windDissolveProgressAt(
            timestamp - active.startedAt,
            active.options.config.lifetimeMs,
        );
        this._renderProgress(progress, active.options);
        this._notifyProgress(active.options, progress);
        if (progress >= 1) {
            this._frameId = null;
            this._finish("completed");
            return;
        }
        try {
            this._frameId = this._requestFrame((nextTimestamp) => this._tick(token, nextTimestamp));
        } catch (error) {
            const reason = `animation-frame-unavailable: ${this._errorMessage(error)}`;
            const fallback = active.options.onFallback;
            this._finish("failed", reason);
            this._notifyFallback(fallback, reason);
        }
    }

    private _finish(status: WindDissolveCompletionStatus, reason?: string) {
        const active = this._active;
        if (!active) return;
        this._active = null;
        this._cancelScheduledFrame();
        const completion: WindDissolveCompletion = reason ? { status, reason } : { status };
        const shouldHold = status === "completed" && active.options.holdFinalFrame === true;
        this._holdingFinalFrame = shouldHold;
        if (!shouldHold) this._hideAndReleaseFrame();
        active.resolve(completion);
        this._notifyComplete(active.options, completion);
    }

    private _ensureRuntime() {
        if (this._renderer && this._scene && this._camera && this._material) return true;
        if (this._unavailableReason || typeof document === "undefined" || typeof window === "undefined") {
            this._unavailableReason ??= "dom-unavailable";
            return false;
        }
        let renderer: WebGLRenderer | null = null;
        let geometry: PlaneGeometry | null = null;
        let material: ShaderMaterial | null = null;
        try {
            renderer = new WebGLRenderer({
                alpha: true,
                antialias: false,
                depth: false,
                stencil: false,
                premultipliedAlpha: true,
                powerPreference: "high-performance",
            });
            renderer.setClearColor(0x000000, 0);
            renderer.outputColorSpace = SRGBColorSpace;
            geometry = new PlaneGeometry(2, 2);
            material = new ShaderMaterial({
                vertexShader: VERTEX_SHADER,
                fragmentShader: FRAGMENT_SHADER,
                transparent: true,
                depthTest: false,
                depthWrite: false,
                toneMapped: false,
                uniforms: {
                    uOldTexture: { value: null },
                    uNewTexture: { value: null },
                    uOldResolution: { value: new Vector2(1, 1) },
                    uNewResolution: { value: new Vector2(1, 1) },
                    uOutputResolution: { value: new Vector2(1, 1) },
                    uDirection: { value: new Vector2(1, 0) },
                    uEdgeColor: { value: new Color("#dff9ff") },
                    uMode: { value: 0 },
                    uProgress: { value: 0 },
                    uOldDissolve: { value: 0 },
                    uNewReveal: { value: 0 },
                    uSpeed: { value: 1 },
                    uNoiseScale: { value: 3.2 },
                    uTurbulence: { value: 0.72 },
                    uSmear: { value: 0.18 },
                    uEdgeSoftness: { value: 0.12 },
                },
            });
            const scene = new Scene();
            scene.add(new Mesh(geometry, material));
            const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
            const canvas = renderer.domElement;
            canvas.className = this._options.className ?? "project-switch-wind-dissolve";
            canvas.setAttribute("aria-hidden", "true");
            canvas.style.position = "fixed";
            canvas.style.inset = "0";
            canvas.style.pointerEvents = "none";
            canvas.style.display = "none";
            canvas.style.zIndex = String(this._options.zIndex ?? 19);
            canvas.style.contain = "strict";
            canvas.addEventListener("webglcontextlost", this._handleContextLost);
            const parent = this._options.parent ?? document.body;
            if (!parent) throw new Error("overlay-parent-unavailable");
            parent.appendChild(canvas);
            this._renderer = renderer;
            this._geometry = geometry;
            this._material = material;
            this._scene = scene;
            this._camera = camera;
            return true;
        } catch (error) {
            const canvas = renderer?.domElement;
            canvas?.removeEventListener("webglcontextlost", this._handleContextLost);
            canvas?.remove();
            geometry?.dispose();
            material?.dispose();
            renderer?.dispose();
            this._unavailableReason = `webgl-initialization-failed: ${this._errorMessage(error)}`;
            return false;
        }
    }

    private _prepareTextures(options: PreparedPlayOptions) {
        this._releaseTextures();
        const oldTexture = this._createTexture(options.oldSnapshot);
        const newTexture = options.mode !== "out" && options.newSnapshot
            ? this._createTexture(options.newSnapshot)
            : null;
        this._oldTexture = oldTexture;
        this._newTexture = newTexture;
        const uniforms = this._material!.uniforms;
        uniforms.uOldTexture.value = oldTexture;
        uniforms.uNewTexture.value = newTexture ?? oldTexture;
        uniforms.uOldResolution.value.set(options.oldSnapshot.width, options.oldSnapshot.height);
        const newSnapshot = options.newSnapshot ?? options.oldSnapshot;
        uniforms.uNewResolution.value.set(newSnapshot.width, newSnapshot.height);
    }

    private _createTexture(canvas: HTMLCanvasElement) {
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        return texture;
    }

    private _resize(source: HTMLCanvasElement) {
        const renderer = this._renderer!;
        const rect = source.getBoundingClientRect?.();
        const cssWidth = Math.max(1, Math.round(rect?.width || window.innerWidth || source.width));
        const cssHeight = Math.max(1, Math.round(rect?.height || window.innerHeight || source.height));
        const maxDpr = Math.max(0.5, Math.min(3, Number(this._options.maxDpr) || 1.25));
        const bufferWidth = Math.max(1, Math.min(source.width, Math.round(cssWidth * maxDpr)));
        const bufferHeight = Math.max(1, Math.min(source.height, Math.round(cssHeight * maxDpr)));
        renderer.setPixelRatio(1);
        renderer.setSize(bufferWidth, bufferHeight, false);
        renderer.domElement.style.width = `${cssWidth}px`;
        renderer.domElement.style.height = `${cssHeight}px`;
        this._material!.uniforms.uOutputResolution.value.set(bufferWidth, bufferHeight);
    }

    private _applyConfig(options: PreparedPlayOptions) {
        const config = options.config;
        const [directionX, directionY] = windDissolveDirectionVector(config.directionDeg);
        const uniforms = this._material!.uniforms;
        uniforms.uMode.value = options.mode === "old-to-new" ? 1 : options.mode === "in" ? 2 : 0;
        uniforms.uSpeed.value = config.speed;
        uniforms.uNoiseScale.value = config.noiseScale;
        uniforms.uTurbulence.value = config.turbulence;
        uniforms.uSmear.value = config.smear;
        uniforms.uEdgeSoftness.value = config.edgeSoftness;
        uniforms.uDirection.value.set(directionX, directionY);
        uniforms.uEdgeColor.value.set(config.color);
    }

    private _renderProgress(progress: number, options: PreparedPlayOptions) {
        const timeline = resolveWindDissolveTimeline(progress, options.mode);
        const uniforms = this._material!.uniforms;
        uniforms.uProgress.value = timeline.progress;
        uniforms.uOldDissolve.value = timeline.oldDissolve;
        uniforms.uNewReveal.value = timeline.newReveal;
        this._renderer!.render(this._scene!, this._camera!);
    }

    private _show() {
        const canvas = this._renderer!.domElement;
        canvas.style.display = "block";
        canvas.dataset.effect = "wind-dissolve";
    }

    private _hideAndReleaseFrame() {
        this._holdingFinalFrame = false;
        if (this._renderer) {
            const canvas = this._renderer.domElement;
            canvas.style.display = "none";
            delete canvas.dataset.effect;
            try {
                this._renderer.clear(true, true, true);
            } catch {
                // Потерянный context уже сообщил fallback; cleanup всё равно продолжается.
            }
        }
        this._releaseTextures();
    }

    private _releaseTextures() {
        this._oldTexture?.dispose();
        this._newTexture?.dispose();
        this._oldTexture = null;
        this._newTexture = null;
        if (this._material) {
            this._material.uniforms.uOldTexture.value = null;
            this._material.uniforms.uNewTexture.value = null;
        }
    }

    private _fallback(options: PreparedPlayOptions, reason: string): WindDissolvePlayResult {
        this._notifyFallback(options.onFallback, reason);
        const completion: WindDissolveCompletion = { status: "failed", reason };
        this._notifyComplete(options, completion);
        return {
            handled: false,
            durationMs: 0,
            reason,
            finished: Promise.resolve(completion),
        };
    }

    private _cancelScheduledFrame() {
        if (this._frameId === null) return;
        try {
            this._cancelFrame(this._frameId);
        } catch (error) {
            console.warn("[WindDissolve] Не удалось отменить animation frame.", error);
        } finally {
            this._frameId = null;
        }
    }

    private _requestFrame(callback: FrameRequestCallback) {
        if (this._options.requestFrame) return this._options.requestFrame(callback);
        return window.requestAnimationFrame(callback);
    }

    private _cancelFrame(frameId: number) {
        if (this._options.cancelFrame) {
            this._options.cancelFrame(frameId);
            return;
        }
        window.cancelAnimationFrame(frameId);
    }

    private readonly _handleContextLost = (event: Event) => {
        event.preventDefault();
        const reason = "webgl-context-lost";
        this._unavailableReason = reason;
        const fallback = this._active?.options.onFallback;
        this._finish("failed", reason);
        this._notifyFallback(fallback, reason);
    };

    private _notifyProgress(options: PreparedPlayOptions, progress: number) {
        try {
            options.onProgress?.(progress);
        } catch (error) {
            console.warn("[WindDissolve] Ошибка progress-listener не остановила эффект.", error);
        }
    }

    private _notifyComplete(options: PreparedPlayOptions, completion: WindDissolveCompletion) {
        try {
            options.onComplete?.(completion);
        } catch (error) {
            console.warn("[WindDissolve] Ошибка completion-listener не остановила cleanup.", error);
        }
    }

    private _notifyFallback(listener: ((reason: string) => void) | undefined, reason: string) {
        try {
            listener?.(reason);
        } catch (error) {
            console.warn("[WindDissolve] Ошибка fallback-listener не остановила cleanup.", error);
        }
    }

    private _errorMessage(error: unknown) {
        return error instanceof Error ? error.message : String(error);
    }
}
