import {
    AdditiveBlending,
    BackSide,
    BufferGeometry,
    Camera,
    Color,
    Float32BufferAttribute,
    Group,
    Mesh,
    Points,
    ShaderMaterial,
    SphereGeometry,
    SRGBColorSpace,
    Texture,
    Vector3,
    type WebGLRenderer,
} from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader";

import {
    createFalseEarthSkyDefaults,
    normalizeFalseEarthSkyConfigInPlace,
    type FalseEarthSkyConfig,
} from "./FalseEarthSkyConfig";

/**
 * False Earth Sky — тестовый слой неба оригинала (Background.tsx + Stars.tsx):
 * купол с вращающейся equirect-картой звёзд и полусфера мерцающих звёзд-точек.
 * Купол и звёзды следуют за камерой (всегда «на бесконечности»), рисуются первыми
 * без записи глубины — ни scene.background, ни наш SkyBox не трогаются.
 */

const STARMAP_URL = "./assets/sky/false-earth/starmap_2020_4k.ktx2";
const BASIS_PATH = "./assets/basis/";

const DOME_VERT = `
varying vec3 vWorldDir;
void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = worldPos.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;
const DOME_FRAG = `
precision highp float;
uniform sampler2D uMap;
uniform float uIntensity;
uniform float uAngle;
uniform vec3 uAxis;
varying vec3 vWorldDir;
vec3 rotateAxis(vec3 v, vec3 axis, float a) {
    float c = cos(a);
    float s = sin(a);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}
