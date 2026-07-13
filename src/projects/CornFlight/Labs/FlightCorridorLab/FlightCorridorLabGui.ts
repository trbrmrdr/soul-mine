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
} from "../../../../base/tweakpane/TweakpaneTools";
import {
    createFlightCorridorLabDefaults,
    createFlightCorridorPlanetaryDefaults,
    type FlightCorridorCameraProfileConfig,
} from "./FlightCorridorLabConfig";
import type { FlightCorridorLabExtension } from "./FlightCorridorLabExtension";
import {
    AIM_BOOST_INFO,
    CAPTURE_MISS_INFO,
    CAMERA_DEBUG_LEGEND,
    CAMERA_GLOBAL_INFO,
    CAMERA_PROFILE_INFO,
    CORRIDOR_EDITOR_INFO,
    PLANET_SURFACE_INFO,
    SPACE_CORRIDOR_INFO,
    SPACE_CORRIDOR_LEGEND,
    SURFACE_GRID_LEGEND,
} from "./FlightCorridorLabGuiMeta";

export function buildFlightCorridorLabGui(app: CornFlightApp, extension: FlightCorridorLabExtension, gui: any) {
    const defaults = createFlightCorridorLabDefaults();
    const reset = (folder: any, target: Record<string, any>, getDefaults: () => Record<string, any>) => {
        addConfigResetButton({
            folder,
            target,
            getDefaults,
            onReset: () => {
                extension.applyConfig(true);
                folder.refresh();
            },
        });
    };
    const live = (binding: any, heavy = false) => {
        binding.on("change", (event: any) => {
            if (heavy && event.last !== true) return;
            extension.markConfigDirty();
            extension.applyConfig(event.last === true);
        });
        return binding;
    };
    const addCameraProfile = (
        parent: any,
        title: string,
        profile: FlightCorridorCameraProfileConfig,
        profileDefaults: FlightCorridorCameraProfileConfig,
        debugKey: "surfaceCamera" | "planetAimCamera" | "spaceChase" | "spaceAimCamera" | "captureCamera",
        expanded = false,
    ) => {
        const folder = parent.addFolder({ title, expanded });
        addConfigDescriptionList({ folder, items: CAMERA_PROFILE_INFO as any });
        const actualDebugKey = debugKey === "spaceChase" ? "spaceCamera" : debugKey;
        addConfigDebugToggle({
            folder,
            model: extension.config.debug as any,
            key: actualDebugKey,
            legend: CAMERA_DEBUG_LEGEND as any,
            onChange: () => extension.applyConfig(true),
        });
        reset(folder, profile as any, () => profileDefaults as any);
        live(folder.addInput(profile, "distance", { label: "Дистанция", min: 20, max: 4000, step: 10 }));
        live(folder.addInput(profile, "height", { label: "Высота", min: -500, max: 1800, step: 10 }));
        live(folder.addInput(profile, "lateral", { label: "Боковое смещение", min: -1800, max: 1800, step: 10 }));
        live(folder.addInput(profile, "lookAhead", { label: "Упреждение", min: -300, max: 1200, step: 5 }));
        live(folder.addInput(profile, "fov", { label: "Поле зрения", min: 25, max: 105, step: 1 }));
        live(folder.addInput(profile, "damping", { label: "Плавность", min: 0.1, max: 20, step: 0.1 }));
        return folder;
    };

    const editor = gui.addFolder({ title: "Corridor Editor", expanded: true });
    addConfigDescriptionList({ folder: editor, items: CORRIDOR_EDITOR_INFO as any });
    reset(editor, extension.config.editor, () => defaults.editor);
    live(editor.addInput(extension.config.editor, "timeScale", { label: "Скорость времени", min: 0, max: 2, step: 0.01 }));
    live(editor.addInput(extension.config.editor, "smokeOpacity", { label: "Плотность дыма", min: 0, max: 1, step: 0.01 }));
    live(editor.addInput(extension.config.editor, "smokeDepth", { label: "Глубина дыма", min: 300, max: 5000, step: 10 }));
    live(editor.addInput(extension.config.editor, "smokeSpeed", { label: "Скорость дыма", min: -0.2, max: 0.2, step: 0.001 }));

    const environment = gui.addFolder({ title: "Planet Environment", expanded: true });
    addConfigDescriptionList({
        folder: environment,
        items: [
            { name: "palettePreset", label: "Палитра", desc: "Глобальная схема editor; стартовый preset Neon." },
            { name: "currentPreset", label: "Активная планета", desc: "Тип поверхности текущей планеты." },
            { name: "nextPreset", label: "Следующая планета", desc: "Тип поверхности целевой планеты." },
            { name: "currentRadius", label: "Радиус активной", desc: "Радиус mesh и сферической навигации активной планеты." },
            { name: "nextRadius", label: "Радиус следующей", desc: "Радиус mesh и landing-поверхности целевой планеты." },
        ],
    });
    addConfigResetButton({
        folder: environment,
        target: app.config.planets as any,
        getDefaults: () => createFlightCorridorPlanetaryDefaults().planets as any,
        onReset: () => {
            const environmentDefaults = createFlightCorridorPlanetaryDefaults();
            applyCornFlightPalettePreset(app.config, "neon");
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
    environment.addButton({ title: "Сгенерировать следующую" }).on("click", () => extension.regenerateNextPlanet());

    const surface = gui.addFolder({ title: "Planet Surface", expanded: true });
    addConfigDescriptionList({ folder: surface, items: PLANET_SURFACE_INFO as any });
    addConfigDebugToggle({
        folder: surface,
        model: extension.config.debug as any,
        key: "surfaceGrid",
        legend: SURFACE_GRID_LEGEND as any,
        onChange: () => extension.applyConfig(true),
    });
    reset(surface, extension.config.planet, () => defaults.planet);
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
    live(surface.addInput(extension.config.planet, "previewDistance", { label: "Длина surface preview", min: 100, max: 5000, step: 25 }));
    live(surface.addInput(extension.config.planet, "longitudeSegments", { label: "Меридианы", min: 4, max: 24, step: 1 }), true);
    live(surface.addInput(extension.config.planet, "latitudeSegments", { label: "Параллели", min: 2, max: 16, step: 1 }), true);
    surface.addButton({ title: "Вернуть на поверхность" }).on("click", () => extension.resetToPlanet());
    addCameraProfile(surface, "Surface Camera", extension.config.camera.surface, defaults.camera.surface, "surfaceCamera", true);

    const motionDebug = surface.addFolder({ title: "Surface Motion Debug", expanded: false });
    addConfigDescriptionList({
        folder: motionDebug,
        items: [
            { name: "motion", label: "Путь и input", desc: "Показывает фактический путь героя и локальный управляющий вектор.", legend: SURFACE_GRID_LEGEND },
        ],
    });
    addConfigDebugToggle({
        folder: motionDebug,
        model: extension.config.debug as any,
        key: "motion",
        legend: SURFACE_GRID_LEGEND as any,
        onChange: () => extension.applyConfig(true),
    });

    const aim = gui.addFolder({ title: "Aim & Boost", expanded: true });
    addConfigDescriptionList({ folder: aim, items: AIM_BOOST_INFO as any });
    reset(aim, extension.config.aim, () => defaults.aim);
    live(aim.addInput(extension.config.aim, "slowTimeScale", { label: "Замедление Q", min: 0.02, max: 1, step: 0.01 }));
    live(aim.addInput(extension.config.aim, "boostChargeRate", { label: "Набор boost", min: 0.01, max: 2, step: 0.01 }));
    live(aim.addInput(extension.config.aim, "boostMin", { label: "Минимальный boost", min: 0, max: 1, step: 0.01 }));
    live(aim.addInput(extension.config.aim, "boostMax", { label: "Максимальный boost", min: 0.1, max: 2, step: 0.01 }));
    live(aim.addInput(extension.config.aim, "steering", { label: "Наведение маршрута", min: 0.05, max: 2, step: 0.01 }));
    live(aim.addInput(extension.config.aim, "routeDistance", { label: "Дальность маршрута", min: 300, max: 6000, step: 25 }));
    live(aim.addInput(extension.config.aim, "routeSamples", { label: "Точки preview", min: 24, max: 256, step: 1 }));
    live(aim.addInput(extension.config.aim, "surfaceContinuationDistance", { label: "Продолжение по сфере", min: 20, max: 2500, step: 10 }));
    live(aim.addInput(extension.config.aim, "departureBlendDistance", { label: "Длина отрыва", min: 20, max: 3000, step: 10 }));
    live(aim.addInput(extension.config.aim, "departureLift", { label: "Высота отрыва", min: 0, max: 1800, step: 10 }));
    live(aim.addInput(extension.config.aim, "cruiseLift", { label: "Высота перелёта", min: 0, max: 3000, step: 10 }));
    live(aim.addInput(extension.config.aim, "arrivalBlendDistance", { label: "Длина захода", min: 20, max: 3000, step: 10 }));
    live(aim.addInput(extension.config.aim, "landingContinuationDistance", { label: "Продолжение посадки", min: 20, max: 1800, step: 10 }));
    live(aim.addInput(extension.config.aim, "protectedDistance", { label: "Защищённый путь", min: 0, max: 2000, step: 10 }));
    aim.addButton({ title: "Q · Прицеливание" }).on("click", () => extension.toggleAim());
    aim.addButton({ title: "Отпустить Q / Enter · Запуск" }).on("click", () => extension.launch());
    addCameraProfile(aim, "Planet Aim Camera", extension.config.camera.planetAim, defaults.camera.planetAim, "planetAimCamera", true);
    addCameraProfile(aim, "Space Aim Camera", extension.config.camera.spaceAim, defaults.camera.spaceAim, "spaceAimCamera", false);

    const space = gui.addFolder({ title: "Space Flight", expanded: false });
    addConfigDescriptionList({ folder: space, items: SPACE_CORRIDOR_INFO as any });
    addConfigDebugToggle({
        folder: space,
        model: extension.config.debug as any,
        key: "spaceCorridor",
        legend: SPACE_CORRIDOR_LEGEND as any,
        onChange: () => extension.applyConfig(true),
    });
    reset(space, extension.config.space, () => defaults.space);
    live(space.addInput(extension.config.space, "speed", { label: "Космическая скорость", min: 60, max: 1800, step: 10 }));
    live(space.addInput(extension.config.space, "radiusX", { label: "Ширина corridor", min: 20, max: 800, step: 5 }));
    live(space.addInput(extension.config.space, "radiusY", { label: "Высота corridor", min: 20, max: 800, step: 5 }));
    live(space.addInput(extension.config.space, "impulse", { label: "Сила уклонения", min: 0.1, max: 6, step: 0.05 }));
    live(space.addInput(extension.config.space, "response", { label: "Отклик уклонения", min: 0.1, max: 20, step: 0.1 }));
    live(space.addInput(extension.config.space, "macroSteering", { label: "Изгиб macro-route", min: 0, max: 1, step: 0.01 }));
    live(space.addInput(extension.config.space, "captureRadius", { label: "Радиус захвата", min: 30, max: 900, step: 5 }));
    live(space.addInput(extension.config.space, "captureAssist", { label: "Помощь захвата", min: 0, max: 1, step: 0.01 }));
    addCameraProfile(space, "Space Chase Camera", extension.config.camera.spaceChase, defaults.camera.spaceChase, "spaceChase", true);

    const capture = gui.addFolder({ title: "Capture & Miss", expanded: false });
    addConfigDescriptionList({ folder: capture, items: CAPTURE_MISS_INFO as any });
    reset(capture, extension.config.capture, () => defaults.capture);
    live(capture.addInput(extension.config.capture, "decisionDistance", { label: "Дистанция решения", min: 20, max: 1500, step: 5 }));
    live(capture.addInput(extension.config.capture, "maxApproachAngle", { label: "Допустимый угол", min: 1, max: 89, step: 1 }));
    live(capture.addInput(extension.config.capture, "maxLateralSpeed", { label: "Боковая скорость", min: 1, max: 1200, step: 5 }));
    live(capture.addInput(extension.config.capture, "assistResponse", { label: "Плавность захвата", min: 0.1, max: 20, step: 0.1 }));
    live(capture.addInput(extension.config.capture, "completionDistance", { label: "Точность посадки", min: 0.1, max: 150, step: 0.5 }));
    live(capture.addInput(extension.config.capture, "missContinuationDistance", { label: "Продолжение промаха", min: 500, max: 12000, step: 50 }));
    capture.addButton({ title: "Тест: следующий пролёт мимо" }).on("click", () => extension.forceNextMiss());
    addCameraProfile(capture, "Capture Camera", extension.config.camera.capture, defaults.camera.capture, "captureCamera", true);

    const safety = gui.addFolder({ title: "Camera Safety", expanded: false });
    addConfigDescriptionList({ folder: safety, items: CAMERA_GLOBAL_INFO as any });
    addConfigDebugToggle({
        folder: safety,
        model: extension.config.debug as any,
        key: "occlusion",
        legend: CAMERA_DEBUG_LEGEND as any,
        onChange: () => extension.applyConfig(true),
    });
    reset(safety, extension.config.cameraSafety, () => defaults.cameraSafety);
    live(safety.addInput(extension.config.cameraSafety, "occlusionMargin", { label: "Запас от планет", min: 0, max: 500, step: 5 }));
    live(safety.addInput(extension.config.cameraSafety, "sideHysteresis", { label: "Удержание стороны", min: 0, max: 1, step: 0.01 }));
}
