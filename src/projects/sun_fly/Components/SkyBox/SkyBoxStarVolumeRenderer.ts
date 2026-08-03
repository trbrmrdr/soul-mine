import {
    AdditiveBlending,
    BackSide,
    BufferAttribute,
    Camera,
    Group,
    InstancedBufferAttribute,
    InstancedBufferGeometry,
    MathUtils,
    Mesh,
    Quaternion,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
    Vector4,
} from "three";

import { evalCurve } from "@soulmine/tp-menu/tweakpane/MotionCurve";
import type { SkyBoxStarVolumeConfig } from "../SkyBoxConfig";
import type { SkyBoxMotionLimits, SkyBoxMotionSource } from "./SkyBoxOriginalRenderer";
import {
    SKY_BOX_PATH_MAX_SEGMENTS,
    SkyBoxTrailHistory,
} from "./SkyBoxTrailHistory";

const MAX_STARS = 16384;
const TAU = Math.PI * 2;
const PI = Math.PI;
const STAR_ATTRIBUTE_FLOATS = 11;

const TRAIL_QUALITY_SEGMENTS = {
    low: 4,
    balanced: 6,
    high: 8,
} as const;

type NightGridStar = {
    longitude: number;
    latitude: number;
    sizeRank: number;
    brightnessRank: number;
    twinkleSpeed: number;
    twinklePhase: number;
    motionRank: number;
    tintRank: number;
    budgetRank: number;
};

const createRandom = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state += 0x6D2B79F5;
        let value = state;
        value = Math.imul(value ^ value >>> 15, value | 1);
        value ^= value + Math.imul(value ^ value >>> 7, value | 61);
        return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
};

const fract = (value: number) => value - Math.floor(value);

const skyHash21 = (x: number, y: number) => {
    let px = fract(x * 123.34);
    let py = fract(y * 456.21);
    const dot = px * (px + 45.32) + py * (py + 45.32);
    px += dot;
    py += dot;
    return fract(px * py);
};

const wrapSigned = (value: number, period: number) => {
    const half = period * 0.5;
    return ((value + half) % period + period) % period - half;
};

const createCurveStripPositions = () => {
    const values = new Float32Array(SKY_BOX_PATH_MAX_SEGMENTS * 6 * 3);
    let offset = 0;
    for (let segment = 0; segment < SKY_BOX_PATH_MAX_SEGMENTS; segment++) {
        const from = segment;
        const to = segment + 1;
        const vertices = [
            from, -1, 0,
            to, -1, 0,
            to, 1, 0,
            from, -1, 0,
            to, 1, 0,
            from, 1, 0,
        ];
        values.set(vertices, offset);
        offset += vertices.length;
    }
    return values;
};

export class SkyBoxStarVolumeRenderer extends Group {
    readonly runtime = {
        speed_raw: 0,
        speed_scaled: 0,
        cruise_speed: 0,
        boost_speed: 0,
        speed_t: 0,
        effect_target: 0,
        effect: 0,
        response_time: 0,
        response_mode: 0,
        direction_x: 0,
        direction_y: 0,
        direction_z: -1,
        travel_speed: 0,
        trail_length: 0,
        rgb_spread: 0,
        night_factor: 1,
        source_mode: 0,
        source_cells: 0,
        generated_stars: 0,
        source_build_ms: 0,
        source_builds: 0,
        active_stars: 0,
        static_stars: 0,
        moving_stars: 0,
        backdrop_stars: 0,
        volume_stars: 0,
        path_mode: 0,
        path_segments: 1,
        history_samples: 0,
        star_draws: 1,
        star_draws_budget: 1,
        frame_triangles: 0,
        budget_triangles: 0,
        attribute_kib: 0,
        history_kib: 0,
    };

