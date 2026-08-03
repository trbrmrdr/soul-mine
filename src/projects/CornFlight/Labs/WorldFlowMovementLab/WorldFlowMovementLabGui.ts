import type { FolderApi, Pane } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigResetButton,
    refreshTweakpaneBindings,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "@soulmine/tp-menu/tweakpane/TweakpaneSectionTools";
import {
    createWorldFlowMovementLabDefaults,
    type WorldFlowMovementLabConfig,
    type WorldFlowMovementLabConfigGroup,
    type WorldFlowMovementLabConfigPatch,
} from "./WorldFlowMovementLabConfig";
import {
    WORLD_FLOW_BOOST_INFO,
    WORLD_FLOW_CAMERA_INFO,
    WORLD_FLOW_DEBUG_INFO,
    WORLD_FLOW_DEBUG_SECTIONS,
    WORLD_FLOW_MOTION_INFO,
    WORLD_FLOW_MOVEMENT_LAB_GUI_ACCENT,
    WORLD_FLOW_ROUTE_INFO,
    WORLD_FLOW_SESSION_INFO,
    WORLD_FLOW_WORLD_INFO,
} from "./WorldFlowMovementLabGuiMeta";

export interface WorldFlowMovementLabGuiOwner {
    readonly config: WorldFlowMovementLabConfig;
    applyPatch(patch: WorldFlowMovementLabConfigPatch, commit: boolean): void;
    resetGroup(key: WorldFlowMovementLabConfigGroup): void;
    regenerateWorld(): void;
    resetScenario(): void;
    startSurface(): void;
    startTransfer(): void;
    startSpace(): void;
    cycleTarget(): void;
    enterPlayMode(): void;
    enterEditorMode(): void;
    restartGame(): void;
    selectFreeFlight(): void;
}

type GuiRoot = Pane | FolderApi;

const refreshGui = (gui: GuiRoot) => {
    const refresh = (gui as any).refresh;
    if (typeof refresh === "function") {
        refresh.call(gui);
        return;
    }
    refreshTweakpaneBindings(gui as FolderApi);
};

const bindPatch = (
    binding: any,
    owner: WorldFlowMovementLabGuiOwner,
    gui: GuiRoot,
    createPatch: (value: any) => WorldFlowMovementLabConfigPatch,
) => {
    binding.on("change", (event: any) => {
        const commit = event.last === true;
        owner.applyPatch(createPatch(event.value), commit);
        if (commit) refreshGui(gui);
    });
    return binding;
};

const addLocalReset = (
    owner: WorldFlowMovementLabGuiOwner,
    gui: GuiRoot,
    folder: FolderApi,
    key: WorldFlowMovementLabConfigGroup,
) => {
    addConfigResetButton({
        folder,
        target: owner.config[key] as unknown as Record<string, any>,
        getDefaults: () => (
            createWorldFlowMovementLabDefaults()[key] as unknown as Record<string, any>
        ),
        tooltip: `Reset ${key} to code defaults`,
        onReset: () => {
            owner.resetGroup(key);
            refreshGui(gui);
        },
    });
};

