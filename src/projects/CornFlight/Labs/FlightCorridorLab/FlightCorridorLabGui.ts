import {
    applyCornFlightPalettePreset,
    applyCornFlightPlanetGeneratorPreset,
    type CornFlightPalettePreset,
    type CornFlightPlanetPreset,
} from "../../CornFlightConfig";
import type CornFlightApp from "../../CornFlightApp";
import {
    addConfigDebugToggle,
    addConfigDescriptionList,
    addConfigResetButton,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import {
    createFlightCorridorLabDefaults,
    createFlightCorridorPlanetaryDefaults,
    type FlightCorridorCameraProfileConfig,
} from "./FlightCorridorLabConfig";
import type { FlightCorridorConfigScope, FlightCorridorLabExtension } from "./FlightCorridorLabExtension";
import {
    AIM_BOOST_INFO,
    CAPTURE_MISS_INFO,
    CAMERA_DEBUG_LEGEND,
    CAMERA_GLOBAL_INFO,
    CAMERA_PROFILE_INFO,
    CORRIDOR_EDITOR_INFO,
    EDITOR_SESSION_INFO,
    FLIGHT_MODE_INFO,
    OPEN_SPACE_INFO,
    PLANET_ENVIRONMENT_INFO,
    PLANET_SURFACE_INFO,
    SPACE_CORRIDOR_INFO,
    SPACE_CORRIDOR_LEGEND,
    SURFACE_GRID_LEGEND,
    SURFACE_MOTION_INFO,
    WORLD_GRID_INFO,
    WORLD_GRID_LEGEND,
} from "./FlightCorridorLabGuiMeta";

export function buildFlightCorridorLabGui(app: CornFlightApp, extension: FlightCorridorLabExtension, gui: any) {
    const defaults = createFlightCorridorLabDefaults();
    const gameplayAction = (action: () => void) => {
        action();
        extension.focusInput();
    };
    const reset = (
        folder: any,
        target: Record<string, any>,
        getDefaults: () => Record<string, any>,
        scope: FlightCorridorConfigScope = "all",
    ) => {
        addConfigResetButton({
            folder,
            target,
            getDefaults,
            onReset: () => {
                extension.applyConfig(true, scope);
                gui.refresh();
            },
        });
    };
    const live = (
        binding: any,
        scope: FlightCorridorConfigScope = "motion",
        heavy = false,
        after?: (event: any) => void,
    ) => {
        binding.on("change", (event: any) => {
            if (heavy && event.last !== true) return;
            after?.(event);
            extension.applyConfig(event.last === true, scope);
        });
        return binding;
    };
    const addCameraProfile = (
        parent: any,
        title: string,
        profile: FlightCorridorCameraProfileConfig,
        profileDefaults: FlightCorridorCameraProfileConfig,
        debugKey: "surfaceCamera" | "planetAimCamera" | "tunnelCamera" | "spaceCamera" | "spaceAimCamera" | "transferCamera" | "captureCamera",
        expanded = false,
        framing = false,
    ) => {
        const folder = parent.addFolder({ title, expanded });
        addConfigDescriptionList({ folder, items: CAMERA_PROFILE_INFO as any });
        addConfigDebugToggle({
            folder,
            model: extension.config.debug as any,
            key: debugKey,
            legend: CAMERA_DEBUG_LEGEND as any,
            onChange: () => extension.applyConfig(true, "debug"),
        });
        reset(folder, profile as any, () => profileDefaults as any, "camera");
        live(folder.addInput(profile, "distance", { label: "Дистанция", min: 20, max: 4000, step: 10 }), "camera");
        live(folder.addInput(profile, "maxHeroRadius", { label: "Макс. радиус от героя", min: 20, max: 6000, step: 10 }), "camera");
        live(folder.addInput(profile, "height", { label: "Высота", min: -500, max: 1800, step: 10 }), "camera");
        live(folder.addInput(profile, "lateral", { label: "Боковое смещение", min: -1800, max: 1800, step: 10 }), "camera");
        live(folder.addInput(profile, "lookAhead", { label: "Упреждение", min: -300, max: 1200, step: 5 }), "camera");
        live(folder.addInput(profile, "fov", { label: "Поле зрения", min: 25, max: 105, step: 1 }), "camera");
        live(folder.addInput(profile, "damping", { label: "Плавность", min: 0.1, max: 20, step: 0.1 }), "camera");
        const dynamics = folder.addFolder({ title: "Dynamics", expanded: false });
        live(dynamics.addInput(profile, "focusResponse", { label: "Отклик фокуса", min: 0.1, max: 30, step: 0.1 }), "camera");
        live(dynamics.addInput(profile, "focusMaxLag", { label: "Лаг фокуса", min: 0, max: 4000, step: 10 }), "camera");
        live(dynamics.addInput(profile, "operatorResponse", { label: "Отклик оператора", min: 0.1, max: 30, step: 0.1 }), "camera");
        live(dynamics.addInput(profile, "operatorMaxLag", { label: "Лаг оператора", min: 0, max: 6000, step: 10 }), "camera");
        live(dynamics.addInput(profile, "transitionDuration", { label: "Время перехода", min: 0.05, max: 3, step: 0.01 }), "camera");
        if (framing) {
            live(dynamics.addInput(profile, "framingPadding", { label: "Запас кадра", min: 1, max: 2.5, step: 0.01 }), "camera");
            live(dynamics.addInput(profile, "heroFramingRadius", { label: "Радиус героя", min: 1, max: 1000, step: 5 }), "camera");
        }
        return folder;
    };

    const modes = gui.addFolder({ title: "Three Flight Modes", expanded: true });
    addConfigDescriptionList({ folder: modes, items: FLIGHT_MODE_INFO as any });
    reset(modes, extension.config.controls, () => defaults.controls, "motion");
    live(modes.addInput(extension.config.controls, "mouseEnabled", {
        label: "Мышь · X",
    }), "motion", false, (event) => extension.setMouseControlEnabled(event.value, false));
    live(modes.addInput(extension.config.controls, "sectorAssist", {
        label: "Притяжение к сектору",
        min: 0,
        max: 20,
        step: 0.1,
    }), "motion");
    const sectorControls = modes.addFolder({ title: "Sector Response", expanded: false });
    live(sectorControls.addInput(extension.config.controls, "sectorDeadzone", {
        label: "Мёртвая зона", min: 0, max: 0.8, step: 0.01,
    }), "motion");
    live(sectorControls.addInput(extension.config.controls, "sectorHysteresis", {
        label: "Удержание · °", min: 0, max: 22.5, step: 0.5,
    }), "motion");
    live(sectorControls.addInput(extension.config.controls, "sectorCooldown", {
        label: "Пауза переключения", min: 0, max: 0.5, step: 0.01,
    }), "motion");
    live(sectorControls.addInput(extension.config.controls, "routeResponse", {
        label: "Отклик Route Edit", min: 0.1, max: 20, step: 0.1,
    }), "motion");
    live(sectorControls.addInput(extension.config.controls, "releaseResponse", {
        label: "Возврат", min: 0.1, max: 20, step: 0.1,
    }), "motion");
    modes.addButton({ title: "1 · Полёт по планете" }).on("click", () => gameplayAction(() => extension.resetToPlanet()));
    modes.addButton({ title: "2 · Тоннель к другой планете" }).on("click", () => gameplayAction(() => extension.launchTunnel()));
    modes.addButton({ title: "3 · Открытый космос" }).on("click", () => gameplayAction(() => extension.launchOpenSpace()));
    modes.addButton({ title: "E · Route Edit" }).on("click", () => gameplayAction(() => extension.toggleRouteEdit()));

    const editor = gui.addFolder({ title: "Scene & Simulation", expanded: false });
    addConfigDescriptionList({ folder: editor, items: CORRIDOR_EDITOR_INFO as any });
    reset(editor, extension.config.editor, () => defaults.editor, "visual");
    live(editor.addInput(extension.config.editor, "timeScale", { label: "Скорость времени", min: 0, max: 2, step: 0.01 }), "motion");
    live(editor.addInput(extension.config.editor, "smokeOpacity", { label: "Плотность дыма", min: 0, max: 1, step: 0.01 }), "visual");
    live(editor.addInput(extension.config.editor, "smokeDepth", { label: "Глубина дыма", min: 300, max: 5000, step: 10 }), "visual");
    live(editor.addInput(extension.config.editor, "smokeSpeed", { label: "Скорость дыма", min: -0.2, max: 0.2, step: 0.001 }), "visual");

    const inspector = editor.addFolder({ title: "Corridor Inspector", expanded: true });
    addConfigDescriptionList({ folder: inspector, items: EDITOR_SESSION_INFO as any });
    inspector.addInput(extension.editorUi, "enabled", { label: "Inspector" })
        .on("change", () => extension.applyEditorUi());
    inspector.addInput(extension.editorUi, "paused", { label: "Pause" })
        .on("change", () => extension.applyEditorUi());
    inspector.addInput(extension.editorUi, "timeline", { label: "Timeline" })
        .on("change", () => extension.applyEditorUi());
    inspector.addInput(extension.editorUi, "scenario", {
        label: "Scenario",
        options: { Live: "live", Surface: "surface", Tunnel: "tunnel", Space: "openSpace", Transfer: "transfer" },
    }).on("change", () => extension.applyEditorUi());
    inspector.addInput(extension.editorUi, "inspectAnchor", {
        label: "Inspect anchor",
        options: {
            Hero: "hero",
            "Preview hero": "previewHero",
            "Gameplay camera": "gameplayCamera",
            "Source planet": "sourcePlanet",
            "Target planet": "targetPlanet",
            "Route sample": "routeSample",
            "World probe": "worldProbe",
        },
    }).on("change", () => extension.applyEditorUi());
    inspector.addInput(extension.editorUi, "cameraMode", {
        label: "Camera mode",
        options: {
            Auto: "auto",
            Surface: "surface",
            Tunnel: "tunnel",
            Space: "openSpace",
            Transfer: "transfer",
            Aim: "aim",
            Capture: "capture",
        },
    }).on("change", () => extension.applyEditorUi());
    inspector.addButton({ title: "Play" }).on("click", () => { extension.playEditor(); gui.refresh(); });
    inspector.addButton({ title: "Pause" }).on("click", () => { extension.pauseEditor(); gui.refresh(); });
    inspector.addButton({ title: "Step · 1/60" }).on("click", () => { extension.stepEditor(); gui.refresh(); });

    const world = editor.addFolder({ title: "World Chunk Grid", expanded: false });
    addConfigDescriptionList({ folder: world, items: WORLD_GRID_INFO as any });
    addConfigDebugToggle({
        folder: world,
        model: extension.config.debug as any,
        key: "spaceGrid",
        legend: WORLD_GRID_LEGEND as any,
        onChange: () => extension.applyConfig(true, "debug"),
    });
    reset(world, extension.config.world, () => defaults.world, "all");
    live(world.addInput(extension.config.world, "chunkSize", {
        label: "Размер чанка",
        min: 100,
        max: 4000,
        step: 25,
    }), "all", true);
    live(world.addInput(extension.config.world, "chunkRadiusXZ", {
        label: "Радиус XZ",
        min: 1,
        max: 6,
        step: 1,
    }), "all", true);
    live(world.addInput(extension.config.world, "chunkRadiusY", {
        label: "Радиус Y",
        min: 1,
        max: 4,
        step: 1,
    }), "all", true);

    const environment = gui.addFolder({ title: "Planet Environment", expanded: true });
    addConfigDescriptionList({ folder: environment, items: PLANET_ENVIRONMENT_INFO as any });
    addConfigResetButton({
        folder: environment,
        target: app.config.planets as any,
        getDefaults: () => createFlightCorridorPlanetaryDefaults().planets as any,
        onReset: () => {
            const environmentDefaults = createFlightCorridorPlanetaryDefaults();
            applyCornFlightPalettePreset(app.config, "default");
            Object.assign(app.config.scene, environmentDefaults.scene);
            app.config.gameplay.energyDrain = 0;
            app.applyConfig(true);
            extension.applyPlanetSettings(true, true);
            gui.refresh();
        },
    });
    const paletteOptions = { Neon: "neon", Night: "night", Default: "default", Vintage: "vintage" };
    environment.addInput(app.config, "palettePreset", { label: "Палитра", options: paletteOptions }).on("change", (event: any) => {
        applyCornFlightPalettePreset(app.config, event.value as Exclude<CornFlightPalettePreset, "custom">);
        app.applyConfig(true);
        gui.refresh();
    });
    const planetOptions = { Night: "night", Neon: "neon", Earth: "earth", Sand: "sand", Ice: "ice", Reference: "reference" };
    environment.addInput(app.config.planets, "currentPreset", { label: "Активная планета", options: planetOptions }).on("change", (event: any) => {
        applyCornFlightPlanetGeneratorPreset(app.config, event.value as CornFlightPlanetPreset);
        extension.applyPlanetSettings(true, false);
        gui.refresh();
    });
    environment.addInput(app.config.planets, "nextPreset", { label: "Следующая планета", options: planetOptions }).on("change", () => {
        extension.applyPlanetSettings(false, true);
        gui.refresh();
    });
    environment.addInput(app.config.planets, "currentRadius", { label: "Радиус активной", min: 240, max: 1000, step: 10 })
        .on("change", () => extension.applyPlanetSettings(true, false));
    environment.addInput(app.config.planets, "nextRadius", { label: "Радиус следующей", min: 240, max: 1000, step: 10 })
        .on("change", () => extension.applyPlanetSettings(false, true));
    environment.addInput(app.config.transfer, "distance", {
        label: "Расстояние между планетами",
        min: 900,
        max: 8000,
        step: 25,
    }).on("change", (event: any) => extension.applyPlanetDistance(event.last === true));
    environment.addInput(app.config.planets, "rotationSpeed", {
        label: "Вращение суши",
        min: -0.2,
        max: 0.2,
        step: 0.001,
    }).on("change", (event: any) => extension.applyPlanetMotion(event.last === true));
    environment.addInput(app.config.planets, "waterRotationSpeed", {
        label: "Вращение моря",
        min: -0.2,
        max: 0.2,
        step: 0.001,
    }).on("change", (event: any) => extension.applyPlanetMotion(event.last === true));
    environment.addButton({ title: "Сгенерировать следующую" }).on("click", () => extension.regenerateNextPlanet());

    const surface = gui.addFolder({ title: "Planet Surface", expanded: true });
    addConfigDescriptionList({ folder: surface, items: PLANET_SURFACE_INFO as any });
    addConfigDebugToggle({
        folder: surface,
        model: extension.config.debug as any,
        key: "surfaceGrid",
        legend: SURFACE_GRID_LEGEND as any,
        onChange: () => extension.applyConfig(true, "debug"),
    });
    reset(surface, extension.config.planet, () => defaults.planet, "all");
    live(surface.addInput(extension.config.planet, "speed", { label: "Крейсерская скорость", min: 20, max: 900, step: 5 }));
    live(surface.addInput(extension.config.planet, "minSpeed", { label: "Минимальная скорость", min: 0, max: 600, step: 5 }));
    live(surface.addInput(extension.config.planet, "maxSpeed", { label: "Максимальная скорость", min: 30, max: 1500, step: 5 }));
    live(surface.addInput(extension.config.planet, "acceleration", { label: "Разгон", min: 0.1, max: 15, step: 0.1 }));
    live(surface.addInput(extension.config.planet, "braking", { label: "Торможение", min: 0.1, max: 15, step: 0.1 }));
    live(surface.addInput(extension.config.planet, "altitude", { label: "Стартовая высота", min: 0, max: 500, step: 2 }));
    live(surface.addInput(extension.config.planet, "minAltitude", { label: "Минимальная высота", min: 0, max: 500, step: 2 }));
    live(surface.addInput(extension.config.planet, "maxAltitude", { label: "Максимальная высота", min: 10, max: 1000, step: 5 }));
    live(surface.addInput(extension.config.planet, "altitudeSpeed", { label: "Скорость высоты", min: 1, max: 500, step: 2 }));
    live(surface.addInput(extension.config.planet, "altitudeResponse", { label: "Плавность высоты", min: 0.1, max: 20, step: 0.1 }));
    live(surface.addInput(extension.config.planet, "turnRate", { label: "Скорость поворота", min: 0.05, max: 4, step: 0.05 }));
    live(surface.addInput(extension.config.planet, "turnResponse", { label: "Плавность поворота", min: 0.1, max: 20, step: 0.1 }));
    live(surface.addInput(extension.config.planet, "previewDistance", { label: "Длина surface preview", min: 100, max: 5000, step: 25 }), "camera");
    live(
        surface.addInput(extension.config.planet, "longitudeSegments", { label: "Меридианы", min: 4, max: 24, step: 1 }),
        "debug",
        true,
        () => extension.markSurfaceGridDirty(),
    );
    live(
        surface.addInput(extension.config.planet, "latitudeSegments", { label: "Параллели", min: 2, max: 16, step: 1 }),
        "debug",
        true,
        () => extension.markSurfaceGridDirty(),
    );
    surface.addButton({ title: "Вернуть на поверхность" }).on("click", () => gameplayAction(() => extension.resetToPlanet()));
    addCameraProfile(surface, "Surface Camera", extension.config.camera.surface, defaults.camera.surface, "surfaceCamera", true);

    const motionDebug = surface.addFolder({ title: "Surface Motion Debug", expanded: false });
    addConfigDescriptionList({ folder: motionDebug, items: SURFACE_MOTION_INFO as any });
    addConfigDebugToggle({
        folder: motionDebug,
        model: extension.config.debug as any,
        key: "motion",
        legend: SURFACE_GRID_LEGEND as any,
        onChange: () => extension.applyConfig(true, "debug"),
    });

    const aim = gui.addFolder({ title: "Aim & Boost", expanded: true });
    addConfigDescriptionList({ folder: aim, items: AIM_BOOST_INFO as any });
    reset(aim, extension.config.aim, () => defaults.aim, "route");
    live(aim.addInput(extension.config.aim, "slowTimeScale", { label: "Замедление Q", min: 0.02, max: 1, step: 0.01 }), "motion");
    live(aim.addInput(extension.config.aim, "boostChargeRate", { label: "Набор boost", min: 0.01, max: 2, step: 0.01 }), "route");
    live(aim.addInput(extension.config.aim, "boostMin", { label: "Минимальный boost", min: 0, max: 1, step: 0.01 }), "route");
    live(aim.addInput(extension.config.aim, "boostMax", { label: "Максимальный boost", min: 0.1, max: 2, step: 0.01 }), "route");
    live(aim.addInput(extension.config.aim, "steering", { label: "Наведение маршрута", min: 0.05, max: 2, step: 0.01 }), "route");
    live(aim.addInput(extension.config.aim, "routeDistance", { label: "Длина boost-участка", min: 300, max: 6000, step: 25 }), "route");
    live(aim.addInput(extension.config.aim, "routeSamples", { label: "Точки preview", min: 24, max: 256, step: 1 }), "route");
    live(aim.addInput(extension.config.aim, "surfaceContinuationDistance", { label: "Продолжение по сфере", min: 20, max: 2500, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "departureBlendDistance", { label: "Длина отрыва", min: 20, max: 3000, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "departureLift", { label: "Высота отрыва", min: 0, max: 1800, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "cruiseLift", { label: "Высота перелёта", min: 0, max: 3000, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "arrivalBlendDistance", { label: "Длина захода", min: 20, max: 3000, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "landingContinuationDistance", { label: "Продолжение посадки", min: 20, max: 1800, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "protectedDistance", { label: "Защищённый путь", min: 0, max: 2000, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "joinGuardDistance", { label: "Защита стыка", min: 0, max: 3000, step: 10 }), "route");
    live(aim.addInput(extension.config.aim, "routeEditResponse", { label: "Плавность morph", min: 0.1, max: 20, step: 0.1 }), "route");
    live(aim.addInput(extension.config.aim, "routeEditMaxPointSpeed", { label: "Лимит morph", min: 0, max: 1200, step: 10 }), "route");
    aim.addButton({ title: "Q · Прицеливание" }).on("click", () => gameplayAction(() => extension.toggleAim()));
    aim.addButton({ title: "Отпустить Q / Enter · Запуск" }).on("click", () => gameplayAction(() => extension.launch()));
    addCameraProfile(aim, "Planet Aim Camera", extension.config.camera.planetAim, defaults.camera.planetAim, "planetAimCamera", true, true);
    addCameraProfile(aim, "Space Aim Camera", extension.config.camera.spaceAim, defaults.camera.spaceAim, "spaceAimCamera", false, true);

    const space = gui.addFolder({ title: "Transfer Tunnel", expanded: true });
    addConfigDescriptionList({ folder: space, items: SPACE_CORRIDOR_INFO as any });
    addConfigDebugToggle({
        folder: space,
        model: extension.config.debug as any,
        key: "spaceCorridor",
        legend: SPACE_CORRIDOR_LEGEND as any,
        onChange: () => extension.applyConfig(true, "debug"),
    });
    reset(space, extension.config.space, () => defaults.space, "route");
    live(space.addInput(extension.config.space, "speed", { label: "Скорость тоннеля", min: 60, max: 1800, step: 10 }), "motion");
    live(space.addInput(extension.config.space, "radiusX", { label: "Ширина тоннеля", min: 20, max: 800, step: 5 }), "route");
    live(space.addInput(extension.config.space, "radiusY", { label: "Высота тоннеля", min: 20, max: 800, step: 5 }), "route");
    live(space.addInput(extension.config.space, "impulse", { label: "Сила уклонения", min: 0.1, max: 6, step: 0.05 }), "motion");
    live(space.addInput(extension.config.space, "response", { label: "Отклик уклонения", min: 0.1, max: 20, step: 0.1 }), "motion");
    live(space.addInput(extension.config.space, "macroSteering", { label: "Изгиб macro-route", min: 0, max: 1, step: 0.01 }), "route");
    live(space.addInput(extension.config.space, "captureRadius", { label: "Радиус захвата", min: 30, max: 900, step: 5 }), "route");
    live(space.addInput(extension.config.space, "captureAssist", { label: "Помощь захвата", min: 0, max: 1, step: 0.01 }), "motion");
    live(space.addInput(extension.config.space, "tunnelLookAhead", { label: "Длина видимого тоннеля", min: 200, max: 8000, step: 25 }), "visual");
    live(space.addInput(extension.config.space, "tunnelOpacity", { label: "Яркость тоннеля", min: 0, max: 1, step: 0.01 }), "visual");
    addCameraProfile(space, "Transfer Overview Camera", extension.config.camera.transfer, defaults.camera.transfer, "transferCamera", false, true);
    addCameraProfile(space, "Tunnel Chase Camera", extension.config.camera.tunnelChase, defaults.camera.tunnelChase, "tunnelCamera", true);

    const openSpace = gui.addFolder({ title: "Open Space", expanded: true });
    addConfigDescriptionList({ folder: openSpace, items: OPEN_SPACE_INFO as any });
    reset(openSpace, extension.config.openSpace, () => defaults.openSpace, "route");
    live(openSpace.addInput(extension.config.openSpace, "speed", { label: "Скорость космоса", min: 60, max: 2200, step: 10 }), "motion");
    live(openSpace.addInput(extension.config.openSpace, "radiusX", { label: "Ширина пространства", min: 20, max: 1200, step: 5 }), "route");
    live(openSpace.addInput(extension.config.openSpace, "radiusY", { label: "Высота пространства", min: 20, max: 1200, step: 5 }), "route");
    live(openSpace.addInput(extension.config.openSpace, "asteroidCount", { label: "Астероиды", min: 0, max: 96, step: 1 }), "visual");
    live(openSpace.addInput(extension.config.openSpace, "asteroidSpread", { label: "Разброс астероидов", min: 80, max: 2400, step: 10 }), "visual");
    live(openSpace.addInput(extension.config.openSpace, "asteroidDepth", { label: "Глубина поля", min: 300, max: 10000, step: 25 }), "visual");
    live(openSpace.addInput(extension.config.openSpace, "centrifugeSpeed", { label: "Скорость центрифуги", min: -1, max: 1, step: 0.01 }), "visual");
    openSpace.addButton({ title: "Плавно выйти в этот режим" }).on("click", () => gameplayAction(() => extension.launchOpenSpace()));
    addCameraProfile(openSpace, "Open Space Chase Camera", extension.config.camera.spaceChase, defaults.camera.spaceChase, "spaceCamera", true);

    const capture = gui.addFolder({ title: "Capture & Miss", expanded: false });
    addConfigDescriptionList({ folder: capture, items: CAPTURE_MISS_INFO as any });
    reset(capture, extension.config.capture, () => defaults.capture, "route");
    live(capture.addInput(extension.config.capture, "decisionDistance", { label: "Дистанция решения", min: 20, max: 1500, step: 5 }), "route");
    live(capture.addInput(extension.config.capture, "maxApproachAngle", { label: "Допустимый угол", min: 1, max: 89, step: 1 }), "route");
    live(capture.addInput(extension.config.capture, "maxLateralSpeed", { label: "Боковая скорость", min: 1, max: 1200, step: 5 }), "route");
    live(capture.addInput(extension.config.capture, "assistResponse", { label: "Плавность захвата", min: 0.1, max: 20, step: 0.1 }), "motion");
    live(capture.addInput(extension.config.capture, "completionDistance", { label: "Точность посадки", min: 0.1, max: 150, step: 0.5 }), "route");
    live(capture.addInput(extension.config.capture, "missContinuationDistance", { label: "Продолжение промаха", min: 500, max: 12000, step: 50 }), "route");
    capture.addButton({ title: "Тест: следующий пролёт мимо" }).on("click", () => extension.forceNextMiss());
    addCameraProfile(capture, "Capture Camera", extension.config.camera.capture, defaults.camera.capture, "captureCamera", true);

    const safety = gui.addFolder({ title: "Camera Safety", expanded: false });
    addConfigDescriptionList({ folder: safety, items: CAMERA_GLOBAL_INFO as any });
    addConfigDebugToggle({
        folder: safety,
        model: extension.config.debug as any,
        key: "occlusion",
        legend: CAMERA_DEBUG_LEGEND as any,
        onChange: () => extension.applyConfig(true, "debug"),
    });
    reset(safety, extension.config.cameraSafety, () => defaults.cameraSafety, "camera");
    live(safety.addInput(extension.config.cameraSafety, "occlusionMargin", { label: "Запас от планет", min: 0, max: 500, step: 5 }), "camera");
    live(safety.addInput(extension.config.cameraSafety, "sideHysteresis", { label: "Удержание стороны", min: 0, max: 1, step: 0.01 }), "camera");
}