    readonly starMaterial = new ShaderMaterial({
        transparent: true,
        blending: AdditiveBlending,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
            uResolution: { value: new Vector2(1, 1) },
            uPixelRatio: { value: 1 },
            uTravelOffset: { value: new Vector3() },
            uDirection: { value: new Vector3(0, 0, -1) },
            uTime: { value: 0 },
            uEffect: { value: 0 },
            uVolumeSize: { value: 720 },
            uSizeRange: { value: new Vector2(0.85, 2.1) },
            uBrightnessRange: { value: new Vector2(0.45, 1.15) },
            uTwinkle: { value: 0.45 },
            uSoftness: { value: 0.62 },
            uHeadBrightness: { value: 0.48 },
            uExposure: { value: 1.15 },
            uTrailLength: { value: 0 },
            uStreakWidth: { value: 1 },
            uGlow: { value: 1.25 },
            uRgbSpread: { value: 0 },
            uSaturation: { value: 1 },
            uColorMode: { value: 0 },
            uProfileMode: { value: 0 },
            uMorphRayLengthRange: { value: new Vector2(2.6, 7.2) },
            uMorphRayWidth: { value: 0.16 },
            uMorphRayShare: { value: 0.18 },
            uMorphRayFadeRange: { value: new Vector2(0.08, 0.72) },
            uMorphTrailWidth: { value: 0.42 },
            uMorphTipBrightness: { value: 1.35 },
            uStarVisualMode: { value: 0 },
            uSoftStarShare: { value: 0.28 },
            uCrossStarShare: { value: 0.18 },
            uIdleShimmer: { value: 0.55 },
            uWarpShare: { value: 1 },
            uTrailEnabled: { value: 1 },
            uSourceMode: { value: 0 },
            uSourceIntensity: { value: 1 },
            uNightVisibility: { value: 1 },
            uDebugMode: { value: 0 },
        },
        vertexShader: require("../shaders/SkyBox/starVolume.vertex.glsl"),
        fragmentShader: require("../shaders/SkyBox/starVolume.fragment.glsl"),
    });

    readonly curveMaterial = new ShaderMaterial({
        transparent: true,
        blending: AdditiveBlending,
        depthTest: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
            uResolution: { value: new Vector2(1, 1) },
            uPixelRatio: { value: 1 },
            uTravelOffset: { value: new Vector3() },
            uDirection: { value: new Vector3(0, 0, -1) },
            uTime: { value: 0 },
            uEffect: { value: 0 },
            uVolumeSize: { value: 720 },
            uSizeRange: { value: new Vector2(0.85, 2.1) },
            uBrightnessRange: { value: new Vector2(0.45, 1.15) },
            uTwinkle: { value: 0.45 },
            uSoftness: { value: 0.62 },
            uExposure: { value: 1.15 },
            uTrailLength: { value: 0 },
            uStreakWidth: { value: 1 },
            uGlow: { value: 1.25 },
            uRgbSpread: { value: 0 },
            uSaturation: { value: 1 },
            uColorMode: { value: 0 },
            uMorphTrailWidth: { value: 0.42 },
            uStarVisualMode: { value: 0 },
            uWarpShare: { value: 0.45 },
            uPathSegments: { value: 6 },
            uPathPoints: { value: Array.from({ length: 9 }, () => new Vector3()) },
            uFlowEnabled: { value: 0 },
            uWaveAmplitudeRange: { value: new Vector2(0.01, 0.055) },
            uWaveFrequencyRange: { value: new Vector2(0.55, 1.25) },
            uSourceMode: { value: 0 },
            uSourceIntensity: { value: 1 },
            uNightVisibility: { value: 1 },
            uDebugMode: { value: 0 },
        },
        vertexShader: require("../shaders/SkyBox/starCurve.vertex.glsl"),
        fragmentShader: require("../shaders/SkyBox/starCurve.fragment.glsl"),
    });

    private readonly _backgroundMaterial = new ShaderMaterial({
        side: BackSide,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        vertexShader: `
            void main() {
                vec3 viewPosition = mat3(viewMatrix) * position;
                gl_Position = projectionMatrix * vec4(viewPosition, 1.0);
            }
        `,
        fragmentShader: `
            void main() {
                gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            }
        `,
    });
    private readonly _background = new Mesh(
        new SphereGeometry(10, 20, 12),
        this._backgroundMaterial,
    );
    private readonly _geometry = new InstancedBufferGeometry();
    private readonly _curveGeometry = new InstancedBufferGeometry();
    private readonly _stars = new Mesh(this._geometry, this.starMaterial);
    private readonly _curveTrails = new Mesh(this._curveGeometry, this.curveMaterial);
    private readonly _renderViewport = new Vector4();
    private readonly _rawVelocity = new Vector3();
    private readonly _motionLimits: SkyBoxMotionLimits = { cruiseSpeed: 0, boostSpeed: 0 };
    private readonly _targetDirection = new Vector3(0, 0, -1);
    private readonly _direction = new Vector3(0, 0, -1);
    private readonly _travelOffset = new Vector3();
    private readonly _pathTravelPosition = new Vector3();
    private readonly _manualRight = new Vector3(1, 0, 0);
    private readonly _worldUp = new Vector3(0, 1, 0);
    private readonly _deltaRotation = new Quaternion();
    private readonly _stepRotation = new Quaternion();
    private readonly _backdropPrefix = new Uint32Array(MAX_STARS + 1);
    private readonly _motionRanks = new Float32Array(MAX_STARS);
    private readonly _trailHistory = new SkyBoxTrailHistory();
    private _effectResponseT = 0;
    private _elapsed = 0;
    private _geometrySeed = -1;
    private _geometryVolumeSize = -1;
    private _geometrySpatialMode = "";
    private _geometryBackdropShare = -1;
    private _geometrySource = "";
    private _geometryNightDensity = -1;
    private _geometryNightScale = -1;
    private _geometryCount = -1;
    private _attributeCapacity = 0;
    private _generatedCount = 0;
    private _sourceCandidateCells = 0;
    private _hasDirection = false;
    private _profileMode = 0;
    private _nightFactor = 1;

    constructor(private readonly _config: SkyBoxStarVolumeConfig) {
        super();
        this.renderOrder = -1000;
        this.starMaterial.name = "SkyBox:StarVolume";
        this.curveMaterial.name = "SkyBox:StarCurveTrails";
        this._backgroundMaterial.name = "SkyBox:BlackBackdrop";

        this._background.renderOrder = -1000;
        this._background.frustumCulled = false;
        this._background.userData.bloom = false;
        this._curveTrails.renderOrder = -910;
        this._curveTrails.frustumCulled = false;
        this._curveTrails.userData.bloom = false;
        this._curveTrails.visible = false;
        this._stars.renderOrder = -900;
        this._stars.frustumCulled = false;
        this._stars.userData.bloom = false;
        this._stars.onBeforeRender = (renderer) => this._syncViewport(renderer, this.starMaterial);
        this._curveTrails.onBeforeRender = (renderer) => this._syncViewport(renderer, this.curveMaterial);

        this._geometry.setAttribute("position", new BufferAttribute(new Float32Array([
            0, -1, 0,
            1, -1, 0,
            1, 1, 0,
            0, -1, 0,
            1, 1, 0,
            0, 1, 0,
        ]), 3));
        this._curveGeometry.setAttribute("position", new BufferAttribute(createCurveStripPositions(), 3));
        this._trailHistory.reset(0, this._pathTravelPosition);
        this.add(this._background, this._curveTrails, this._stars);
        this._syncGeometry(true);
    }

    setMorphProfile(enabled: boolean) {
        const profileMode = enabled ? 1 : 0;
        if (profileMode !== this._profileMode) {
            this._profileMode = profileMode;
            this._geometrySource = "";
        }
        this.starMaterial.uniforms.uProfileMode.value = this._profileMode;
    }

    setNightFactor(value: number) {
        this._nightFactor = MathUtils.clamp(Number(value) || 0, 0, 1);
    }

    private _syncViewport(renderer: any, material: ShaderMaterial) {
        renderer.getCurrentViewport(this._renderViewport);
        material.uniforms.uResolution.value.set(this._renderViewport.z, this._renderViewport.w);
        const cssWidth = Math.max(1, renderer.domElement.clientWidth || renderer.domElement.width || 1);
        material.uniforms.uPixelRatio.value = Math.max(0.5, this._renderViewport.z / cssWidth);
    }

    private _effectiveSource() {
        return this._profileMode > 0.5 && this._config.starSource === "night_grid"
            ? "night_grid"
            : "random";
    }

    private _syncGeometry(force = false) {
        const source = this._effectiveSource();
        const seed = Math.floor(this._config.seed);
        const volumeSize = this._config.volumeSize;
        const spatialMode = this._config.spatialMode;
        const backdropShare = this._config.backdropShare;
        const count = Math.min(MAX_STARS, Math.max(0, Math.floor(this._config.count)));
        const nightDensity = this._config.nightGridDensity;
        const nightScale = this._config.nightGridScale;
        const sourceChanged = source !== this._geometrySource;
        const commonChanged = seed !== this._geometrySeed || volumeSize !== this._geometryVolumeSize;
        const randomChanged = source === "random"
            && (spatialMode !== this._geometrySpatialMode || backdropShare !== this._geometryBackdropShare);
        const nightChanged = source === "night_grid"
            && (nightDensity !== this._geometryNightDensity
                || nightScale !== this._geometryNightScale
                || count !== this._geometryCount);
        if (!force && !sourceChanged && !commonChanged && !randomChanged && !nightChanged) {
            this._syncInstanceCount(count);
            return;
        }

        this._geometrySource = source;
        this._geometrySeed = seed;
        this._geometryVolumeSize = volumeSize;
        this._geometrySpatialMode = spatialMode;
        this._geometryBackdropShare = backdropShare;
        this._geometryNightDensity = nightDensity;
        this._geometryNightScale = nightScale;
        this._geometryCount = count;
        const buildStartedAt = typeof performance === "undefined" ? Date.now() : performance.now();
        if (source === "night_grid") {
            this._buildNightGridGeometry(seed, volumeSize, count);
        } else {
            this._buildRandomGeometry(seed, volumeSize, spatialMode, backdropShare);
        }
        const buildFinishedAt = typeof performance === "undefined" ? Date.now() : performance.now();
        this.runtime.source_build_ms = Math.max(0, buildFinishedAt - buildStartedAt);
        this.runtime.source_builds++;
        this._syncInstanceCount(count);
    }

    private _buildRandomGeometry(
        seed: number,
        volumeSize: number,
        spatialMode: SkyBoxStarVolumeConfig["spatialMode"],
        backdropShare: number,
    ) {
        const random = createRandom(seed);
        const halfSize = volumeSize * 0.5;
        const positions = new Float32Array(MAX_STARS * 3);
        const data = new Float32Array(MAX_STARS * 4);
        const styles = new Float32Array(MAX_STARS * 3);
        const layers = new Float32Array(MAX_STARS);
        this._backdropPrefix[0] = 0;

        for (let index = 0; index < MAX_STARS; index++) {
            const positionOffset = index * 3;
            const isBackdrop = spatialMode === "backdrop"
                || (spatialMode === "hybrid" && random() < backdropShare);
            layers[index] = isBackdrop ? 1 : 0;
            this._backdropPrefix[index + 1] = this._backdropPrefix[index] + (isBackdrop ? 1 : 0);

            if (isBackdrop) {
                const vertical = random() * 2 - 1;
                const azimuth = random() * TAU;
                const radial = Math.sqrt(Math.max(0, 1 - vertical * vertical));
                const radius = halfSize * (1.05 + random() * 0.4);
                positions[positionOffset] = Math.cos(azimuth) * radial * radius;
                positions[positionOffset + 1] = vertical * radius;
                positions[positionOffset + 2] = Math.sin(azimuth) * radial * radius;
            } else {
                positions[positionOffset] = (random() * 2 - 1) * halfSize;
                positions[positionOffset + 1] = (random() * 2 - 1) * halfSize;
                positions[positionOffset + 2] = (random() * 2 - 1) * halfSize;
            }

            const dataOffset = index * 4;
            data[dataOffset] = random();
            data[dataOffset + 1] = random();
            data[dataOffset + 2] = 1.2 + random() * 4.4;
            data[dataOffset + 3] = random() * TAU;

            const motionRank = random();
            this._motionRanks[index] = motionRank;
            styles[positionOffset] = motionRank;
            styles[positionOffset + 1] = random();
            const typeRoll = random();
            styles[positionOffset + 2] = typeRoll < 0.035
                ? 3
                : typeRoll < 0.35
                    ? 1
                    : typeRoll < 0.46
                        ? 2
                        : 0;
        }

        this._attributeCapacity = MAX_STARS;
        this._generatedCount = MAX_STARS;
        this._sourceCandidateCells = MAX_STARS;
        this._bindInstanceAttributes(positions, data, styles, layers);
    }

    private _buildNightGridGeometry(seed: number, volumeSize: number, countLimit: number) {
        const stars: NightGridStar[] = [];
        const scale = MathUtils.clamp(this._config.nightGridScale, 0.2, 1.5);
        const threshold = MathUtils.lerp(0.9988, 0.987, this._config.nightGridDensity);
        const seedX = (seed % 997) * 0.0137;
        const seedY = (seed % 991) * 0.0173;
        let candidateCells = 0;

        for (let layer = 0; layer < 4; layer++) {
            const layerScale = 1 + layer * 0.56;
            const gridX = Math.max(1, Math.round(260 * scale * layerScale));
            const gridY = Math.max(1, Math.round(130 * scale * layerScale));
            candidateCells += gridX * gridY;
            for (let y = 0; y < gridY; y++) {
                for (let x = 0; x < gridX; x++) {
                    const hashX = x + layer * 37.1 + seedX;
                    const hashY = y + layer * 37.1 + seedY;
                    const random = skyHash21(hashX, hashY);
                    if (random < threshold) continue;
                    const tintRank = skyHash21(y + 8.2 + seedY, x + 8.2 + seedX);
                    const motionRank = skyHash21(x + 19.7 + seedY, y + 71.3 + seedX);
                    stars.push({
                        longitude: ((x + 0.5) / gridX - 0.5) * TAU,
                        latitude: ((y + 0.5) / gridY - 0.5) * PI,
                        sizeRank: random,
                        brightnessRank: MathUtils.clamp(layer / 3, 0, 1),
                        twinkleSpeed: 1.2 + random * 2,
                        twinklePhase: (random * 70) % TAU,
                        motionRank,
                        tintRank,
                        budgetRank: skyHash21(x + seedX * 3.1, y + layer * 91.7 + seedY * 2.3),
                    });
                }
            }
        }

        stars.sort((a, b) => a.budgetRank - b.budgetRank);
        const activeStars = stars.slice(0, Math.min(MAX_STARS, countLimit, stars.length));
        const capacity = Math.max(1, activeStars.length);
        const positions = new Float32Array(capacity * 3);
        const data = new Float32Array(capacity * 4);
        const styles = new Float32Array(capacity * 3);
        const layers = new Float32Array(capacity);
        const radius = volumeSize * 0.62;
        this._backdropPrefix[0] = 0;

        activeStars.forEach((star, index) => {
            const positionOffset = index * 3;
            const cosLatitude = Math.cos(star.latitude);
            positions[positionOffset] = Math.cos(star.longitude) * cosLatitude * radius;
            positions[positionOffset + 1] = Math.sin(star.latitude) * radius;
            positions[positionOffset + 2] = Math.sin(star.longitude) * cosLatitude * radius;

            const dataOffset = index * 4;
            data[dataOffset] = star.sizeRank;
            data[dataOffset + 1] = star.brightnessRank;
            data[dataOffset + 2] = star.twinkleSpeed;
            data[dataOffset + 3] = star.twinklePhase;

            this._motionRanks[index] = star.motionRank;
            styles[positionOffset] = star.motionRank;
            styles[positionOffset + 1] = star.tintRank;
            styles[positionOffset + 2] = 0;
            layers[index] = 1;
            this._backdropPrefix[index + 1] = index + 1;
        });

        this._attributeCapacity = activeStars.length;
        this._generatedCount = stars.length;
        this._sourceCandidateCells = candidateCells;
        this._bindInstanceAttributes(positions, data, styles, layers);
    }

    private _bindInstanceAttributes(
        positions: Float32Array,
        data: Float32Array,
        styles: Float32Array,
        layers: Float32Array,
    ) {
        const attributes = {
            aStarPosition: new InstancedBufferAttribute(positions, 3),
            aStarData: new InstancedBufferAttribute(data, 4),
            aStarStyle: new InstancedBufferAttribute(styles, 3),
            aStarLayer: new InstancedBufferAttribute(layers, 1),
        };
        Object.entries(attributes).forEach(([name, attribute]) => {
            this._geometry.setAttribute(name, attribute);
            this._curveGeometry.setAttribute(name, attribute);
        });
    }

    private _syncInstanceCount(requestedCount: number) {
        const activeCount = Math.min(requestedCount, this._attributeCapacity);
        this._geometry.instanceCount = activeCount;
        this._curveGeometry.instanceCount = activeCount;
    }

    private _resolveVelocity(camera: Camera, source?: SkyBoxMotionSource | null) {
        if (this._config.followHero) {
            if (source?.getSkyMotionVelocity) {
                source.getSkyMotionVelocity(this._rawVelocity);
            } else {
                this._rawVelocity.set(0, 0, 0);
            }
            return;
        }

        camera.getWorldDirection(this._rawVelocity).normalize();
        this._rawVelocity.applyAxisAngle(this._worldUp, MathUtils.degToRad(this._config.manualYaw));
        this._manualRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
        this._rawVelocity.applyAxisAngle(this._manualRight, MathUtils.degToRad(this._config.manualPitch));
        const manualSpeed = MathUtils.lerp(
            this._config.effectSpeedRange.min,
            this._config.effectSpeedRange.max,
            this._config.manualEffect,
        );
        this._rawVelocity.normalize().multiplyScalar(manualSpeed / Math.max(0.0001, this._config.inputScale));
    }

    private _resolveMotionLimits(source?: SkyBoxMotionSource | null) {
        this._motionLimits.cruiseSpeed = 0;
        this._motionLimits.boostSpeed = 0;
        if (this._config.followHero && source?.getSkyMotionLimits) {
            source.getSkyMotionLimits(this._motionLimits);
        }
        const inputScale = Math.max(0, this._config.inputScale);
        const cruiseSpeed = Math.max(0, Number(this._motionLimits.cruiseSpeed) || 0) * inputScale;
        const boostSpeed = Math.max(cruiseSpeed, Number(this._motionLimits.boostSpeed) || 0) * inputScale;
        this.runtime.cruise_speed = cruiseSpeed;
        this.runtime.boost_speed = boostSpeed;
    }

    private _updateDirection(delta: number) {
        if (this._rawVelocity.lengthSq() <= 0.0000001) return;
        this._targetDirection.copy(this._rawVelocity).normalize();
        if (!this._hasDirection) {
            this._direction.copy(this._targetDirection);
            this._hasDirection = true;
            return;
        }

        const linearBlend = 1 - Math.exp(-delta / Math.max(0.01, this._config.directionFollowTime));
        const angle = Math.acos(MathUtils.clamp(this._direction.dot(this._targetDirection), -1, 1));
        const angleT = MathUtils.clamp(angle / Math.PI, 0, 1);
        const curveGain = MathUtils.lerp(0.35, 2, evalCurve(this._config.directionCurve, angleT));
        const directionBlend = MathUtils.clamp(linearBlend * curveGain, 0, 1);
        this._deltaRotation.setFromUnitVectors(this._direction, this._targetDirection);
        this._stepRotation.identity().slerp(this._deltaRotation, directionBlend);
        this._direction.applyQuaternion(this._stepRotation).normalize();
    }

    private _syncStarUniforms(
        effect: number,
        trailLength: number,
        rgbSpread: number,
        colorMode: number,
        sourceMode: number,
        sourceIntensity: number,
        nightVisibility: number,
        curvedPath: boolean,
    ) {
        const uniforms = this.starMaterial.uniforms;
        uniforms.uTravelOffset.value.copy(this._travelOffset);
        uniforms.uDirection.value.copy(this._direction);
        uniforms.uTime.value = this._elapsed;
        uniforms.uEffect.value = effect;
        uniforms.uVolumeSize.value = this._config.volumeSize;
        uniforms.uSizeRange.value.set(this._config.sizeRange.min, this._config.sizeRange.max);
        uniforms.uBrightnessRange.value.set(this._config.brightnessRange.min, this._config.brightnessRange.max);
        uniforms.uTwinkle.value = this._config.twinkle;
        uniforms.uSoftness.value = this._config.softness;
        uniforms.uHeadBrightness.value = this._config.headBrightness;
        uniforms.uExposure.value = this._config.exposure;
        uniforms.uTrailLength.value = curvedPath ? 0 : trailLength;
        uniforms.uStreakWidth.value = this._config.streakWidth;
        uniforms.uGlow.value = this._config.glow;
        uniforms.uRgbSpread.value = rgbSpread;
        uniforms.uSaturation.value = this._config.saturation;
        uniforms.uColorMode.value = colorMode;
        uniforms.uProfileMode.value = this._profileMode;
        uniforms.uMorphRayLengthRange.value.set(
            this._config.morphRayLengthRange.min,
            this._config.morphRayLengthRange.max,
        );
        uniforms.uMorphRayWidth.value = this._config.morphRayWidth;
        uniforms.uMorphRayShare.value = this._config.morphRayShare;
        uniforms.uMorphRayFadeRange.value.set(
            this._config.morphRayFadeRange.min,
            this._config.morphRayFadeRange.max,
        );
        uniforms.uMorphTrailWidth.value = this._config.morphTrailWidth;
        uniforms.uMorphTipBrightness.value = this._config.morphTipBrightness;
        uniforms.uStarVisualMode.value = this._config.starVisualMode === "points_laser" ? 1 : 0;
        uniforms.uSoftStarShare.value = this._config.softStarShare;
        uniforms.uCrossStarShare.value = this._config.crossStarShare;
        uniforms.uIdleShimmer.value = this._config.idleShimmer;
        uniforms.uWarpShare.value = this._config.warpShare;
        uniforms.uTrailEnabled.value = curvedPath ? 0 : 1;
        uniforms.uSourceMode.value = sourceMode;
        uniforms.uSourceIntensity.value = sourceIntensity;
        uniforms.uNightVisibility.value = nightVisibility;
        uniforms.uDebugMode.value = this._config.debugMode;
    }

    private _syncCurveUniforms(
        effect: number,
        trailLength: number,
        rgbSpread: number,
        colorMode: number,
        sourceMode: number,
        sourceIntensity: number,
        nightVisibility: number,
        segments: number,
    ) {
        const uniforms = this.curveMaterial.uniforms;
        uniforms.uTravelOffset.value.copy(this._travelOffset);
        uniforms.uDirection.value.copy(this._direction);
        uniforms.uTime.value = this._elapsed;
        uniforms.uEffect.value = effect;
        uniforms.uVolumeSize.value = this._config.volumeSize;
        uniforms.uSizeRange.value.set(this._config.sizeRange.min, this._config.sizeRange.max);
        uniforms.uBrightnessRange.value.set(this._config.brightnessRange.min, this._config.brightnessRange.max);
        uniforms.uTwinkle.value = this._config.twinkle;
        uniforms.uSoftness.value = this._config.softness;
        uniforms.uExposure.value = this._config.exposure;
        uniforms.uTrailLength.value = trailLength;
        uniforms.uStreakWidth.value = this._config.streakWidth;
        uniforms.uGlow.value = this._config.glow;
        uniforms.uRgbSpread.value = rgbSpread;
        uniforms.uSaturation.value = this._config.saturation;
        uniforms.uColorMode.value = colorMode;
        uniforms.uMorphTrailWidth.value = this._config.morphTrailWidth;
        uniforms.uStarVisualMode.value = this._config.starVisualMode === "points_laser" ? 1 : 0;
        uniforms.uWarpShare.value = this._config.warpShare;
        uniforms.uPathSegments.value = segments;
        uniforms.uPathPoints.value = this._trailHistory.pathPoints;
        uniforms.uFlowEnabled.value = this._config.trailPathMode === "flow" ? 1 : 0;
        uniforms.uWaveAmplitudeRange.value.set(
            this._config.waveAmplitudeRange.min,
            this._config.waveAmplitudeRange.max,
        );
        uniforms.uWaveFrequencyRange.value.set(
            this._config.waveFrequencyRange.min,
            this._config.waveFrequencyRange.max,
        );
        uniforms.uSourceMode.value = sourceMode;
        uniforms.uSourceIntensity.value = sourceIntensity;
        uniforms.uNightVisibility.value = nightVisibility;
        uniforms.uDebugMode.value = this._config.debugMode;
    }

    private _updateBudgetRuntime(
        effect: number,
        activeCount: number,
        curvedPath: boolean,
        curveVisible: boolean,
        starFieldVisible: boolean,
        segments: number,
    ) {
        const threshold = 1 - this._config.warpShare;
        let movingCount = 0;
        for (let index = 0; index < activeCount; index++) {
            if (this._motionRanks[index] >= threshold) movingCount++;
        }
        const staticCount = Math.max(0, activeCount - movingCount);
        const headTriangles = activeCount * 2;
        const budgetTrailTriangles = curvedPath ? movingCount * segments * 2 : 0;
        const frameTrailTriangles = curveVisible ? budgetTrailTriangles : 0;

        this.runtime.active_stars = activeCount;
        this.runtime.static_stars = staticCount;
        this.runtime.moving_stars = movingCount;
        this.runtime.source_cells = this._sourceCandidateCells;
        this.runtime.generated_stars = this._generatedCount;
        this.runtime.path_segments = curvedPath ? segments : 1;
        this.runtime.history_samples = this._trailHistory.sampleCount;
        this.runtime.star_draws = starFieldVisible ? 1 + (curveVisible ? 1 : 0) : 0;
        this.runtime.star_draws_budget = 1 + (curvedPath && movingCount > 0 ? 1 : 0);
        this.runtime.frame_triangles = starFieldVisible ? headTriangles + frameTrailTriangles : 0;
        this.runtime.budget_triangles = headTriangles + budgetTrailTriangles;
        this.runtime.attribute_kib = this._attributeCapacity * STAR_ATTRIBUTE_FLOATS * 4 / 1024;
        this.runtime.history_kib = this._trailHistory.estimatedMemoryKiB;
        this.runtime.path_mode = !curvedPath
            ? 0
            : this._config.trailPathMode === "flow"
                ? 2
                : 1;
        if (starFieldVisible && effect <= 0.0001) this.runtime.frame_triangles = headTriangles;
    }

    update(delta: number, camera: Camera, source?: SkyBoxMotionSource | null) {
        const dt = MathUtils.clamp(Number(delta) || 0, 0, 0.1);
        this._elapsed += dt;
        this._syncGeometry();
        this._resolveVelocity(camera, source);
        this._resolveMotionLimits(source);

        const speedRaw = this._rawVelocity.length();
        const speedScaled = speedRaw * this._config.inputScale;
        const speedSpan = Math.max(0.0001, this._config.effectSpeedRange.max - this._config.effectSpeedRange.min);
        const speedT = this._config.followHero
            ? MathUtils.clamp((speedScaled - this._config.effectSpeedRange.min) / speedSpan, 0, 1)
            : this._config.manualEffect;
        const effectTarget = evalCurve(this._config.effectCurve, speedT);
        const currentEffect = evalCurve(this._config.effectCurve, this._effectResponseT);
        const responseMode = effectTarget > currentEffect + 0.0001
            ? 1
            : effectTarget < currentEffect - 0.0001
                ? -1
                : 0;
        const responseTime = responseMode > 0
            ? this._config.effectRiseTime
            : this._config.effectFallTime;
        const responseStep = dt / Math.max(0.01, responseTime);
        this._effectResponseT = MathUtils.clamp(
            this._effectResponseT + MathUtils.clamp(speedT - this._effectResponseT, -responseStep, responseStep),
            0,
            1,
        );
        const effect = evalCurve(this._config.effectCurve, this._effectResponseT);

        this._updateDirection(dt);
        const travelSpeed = MathUtils.lerp(
            this._config.travelSpeedRange.min,
            this._config.travelSpeedRange.max,
            effect,
        );
        const travelDistance = travelSpeed * dt;
        this._travelOffset.addScaledVector(this._direction, travelDistance);
        this._pathTravelPosition.addScaledVector(this._direction, travelDistance);
        this._trailHistory.push(this._elapsed, this._pathTravelPosition);
        this._travelOffset.set(
            wrapSigned(this._travelOffset.x, this._config.volumeSize),
            wrapSigned(this._travelOffset.y, this._config.volumeSize),
            wrapSigned(this._travelOffset.z, this._config.volumeSize),
        );

        const trailLength = MathUtils.lerp(
            this._config.trailLengthRange.min,
            this._config.trailLengthRange.max,
            effect,
        );
        const rgbSpread = MathUtils.lerp(
            this._config.rgbSpreadRange.min,
            this._config.rgbSpreadRange.max,
            effect,
        );
        const colorMode = this._config.colorMode === "spectrum"
            ? 1
            : this._config.colorMode === "classic"
                ? 2
                : 0;
        const sourceMode = this._effectiveSource() === "night_grid" ? 1 : 0;
        const sourceIntensity = sourceMode > 0.5 ? this._config.nightGridIntensity : 1;
        const nightVisibility = sourceMode > 0.5 ? this._nightFactor : 1;
        const curvedPath = this._profileMode > 0.5 && this._config.trailPathMode !== "straight";
        const segments = TRAIL_QUALITY_SEGMENTS[this._config.trailQuality];
        this._trailHistory.sample(
            this._elapsed,
            this._config.historyTime,
            segments,
            trailLength,
            this._direction,
            this._config.curveStrength,
        );
        const activeCount = Math.min(
            Math.max(0, Math.floor(this._config.count)),
            this._attributeCapacity,
        );
        const starFieldVisible = nightVisibility > 0.0001 && activeCount > 0;
        const curveVisible = curvedPath
            && starFieldVisible
            && effect > 0.0005
            && trailLength > 0.001
            && this._config.warpShare > 0
            && activeCount > 0;
        this._stars.visible = starFieldVisible;
        this._curveTrails.visible = curveVisible;
        this._curveGeometry.setDrawRange(0, segments * 6);

        this._syncStarUniforms(
            effect,
            trailLength,
            rgbSpread,
            colorMode,
            sourceMode,
            sourceIntensity,
            nightVisibility,
            curvedPath,
        );
        this._syncCurveUniforms(
            effect,
            trailLength,
            rgbSpread,
            colorMode,
            sourceMode,
            sourceIntensity,
            nightVisibility,
            segments,
        );

        this.runtime.speed_raw = speedRaw;
        this.runtime.speed_scaled = speedScaled;
        this.runtime.speed_t = speedT;
        this.runtime.effect_target = effectTarget;
        this.runtime.effect = effect;
        this.runtime.response_time = responseTime;
        this.runtime.response_mode = responseMode;
        this.runtime.direction_x = this._direction.x;
        this.runtime.direction_y = this._direction.y;
        this.runtime.direction_z = this._direction.z;
        this.runtime.travel_speed = travelSpeed;
        this.runtime.trail_length = trailLength;
        this.runtime.rgb_spread = rgbSpread;
        this.runtime.night_factor = nightVisibility;
        this.runtime.source_mode = sourceMode;
        const backdropCount = this._backdropPrefix[activeCount];
        this.runtime.backdrop_stars = backdropCount;
        this.runtime.volume_stars = activeCount - backdropCount;
        this._updateBudgetRuntime(
            effect,
            activeCount,
            curvedPath,
            curveVisible,
            starFieldVisible,
            segments,
        );
    }

    dispose() {
        this._stars.removeFromParent();
        this._curveTrails.removeFromParent();
        this._background.removeFromParent();
        this._geometry.dispose();
        this._curveGeometry.dispose();
        this.starMaterial.dispose();
        this.curveMaterial.dispose();
        this._background.geometry.dispose();
        this._backgroundMaterial.dispose();
        this.removeFromParent();
    }
}