export function buildWorldFlowMovementLabGui(
    owner: WorldFlowMovementLabGuiOwner,
    gui: GuiRoot,
) {
    const session = gui.addFolder({ title: "Session · Game / Editor", expanded: true });
    addConfigDescriptionList({ folder: session, items: WORLD_FLOW_SESSION_INFO });
    session.addButton({ title: "Play current state" }).on("click", () => owner.enterPlayMode());
    session.addButton({ title: "Edit / Pause" }).on("click", () => owner.enterEditorMode());
    session.addButton({ title: "Restart game" }).on("click", () => owner.restartGame());
    session.addButton({ title: "Open Space target" }).on("click", () => owner.selectFreeFlight());

    const world = gui.addFolder({ title: "World", expanded: true });
    addConfigDescriptionList({ folder: world, items: WORLD_FLOW_WORLD_INFO });
    addLocalReset(owner, gui, world, "world");
    bindPatch(
        world.addInput(owner.config.world, "seed", { min: 1, max: 999999999, step: 1 }),
        owner,
        gui,
        (value) => ({ world: { seed: value } }),
    );
    bindPatch(
        world.addInput(owner.config.world, "planetCount", { min: 6, max: 12, step: 1 }),
        owner,
        gui,
        (value) => ({ world: { planetCount: value } }),
    );
    bindPatch(
        world.addInput(owner.config.world.bounds, "x", {
            label: "bounds.x",
            min: 1000,
            max: 50000,
            step: 100,
        }),
        owner,
        gui,
        (value) => ({ world: { bounds: { x: value } } }),
    );
    bindPatch(
        world.addInput(owner.config.world.bounds, "y", {
            label: "bounds.y",
            min: 500,
            max: 20000,
            step: 100,
        }),
        owner,
        gui,
        (value) => ({ world: { bounds: { y: value } } }),
    );
    bindPatch(
        world.addInput(owner.config.world.bounds, "z", {
            label: "bounds.z",
            min: 1000,
            max: 50000,
            step: 100,
        }),
        owner,
        gui,
        (value) => ({ world: { bounds: { z: value } } }),
    );
    bindPatch(
        world.addInput(owner.config.world, "chunkSize", { min: 200, max: 4000, step: 25 }),
        owner,
        gui,
        (value) => ({ world: { chunkSize: value } }),
    );
    world.addButton({ title: "Regenerate world" }).on("click", () => owner.regenerateWorld());
    world.addButton({ title: "Cycle target" }).on("click", () => owner.cycleTarget());

    const motion = gui.addFolder({ title: "Motion", expanded: true });
    addConfigDescriptionList({ folder: motion, items: WORLD_FLOW_MOTION_INFO });
    addLocalReset(owner, gui, motion, "motion");
    bindPatch(
        motion.addInput(owner.config.motion, "surfaceSpeed", { min: 20, max: 1200, step: 5 }),
        owner,
        gui,
        (value) => ({ motion: { surfaceSpeed: value } }),
    );
    bindPatch(
        motion.addInput(owner.config.motion, "transferSpeed", { min: 40, max: 3000, step: 10 }),
        owner,
        gui,
        (value) => ({ motion: { transferSpeed: value } }),
    );
    bindPatch(
        motion.addInput(owner.config.motion, "spaceSpeed", { min: 40, max: 3000, step: 10 }),
        owner,
        gui,
        (value) => ({ motion: { spaceSpeed: value } }),
    );
    bindPatch(
        motion.addInput(owner.config.motion, "steerResponse", { min: 0.1, max: 30, step: 0.1 }),
        owner,
        gui,
        (value) => ({ motion: { steerResponse: value } }),
    );
    motion.addButton({ title: "Preview Surface" }).on("click", () => owner.startSurface());
    motion.addButton({ title: "Preview Transfer" }).on("click", () => owner.startTransfer());
    motion.addButton({ title: "Preview Space" }).on("click", () => owner.startSpace());
    motion.addButton({ title: "Reset preview" }).on("click", () => owner.resetScenario());

    const boost = gui.addFolder({ title: "Boost", expanded: false });
    addConfigDescriptionList({ folder: boost, items: WORLD_FLOW_BOOST_INFO });
    addLocalReset(owner, gui, boost, "boost");
    bindPatch(
        boost.addInput(owner.config.boost, "charge", { min: 0.1, max: 4, step: 0.05 }),
        owner,
        gui,
        (value) => ({ boost: { charge: value } }),
    );
    bindPatch(
        boost.addInput(owner.config.boost, "aimBend", { min: 0, max: 2, step: 0.01 }),
        owner,
        gui,
        (value) => ({ boost: { aimBend: value } }),
    );
    bindPatch(
        boost.addInput(owner.config.boost, "asteroidOrbitTurns", { min: 0, max: 3, step: 0.05 }),
        owner,
        gui,
        (value) => ({ boost: { asteroidOrbitTurns: value } }),
    );
    bindPatch(
        boost.addInput(owner.config.boost, "release", { min: 1, max: 3, step: 0.05 }),
        owner,
        gui,
        (value) => ({ boost: { release: value } }),
    );

    const route = gui.addFolder({ title: "Route", expanded: true });
    addConfigDescriptionList({ folder: route, items: WORLD_FLOW_ROUTE_INFO });
    addLocalReset(owner, gui, route, "route");
    bindPatch(
        route.addInput(owner.config.route, "lookAhead", { min: 400, max: 12000, step: 50 }),
        owner,
        gui,
        (value) => ({ route: { lookAhead: value } }),
    );
    bindPatch(
        route.addInput(owner.config.route, "protectedDistance", { min: 0, max: 4000, step: 10 }),
        owner,
        gui,
        (value) => ({ route: { protectedDistance: value } }),
    );
    bindPatch(
        route.addInput(owner.config.route, "curvature", { min: 0, max: 1.5, step: 0.01 }),
        owner,
        gui,
        (value) => ({ route: { curvature: value } }),
    );

    const camera = gui.addFolder({ title: "Camera", expanded: true });
    addConfigDescriptionList({ folder: camera, items: WORLD_FLOW_CAMERA_INFO });
    addLocalReset(owner, gui, camera, "camera");
    bindPatch(
        camera.addInput(owner.config.camera, "distance", { min: 100, max: 5000, step: 10 }),
        owner,
        gui,
        (value) => ({ camera: { distance: value } }),
    );
    bindPatch(
        camera.addInput(owner.config.camera, "height", { min: -1000, max: 3000, step: 10 }),
        owner,
        gui,
        (value) => ({ camera: { height: value } }),
    );
    bindPatch(
        camera.addInput(owner.config.camera, "lookAhead", { min: -500, max: 3000, step: 10 }),
        owner,
        gui,
        (value) => ({ camera: { lookAhead: value } }),
    );
    bindPatch(
        camera.addInput(owner.config.camera, "maxHeroRadius", { min: 200, max: 6000, step: 10 }),
        owner,
        gui,
        (value) => ({ camera: { maxHeroRadius: value } }),
    );
    bindPatch(
        camera.addInput(owner.config.camera, "response", { min: 0.1, max: 30, step: 0.1 }),
        owner,
        gui,
        (value) => ({ camera: { response: value } }),
    );

    const debug = gui.addFolder({ title: "Debug", expanded: true });
    addConfigDescriptionList({ folder: debug, items: WORLD_FLOW_DEBUG_INFO });
    addLocalReset(owner, gui, debug, "debug");
    WORLD_FLOW_DEBUG_SECTIONS.forEach((section) => {
        addConfigSectionBlade({
            folder: debug,
            title: section.title,
            accent: WORLD_FLOW_MOVEMENT_LAB_GUI_ACCENT,
            info: { items: section.info },
            debug: {
                model: owner.config.debug as unknown as Record<string, any>,
                key: section.key,
                tooltip: section.tooltip,
                legend: section.legend,
                onChange: (enabled) => owner.applyPatch({
                    debug: { [section.key]: enabled },
                } as WorldFlowMovementLabConfigPatch, true),
            },
        });
    });
}
