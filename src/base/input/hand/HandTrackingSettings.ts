import {
    createHandTrackingConfig,
    HandTrackingConfig,
} from "./HandTrackingConfig";
import type { HandTrackingOverlayConfig } from "./HandTrackingOverlay";
import {
    DEFAULT_HAND_JOYSTICK_CONFIG,
    HandJoystickConfig,
    normalizeHandJoystickConfig,
} from "./HandJoystickMapper";
import {
    DEFAULT_HAND_POSE_CAPTURE_CONFIG,
    HandPoseCaptureConfig,
    HandPoseTemplateV1,
    normalizeHandPoseCaptureConfig,
    normalizeHandPoseTemplate,
} from "./HandPoseTemplate";

export type HandTrackingPreferredHand = "ANY" | "LEFT" | "RIGHT";

export type HandTrackingSessionConfig = {
    /** Runtime-only camera permission switch. BaseOptions resets it on every page load. */
    trackingEnabled: boolean;
    /** Screen-space landmarks remain independent from joystick output. */
    debugOverlayEnabled: boolean;
    /** Persistent output intent. It stays inert until tracking is manually enabled. */
    joystickEnabled: boolean;
    /** False allows a stable detected hand to arm without a saved pose. */
    requirePose: boolean;
    preferredHand: HandTrackingPreferredHand;
};

export type HandTrackingSystemConfig = {
    session: HandTrackingSessionConfig;
    tracker: HandTrackingConfig;
    overlay: HandTrackingOverlayConfig;
    capture: HandPoseCaptureConfig;
    joystick: HandJoystickConfig;
    poseTemplate: HandPoseTemplateV1 | null;
};

export const DEFAULT_HAND_TRACKING_OVERLAY_CONFIG: Readonly<HandTrackingOverlayConfig> = Object.freeze({
    visible: true,
    showVideo: true,
    showLandmarks: true,
    showSkeleton: true,
    showLandmarkIds: false,
    showVectors: true,
    showDiagnostics: true,
    viewMode: "FULL",
    fit: "CONTAIN",
    videoOpacity: 0.18,
    previewWidth: 360,
});

export const DEFAULT_HAND_TRACKING_SESSION_CONFIG: Readonly<HandTrackingSessionConfig> = Object.freeze({
    trackingEnabled: false,
    debugOverlayEnabled: true,
    joystickEnabled: false,
    requirePose: false,
    preferredHand: "ANY",
});

function finite(value: unknown, fallback: number) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number) {
    return Math.min(max, Math.max(min, finite(value, fallback)));
}

function normalizePreferredHand(value: unknown): HandTrackingPreferredHand {
    const normalized = String(value ?? "").trim().toUpperCase();
    if (normalized === "LEFT" || normalized === "RIGHT") return normalized;
    return "ANY";
}

export function normalizeHandTrackingOverlayConfig(
    value?: Partial<HandTrackingOverlayConfig> | null,
): HandTrackingOverlayConfig {
    const source = value ?? {};
    return {
        visible: source.visible !== false,
        showVideo: source.showVideo !== false,
        showLandmarks: source.showLandmarks !== false,
        showSkeleton: source.showSkeleton !== false,
        showLandmarkIds: source.showLandmarkIds === true,
        showVectors: source.showVectors !== false,
        showDiagnostics: source.showDiagnostics !== false,
        viewMode: source.viewMode === "PREVIEW" ? "PREVIEW" : "FULL",
        fit: source.fit === "COVER" ? "COVER" : "CONTAIN",
        videoOpacity: clamp(
            source.videoOpacity,
            0,
            1,
            DEFAULT_HAND_TRACKING_OVERLAY_CONFIG.videoOpacity,
        ),
        previewWidth: clamp(
            source.previewWidth,
            160,
            960,
            DEFAULT_HAND_TRACKING_OVERLAY_CONFIG.previewWidth,
        ),
    };
}

export function createHandTrackingSystemConfig(
    value?: Partial<HandTrackingSystemConfig> | null,
    resetRuntimeSession = false,
): HandTrackingSystemConfig {
    const source = value ?? {};
    const session = source.session ?? {} as Partial<HandTrackingSessionConfig>;
    const trackingEnabled = resetRuntimeSession ? false : session.trackingEnabled === true;
    // Reloads must release the webcam, but they must not silently erase the
    // user's control-mode choice. A persisted joystick stays inert while
    // trackingEnabled is false and resumes after the next explicit camera start.
    const joystickEnabled = session.joystickEnabled === true;
    const joystick = normalizeHandJoystickConfig({
        ...DEFAULT_HAND_JOYSTICK_CONFIG,
        ...(source.joystick ?? {}),
    });

    return {
        session: {
            trackingEnabled,
            debugOverlayEnabled: session.debugOverlayEnabled !== false,
            joystickEnabled,
            requirePose: session.requirePose === true,
            preferredHand: normalizePreferredHand(session.preferredHand),
        },
        tracker: createHandTrackingConfig(source.tracker),
        overlay: normalizeHandTrackingOverlayConfig({
            ...DEFAULT_HAND_TRACKING_OVERLAY_CONFIG,
            ...(source.overlay ?? {}),
        }),
        capture: normalizeHandPoseCaptureConfig({
            ...DEFAULT_HAND_POSE_CAPTURE_CONFIG,
            ...(source.capture ?? {}),
        }),
        joystick,
        poseTemplate: normalizeHandPoseTemplate(source.poseTemplate),
    };
}
