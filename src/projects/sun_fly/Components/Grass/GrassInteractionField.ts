import {
    BufferGeometry,
    ClampToEdgeWrapping,
    DataTexture,
    DoubleSide,
    FloatType,
    Float32BufferAttribute,
    Group,
    LinearFilter,
    LineBasicMaterial,
    LineSegments,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    RGBAFormat,
    ShaderMaterial,
    Texture,
    UnsignedByteType,
    Vector2,
    Vector3,
    WebGLRenderer,
} from "three";
import type { GrassInteractionState } from "../Hero/Hero";
import type { GrassWorldFieldPort } from "./GrassWorldContext";
import type {
    GrassTrailAtlasUpdateMode,
    GrassTrailConfig,
    GrassTrailPreviewMode,
} from "./GrassTrailConfig";
import { evaluateGrassPressure } from "./GrassInteractionMath";
import { GrassInteractionContactDebugView } from "./GrassInteractionContactDebugView";
import type { GrassResolvedEnergyContact } from "./GrassEnergyPorts";


type TrailChunkState = {
    key: string;
    chunkX: number;
    chunkZ: number;
    centerX: number;
    centerZ: number;
    size: number;
    resolution: number;
    px: number;
    // Bend keeps direction/peak/time. Contact stores only peak/time so the
    // predictive front can pre-bend grass without firing color effects.
    data: Float32Array;
    contactData: Float32Array;
    lastTouchedTime: number;
};

type TrailDebugState = {
    speed: number;
    speed_blend: number;
    height_above: number;
    height_factor: number;
    actor_radius: number;
    actor_height: number;
    actor_bottom_h: number;
    actor_pressure: number;
    actor_softness: number;
    resolved_radius: number;
    resolved_softness: number;
    resolved_pressure: number;
    grass_react_h: number;
    height_overlap: number;
    stamp_force: number;
    contact_age: number;
    contact_close_k: number;
    contact_close_duration: number;
    contact_history_active: number;
    static_hold: number;
    front_len: number;
    front_dir_x: number;
    front_dir_z: number;
    pulse_enabled: number;
    pulse_peak: number;
    pulse_pressure_k: number;
    pulse_age: number;
    pulse_fill: number;
    /** Применённый изгиб (канал B) в тех же живых текселях — для графика синхрона. */
    pulse_bend_applied: number;
    pulse_output: number;
    pulse_pixels: number;
    contact_field_x: number;
    contact_field_z: number;
    mesh_field_x: number;
    mesh_field_z: number;
    window_field_x: number;
    window_field_z: number;
    flow_x: number;
    flow_z: number;
    carrier_contact_x: number;
    carrier_contact_z: number;
    center_legacy_x: number;
    center_legacy_z: number;
    center_carrier_x: number;
    center_carrier_z: number;
    local_legacy_x: number;
    local_legacy_z: number;
    local_carrier_x: number;
    local_carrier_z: number;
    interaction_root_x: number;
    interaction_root_z: number;
    root_delta_x: number;
    root_delta_z: number;
    root_delta_len: number;
    center_delta_x: number;
    center_delta_z: number;
    center_delta_len: number;
    grass_window: number;
    trail_window: number;
    window_ratio: number;
    atlas_mode: number;
    atlas_requested_resolution: number;
    atlas_resolution: number;
    atlas_chunk_resolution: number;
    atlas_retained_chunks: number;
    atlas_visible_chunks: number;
    atlas_dirty_chunks: number;
    atlas_pixels_written: number;
    atlas_upload_kb: number;
    atlas_compose_ms: number;
};

export type GrassPulseSeedBuffer = readonly number[];

export type GrassInteractionDebugSnapshot = {
    centerFieldX: number;
    centerFieldZ: number;
    worldSize: number;
    resolution: number;
    chunkSize: number;
    windowChunks: number;
    contactActive: boolean;
    contactFieldX: number;
    contactFieldZ: number;
    contactRadius: number;
    atlasMode: GrassTrailAtlasUpdateMode;
};

type ResolvedInteractionContact = {
    radius: number;
    softness: number;
    pressure: number;
    heightFactor: number;
    actorRadius: number;
    actorHeight: number;
    actorBottomHeight: number;
    actorPressure: number;
    actorSoftness: number;
    grassReactHeight: number;
    heightOverlap: number;
};

type MutableGrassResolvedEnergyContact = {
    -readonly [Key in keyof GrassResolvedEnergyContact]: GrassResolvedEnergyContact[Key];
};

const EPS = 0.00001;
const PULSE_SEED_FRESH_TIME = 0.12;

const makeEmptyTexture = () => {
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

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const smoothstep01 = (edge0: number, edge1: number, x: number) => {
    if (Math.abs(edge1 - edge0) <= EPS) {
        return x >= edge1 ? 1 : 0;
    }
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
};

const easeOutCubic01 = (t: number) => {
    const c = 1 - clamp01(t);
    return 1 - c * c * c;
};

const easeInOutSine01 = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));

const hash12 = (x: number, y: number) => {
    const dot = x * 127.1 + y * 311.7;
    return ((Math.sin(dot) * 43758.5453123) % 1 + 1) % 1;
};

const closeTailFromTime = (closeTime: number) => {
    if (closeTime <= EPS) return 0.0;
    return Math.max(0.22, Math.min(1.5, closeTime * 0.04));
};

const effectiveCloseDuration = (closeTime: number) => {
    if (closeTime <= EPS) return 0.0;
    return closeTime + closeTailFromTime(closeTime);
};

const fadeFromAge = (age: number, closeTime: number) => {
    const safeAge = Math.max(0, age);
    if (closeTime <= EPS) {
        return safeAge <= EPS ? 1.0 : 0.0;
    }
    return 1.0 - easeInOutSine01(safeAge / effectiveCloseDuration(closeTime));
};

const strengthFromPeakAge = (peak: number, age: number, closeTime: number) => {
    const safePeak = Math.max(0, peak);
    if (safePeak <= EPS) return 0.0;
    return safePeak * fadeFromAge(age, closeTime);
};

const revisitBlendFromAge = (age: number, openTime: number, closeTime: number) => {
    const safeAge = Math.max(0.0, age);
    const start = Math.max(0.03, openTime * 0.35);
    const end = Math.max(start + 0.05, Math.min(Math.max(start + 0.05, closeTime * 0.16), 0.45));
    return smoothstep01(start, end, safeAge);
};

const approachValue = (current: number, target: number, timeSec: number, deltaTime: number) => {
    const safeCurrent = clamp01(current);
    const safeTarget = clamp01(target);
    if (Math.abs(safeTarget - safeCurrent) <= EPS) {
        return safeTarget;
    }
    if (timeSec <= EPS) {
        return safeTarget;
    }
    const stepT = Math.min(deltaTime / timeSec, 1.0);
    return safeCurrent + (safeTarget - safeCurrent) * easeOutCubic01(stepT);
};

const approachDirection = (
    currentX: number,
    currentY: number,
    targetX: number,
    targetY: number,
    timeSec: number,
    deltaTime: number,
) => {
    const currentLen = Math.hypot(currentX, currentY);
    const targetLen = Math.hypot(targetX, targetY);
    if (targetLen <= EPS) {
        return currentLen > EPS
            ? { x: currentX / currentLen, y: currentY / currentLen }
            : { x: 0.0, y: -1.0 };
    }
    const normTargetX = targetX / targetLen;
    const normTargetY = targetY / targetLen;
    if (currentLen <= EPS || timeSec <= EPS) {
        return { x: normTargetX, y: normTargetY };
    }

    const normCurrentX = currentX / currentLen;
    const normCurrentY = currentY / currentLen;
    const stepT = easeInOutSine01(Math.min(Math.max(0.0, deltaTime) / timeSec, 1.0));
    const currentAngle = Math.atan2(normCurrentY, normCurrentX);
    const targetAngle = Math.atan2(normTargetY, normTargetX);
    let deltaAngle = targetAngle - currentAngle;
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2.0;
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2.0;
    const nextAngle = currentAngle + deltaAngle * stepT;
    return { x: Math.cos(nextAngle), y: Math.sin(nextAngle) };
};

const heightReactFactor = (heightAboveSurface: number, reactHeight: number) => {
    const height = Math.max(0.0, heightAboveSurface);
    if (reactHeight <= EPS) {
        return height <= EPS ? 1.0 : 0.0;
    }
    return 1.0 - clamp01(height / reactHeight);
};

const encodeVecX = (value: number) => value * 0.5 + 0.5;
const encodeVecY = (value: number) => value * 0.5 + 0.5;

// Канал B атласа хранит уже вычисленную силу изгиба peak * fade(age):
// аппаратная билинейная фильтрация тогда непрерывна и в кадр смерти текселя.
// Канал A хранит только фактический контакт без predictive front и читается
// по центру texel (pulse/debug): целая часть — peak с шагом 1/255, дробная —
// age / INTERACTION_AGE_SCALE.
// Константа масштаба продублирована в grass vertex.glsl и iteraction_prev_frag.glsl.
const INTERACTION_AGE_SCALE = 256.0;
const packPeakAge = (peak: number, age: number) =>
    Math.round(clamp01(peak) * 255)
    + Math.min(Math.max(0, age) / INTERACTION_AGE_SCALE, 0.9995);

