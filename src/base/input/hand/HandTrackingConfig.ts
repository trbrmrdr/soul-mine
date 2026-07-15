export type HandTrackingConfig = {
    maxHands: number;
    minHandDetectionConfidence: number;
    minHandPresenceConfidence: number;
    minTrackingConfidence: number;
    inferenceHz: number;
    mirror: boolean;
    deviceId: string;
    facingMode: "user" | "environment";
    cameraWidth: number;
    cameraHeight: number;
    cameraFrameRate: number;
};

export const DEFAULT_HAND_TRACKING_CONFIG: Readonly<HandTrackingConfig> = Object.freeze({
    maxHands: 1,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    inferenceHz: 24,
    mirror: true,
    deviceId: "",
    facingMode: "user",
    cameraWidth: 640,
    cameraHeight: 480,
    cameraFrameRate: 30,
});

function clamp(value: unknown, min: number, max: number, fallback: number) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

export function createHandTrackingConfig(
    value: Partial<HandTrackingConfig> = {},
): HandTrackingConfig {
    return {
        maxHands: Math.round(clamp(value.maxHands, 1, 2, DEFAULT_HAND_TRACKING_CONFIG.maxHands)),
        minHandDetectionConfidence: clamp(
            value.minHandDetectionConfidence,
            0,
            1,
            DEFAULT_HAND_TRACKING_CONFIG.minHandDetectionConfidence,
        ),
        minHandPresenceConfidence: clamp(
            value.minHandPresenceConfidence,
            0,
            1,
            DEFAULT_HAND_TRACKING_CONFIG.minHandPresenceConfidence,
        ),
        minTrackingConfidence: clamp(
            value.minTrackingConfidence,
            0,
            1,
            DEFAULT_HAND_TRACKING_CONFIG.minTrackingConfidence,
        ),
        inferenceHz: clamp(value.inferenceHz, 1, 60, DEFAULT_HAND_TRACKING_CONFIG.inferenceHz),
        mirror: value.mirror !== undefined ? value.mirror === true : DEFAULT_HAND_TRACKING_CONFIG.mirror,
        deviceId: typeof value.deviceId === "string" ? value.deviceId.trim() : DEFAULT_HAND_TRACKING_CONFIG.deviceId,
        facingMode: value.facingMode === "environment" ? "environment" : "user",
        cameraWidth: Math.round(clamp(value.cameraWidth, 160, 3840, DEFAULT_HAND_TRACKING_CONFIG.cameraWidth)),
        cameraHeight: Math.round(clamp(value.cameraHeight, 120, 2160, DEFAULT_HAND_TRACKING_CONFIG.cameraHeight)),
        cameraFrameRate: clamp(value.cameraFrameRate, 1, 60, DEFAULT_HAND_TRACKING_CONFIG.cameraFrameRate),
    };
}

