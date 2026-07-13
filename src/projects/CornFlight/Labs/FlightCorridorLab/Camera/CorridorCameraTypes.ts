import * as THREE from "three";

export type CorridorCameraMode =
    | "planetSide"
    | "planetAim"
    | "spaceChase"
    | "spaceAim"
    | "capture";

export type CorridorCameraPose = {
    position: THREE.Vector3;
    lookAt: THREE.Vector3;
    up: THREE.Vector3;
    fov: number;
};

export type CorridorCameraSphere = {
    center: THREE.Vector3;
    radius: number;
    enabled?: boolean;
};

export type CorridorCameraRouteSampler = {
    getPoint(progress: number, target: THREE.Vector3): THREE.Vector3;
    getTangent(progress: number, target: THREE.Vector3): THREE.Vector3;
    getUp(progress: number, target: THREE.Vector3): THREE.Vector3;
};

export type CorridorCameraProfile = {
    distance: number;
    height: number;
    lateral: number;
    lookAhead: number;
    framingPadding: number;
    fov: number;
};

export type CorridorCameraPlannerSettings = {
    sampleCount: number;
    aspect: number;
    heroFramingRadius: number;
    profiles: Record<CorridorCameraMode, CorridorCameraProfile>;
    occlusion: {
        spherePadding: number;
        heroEndpointAllowance: number;
        angularStep: number;
        maxAngle: number;
        radialGrowth: number;
        radialAttempts: number;
        sideHysteresis: number;
        sideSwitchImprovement: number;
    };
    smoothing: {
        tension: number;
        /** Доля shot, на которой фактическая startPose мягко входит в рассчитанный rail. */
        startPoseBlendFraction?: number;
    };
};

export type CorridorCameraPlanBuild = {
    route: CorridorCameraRouteSampler;
    settings: CorridorCameraPlannerSettings;
    mode: CorridorCameraMode;
    sourcePlanet?: CorridorCameraSphere;
    targetPlanet?: CorridorCameraSphere;
    startPose?: CorridorCameraPose;
    endPose?: CorridorCameraPose;
    /**
     * Плавно смешивает глобальный shot с локальной позой Capture. Принимает число либо функцию,
     * чтобы coordinator мог передать уже рассчитанный/eased вес без знания о camera math.
     * Planner только ограничивает его диапазоном 0..1 и повторно easing не применяет.
     */
    captureWeight?: number | ((progress: number) => number);
    /**
     * Устаревающий дискретный вариант выбора профиля. Оставлен для совместимости;
     * новые shot должны передавать captureWeight и не менять mode внутри build.
     */
    modeAt?: (progress: number) => CorridorCameraMode;
};

export type CorridorCameraPlannerStats = {
    sampleCount: number;
    occludedCandidateCount: number;
    forcedOcclusionCount: number;
    sideSwitchCount: number;
    selectedSide: -1 | 0 | 1;
    selectedAngle?: number;
    selectedRadialScale?: number;
    safetyCorrectionCount?: number;
};

export function createCorridorCameraPlannerSettings(): CorridorCameraPlannerSettings {
    return {
        sampleCount: 72,
        aspect: 16 / 9,
        heroFramingRadius: 18,
        profiles: {
            planetSide: {
                distance: 420,
                height: 95,
                lateral: 300,
                lookAhead: 65,
                framingPadding: 1.08,
                fov: 52,
            },
            planetAim: {
                distance: 680,
                height: 190,
                lateral: 480,
                lookAhead: 30,
                framingPadding: 1.22,
                fov: 56,
            },
            spaceChase: {
                distance: 390,
                height: 105,
                lateral: 145,
                lookAhead: 115,
                framingPadding: 1.1,
                fov: 58,
            },
            spaceAim: {
                distance: 640,
                height: 180,
                lateral: 330,
                lookAhead: 80,
                framingPadding: 1.2,
                fov: 60,
            },
            capture: {
                distance: 430,
                height: 110,
                lateral: 220,
                lookAhead: 75,
                framingPadding: 1.12,
                fov: 54,
            },
        },
        occlusion: {
            spherePadding: 18,
            heroEndpointAllowance: 28,
            angularStep: THREE.MathUtils.degToRad(12),
            maxAngle: THREE.MathUtils.degToRad(108),
            radialGrowth: 1.35,
            radialAttempts: 4,
            sideHysteresis: 0.18,
            sideSwitchImprovement: 0.12,
        },
        smoothing: {
            tension: 0.35,
            startPoseBlendFraction: 0.12,
        },
    };
}
