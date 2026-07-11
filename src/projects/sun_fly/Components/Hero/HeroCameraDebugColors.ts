// Единый набор семантических цветов Camera Debug. Renderer и TwinPeek GUI
// обязаны ссылаться на эти токены, чтобы world-геометрия и легенды совпадали.
export const HERO_CAMERA_DEBUG_COLORS = {
    focus: {
        raw: "#ff0059",
        visual: "#3afc78",
        lookAt: "#fff06a",
        motionSelf: "#30e3ff",
        motionWorld: "#7dd3fc",
        motionTotal: "#ffffff",
    },
    camera: {
        final: "#b744ff",
        viewArm: "#55ff44",
        desired: "#ffd047",
        resolved: "#ff9a2f",
        lifted: "#2df7a3",
        rayRaw: "#ffffff",
        safe: "#7dd3fc",
        constrained: "#ff69d4",
    },
    rider: {
        rest: "#3afc78",
        controlled: "#ffd047",
        external: "#2ad4ff",
        insideGap: "#8894aa",
        hard: "#ff5b5b",
        forward: "#ff6bf2",
        right: "#30e3ff",
        up: "#3afc78",
    },
    springArm: {
        minRadius: "#30e3ff",
        maxRadius: "#ffd047",
        minPoint: "#8c6b52",
        actorExclusion: "#ff4fd8",
    },
    collision: {
        groundClamp: "#ff8a2b",
        groundIdle: "#8c6b52",
        raySafe: "#2ad4ff",
        rayBlocked: "#ff5c5c",
        rayPoint: "#ffffff",
        required: "#ffb347",
    },
    frustum: {
        near: "#7cf7ff",
        far: "#3b7bff",
        edge: "#b0c7ff",
        center: "#4da9ff",
        forward: "#ff6bf2",
        right: "#30e3ff",
        up: "#3afc78",
    },
} as const;

