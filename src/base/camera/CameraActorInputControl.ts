import type { CameraCoordinator } from "./CameraCoordinator";

export const CAMERA_ACTOR_INPUT_HOTKEY_LABEL = "` / ~ / [ / ] / '";

const CAMERA_ACTOR_INPUT_HOTKEY_CODES = new Set([
    "Backquote",
    "BracketLeft",
    "BracketRight",
    "Quote",
]);

const CAMERA_ACTOR_INPUT_HOTKEY_KEYS = new Set([
    "`",
    "~",
    "[",
    "]",
    "'",
    '"',
]);

export type CameraActorInputSnapshot = {
    available: boolean;
    active: boolean;
    locked: boolean;
    reason: string;
    hotkeyLabel: string;
};

/**
 * Runtime-only command port. It changes input ownership, never camera tuning,
 * view mode, follow state or actor physics.
 */
export type CameraActorInputControl = {
    getSnapshot: () => CameraActorInputSnapshot;
    setActive: (active: boolean) => boolean;
    subscribe?: (listener: () => void) => () => void;
};

export function isCameraActorInputHotkey(event: KeyboardEvent) {
    return CAMERA_ACTOR_INPUT_HOTKEY_CODES.has(event.code)
        || CAMERA_ACTOR_INPUT_HOTKEY_KEYS.has(event.key);
}

export function createCameraCoordinatorActorInputControl(
    coordinator: CameraCoordinator,
): CameraActorInputControl {
    return {
        getSnapshot: () => {
            const capabilityAvailable = coordinator.capability !== null;
            const heroView = coordinator.state.viewCamera === "hero";
            return {
                available: capabilityAvailable,
                active: capabilityAvailable && coordinator.state.inputOwner === "hero",
                locked: heroView,
                reason: !capabilityAvailable
                    ? "Character input is unavailable until an actor is attached"
                    : heroView
                        ? "Hero Play always routes input to the character"
                        : "",
                hotkeyLabel: CAMERA_ACTOR_INPUT_HOTKEY_LABEL,
            };
        },
        setActive: (active) => {
            if (coordinator.capability === null || coordinator.state.viewCamera === "hero") {
                return false;
            }
            coordinator.requestOwnership(
                "development",
                active ? "hero" : "inspect",
                { persist: false },
            );
            return coordinator.state.inputOwner === (active ? "hero" : "inspect");
        },
        subscribe: (listener) => coordinator.subscribe(listener),
    };
}
