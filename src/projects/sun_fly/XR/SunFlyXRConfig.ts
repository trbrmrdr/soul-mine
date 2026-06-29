import {
    createWebXRCameraRigConfigDefaults,
    normalizeWebXRCameraRigConfig,
    SunFlyXRCameraRigConfig,
} from "./SunFlyXRBridge";

export const SUN_FLY_XR_CONFIG_KEY = "sun_fly_xr_config";

export type SunFlyXRConfig = {
    camera: SunFlyXRCameraRigConfig;
};

function isRecord(value: unknown): value is Record<string, any> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

export function createSunFlyXRConfigDefaults(): SunFlyXRConfig {
    return {
        camera: createWebXRCameraRigConfigDefaults(),
    };
}

export function normalizeSunFlyXRConfig(source: unknown): SunFlyXRConfig {
    const defaults = createSunFlyXRConfigDefaults();
    const raw = isRecord(source) ? source : {};
    return {
        camera: normalizeWebXRCameraRigConfig(raw.camera ?? defaults.camera),
    };
}
