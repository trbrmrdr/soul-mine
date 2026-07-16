import * as THREE from "three";
import type { CorridorCameraPose, CorridorCameraSphere } from "./CorridorCameraTypes";

export type CorridorCameraExperience =
    | "surface"
    | "tunnel"
    | "openSpace"
    | "transfer"
    | "aim"
    | "capture";

export type CorridorCameraFrame = {
    position: THREE.Vector3;
    tangent: THREE.Vector3;
    up: THREE.Vector3;
    /** Необязательный right проверяется и достраивается из up x tangent. */
    right?: THREE.Vector3;
};

/**
 * Live-профиль намеренно совместим с FlightCorridorCameraProfileConfig.
 * Дополнительные поля можно добавить в config постепенно, не создавая mirror-config.
 */
export type CorridorCameraLiveProfile = {
    distance: number;
    height: number;
    lateral: number;
    lookAhead: number;
    /**
     * Жёсткий радиус virtual camera относительно героя. Если старый профиль
     * ещё не содержит поле, evaluator выводит конечный радиус из chase-offset.
     */
    maxHeroRadius?: number;
    fov: number;
    damping: number;
    framingPadding?: number;
    heroFramingRadius?: number;
    focusResponse?: number;
    focusMaxLag?: number;
    operatorResponse?: number;
    operatorMaxLag?: number;
    transitionDuration?: number;
};

export type CorridorCameraSafetySettings = {
    enabled?: boolean;
    spherePadding: number;
    heroEndpointAllowance: number;
    angularStep: number;
    maxAngle: number;
    radialGrowth: number;
    radialAttempts: number;
    sideHysteresis: number;
    sideSwitchImprovement: number;
};

export type CorridorCameraDirectorInput = {
    mode: CorridorCameraExperience;
    frame: CorridorCameraFrame;
    profile: CorridorCameraLiveProfile;
    aspect: number;
    sourcePlanet?: CorridorCameraSphere;
    targetPlanet?: CorridorCameraSphere;
    safety?: CorridorCameraSafetySettings;
    /**
     * 0 оставляет hero-relative chase, 1 кадрирует героя и доступные планеты.
     * Для transfer/aim при отсутствии значения применяются безопасные defaults.
     */
    framingWeight?: number;
    /**
     * Длительность единого pose-blend при смене mode. Значение фиксируется в
     * момент перехода; отсутствие значения использует camera default.
     */
    transitionDuration?: number;
    /** Явный snap допустим только при spawn/reset сценария редактора. */
    snap?: boolean;
};

export class CorridorCameraSafetyResult {
    blocked = false;
    corrected = false;
    selectedSide: -1 | 0 | 1 = 0;
    selectedAngle = 0;
    selectedRadialScale = 1;

    copy(source: CorridorCameraSafetyResult) {
        this.blocked = source.blocked;
        this.corrected = source.corrected;
        this.selectedSide = source.selectedSide;
        this.selectedAngle = source.selectedAngle;
        this.selectedRadialScale = source.selectedRadialScale;
        return this;
    }
}

export function createCorridorCameraPose(): CorridorCameraPose {
    return {
        position: new THREE.Vector3(),
        lookAt: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
        fov: 55,
    };
}

/** Стабильный snapshot: ссылки на Vector3 и pose не заменяются между кадрами. */
export class CorridorCameraShotSnapshot {
    readonly heroPosition = new THREE.Vector3();
    readonly raw = createCorridorCameraPose();
    readonly safety = createCorridorCameraPose();
    readonly final = createCorridorCameraPose();
    readonly focusTarget = new THREE.Vector3();
    readonly operatorTarget = new THREE.Vector3();
    readonly safetyResult = new CorridorCameraSafetyResult();
    mode: CorridorCameraExperience = "surface";
    framingWeight = 0;
    modeTransitionActive = false;
    modeTransitionWeight = 1;
    modeTransitionFrom: CorridorCameraExperience = "surface";
    modeTransitionTo: CorridorCameraExperience = "surface";
    handoffActive = false;
    handoffWeight = 1;
    /** Фактическая граница текущего кадра, включая плавный radius-envelope перехода. */
    maxHeroRadius = 1;
    maxFocusRadius = 1;
    revision = 0;
}

export type CorridorCameraPathRoute = {
    getPoint(progress: number, target: THREE.Vector3): THREE.Vector3;
    getTangent(progress: number, target: THREE.Vector3): THREE.Vector3;
    getUp(progress: number, target: THREE.Vector3): THREE.Vector3;
};

export type CorridorCameraPathBuild = {
    route: CorridorCameraPathRoute;
    mode: CorridorCameraExperience;
    profile: CorridorCameraLiveProfile;
    aspect: number;
    sourcePlanet?: CorridorCameraSphere;
    targetPlanet?: CorridorCameraSphere;
    safety?: CorridorCameraSafetySettings;
    framingWeight?: number;
    /** Передаётся каждому mode transition детерминированного preview Director. */
    transitionDuration?: number;
    sampleCount: number;
    /** Виртуальная длительность shot; определяет физический damping preview. */
    duration: number;
    /** Детерминированный шаг preview-симуляции. */
    fixedStep: number;
    modeAt?: (progress: number) => CorridorCameraExperience;
    profileAt?: (progress: number) => CorridorCameraLiveProfile;
    framingWeightAt?: (progress: number) => number;
};

/** Typed buffers выделяются один раз владельцем и обновляются in-place. */
export class CorridorCameraPathBuffer {
    readonly rawPositions: Float32Array;
    readonly safetyPositions: Float32Array;
    readonly finalPositions: Float32Array;
    readonly focusPositions: Float32Array;
    readonly finalUps: Float32Array;
    readonly finalFovs: Float32Array;
    readonly capacity: number;
    count = 0;

    constructor(capacity = 128) {
        this.capacity = Math.max(2, Math.floor(capacity));
        this.rawPositions = new Float32Array(this.capacity * 3);
        this.safetyPositions = new Float32Array(this.capacity * 3);
        this.finalPositions = new Float32Array(this.capacity * 3);
        this.focusPositions = new Float32Array(this.capacity * 3);
        this.finalUps = new Float32Array(this.capacity * 3);
        this.finalFovs = new Float32Array(this.capacity);
    }
}