void main() {
    vec3 dir = normalize(rotateAxis(normalize(vWorldDir), normalize(uAxis), uAngle));
    // equirectUV оригинала: u = atan(z, x)/2π + 0.5, v = asin(y)/π + 0.5.
    float u = atan(dir.z, dir.x) * 0.15915494309 + 0.5;
    float v = asin(clamp(dir.y, -1.0, 1.0)) * 0.31830988618 + 0.5;
    vec3 color = texture2D(uMap, vec2(u, v)).rgb * uIntensity;
    gl_FragColor = vec4(color, 1.0);
}
`;
const STARS_VERT = `
attribute float seed;
uniform float uScale;
uniform float uTime;
uniform float uBlinkSpeed;
varying float vSeed;
varying float vBright;
void main() {
    vSeed = seed;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float sizeVar = seed * 0.5 + 1.0;
    // Спрайт оригинала: размер в world units → в пикселях через перспективу.
    gl_PointSize = uScale * sizeVar * (600.0 / max(-mvPosition.z, 0.1));
    vBright = sin((uTime + seed * 6.2831853) * uBlinkSpeed) * 0.3 + 0.7;
    gl_Position = projectionMatrix * mvPosition;
}
`;
const STARS_FRAG = `
precision highp float;
uniform vec3 uColor;
uniform float uHueVar;
uniform float uIntensity;
varying float vSeed;
varying float vBright;
vec3 rgb2hsv(vec3 c) {
    vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
    vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    float e = 1.0e-10;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
void main() {
    float d = length(gl_PointCoord - 0.5);
    float shape = smoothstep(0.5, 0.3, d);
    vec3 hsv = rgb2hsv(uColor);
    hsv.x = fract(hsv.x + vSeed * uHueVar);
    hsv.z *= vBright;
    vec3 color = hsv2rgb(hsv) * uIntensity;
    gl_FragColor = vec4(color, shape);
}
`;

export type FalseEarthSkyRuntimeState = {
    map_source: string;
    stars: number;
};

export class FalseEarthSky extends Group {
    readonly config: FalseEarthSkyConfig;
    readonly runtimeState: FalseEarthSkyRuntimeState = { map_source: "—", stars: 0 };

    private readonly _domeMaterial: ShaderMaterial;
    private readonly _dome: Mesh;
    private readonly _starsMaterial: ShaderMaterial;
    private _stars: Points | null = null;
    private _starsBuiltKey = "";
    private _map: Texture | null = null;
    private _mapLoading = false;
    private _mapError: string | null = null;
    private readonly _axis = new Vector3(0.2, 1, 0);
    private readonly _cameraPos = new Vector3();

    constructor(config: FalseEarthSkyConfig = createFalseEarthSkyDefaults()) {
        super();
        this.name = "FalseEarthSky";
        this.config = normalizeFalseEarthSkyConfigInPlace(config);
        this._domeMaterial = new ShaderMaterial({
            vertexShader: DOME_VERT,
            fragmentShader: DOME_FRAG,
            uniforms: {
                uMap: { value: null },
                uIntensity: { value: 0.1 },
                uAngle: { value: 0 },
                uAxis: { value: new Vector3(0.2, 1, 0) },
            },
            side: BackSide,
            depthTest: false,
            depthWrite: false,
        });
        this._domeMaterial.name = "FalseEarthSky:Dome";
        this._dome = new Mesh(new SphereGeometry(1, 48, 24), this._domeMaterial);
        this._dome.name = "FalseEarthSky:Dome";
        this._dome.frustumCulled = false;
        this._dome.renderOrder = -1000;
        this._dome.visible = false;
        this.add(this._dome);
        this._starsMaterial = new ShaderMaterial({
            vertexShader: STARS_VERT,
            fragmentShader: STARS_FRAG,
            uniforms: {
                uScale: { value: 0.5 },
                uTime: { value: 0 },
                uBlinkSpeed: { value: 4 },
                uColor: { value: new Color("#bbd0f5") },
                uHueVar: { value: 0.1 },
                uIntensity: { value: 1 },
            },
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: AdditiveBlending,
        });
        this._starsMaterial.name = "FalseEarthSky:Stars";
        this.applyConfig();
    }

    applyConfig() {
        const config = normalizeFalseEarthSkyConfigInPlace(this.config);
        this.visible = config.enabled;
        this._domeMaterial.uniforms.uIntensity.value = config.background.intensity;
        this._axis.set(config.background.axis.x, config.background.axis.y, config.background.axis.z);
        if (this._axis.lengthSq() < 1e-6) this._axis.set(0, 1, 0);
        this._axis.normalize();
        (this._domeMaterial.uniforms.uAxis.value as Vector3).copy(this._axis);
        const s = this._starsMaterial.uniforms;
        s.uScale.value = config.stars.scale;
        s.uBlinkSpeed.value = config.stars.blink_speed;
        (s.uColor.value as Color).set(config.stars.color);
        s.uHueVar.value = config.stars.hue_variation;
        s.uIntensity.value = config.stars.intensity;
        if (!config.enabled) this._releaseStars();
    }

    update(renderer: WebGLRenderer, _delta: number, elapsed: number, camera: Camera | null) {
        const config = this.config;
        if (!config.enabled) {
            this.visible = false;
            return;
        }
        this.visible = true;
        if (camera) {
            camera.getWorldPosition(this._cameraPos);
            this.position.copy(this._cameraPos);
        }
        // Купол: далеко за геометрией (depthTest off), радиус привязан к far камеры.
        const far = (camera as any)?.far ?? 1000;
        const domeRadius = Math.max(10, far * 0.9);
        this._dome.scale.setScalar(domeRadius);
        this._dome.visible = config.background.enabled && !!this._map;
        if (config.background.enabled) {
            this._ensureMap(renderer);
            this._domeMaterial.uniforms.uAngle.value = elapsed * config.background.speed * 0.01;
        }
        this.runtimeState.map_source = this._map ? "starmap 2020 4k (ktx2)" : (this._mapError ? `ошибка: ${this._mapError}` : (config.background.enabled ? "загрузка…" : "выкл"));
        // Звёзды: полусфера радиуса radius, медленное вращение вокруг оси.
        if (config.stars.enabled && config.stars.count > 0) {
            this._ensureStars();
            if (this._stars) {
                this._stars.visible = true;
                this._stars.quaternion.setFromAxisAngle(this._axis, elapsed * config.background.speed * 0.01);
                this._starsMaterial.uniforms.uTime.value = elapsed % 4096;
            }
        } else if (this._stars) {
            this._stars.visible = false;
        }
        this.runtimeState.stars = config.stars.enabled ? config.stars.count : 0;
    }

    dispose() {
        this._releaseStars();
        this._dome.geometry.dispose();
        this._domeMaterial.dispose();
        this._starsMaterial.dispose();
        this._map?.dispose();
        this._map = null;
    }

    private _ensureMap(renderer: WebGLRenderer) {
        if (this._map || this._mapLoading || this._mapError) return;
        this._mapLoading = true;
        const loader = new KTX2Loader().setTranscoderPath(BASIS_PATH).detectSupport(renderer);
        loader.loadAsync(STARMAP_URL).then((texture) => {
            texture.colorSpace = SRGBColorSpace;
            texture.needsUpdate = true;
            this._map = texture;
            this._domeMaterial.uniforms.uMap.value = texture;
            this._mapLoading = false;
            loader.dispose();
        }).catch((error) => {
            this._mapLoading = false;
            this._mapError = error instanceof Error ? error.message : String(error);
            console.warn("[FalseEarthSky] starmap load failed", error);
            loader.dispose();
        });
    }

    private _ensureStars() {
        const stars = this.config.stars;
        const key = `${stars.count}:${stars.radius}:${stars.rim}`;
        if (this._stars && this._starsBuiltKey === key) return;
        this._releaseStars();
        const positions = new Float32Array(stars.count * 3);
        const seeds = new Float32Array(stars.count);
        // Детерминированный LCG: картина звёзд одинакова между запусками.
        let state = 0x1234567;
        const random = () => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            return state / 4294967296;
        };
        const rimMin = stars.radius * stars.rim;
        const rimThickness = stars.radius - rimMin;
        for (let i = 0; i < stars.count; i++) {
            seeds[i] = random();
            let x = 0;
            let y = 0;
            let z = 0;
            let len = 0;
            do {
                x = random() * 2 - 1;
                y = random() * 2 - 1;
                z = random() * 2 - 1;
                len = Math.sqrt(x * x + y * y + z * z);
            } while (len > 1 || len === 0);
            const r = rimMin + random() * rimThickness;
            positions[i * 3] = (x / len) * r;
            positions[i * 3 + 1] = Math.abs(y / len) * r;
            positions[i * 3 + 2] = (z / len) * r;
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("seed", new Float32BufferAttribute(seeds, 1));
        const points = new Points(geometry, this._starsMaterial);
        points.name = "FalseEarthSky:Stars";
        points.frustumCulled = false;
        points.renderOrder = -999;
        this.add(points);
        this._stars = points;
        this._starsBuiltKey = key;
    }

    private _releaseStars() {
        if (!this._stars) return;
        this.remove(this._stars);
        this._stars.geometry.dispose();
        this._stars = null;
        this._starsBuiltKey = "";
    }
}
