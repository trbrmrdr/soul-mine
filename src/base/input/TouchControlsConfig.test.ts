import {
    normalizeTouchControlsConfig,
    resolveTouchControlsVisibility,
} from "./TouchControlsConfig";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function testLegacyConfigDefaultsToAuto() {
    const config = normalizeTouchControlsConfig({
        mode: "FLIGHT",
        joystickSize: 112,
        actionButtonSize: 64,
    });
    assertEqual(config.deviceMode, "auto", "legacy config device mode");
}

function testAutoUsesOnlyDeviceCapabilities() {
    assertEqual(resolveTouchControlsVisibility("auto", "AUTO", {
        coarsePointer: false,
        maxTouchPoints: 0,
    }), false, "desktop capabilities");
    assertEqual(resolveTouchControlsVisibility("auto", "AUTO", {
        coarsePointer: true,
        maxTouchPoints: 0,
    }), true, "coarse pointer capability");
    assertEqual(resolveTouchControlsVisibility("auto", "AUTO", {
        coarsePointer: false,
        maxTouchPoints: 1,
    }), true, "touch points capability");
}

function testDeviceOverride() {
    assertEqual(resolveTouchControlsVisibility("desktop", "ON", {
        coarsePointer: true,
        maxTouchPoints: 5,
    }), false, "desktop override");
    assertEqual(resolveTouchControlsVisibility("touch", "AUTO", {
        coarsePointer: false,
        maxTouchPoints: 0,
    }), true, "touch override");
    assertEqual(resolveTouchControlsVisibility("touch", "OFF", {
        coarsePointer: true,
        maxTouchPoints: 5,
    }), false, "component off gate");
}

testLegacyConfigDefaultsToAuto();
testAutoUsesOnlyDeviceCapabilities();
testDeviceOverride();

console.log("TouchControlsConfig tests passed");