export class GrassInteractionField {
    private readonly _emptyTexture = makeEmptyTexture();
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
    private readonly _previewGrid = new LineSegments(
        new BufferGeometry(),
        new LineBasicMaterial({
            color: 0x6de8ff,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            depthTest: false,
        }),
    );
    private readonly _heightMeterRoot = new Group();
    private readonly _contactDebugView = new GrassInteractionContactDebugView(this._host);
    private readonly _heightMeterBack = new Mesh(
        new PlaneGeometry(0.065, 1, 1, 1),
        new MeshBasicMaterial({
            color: 0x10141a,
            transparent: true,
            opacity: 0.58,
            depthWrite: false,
            side: DoubleSide,
        }),
    );
    private readonly _heightMeterFill = new Mesh(
        new PlaneGeometry(0.038, 1, 1, 1),
        new MeshBasicMaterial({
            color: 0x24d7ff,
            transparent: true,
            opacity: 0.82,
            depthWrite: false,
            side: DoubleSide,
        }),
    );
    private readonly _heightMeterMarker = new Mesh(
        new PlaneGeometry(0.11, 0.028, 1, 1),
        new MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
            side: DoubleSide,
        }),
    );
    private readonly _tmpPreviewWorld = new Vector3();
    private readonly _tmpPreviewGround = new Vector3();
    private readonly _tmpMeterRight = new Vector3();
    private readonly _tmpCurrent = new Vector2();
    private readonly _tmpPrev = new Vector2();
    private readonly _tmpSegmentStart = new Vector2();
    private readonly _tmpSegmentEnd = new Vector2();
    private readonly _tmpSegmentDir = new Vector2(0, 1);
    private readonly _tmpWindowMin = new Vector2();
    private readonly _tmpWindowMax = new Vector2();
    private readonly _tmpClosest = new Vector2();
    private readonly _tmpLocal = new Vector2();
    private readonly _tmpMixedDir = new Vector2();

    private _trailTexture: DataTexture | Texture = this._emptyTexture;
    private _trailTextureData: Float32Array | null = null;
    private _textureResolution = 0;
    private _windowSize = 1;
    private _windowChunks = 1;
    private _chunkResolution = 0;
    private _chunkSize = 1;
    private _prevHeroField: Vector2 | null = null;
    private _placementDiscontinuityPending = false;
    private _windowCenterField: Vector2 | null = null;
    private _windowCenterChunkX: number | null = null;
    private _windowCenterChunkZ: number | null = null;
    private _atlasSlotKeys: Array<string | null> = [];
    private _atlasSlotOccupied = new Uint8Array(0);
    private _lastAtlasUpdateMode: GrassTrailAtlasUpdateMode = "full_atlas";
    private _lastContactDir = new Vector2(0, 1);
    private readonly _trailChunks = new Map<string, TrailChunkState>();
    private _showHeightMeter = false;
    private _collectPulseMetrics = false;
    private _collectAtlasMetrics = false;
    private _debugMapEnabled = false;
    private _lastPulseEnabled = false;
    private _lastPulseModePress = true;
    private _lastPulsePressureMin = 0.08;
    private _lastPulsePressureMax = 0.2;
    private _lastPulseTravelTime = 0.55;
    private _lastPulseFadeTime = 0.85;
    private _lastPulseSoftness = 0.1;
    private _lastCloseTime = 3.5;
    private _lastContactElapsed = Number.NEGATIVE_INFINITY;
    private _frameContactStrength = 0;
    private _sharedDebugGizmoActive = false;
    private readonly _pulseSeeds: number[] = [];
    private readonly _resolvedEnergyContact: MutableGrassResolvedEnergyContact = {
        revision: 0,
        available: false,
        active: false,
        unavailableReason: "Grass Interaction has not published a contact sample",
        worldPosition: new Vector3(),
        forward: new Vector3(0, 0, 1),
        fieldX: 0,
        fieldZ: 0,
        chunkX: 0,
        chunkZ: 0,
        radius: 0,
        softness: 0,
        pressure: 0,
        strength: 0,
        speed: 0,
    };
    readonly debugState: TrailDebugState = {
        speed: 0,
        speed_blend: 0,
        height_above: 0,
        height_factor: 0,
        actor_radius: 0,
        actor_height: 0,
        actor_bottom_h: 0,
        actor_pressure: 0,
        actor_softness: 0,
        resolved_radius: 0,
        resolved_softness: 0,
        resolved_pressure: 0,
        grass_react_h: 0,
        height_overlap: 0,
        stamp_force: 0,
        contact_age: 0,
        contact_close_k: 0,
        contact_close_duration: 0,
        contact_history_active: 0,
        static_hold: 0,
        front_len: 0,
        front_dir_x: 0,
        front_dir_z: 0,
        pulse_enabled: 0,
        pulse_peak: 0,
        pulse_pressure_k: 0,
        pulse_age: 0,
        pulse_fill: 0,
        pulse_bend_applied: 0,
        pulse_output: 0,
        pulse_pixels: 0,
        contact_field_x: 0,
        contact_field_z: 0,
        mesh_field_x: 0,
        mesh_field_z: 0,
        window_field_x: 0,
        window_field_z: 0,
        flow_x: 0,
        flow_z: 0,
        carrier_contact_x: 0,
        carrier_contact_z: 0,
        center_legacy_x: 0,
        center_legacy_z: 0,
        center_carrier_x: 0,
        center_carrier_z: 0,
        local_legacy_x: 0,
        local_legacy_z: 0,
        local_carrier_x: 0,
        local_carrier_z: 0,
        interaction_root_x: 0,
        interaction_root_z: 0,
        root_delta_x: 0,
        root_delta_z: 0,
        root_delta_len: 0,
        center_delta_x: 0,
        center_delta_z: 0,
        center_delta_len: 0,
        grass_window: 0,
        trail_window: 0,
        window_ratio: 1,
        atlas_mode: 0,
        atlas_requested_resolution: 0,
        atlas_resolution: 0,
        atlas_chunk_resolution: 0,
        atlas_retained_chunks: 0,
        atlas_visible_chunks: 0,
        atlas_dirty_chunks: 0,
        atlas_pixels_written: 0,
        atlas_upload_kb: 0,
        atlas_compose_ms: 0,
    };

    constructor(private readonly _host: Group) {
        this._previewMesh.visible = false;
        this._previewMesh.frustumCulled = false;
        this._previewMesh.rotation.x = Math.PI * 0.5;
        this._host.add(this._previewMesh);
        this._previewGrid.visible = false;
        this._previewGrid.frustumCulled = false;
        this._previewGrid.renderOrder = 11;
        this._host.add(this._previewGrid);

        this._heightMeterRoot.visible = false;
        this._contactDebugView.hide();
        this._heightMeterRoot.frustumCulled = false;
        this._heightMeterBack.renderOrder = 8;
        this._heightMeterFill.renderOrder = 9;
        this._heightMeterMarker.renderOrder = 10;
        this._heightMeterBack.position.y = 0.5;
        this._heightMeterFill.position.y = 0.5;
        this._heightMeterRoot.add(this._heightMeterBack);
        this._heightMeterRoot.add(this._heightMeterFill);
        this._heightMeterRoot.add(this._heightMeterMarker);
        this._host.add(this._heightMeterRoot);
    }

    get texture() {
        return this._trailTexture;
    }

    /** Канонический production-контакт; debug views только отражают это состояние. */
    getResolvedEnergyContact(): Readonly<GrassResolvedEnergyContact> {
        return this._resolvedEnergyContact;
    }

    private _clearResolvedEnergyContact(unavailableReason: string) {
        const contact = this._resolvedEnergyContact;
        contact.revision++;
        contact.available = false;
        contact.active = false;
        contact.unavailableReason = unavailableReason;
        contact.worldPosition.set(0, 0, 0);
        contact.forward.set(0, 0, 1);
        contact.fieldX = 0;
        contact.fieldZ = 0;
        contact.chunkX = 0;
        contact.chunkZ = 0;
        contact.radius = 0;
        contact.softness = 0;
        contact.pressure = 0;
        contact.strength = 0;
        contact.speed = 0;
        this._frameContactStrength = 0;
    }

    private _publishResolvedEnergyContact(
        interactionState: GrassInteractionState,
        worldField: GrassWorldFieldPort,
        runtime: ResolvedInteractionContact,
        motionSpeed: number,
    ) {
        const contact = this._resolvedEnergyContact;
        contact.available = true;
        contact.active = this._frameContactStrength > EPS;
        contact.unavailableReason = null;
        contact.worldPosition.copy(interactionState.position);
        contact.forward.copy(interactionState.forward);
        contact.fieldX = this._tmpCurrent.x;
        contact.fieldZ = this._tmpCurrent.y;
        contact.chunkX = worldField.generator.getChunkIndex(contact.fieldX, this._chunkSize);
        contact.chunkZ = worldField.generator.getChunkIndex(contact.fieldZ, this._chunkSize);
        contact.radius = runtime.radius;
        contact.softness = runtime.softness;
        contact.pressure = runtime.pressure;
        contact.strength = this._frameContactStrength;
        contact.speed = motionSpeed;
    }

    getWindowCenterField(out: Vector2 = new Vector2()) {
        if (!this._windowCenterField) {
            return out.set(0, 0);
        }
        return out.copy(this._windowCenterField);
    }

    getTexelSize(out: Vector2 = new Vector2()) {
        const texel = 1 / Math.max(1, this._textureResolution || 1);
        return out.set(texel, texel);
    }

    getPulseSeeds(): GrassPulseSeedBuffer {
        return this._pulseSeeds;
    }

    getDebugSnapshot(): GrassInteractionDebugSnapshot | null {
        if (!this._debugMapEnabled || !this._trailTextureData || !this._windowCenterField) return null;
        return {
            centerFieldX: this._windowCenterField.x,
            centerFieldZ: this._windowCenterField.y,
            worldSize: this._windowSize,
            resolution: this._textureResolution,
            chunkSize: this._chunkSize,
            windowChunks: this._windowChunks,
            contactActive: this.debugState.stamp_force > EPS,
            contactFieldX: this.debugState.contact_field_x,
            contactFieldZ: this.debugState.contact_field_z,
            contactRadius: this.debugState.resolved_radius,
            atlasMode: this._lastAtlasUpdateMode,
        };
    }

    sampleDebugPacked(fieldX: number, fieldZ: number) {
        if (!this._debugMapEnabled || !this._trailTextureData || !this._windowCenterField) return 0;
        const minX = this._windowCenterField.x - this._windowSize * 0.5;
        const minZ = this._windowCenterField.y - this._windowSize * 0.5;
        const x = Math.floor((fieldX - minX) / this._windowSize * this._textureResolution);
        const z = Math.floor((fieldZ - minZ) / this._windowSize * this._textureResolution);
        if (x < 0 || x >= this._textureResolution || z < 0 || z >= this._textureResolution) return 0;

        const offset = (z * this._textureResolution + x) * 4;
        // Контракт атласа: B — изгиб, A — peak/age фактического контакта.
        const strength = clamp01(this._trailTextureData[offset + 2]);
        const packed = Math.max(0, this._trailTextureData[offset + 3]);
        const peak = clamp01(Math.floor(packed) / 255);
        const age = (packed - Math.floor(packed)) * INTERACTION_AGE_SCALE;
        const trail = peak > EPS;
        const fresh = trail && age <= PULSE_SEED_FRESH_TIME;
        const pressureByte = Math.round(peak * 255);
        const appliedByte = Math.round(strength * 255);
        let pulseOutput = 0;
        const pressureK = evaluateGrassPressure(peak, {
            min: this._lastPulsePressureMin,
            max: this._lastPulsePressureMax,
        });
        if (this._lastPulseEnabled && this._lastPulseModePress) {
            // Press: закраска = текущая применённая сила изгиба (B) под
            // гейтом фактического контакта — та же формула, что в шейдере.
            pulseOutput = trail
                ? evaluateGrassPressure(strength, {
                    min: this._lastPulsePressureMin,
                    max: this._lastPulsePressureMax,
                })
                : 0;
        } else if (this._lastPulseEnabled && pressureK > EPS) {
            const fade = this._lastPulseFadeTime <= EPS
                ? (age < this._lastPulseTravelTime ? 1 : 0)
                : 1 - smoothstep01(
                    this._lastPulseTravelTime,
                    this._lastPulseTravelTime + this._lastPulseFadeTime,
                    age,
                );
            const travelK = clamp01(pressureK + age / this._lastPulseTravelTime);
            pulseOutput = pressureK * fade * this._averageVerticalFill(
                1 - travelK,
                this._lastPulseSoftness,
            );
        }
        const outputByte = Math.round(clamp01(pulseOutput) * 255);
        const flags = (trail ? 1 : 0) | (fresh ? 2 : 0);
        return (flags | (pressureByte << 8) | (outputByte << 16) | (appliedByte << 24)) >>> 0;
    }

    private _averageVerticalFill(front: number, softness: number) {
        const safeSoftness = Math.max(0.001, softness);
        let sum = 0;
        for (let index = 0; index <= 4; index++) {
            const frc = index * 0.25;
            sum += smoothstep01(front - safeSoftness, front, frc);
        }
        return sum / 5;
    }

    setDebugUiState(state: { showHeightMeter?: boolean }) {
        this._showHeightMeter = state.showHeightMeter === true;
    }

    /**
     * Датум-сплит с общим scene host: host рисует sparse линии/gauges, а
     * градиентные Pressure dome / Stamp gradient остаются у Contact Footprint
     * view — эти датумы host не публикует, дублирования нет.
     */
    setSharedDebugGizmoActive(active: boolean) {
        this._sharedDebugGizmoActive = active === true;
        this._contactDebugView.setSharedGizmoActive(this._sharedDebugGizmoActive);
    }

    setPulseMetricsEnabled(enabled: boolean) {
        this._collectPulseMetrics = enabled === true;
        if (this._collectPulseMetrics) return;
        this.debugState.pulse_peak = 0;
        this.debugState.pulse_pressure_k = 0;
        this.debugState.pulse_age = 0;
        this.debugState.pulse_fill = 0;
        this.debugState.pulse_bend_applied = 0;
        this.debugState.pulse_output = 0;
        this.debugState.pulse_pixels = 0;
    }

    setAtlasMetricsEnabled(enabled: boolean) {
        this._collectAtlasMetrics = enabled === true;
        if (this._collectAtlasMetrics) return;
        this.debugState.atlas_compose_ms = 0;
    }

    /**
     * Direct placement is a discontinuity, not a travelled segment. The next
     * update stamps pressure at the new Hero position without allocating the
     * chunk rectangle between the old and new canonical addresses.
     */
    markHeroPlacementDiscontinuity() {
        this._placementDiscontinuityPending = true;
        this._prevHeroField = null;
    }

    reset() {
        this._clearResolvedEnergyContact("Grass Interaction is inactive");
        this._prevHeroField = null;
        this._placementDiscontinuityPending = false;
        this._windowCenterField = null;
        this._windowCenterChunkX = null;
        this._windowCenterChunkZ = null;
        this._lastContactDir.set(0, 1);
        this._lastContactElapsed = Number.NEGATIVE_INFINITY;
        this._previewMesh.visible = false;
        this._previewGrid.visible = false;
        this._heightMeterRoot.visible = false;
        this._contactDebugView.hide();
        this._trailChunks.clear();
        this._atlasSlotKeys.length = 0;
        this._atlasSlotOccupied = new Uint8Array(0);
        this._pulseSeeds.length = 0;
        this._debugMapEnabled = false;
        this._lastPulseEnabled = false;
        this._trailTexture = this._emptyTexture;
        this._trailTextureData = null;
        this._textureResolution = 0;
        this._windowSize = 1;
        this._windowChunks = 1;
        this._chunkResolution = 0;
        this.debugState.atlas_retained_chunks = 0;
        this.debugState.atlas_visible_chunks = 0;
        this.debugState.atlas_dirty_chunks = 0;
        this.debugState.atlas_pixels_written = 0;
        this.debugState.atlas_upload_kb = 0;
        this.debugState.atlas_compose_ms = 0;
        this.debugState.pulse_enabled = 0;
        this.debugState.pulse_peak = 0;
        this.debugState.pulse_pressure_k = 0;
        this.debugState.pulse_age = 0;
        this.debugState.pulse_fill = 0;
        this.debugState.pulse_bend_applied = 0;
        this.debugState.pulse_output = 0;
        this.debugState.pulse_pixels = 0;
        this.debugState.contact_age = 0;
        this.debugState.contact_close_k = 0;
        this.debugState.contact_close_duration = 0;
        this.debugState.contact_history_active = 0;
    }

    dispose() {
        if (this._trailTexture instanceof DataTexture && this._trailTexture !== this._emptyTexture) {
            this._trailTexture.dispose();
        }
        this._previewMesh.geometry.dispose();
        this._previewMaterial.dispose();
        this._previewMesh.removeFromParent();
        this._previewGrid.geometry.dispose();
        (this._previewGrid.material as LineBasicMaterial).dispose();
        this._previewGrid.removeFromParent();
        this._heightMeterBack.geometry.dispose();
        (this._heightMeterBack.material as MeshBasicMaterial).dispose();
        this._heightMeterFill.geometry.dispose();
        (this._heightMeterFill.material as MeshBasicMaterial).dispose();
        this._heightMeterMarker.geometry.dispose();
        (this._heightMeterMarker.material as MeshBasicMaterial).dispose();
        this._heightMeterRoot.removeFromParent();
        this._contactDebugView.dispose();
        this._emptyTexture.dispose();
        this._trailChunks.clear();
    }

    update(
        _renderer: WebGLRenderer,
        delta: number,
        elapsed: number,
        interactionState: GrassInteractionState | null,
        worldField: GrassWorldFieldPort,
        windowSize: number,
        interactionConfig: GrassTrailConfig,
        grassHeight = 0.35,
    ) {
        const safeWindow = Math.max(1, Number(windowSize) || 1);
        const safeResolution = this._normalizeResolution(interactionConfig?.resolution);
        const chunkSize = Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1);
        const windowChunks = Math.max(1, Math.round(safeWindow / chunkSize));
        const chunkResolution = Math.max(8, Math.round(safeResolution / windowChunks));
        const atlasUpdateMode = interactionConfig.atlas_update_mode === "dirty_chunks"
            ? "dirty_chunks"
            : "full_atlas";

        if (!interactionConfig?.enabled) {
            this.reset();
            return;
        }
        this._clearResolvedEnergyContact("No Grass contact producer attached");

        if (
            this._windowChunks !== windowChunks ||
            Math.abs(this._windowSize - safeWindow) > EPS ||
            this._chunkResolution !== chunkResolution ||
            Math.abs(this._chunkSize - chunkSize) > EPS
        ) {
            this._windowSize = safeWindow;
            this._windowChunks = windowChunks;
            this._chunkResolution = chunkResolution;
            this._chunkSize = chunkSize;
            this._prevHeroField = null;
            this._placementDiscontinuityPending = false;
            this._windowCenterField = null;
            this._windowCenterChunkX = null;
            this._windowCenterChunkZ = null;
            this._rebuildAtlasTexture(chunkResolution * windowChunks);
            this._rebuildPreviewGrid(windowChunks);
            this._trailChunks.clear();
        } else {
            this._ensureAtlasTexture(chunkResolution * windowChunks);
        }

        if (atlasUpdateMode !== this._lastAtlasUpdateMode) {
            this._lastAtlasUpdateMode = atlasUpdateMode;
            this._resetAtlasSlots();
        }

        this._pulseSeeds.length = 0;
        this.debugState.atlas_mode = atlasUpdateMode === "dirty_chunks" ? 1 : 0;
        this.debugState.atlas_requested_resolution = safeResolution;
        this.debugState.atlas_resolution = this._textureResolution;
        this.debugState.atlas_chunk_resolution = this._chunkResolution;

        this.debugState.speed = 0;
        this.debugState.speed_blend = 0;
        this.debugState.height_above = 0;
        this.debugState.height_factor = 0;
        this.debugState.actor_radius = 0;
        this.debugState.actor_height = 0;
        this.debugState.actor_bottom_h = 0;
        this.debugState.actor_pressure = 0;
        this.debugState.actor_softness = 0;
        this.debugState.resolved_radius = Math.max(0.001, Number(interactionConfig.radius) || 0);
        this.debugState.resolved_softness = Math.max(0.001, Number(interactionConfig.softness) || 0);
        this.debugState.resolved_pressure = Math.max(0.0, Number(interactionConfig.pressure) || 0);
        this.debugState.grass_react_h = Math.max(0.0, Number(interactionConfig.react_height) || 0);
        this.debugState.height_overlap = 0;
        this.debugState.stamp_force = 0;
        this.debugState.static_hold = 0;
        this.debugState.front_len = 0;
        this.debugState.front_dir_x = 0;
        this.debugState.front_dir_z = 0;

        if (interactionState) {
            const contactRuntime = this._resolveContactRuntime(interactionState, interactionConfig, grassHeight);
            worldField.worldToDataFieldPosition(interactionState.position, this._tmpCurrent);
            this._updateWindowCenter(worldField, this._tmpCurrent);
            const placementDiscontinuity = this._placementDiscontinuityPending;
            this._placementDiscontinuityPending = false;

            if (!this._prevHeroField) {
                this._prevHeroField = this._tmpCurrent.clone();
            }

            this._tmpPrev.copy(this._prevHeroField);
            const motionLen = this._tmpCurrent.distanceTo(this._tmpPrev);
            const positionMoved = motionLen > 0.0001;
            const measuredMotionSpeed = positionMoved && delta > EPS ? motionLen / delta : 0.0;
            // Canonical placement publishes an already capped observation. Use
            // it instead of reconstructing an unbounded warp speed from the
            // discontinuous old/new field positions.
            const motionSpeed = interactionState.placementActive
                ? Math.max(0, Number(interactionState.speed) || 0)
                : measuredMotionSpeed;
            const hasMotion = positionMoved || motionSpeed > 0.0001;
            const speedBlend = smoothstep01(
                interactionConfig.speed_range.min,
                Math.max(interactionConfig.speed_range.min + EPS, interactionConfig.speed_range.max),
                motionSpeed
            );
            this.debugState.speed = motionSpeed;
            this.debugState.speed_blend = speedBlend;
            this.debugState.height_above = contactRuntime.actorBottomHeight;
            this.debugState.static_hold = hasMotion ? 0 : 1;

            const placementVelocity = interactionState.placementActive
                ? interactionState.velocity
                : null;
            if (
                placementVelocity
                && placementVelocity.x * placementVelocity.x
                    + placementVelocity.z * placementVelocity.z > EPS
            ) {
                this._tmpSegmentDir.set(placementVelocity.x, placementVelocity.z).normalize();
            } else {
                this._tmpSegmentDir.set(interactionState.forward.x, interactionState.forward.z);
                if (this._tmpSegmentDir.lengthSq() > EPS) {
                    this._tmpSegmentDir.normalize();
                } else if (positionMoved) {
                    this._tmpSegmentDir.copy(this._tmpCurrent).sub(this._tmpPrev).normalize();
                } else {
                    this._tmpSegmentDir.copy(this._lastContactDir);
                    if (this._tmpSegmentDir.lengthSq() <= EPS) {
                        this._tmpSegmentDir.set(0, 1);
                    }
                }
            }

            // Упреждающий фронт: зона speed * front_fade перед героем разгорается
            // заранее, поэтому длительность разгорания края не зависит от скорости.
            // Абсолютный предел ограничивает CPU-стоимость на warp-скоростях.
            const frontLength = hasMotion
                ? Math.min(3.0, motionSpeed * Math.max(0, Number(interactionConfig.front_fade) || 0))
                : 0.0;
            this.debugState.front_len = frontLength;
            if (frontLength > EPS) {
                if (placementVelocity && this._tmpSegmentDir.lengthSq() > EPS) {
                    this._tmpMixedDir.copy(this._tmpSegmentDir);
                } else if (positionMoved) {
                    this._tmpMixedDir.copy(this._tmpCurrent).sub(this._tmpPrev).normalize();
                } else {
                    this._tmpMixedDir.copy(this._tmpSegmentDir);
                }
                this.debugState.front_dir_x = this._tmpMixedDir.x;
                this.debugState.front_dir_z = this._tmpMixedDir.y;
            }

            if (hasMotion) {
                this._lastContactDir.copy(this._tmpSegmentDir);
            } else if (this._lastContactDir.lengthSq() <= EPS) {
                this._lastContactDir.copy(this._tmpSegmentDir);
            } else {
                const staticTurnTime = Math.max(0.18, interactionConfig.open * 2.0 + 0.12);
                const turnT = staticTurnTime <= EPS
                    ? 1.0
                    : easeOutCubic01(Math.min(Math.max(0.0, delta) / staticTurnTime, 1.0));
                this._tmpMixedDir.copy(this._lastContactDir).lerp(this._tmpSegmentDir, turnT);
                if (this._tmpMixedDir.lengthSq() > EPS) {
                    this._tmpMixedDir.normalize();
                    this._lastContactDir.copy(this._tmpMixedDir);
                }
            }
            this._tmpSegmentDir.copy(this._lastContactDir);

            if (positionMoved && !placementDiscontinuity) {
                this._tmpSegmentStart.copy(this._tmpPrev);
                this._tmpSegmentEnd.copy(this._tmpCurrent);
            } else {
                this._tmpSegmentStart.copy(this._tmpCurrent);
                this._tmpSegmentEnd.copy(this._tmpCurrent);
            }

            this._stampSegment(
                this._tmpSegmentStart,
                this._tmpSegmentEnd,
                this._tmpSegmentDir.x,
                this._tmpSegmentDir.y,
                !hasMotion,
                speedBlend,
                frontLength,
                contactRuntime,
                delta,
                elapsed,
                interactionConfig,
                worldField,
            );
            if (this._frameContactStrength > EPS) this._lastContactElapsed = elapsed;

            if (
                interactionConfig.pulse.island.enabled === true
                && evaluateGrassPressure(
                    this._frameContactStrength,
                    interactionConfig.pulse.pressure_range,
                ) > EPS
            ) {
                this._pulseSeeds.push(
                    this._tmpCurrent.x,
                    this._tmpCurrent.y,
                    this._frameContactStrength,
                    0,
                );
            }

            this._publishResolvedEnergyContact(
                interactionState,
                worldField,
                contactRuntime,
                motionSpeed,
            );

            this._prevHeroField.copy(this._tmpCurrent);
        } else {
            this._prevHeroField = null;
            this._placementDiscontinuityPending = false;
        }

        const closeDuration = effectiveCloseDuration(interactionConfig.close);
        const contactAge = Number.isFinite(this._lastContactElapsed)
            ? Math.max(0, elapsed - this._lastContactElapsed)
            : 0;
        const historyActive = Number.isFinite(this._lastContactElapsed)
            && (closeDuration <= EPS ? contactAge <= EPS : contactAge < closeDuration);
        this.debugState.contact_age = contactAge;
        this.debugState.contact_close_k = historyActive && closeDuration > EPS
            ? clamp01(contactAge / closeDuration)
            : historyActive ? 0 : 1;
        this.debugState.contact_close_duration = closeDuration;
        this.debugState.contact_history_active = historyActive ? 1 : 0;

        this._composeAtlas(elapsed, interactionConfig, atlasUpdateMode);
        const pulseLifetime = interactionConfig.pulse.enabled && interactionConfig.pulse.mode !== "press"
            ? Math.max(0.0, interactionConfig.pulse.travel_time) + Math.max(0.0, interactionConfig.pulse.fade_time)
            : interactionConfig.pulse.island.enabled ? PULSE_SEED_FRESH_TIME : 0.0;
        this._pruneExpiredChunks(elapsed, interactionConfig.close, pulseLifetime);
        this.debugState.atlas_retained_chunks = this._trailChunks.size;
        this._syncPreview(worldField, interactionState, interactionConfig, this._windowSize);
    }

    private _normalizeResolution(value: unknown) {
        const n = Math.round(Number(value) || 256);
        return Math.max(32, Math.min(1024, n));
    }

    private _ensureAtlasTexture(resolution: number) {
        if (this._textureResolution === resolution && this._trailTextureData) {
            return;
        }
        this._rebuildAtlasTexture(resolution);
    }

    private _clearAtlasTextureData() {
        if (!this._trailTextureData) return;
        for (let i = 0; i < this._trailTextureData.length; i += 4) {
            this._trailTextureData[i] = 0.5;
            this._trailTextureData[i + 1] = 0.5;
            this._trailTextureData[i + 2] = 0.0;
            this._trailTextureData[i + 3] = 0.0;
        }
    }

    private _clearAtlasTile(tileX: number, tileZ: number) {
        if (!this._trailTextureData) return;
        const startX = tileX * this._chunkResolution;
        const startZ = tileZ * this._chunkResolution;
        for (let z = 0; z < this._chunkResolution; z++) {
            let index = ((startZ + z) * this._textureResolution + startX) * 4;
            const end = index + this._chunkResolution * 4;
            for (; index < end; index += 4) {
                this._trailTextureData[index] = 0.5;
                this._trailTextureData[index + 1] = 0.5;
                this._trailTextureData[index + 2] = 0;
                this._trailTextureData[index + 3] = 0;
            }
        }
    }

    private _resetAtlasSlots() {
        const count = Math.max(1, this._windowChunks * this._windowChunks);
        this._atlasSlotKeys = new Array<string | null>(count).fill(null);
        this._atlasSlotOccupied = new Uint8Array(count);
    }

    private _rebuildAtlasTexture(resolution: number) {
        if (this._trailTexture instanceof DataTexture && this._trailTexture !== this._emptyTexture) {
            this._trailTexture.dispose();
        }

        this._textureResolution = Math.max(1, resolution);
        this._trailTextureData = new Float32Array(this._textureResolution * this._textureResolution * 4);
        this._clearAtlasTextureData();
        this._resetAtlasSlots();
        const texture = new DataTexture(
            this._trailTextureData,
            this._textureResolution,
            this._textureResolution,
            RGBAFormat,
            FloatType,
        );
        texture.wrapS = ClampToEdgeWrapping;
        texture.wrapT = ClampToEdgeWrapping;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        texture.flipY = false;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        this._trailTexture = texture;
    }

    private _rebuildPreviewGrid(windowChunks: number) {
        const safeChunks = Math.max(1, Math.round(windowChunks));
        const positions: number[] = [];
        for (let i = 0; i <= safeChunks; i++) {
            const offset = i / safeChunks - 0.5;
            positions.push(offset, 0, -0.5, offset, 0, 0.5);
            positions.push(-0.5, 0, offset, 0.5, 0, offset);
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._previewGrid.geometry.dispose();
        this._previewGrid.geometry = geometry;
    }

    private _updateWindowCenter(worldField: GrassWorldFieldPort, currentField: Vector2) {
        const chunkX = worldField.generator.getChunkIndex(currentField.x, this._chunkSize);
        const chunkZ = worldField.generator.getChunkIndex(currentField.y, this._chunkSize);

        if (this._windowCenterChunkX == null || this._windowCenterChunkZ == null) {
            this._windowCenterChunkX = chunkX;
            this._windowCenterChunkZ = chunkZ;
        } else {
            const centerFieldX = this._windowCenterChunkX * this._chunkSize;
            const centerFieldZ = this._windowCenterChunkZ * this._chunkSize;
            if (Math.abs(currentField.x - centerFieldX) >= this._chunkSize) {
                this._windowCenterChunkX = chunkX;
            }
            if (Math.abs(currentField.y - centerFieldZ) >= this._chunkSize) {
                this._windowCenterChunkZ = chunkZ;
            }
        }

        if (!this._windowCenterField) {
            this._windowCenterField = new Vector2();
        }
        this._windowCenterField.set(
            this._windowCenterChunkX * this._chunkSize,
            this._windowCenterChunkZ * this._chunkSize,
        );
    }

    private _resolveContactRuntime(
        interactionState: GrassInteractionState,
        interactionConfig: GrassTrailConfig,
        grassHeight: number,
    ): ResolvedInteractionContact {
        const actorEnabled = interactionState.radius != null;
        const legacyBottomHeight = Math.max(0.0, Number(interactionState.heightAboveSurface) || 0.0);

        if (!actorEnabled) {
            const radius = Math.max(0.001, Number(interactionConfig.radius) || 0.001);
            const softness = Math.max(0.001, Number(interactionConfig.softness) || 0.001);
            const pressure = Math.max(0.0, Number(interactionConfig.pressure) || 0.0);
            const reactHeight = Math.max(0.0, Number(interactionConfig.react_height) || 0.0);
            const heightFactor = heightReactFactor(legacyBottomHeight, reactHeight);
            const runtime = {
                radius,
                softness,
                pressure,
                heightFactor,
                actorRadius: radius,
                actorHeight: 0,
                actorBottomHeight: legacyBottomHeight,
                actorPressure: 1,
                actorSoftness: softness,
                grassReactHeight: reactHeight,
                heightOverlap: reactHeight - legacyBottomHeight,
            };
            this._syncContactDebugState(runtime);
            return runtime;
        }

        const sharedPressure = Math.max(0.0, Number(interactionConfig.pressure) || 0.0);
        const footprintRadius = Math.max(0.001, Number(interactionConfig.radius) || 0.001);
        const footprintSoftness = Math.max(0.001, Number(interactionConfig.softness) || 0.001);
        const footprintReactHeight = Math.max(0.001, Number(interactionConfig.react_height) || 0.001);
        const actorRadius = Math.max(0.001, Number(interactionState.radius) || 0.001);
        const actorSoftness = Math.max(0.0001, Number(interactionState.softness) || actorRadius * 0.35);
        const actorPressureRaw = Number(interactionState.pressure);
        const actorPressure = Number.isFinite(actorPressureRaw) ? Math.max(0.0, actorPressureRaw) : 1.0;
        const radiusScaleRaw = Number(interactionConfig.actor_radius_scale);
        const heightScaleRaw = Number(interactionConfig.actor_height_scale);
        const pressureGainRaw = Number(interactionConfig.actor_pressure_gain);
        const softnessScaleRaw = Number(interactionConfig.actor_softness_scale);
        const radiusScale = Number.isFinite(radiusScaleRaw) ? Math.max(0.01, radiusScaleRaw) : 1.0;
        const heightScale = Number.isFinite(heightScaleRaw) ? Math.max(0.01, heightScaleRaw) : 1.0;
        const pressureGain = Number.isFinite(pressureGainRaw) ? Math.max(0.0, pressureGainRaw) : 1.0;
        const softnessScale = Number.isFinite(softnessScaleRaw) ? Math.max(0.01, softnessScaleRaw) : 1.0;
        const actorHeightRaw = Math.max(0.001, Number(interactionState.height) || 0.001);
        const actorHeight = actorHeightRaw * heightScale;
        const actorBottomHeight = Math.max(
            0.0,
            Number(interactionState.bottomHeightAboveSurface ?? interactionState.heightAboveSurface) || 0.0,
        );
        const grassReactHeight = Math.max(
            0.001,
            Number(grassHeight) || 0.0,
            footprintReactHeight,
            actorHeight,
        );
        const heightOverlap = grassReactHeight - actorBottomHeight;
        const heightFactor = heightReactFactor(actorBottomHeight, grassReactHeight);
        const runtime = {
            // Contact Footprint is a real lower bound. Actor multipliers calibrate
            // the producer collider and must not shrink the consumer below it.
            radius: Math.max(footprintRadius, actorRadius * radiusScale),
            softness: Math.max(footprintSoftness, actorSoftness * softnessScale),
            pressure: Math.max(
                0.0,
                sharedPressure * pressureGain * actorPressure,
            ),
            heightFactor,
            actorRadius,
            actorHeight,
            actorBottomHeight,
            actorPressure,
            actorSoftness,
            grassReactHeight,
            heightOverlap,
        };
        this._syncContactDebugState(runtime);
        return runtime;
    }

    private _syncContactDebugState(runtime: ResolvedInteractionContact) {
        this.debugState.height_factor = Math.max(this.debugState.height_factor, runtime.heightFactor);
        this.debugState.actor_radius = runtime.actorRadius;
        this.debugState.actor_height = runtime.actorHeight;
        this.debugState.actor_bottom_h = runtime.actorBottomHeight;
        this.debugState.actor_pressure = runtime.actorPressure;
        this.debugState.actor_softness = runtime.actorSoftness;
        this.debugState.resolved_radius = runtime.radius;
        this.debugState.resolved_softness = runtime.softness;
        this.debugState.resolved_pressure = runtime.pressure;
        this.debugState.grass_react_h = runtime.grassReactHeight;
        this.debugState.height_overlap = runtime.heightOverlap;
    }

    private _stampSegment(
        from: Vector2,
        to: Vector2,
        staticDirX: number,
        staticDirY: number,
        isStaticHold: boolean,
        speedBlend: number,
        frontLength: number,
        contactRuntime: ResolvedInteractionContact,
        delta: number,
        elapsed: number,
        interactionConfig: GrassTrailConfig,
        worldField: GrassWorldFieldPort,
    ) {
        const margin = Math.max(0.02, contactRuntime.radius + contactRuntime.softness + contactRuntime.radius * interactionConfig.scatter + frontLength);
        const minX = Math.min(from.x, to.x) - margin;
        const maxX = Math.max(from.x, to.x) + margin;
        const minZ = Math.min(from.y, to.y) - margin;
        const maxZ = Math.max(from.y, to.y) + margin;

        const chunkMinX = worldField.generator.getChunkIndex(minX, this._chunkSize);
        const chunkMaxX = worldField.generator.getChunkIndex(maxX, this._chunkSize);
        const chunkMinZ = worldField.generator.getChunkIndex(minZ, this._chunkSize);
        const chunkMaxZ = worldField.generator.getChunkIndex(maxZ, this._chunkSize);

        for (let chunkZ = chunkMinZ; chunkZ <= chunkMaxZ; chunkZ++) {
            for (let chunkX = chunkMinX; chunkX <= chunkMaxX; chunkX++) {
                const chunk = this._getOrCreateTrailChunk(chunkX, chunkZ);
                this._stampIntoChunk(chunk, from, to, staticDirX, staticDirY, isStaticHold, speedBlend, frontLength, contactRuntime, delta, elapsed, interactionConfig);
            }
        }
    }

    private _getOrCreateTrailChunk(chunkX: number, chunkZ: number) {
        const key = `${chunkX}:${chunkZ}`;
        const prev = this._trailChunks.get(key);
        if (prev && prev.resolution === this._chunkResolution && Math.abs(prev.size - this._chunkSize) <= EPS) {
            return prev;
        }

        const half = this._chunkSize * 0.5;
        const chunk: TrailChunkState = {
            key,
            chunkX,
            chunkZ,
            centerX: chunkX * this._chunkSize,
            centerZ: chunkZ * this._chunkSize,
            size: this._chunkSize,
            resolution: this._chunkResolution,
            px: this._chunkSize / this._chunkResolution,
            data: new Float32Array(this._chunkResolution * this._chunkResolution * 4),
            contactData: new Float32Array(this._chunkResolution * this._chunkResolution * 2),
            lastTouchedTime: 0,
        };

        this._trailChunks.set(key, chunk);
        return chunk;
    }

    private _stampIntoChunk(
        chunk: TrailChunkState,
        from: Vector2,
        to: Vector2,
        staticDirX: number,
        staticDirY: number,
        isStaticHold: boolean,
        speedBlend: number,
        frontLength: number,
        contactRuntime: ResolvedInteractionContact,
        delta: number,
        elapsed: number,
        interactionConfig: GrassTrailConfig,
    ) {
        const half = chunk.size * 0.5;
        const chunkMinX = chunk.centerX - half;
        const chunkMinZ = chunk.centerZ - half;

        const margin = Math.max(0.02, contactRuntime.radius + contactRuntime.softness + contactRuntime.radius * interactionConfig.scatter + frontLength);
        const bboxMinX = Math.max(chunkMinX, Math.min(from.x, to.x) - margin);
        const bboxMaxX = Math.min(chunkMinX + chunk.size, Math.max(from.x, to.x) + margin);
        const bboxMinZ = Math.max(chunkMinZ, Math.min(from.y, to.y) - margin);
        const bboxMaxZ = Math.min(chunkMinZ + chunk.size, Math.max(from.y, to.y) + margin);

        const startX = Math.max(0, Math.floor((bboxMinX - chunkMinX) / chunk.px));
        const endX = Math.min(chunk.resolution - 1, Math.ceil((bboxMaxX - chunkMinX) / chunk.px));
        const startZ = Math.max(0, Math.floor((bboxMinZ - chunkMinZ) / chunk.px));
        const endZ = Math.min(chunk.resolution - 1, Math.ceil((bboxMaxZ - chunkMinZ) / chunk.px));

        const heightFactor = contactRuntime.heightFactor;
        this.debugState.height_factor = Math.max(this.debugState.height_factor, heightFactor);
        if (heightFactor <= EPS) return;

        let touched = false;
        for (let iz = startZ; iz <= endZ; iz++) {
            const fieldZ = chunkMinZ + (iz + 0.5) * chunk.px;
            for (let ix = startX; ix <= endX; ix++) {
                const fieldX = chunkMinX + (ix + 0.5) * chunk.px;
                const sample = this._sampleStroke(fieldX, fieldZ, from, to, staticDirX, staticDirY, isStaticHold, speedBlend, frontLength, contactRuntime, interactionConfig);
                const bendStamp = clamp01(sample.strength * heightFactor * contactRuntime.pressure);
                if (bendStamp <= EPS) continue;
                const contactStamp = clamp01(sample.contactStrength * heightFactor * contactRuntime.pressure);
                this._frameContactStrength = Math.max(this._frameContactStrength, contactStamp);
                this.debugState.stamp_force = this._frameContactStrength;
                const dataIndex = (iz * chunk.resolution + ix) * 4;
                this._applyStampToPixel(
                    chunk.data,
                    dataIndex,
                    bendStamp,
                    sample.dirX,
                    sample.dirY,
                    isStaticHold,
                    delta,
                    elapsed,
                    interactionConfig,
                );
                if (contactStamp > EPS) {
                    const contactIndex = (iz * chunk.resolution + ix) * 2;
                    this._applyContactStampToPixel(
                        chunk.contactData,
                        contactIndex,
                        contactStamp,
                        delta,
                        elapsed,
                        interactionConfig,
                    );
                }
                touched = true;
            }
        }

        if (touched) {
            chunk.lastTouchedTime = Math.max(chunk.lastTouchedTime, elapsed);
        }
    }

    private _sampleStroke(
        x: number,
        z: number,
        from: Vector2,
        to: Vector2,
        staticDirX: number,
        staticDirY: number,
        isStaticHold: boolean,
        speedBlend: number,
        frontLength: number,
        contactRuntime: ResolvedInteractionContact,
        interactionConfig: GrassTrailConfig,
    ) {
        let segX = to.x - from.x;
        let segY = to.y - from.y;
        let segLen = Math.hypot(segX, segY);
        if (segLen > EPS) {
            segX /= segLen;
            segY /= segLen;
        }

        const jitter = (hash12(x * 0.21 + 17.31, z * 0.21 - 9.17) - 0.5) * 2.0;
        const radius = Math.max(0.001, contactRuntime.radius + jitter * contactRuntime.radius * interactionConfig.scatter);
        const edgeSoftness = Math.max(0.001, contactRuntime.softness);

        if (isStaticHold || segLen <= EPS) {
            const pointDx = x - from.x;
            const pointDz = z - from.y;
            const radial = Math.hypot(pointDx, pointDz);
            const mask = 1.0 - smoothstep01(radius, radius + edgeSoftness, radial);
            if (mask <= EPS) {
                return { dirX: 0, dirY: 0, strength: 0, contactStrength: 0 };
            }
            const staticLen = Math.hypot(staticDirX, staticDirY);
            const dirX = staticLen > EPS ? -staticDirX / staticLen : 0.0;
            const dirY = staticLen > EPS ? -staticDirY / staticLen : -1.0;
            return {
                dirX,
                dirY,
                strength: Math.max(0, mask),
                contactStrength: Math.max(0, mask),
            };
        }

        const rightX = segY;
        const rightY = -segX;
        const relX = x - from.x;
        const relY = z - from.y;
        const along = relX * segX + relY * segY;
        const localAlong = Math.max(0.0, Math.min(segLen, along));

        this._tmpClosest.set(
            from.x + segX * localAlong,
            from.y + segY * localAlong,
        );
        this._tmpLocal.set(x - this._tmpClosest.x, z - this._tmpClosest.y);
        const localY = this._tmpLocal.x * rightX + this._tmpLocal.y * rightY;
        const radial = this._tmpLocal.length();

        const contactMask = 1.0 - smoothstep01(radius, radius + edgeSoftness, radial);
        let mask = contactMask;
        if (frontLength > EPS) {
            const aheadDist = along - segLen;
            if (aheadDist > 0.0) {
                // Упреждающий фронт: перед героем маска спадает вдоль движения
                // на длине frontLength вместо короткой круглой «шапки» капсулы,
                // поэтому каждый пиксель разгорается за несколько кадров.
                const frontMask = (1.0 - smoothstep01(radius, radius + edgeSoftness, Math.abs(localY)))
                    * (1.0 - smoothstep01(0.0, frontLength, aheadDist));
                mask = Math.max(mask, frontMask);
            }
        }
        if (mask <= EPS) {
            return { dirX: 0, dirY: 0, strength: 0, contactStrength: 0 };
        }

        const lateralDirX = localY >= 0.0 ? rightX : -rightX;
        const lateralDirY = localY >= 0.0 ? rightY : -rightY;
        const classicCenterWidth = Math.max(0.001, radius * clamp01(interactionConfig.center_back));
        const classicLateralBlend = smoothstep01(
            classicCenterWidth,
            classicCenterWidth + Math.max(0.001, radius * 0.18),
            Math.abs(localY)
        );
        const classicBaseX = -segX;
        const classicBaseY = -segY;
        this._tmpMixedDir.set(
            classicBaseX + (lateralDirX - classicBaseX) * classicLateralBlend,
            classicBaseY + (lateralDirY - classicBaseY) * classicLateralBlend,
        );
        const classicLen = this._tmpMixedDir.length();
        const classicDirX = classicLen > EPS ? this._tmpMixedDir.x / classicLen : classicBaseX;
        const classicDirY = classicLen > EPS ? this._tmpMixedDir.y / classicLen : classicBaseY;

        const splitBlend = clamp01(interactionConfig.spread) * clamp01(speedBlend);
        const splitThinness = clamp01(interactionConfig.thinness);
        const splitCenterWidth = Math.max(0.001, radius * (0.30 + (0.04 - 0.30) * splitThinness));
        const splitLateralBlend = smoothstep01(
            splitCenterWidth,
            splitCenterWidth + Math.max(0.001, radius * 0.08),
            Math.abs(localY)
        );
        this._tmpMixedDir.set(
            -segX * 0.18 + lateralDirX * 0.98 * splitLateralBlend,
            -segY * 0.18 + lateralDirY * 0.98 * splitLateralBlend,
        );
        const splitLen = this._tmpMixedDir.length();
        const splitDirX = splitLen > EPS ? this._tmpMixedDir.x / splitLen : classicDirX;
        const splitDirY = splitLen > EPS ? this._tmpMixedDir.y / splitLen : classicDirY;

        const dirX = classicDirX + (splitDirX - classicDirX) * splitBlend;
        const dirY = classicDirY + (splitDirY - classicDirY) * splitBlend;
        const dirLen = Math.hypot(dirX, dirY);

        return {
            dirX: dirLen > EPS ? dirX / dirLen : classicDirX,
            dirY: dirLen > EPS ? dirY / dirLen : classicDirY,
            strength: Math.max(0, mask),
            contactStrength: Math.max(0, contactMask),
        };
    }

    private _applyStampToPixel(
        data: Float32Array,
        index: number,
        stamp: number,
        stampDirX: number,
        stampDirY: number,
        isStaticHold: boolean,
        delta: number,
        elapsed: number,
        interactionConfig: GrassTrailConfig,
    ) {
        const prevDirX = data[index];
        const prevDirY = data[index + 1];
        const prevPeak = Math.max(0.0, data[index + 2]);
        const prevTime = data[index + 3];
        const prevAge = prevPeak > EPS ? Math.max(0.0, elapsed - prevTime) : 0.0;
        const prevStrength = strengthFromPeakAge(prevPeak, prevAge, interactionConfig.close);

        // Непрерывный контакт не должен просаживать пиксель только потому,
        // что в этом кадре на него попал более слабый край маски.
        // Поэтому удержание считаем от уже видимой силы, а не от сырого stamp.
        const holdTarget = Math.max(prevStrength, clamp01(stamp));
        const revisitBlend = revisitBlendFromAge(prevAge, interactionConfig.open, interactionConfig.close);
        // Реальный повторный заход может углубить след поверх уже лежащей травы,
        // но это усиление должно быть bounded и не переписывать старую силу мгновенно.
        const additiveTarget = clamp01(holdTarget + stamp * revisitBlend);
        const targetPeak = Math.max(holdTarget, additiveTarget);
        const nextPeak = approachValue(prevStrength, targetPeak, interactionConfig.open, Math.max(0.0, delta));

        let nextDirX = stampDirX;
        let nextDirY = stampDirY;

        const prevDirLen = Math.hypot(prevDirX, prevDirY);
        const stampDirLen = Math.hypot(stampDirX, stampDirY);

        if (prevStrength > EPS && prevDirLen > EPS && stampDirLen > EPS) {
            const normPrevX = prevDirX / prevDirLen;
            const normPrevY = prevDirY / prevDirLen;
            const normStampX = stampDirX / stampDirLen;
            const normStampY = stampDirY / stampDirLen;
            const weightedTargetX = normPrevX * prevStrength + normStampX * stamp;
            const weightedTargetY = normPrevY * prevStrength + normStampY * stamp;
            const weightedTargetLen = Math.hypot(weightedTargetX, weightedTargetY);

            if (weightedTargetLen > EPS) {
                const targetDirX = weightedTargetX / weightedTargetLen;
                const targetDirY = weightedTargetY / weightedTargetLen;
                const staticHoldBias = isStaticHold ? smoothstep01(0.18, 0.92, prevStrength) : 0.0;
                const turnTime = Math.max(
                    EPS,
                    isStaticHold
                        ? Math.max(interactionConfig.turn, interactionConfig.open * (1.0 + staticHoldBias))
                        : Math.max(interactionConfig.open, interactionConfig.turn * 0.45)
                );
                const nextDir = approachDirection(
                    normPrevX,
                    normPrevY,
                    targetDirX,
                    targetDirY,
                    turnTime,
                    delta
                );
                nextDirX = nextDir.x;
                nextDirY = nextDir.y;
            } else {
                nextDirX = normPrevX;
                nextDirY = normPrevY;
            }
        } else if (prevStrength > EPS && prevDirLen > EPS) {
            nextDirX = prevDirX / prevDirLen;
            nextDirY = prevDirY / prevDirLen;
        }

        data[index] = nextDirX;
        data[index + 1] = nextDirY;
        data[index + 2] = clamp01(nextPeak);
        data[index + 3] = elapsed;
    }

    private _applyContactStampToPixel(
        data: Float32Array,
        index: number,
        stamp: number,
        delta: number,
        elapsed: number,
        interactionConfig: GrassTrailConfig,
    ) {
        const prevPeak = Math.max(0.0, data[index]);
        const prevTime = data[index + 1];
        const prevAge = prevPeak > EPS ? Math.max(0.0, elapsed - prevTime) : 0.0;
        const prevStrength = strengthFromPeakAge(prevPeak, prevAge, interactionConfig.close);
        const holdTarget = Math.max(prevStrength, clamp01(stamp));
        const revisitBlend = revisitBlendFromAge(prevAge, interactionConfig.open, interactionConfig.close);
        const targetPeak = clamp01(holdTarget + stamp * revisitBlend);
        const nextPeak = approachValue(
            prevStrength,
            Math.max(holdTarget, targetPeak),
            interactionConfig.open,
            Math.max(0.0, delta),
        );

        data[index] = clamp01(nextPeak);
        data[index + 1] = elapsed;
    }

    private _composeAtlas(
        elapsed: number,
        interactionConfig: GrassTrailConfig,
        atlasUpdateMode: GrassTrailAtlasUpdateMode,
    ) {
        const startedAt = this._collectAtlasMetrics && typeof performance !== "undefined"
            ? performance.now()
            : 0;
        const pulseEnabled = interactionConfig.pulse.enabled === true;
        const pulseModePress = interactionConfig.pulse.mode === "press";
        const pulsePressureMin = clamp01(interactionConfig.pulse.pressure_range.min);
        const pulsePressureMax = Math.max(
            pulsePressureMin + EPS,
            clamp01(interactionConfig.pulse.pressure_range.max),
        );
        const pulseTravelTime = Math.max(0.01, interactionConfig.pulse.travel_time);
        const pulseFadeTime = Math.max(0.0, interactionConfig.pulse.fade_time);
        // Press живёт часами bend (close) и не требует собственного хвоста;
        // отдельное удержание нужно только island-seed окну.
        const pulseLifetime = pulseEnabled
            ? pulseModePress
                ? (interactionConfig.pulse.island.enabled ? PULSE_SEED_FRESH_TIME : 0.0)
                : pulseTravelTime + pulseFadeTime
            : 0.0;
        this._debugMapEnabled = interactionConfig.pulse.debug_map_enabled === true;
        this._lastPulseEnabled = pulseEnabled;
        this._lastPulseModePress = pulseModePress;
        this._lastPulsePressureMin = pulsePressureMin;
        this._lastPulsePressureMax = pulsePressureMax;
        this._lastPulseTravelTime = pulseTravelTime;
        this._lastPulseFadeTime = pulseFadeTime;
        this._lastPulseSoftness = Math.max(0.001, interactionConfig.pulse.softness);
        this._lastCloseTime = interactionConfig.close;
        const closeTime = interactionConfig.close;
        const cleanupAge = Math.max(
            effectiveCloseDuration(closeTime) + closeTailFromTime(closeTime),
            pulseLifetime,
        );

        this.debugState.pulse_enabled = pulseEnabled ? 1 : 0;
        this.debugState.pulse_peak = 0;
        this.debugState.pulse_pressure_k = 0;
        this.debugState.pulse_age = 0;
        this.debugState.pulse_fill = 0;
        this.debugState.pulse_bend_applied = 0;
        this.debugState.pulse_output = 0;
        this.debugState.pulse_pixels = 0;
        this.debugState.atlas_visible_chunks = 0;
        this.debugState.atlas_dirty_chunks = 0;
        this.debugState.atlas_pixels_written = 0;
        this.debugState.atlas_upload_kb = 0;

        if (
            !this._trailTextureData
            || this._windowCenterChunkX == null
            || this._windowCenterChunkZ == null
        ) {
            this.debugState.atlas_compose_ms = 0;
            return;
        }

        const fullAtlas = atlasUpdateMode === "full_atlas";
        let atlasChanged = false;
        let dirtyChunks = 0;
        let pixelsWritten = 0;
        if (fullAtlas) {
            this._clearAtlasTextureData();
            atlasChanged = true;
            dirtyChunks = this._windowChunks * this._windowChunks;
            pixelsWritten = this._textureResolution * this._textureResolution;
        }

        const radius = Math.floor(this._windowChunks * 0.5);
        const tilePixels = this._chunkResolution * this._chunkResolution;
        for (let gz = 0; gz < this._windowChunks; gz++) {
            for (let gx = 0; gx < this._windowChunks; gx++) {
                const chunkX = this._windowCenterChunkX - radius + gx;
                const chunkZ = this._windowCenterChunkZ - radius + gz;
                const key = `${chunkX}:${chunkZ}`;
                const slotIndex = gz * this._windowChunks + gx;
                const chunk = this._trailChunks.get(key);
                let tileCleared = fullAtlas;

                if (!fullAtlas && this._atlasSlotKeys[slotIndex] !== key) {
                    this._clearAtlasTile(gx, gz);
                    this._atlasSlotKeys[slotIndex] = key;
                    this._atlasSlotOccupied[slotIndex] = 0;
                    tileCleared = true;
                    atlasChanged = true;
                    dirtyChunks++;
                    pixelsWritten += tilePixels;
                }

                if (fullAtlas) {
                    this._atlasSlotKeys[slotIndex] = key;
                    this._atlasSlotOccupied[slotIndex] = 0;
                }

                if (chunk) {
                    this.debugState.atlas_visible_chunks += 1;
                    if (!tileCleared) {
                        this._clearAtlasTile(gx, gz);
                        tileCleared = true;
                        atlasChanged = true;
                        dirtyChunks++;
                        pixelsWritten += tilePixels;
                    }
                    const alivePixels = this._composeChunkIntoAtlas(
                        chunk,
                        gx * this._chunkResolution,
                        gz * this._chunkResolution,
                        elapsed,
                        closeTime,
                        cleanupAge,
                        pulseEnabled,
                        pulsePressureMin,
                        pulsePressureMax,
                        pulseTravelTime,
                        pulseFadeTime,
                        pulseLifetime,
                    );
                    pixelsWritten += alivePixels;
                    this._atlasSlotOccupied[slotIndex] = alivePixels > 0 ? 1 : 0;
                    if (alivePixels > 0) atlasChanged = true;
                    continue;
                }

                if (!fullAtlas && !tileCleared && this._atlasSlotOccupied[slotIndex] > 0) {
                    this._clearAtlasTile(gx, gz);
                    this._atlasSlotOccupied[slotIndex] = 0;
                    atlasChanged = true;
                    dirtyChunks++;
                    pixelsWritten += tilePixels;
                }
            }
        }

        if (atlasChanged && this._trailTexture instanceof DataTexture) {
            // Three r169 uploads a DataTexture as one image. Dirty Chunks saves CPU
            // compose/clear work; the GPU upload remains full until a sub-image path exists.
            this._trailTexture.needsUpdate = true;
            this.debugState.atlas_upload_kb = this._textureResolution
                * this._textureResolution
                * 4
                * Float32Array.BYTES_PER_ELEMENT
                / 1024;
        }
        this.debugState.atlas_dirty_chunks = dirtyChunks;
        this.debugState.atlas_pixels_written = pixelsWritten;
        this.debugState.atlas_compose_ms = startedAt > 0 && typeof performance !== "undefined"
            ? Math.max(0, performance.now() - startedAt)
            : 0;
    }

    private _composeChunkIntoAtlas(
        chunk: TrailChunkState,
        dstStartX: number,
        dstStartZ: number,
        elapsed: number,
        closeTime: number,
        cleanupAge: number,
        pulseEnabled: boolean,
        pulsePressureMin: number,
        pulsePressureMax: number,
        pulseTravelTime: number,
        pulseFadeTime: number,
        pulseLifetime: number,
    ) {
        if (!this._trailTextureData) return 0;
        let alivePixels = 0;
        for (let iz = 0; iz < chunk.resolution; iz++) {
            for (let ix = 0; ix < chunk.resolution; ix++) {
                const srcIndex = (iz * chunk.resolution + ix) * 4;
                const contactIndex = (iz * chunk.resolution + ix) * 2;
                const bendPeak = Math.max(0.0, chunk.data[srcIndex + 2]);
                const contactPeak = Math.max(0.0, chunk.contactData[contactIndex]);
                if (bendPeak <= EPS && contactPeak <= EPS) continue;

                const bendAge = bendPeak > EPS
                    ? Math.max(0.0, elapsed - chunk.data[srcIndex + 3])
                    : 0.0;
                const contactAge = contactPeak > EPS
                    ? Math.max(0.0, elapsed - chunk.contactData[contactIndex + 1])
                    : 0.0;
                const pulsePressureK = evaluateGrassPressure(contactPeak, {
                    min: pulsePressureMin,
                    max: pulsePressureMax,
                });
                const pulseSource = pulsePressureK > EPS;
                const pulseAlive = pulseEnabled && pulseSource && contactAge < pulseLifetime;

                const strength = strengthFromPeakAge(bendPeak, bendAge, closeTime);
                if (this._collectPulseMetrics) {
                    this.debugState.pulse_peak = Math.max(this.debugState.pulse_peak, contactPeak);
                    this.debugState.pulse_pressure_k = Math.max(
                        this.debugState.pulse_pressure_k,
                        pulsePressureK,
                    );
                    if (pulseSource) {
                        this.debugState.pulse_pixels += 1;
                        if (this.debugState.pulse_pixels === 1 || contactAge < this.debugState.pulse_age) {
                            this.debugState.pulse_age = contactAge;
                        }
                    }
                    // Тот же тексель, те же часы: рядом с paint output видно,
                    // совпадают ли кривые прижимания и заливки.
                    this.debugState.pulse_bend_applied = Math.max(
                        this.debugState.pulse_bend_applied,
                        strength,
                    );
                    if (pulseEnabled && this._lastPulseModePress) {
                        // Press: выход = применённый изгиб под гейтом контакта.
                        if (contactPeak > EPS) {
                            const pressOutput = evaluateGrassPressure(strength, {
                                min: pulsePressureMin,
                                max: pulsePressureMax,
                            });
                            this.debugState.pulse_output = Math.max(this.debugState.pulse_output, pressOutput);
                        }
                    } else if (pulseAlive) {
                        const pulseFill = clamp01(pulsePressureK + contactAge / pulseTravelTime);
                        const pulseFade = pulseFadeTime <= EPS
                            ? (contactAge < pulseTravelTime ? 1.0 : 0.0)
                            : 1.0 - smoothstep01(
                                pulseTravelTime,
                                pulseTravelTime + pulseFadeTime,
                                contactAge,
                            );
                        const pulseOutput = pulsePressureK
                            * pulseFade
                            * this._averageVerticalFill(1 - pulseFill, this._lastPulseSoftness);
                        this.debugState.pulse_fill = Math.max(this.debugState.pulse_fill, pulseFill);
                        this.debugState.pulse_output = Math.max(this.debugState.pulse_output, pulseOutput);
                    }
                }

                if (strength <= EPS && !pulseAlive) {
                    if (bendPeak > EPS && bendAge > cleanupAge) {
                        chunk.data[srcIndex] = 0;
                        chunk.data[srcIndex + 1] = 0;
                        chunk.data[srcIndex + 2] = 0;
                        chunk.data[srcIndex + 3] = 0;
                    }
                    if (contactPeak > EPS && contactAge > cleanupAge) {
                        chunk.contactData[contactIndex] = 0;
                        chunk.contactData[contactIndex + 1] = 0;
                    }
                    continue;
                }

                const dstIndex = (
                    (dstStartZ + iz) * this._textureResolution
                    + dstStartX
                    + ix
                ) * 4;
                const dirX = chunk.data[srcIndex];
                const dirY = chunk.data[srcIndex + 1];
                const dirLen = Math.hypot(dirX, dirY);
                const normDirX = dirLen > EPS ? dirX / dirLen : 0.0;
                const normDirY = dirLen > EPS ? dirY / dirLen : 0.0;

                this._trailTextureData[dstIndex] = encodeVecX(normDirX * strength);
                this._trailTextureData[dstIndex + 1] = encodeVecY(normDirY * strength);
                this._trailTextureData[dstIndex + 2] = strength;
                this._trailTextureData[dstIndex + 3] = contactPeak > EPS
                    ? packPeakAge(contactPeak, contactAge)
                    : 0;
                alivePixels++;
            }
        }

        if (alivePixels === 0 && chunk.lastTouchedTime < elapsed - cleanupAge - 1.0) {
            this._trailChunks.delete(chunk.key);
        }
        return alivePixels;
    }

    private _pruneExpiredChunks(elapsed: number, closeTime: number, pulseLifetime: number) {
        const retainedLifetime = Math.max(
            effectiveCloseDuration(closeTime) + closeTailFromTime(closeTime),
            Math.max(0.0, pulseLifetime),
        );
        const expireBefore = elapsed - Math.max(1.0, retainedLifetime + 1.0);
        this._trailChunks.forEach(chunk => {
            if (chunk.lastTouchedTime > expireBefore) return;
            this._trailChunks.delete(chunk.key);
        });
    }

    private _syncPreview(worldField: GrassWorldFieldPort, interactionState: GrassInteractionState | null, interactionConfig: GrassTrailConfig, windowSize: number) {
        this._contactDebugView.update(worldField, interactionState, interactionConfig, this.debugState);
        const showPreview = interactionConfig.preview.enabled === true;
        if (!showPreview || !this._windowCenterField) {
            this._previewMesh.visible = false;
            this._previewGrid.visible = false;
            this._heightMeterRoot.visible = false;
            return;
        }

        this._previewMaterial.uniforms.uTexture.value = this.texture;
        this._previewMaterial.uniforms.uTexelSize.value.set(
            1 / Math.max(1, this._textureResolution),
            1 / Math.max(1, this._textureResolution),
        );
        this._previewMaterial.uniforms.uOpacity.value = interactionConfig.preview.opacity;
        this._previewMaterial.uniforms.uOpenTime.value = interactionConfig.open;
        this._previewMaterial.uniforms.uCloseTime.value = interactionConfig.close;
        this._previewMaterial.uniforms.uMode.value = PREVIEW_MODE_INDEX[interactionConfig.preview.mode] ?? 0;

        worldField.dataFieldToWorldPosition(
            this._windowCenterField.x,
            this._windowCenterField.y,
            worldField.origin.y,
            this._tmpPreviewWorld,
        );
        this._tmpPreviewWorld.y = worldField.sampleHeightWorld(this._tmpPreviewWorld) + interactionConfig.preview.height;
        this._previewMesh.visible = true;
        this._previewMesh.scale.set(windowSize, windowSize, 1);
        this._previewMesh.position.set(
            this._tmpPreviewWorld.x - this._host.position.x,
            this._tmpPreviewWorld.y - this._host.position.y,
            this._tmpPreviewWorld.z - this._host.position.z,
        );
        this._previewGrid.visible = true;
        this._previewGrid.scale.set(windowSize, 1, windowSize);
        this._previewGrid.position.set(
            this._previewMesh.position.x,
            this._previewMesh.position.y + 0.006,
            this._previewMesh.position.z,
        );

        this._syncHeightMeter(worldField, interactionState, interactionConfig);
    }

    private _syncHeightMeter(worldField: GrassWorldFieldPort, interactionState: GrassInteractionState | null, interactionConfig: GrassTrailConfig) {
        const reactHeight = Math.max(0.0, this.debugState.grass_react_h || interactionConfig.react_height);
        const showMeter = this._showHeightMeter && !!interactionState && reactHeight > EPS;
        if (!showMeter || !interactionState) {
            this._heightMeterRoot.visible = false;
            return;
        }

        const groundY = worldField.sampleHeightWorld(interactionState.position);
        const contactHeight = this.debugState.actor_bottom_h || this.debugState.height_above;
        const clampedHeight = Math.min(Math.max(0.0, contactHeight), reactHeight);
        const pressureK = clamp01(this.debugState.height_factor);
        const fillHeight = Math.max(0.0001, reactHeight * pressureK);
        const safeForwardLen = Math.hypot(interactionState.forward.x, interactionState.forward.z);
        const rightX = safeForwardLen > EPS ? interactionState.forward.z / safeForwardLen : 1.0;
        const rightZ = safeForwardLen > EPS ? -interactionState.forward.x / safeForwardLen : 0.0;

        this._tmpMeterRight.set(rightX, 0.0, rightZ).multiplyScalar(0.42);
        this._tmpPreviewGround.copy(interactionState.position);
        this._tmpPreviewGround.y = groundY;
        this._tmpPreviewGround.add(this._tmpMeterRight);

        this._heightMeterRoot.visible = true;
        this._heightMeterRoot.position.set(
            this._tmpPreviewGround.x - this._host.position.x,
            this._tmpPreviewGround.y - this._host.position.y,
            this._tmpPreviewGround.z - this._host.position.z,
        );
        this._heightMeterRoot.rotation.set(0.0, 0.0, 0.0);

        this._heightMeterBack.scale.set(1.0, reactHeight, 1.0);
        this._heightMeterBack.position.y = reactHeight * 0.5;

        this._heightMeterFill.scale.set(1.0, fillHeight, 1.0);
        this._heightMeterFill.position.y = fillHeight * 0.5;
        (this._heightMeterFill.material as MeshBasicMaterial).color.setRGB(
            1.0 - pressureK * 0.82,
            0.25 + pressureK * 0.68,
            0.18 + pressureK * 0.72,
        );

        this._heightMeterMarker.position.set(0.0, clampedHeight, 0.002);
    }
}
