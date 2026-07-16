import {
    applyCornFlightPalettePreset,
    applyCornFlightPlanetGeneratorPreset,
    createCornFlightDefaults,
    type CornFlightConfig,
} from "../../CornFlightConfig";

export type FlightCorridorLabState =
    | "planetCruise"
    | "planetAim"
    | "takeoff"
    | "tunnelCruise"
    | "spaceCruise"
    | "spaceAim"
    | "capture"
    | "miss";

export type FlightCorridorCameraProfileConfig = {
    distance: number;
    maxHeroRadius: number;
    height: number;
    lateral: number;
    lookAhead: number;
    fov: number;
    damping: number;
    focusResponse: number;
    focusMaxLag: number;
    operatorResponse: number;
    operatorMaxLag: number;
    transitionDuration: number;
    framingPadding: number;
    heroFramingRadius: number;
};

export type FlightCorridorLabConfig = {
    controls: {
        mouseEnabled: boolean;
        sectorAssist: number;
        sectorDeadzone: number;
        sectorHysteresis: number;
        sectorCooldown: number;
        routeResponse: number;
        releaseResponse: number;
    };
    editor: {
        timeScale: number;
        smokeOpacity: number;
        smokeDepth: number;
        smokeSpeed: number;
    };
    world: {
        chunkSize: number;
        chunkRadiusXZ: number;
        chunkRadiusY: number;
    };
    planet: {
        speed: number;
        minSpeed: number;
        maxSpeed: number;
        acceleration: number;
        braking: number;
        altitude: number;
        minAltitude: number;
        maxAltitude: number;
        altitudeSpeed: number;
        altitudeResponse: number;
        turnRate: number;
        turnResponse: number;
        previewDistance: number;
        longitudeSegments: number;
        latitudeSegments: number;
    };
    aim: {
        slowTimeScale: number;
        boostChargeRate: number;
        boostMin: number;
        boostMax: number;
        steering: number;
        routeDistance: number;
        routeSamples: number;
        surfaceContinuationDistance: number;
        departureBlendDistance: number;
        departureLift: number;
        cruiseLift: number;
        arrivalBlendDistance: number;
        landingContinuationDistance: number;
        protectedDistance: number;
        joinGuardDistance: number;
        routeEditResponse: number;
        routeEditMaxPointSpeed: number;
    };
    space: {
        speed: number;
        radiusX: number;
        radiusY: number;
        impulse: number;
        response: number;
        macroSteering: number;
        captureRadius: number;
        captureAssist: number;
        tunnelLookAhead: number;
        tunnelOpacity: number;
    };
    openSpace: {
        speed: number;
        radiusX: number;
        radiusY: number;
        asteroidCount: number;
        asteroidSpread: number;
        asteroidDepth: number;
        centrifugeSpeed: number;
    };
    capture: {
        decisionDistance: number;
        maxApproachAngle: number;
        maxLateralSpeed: number;
        assistResponse: number;
        completionDistance: number;
        missContinuationDistance: number;
    };
    camera: {
        surface: FlightCorridorCameraProfileConfig;
        planetAim: FlightCorridorCameraProfileConfig;
        tunnelChase: FlightCorridorCameraProfileConfig;
        spaceChase: FlightCorridorCameraProfileConfig;
        spaceAim: FlightCorridorCameraProfileConfig;
        transfer: FlightCorridorCameraProfileConfig;
        capture: FlightCorridorCameraProfileConfig;
    };
    cameraSafety: {
        occlusionMargin: number;
        sideHysteresis: number;
    };
    debug: {
        surfaceGrid: boolean;
        surfaceCamera: boolean;
        planetAimCamera: boolean;
        spaceAimCamera: boolean;
        spaceCorridor: boolean;
        tunnelCamera: boolean;
        spaceCamera: boolean;
        transferCamera: boolean;
        captureCamera: boolean;
        motion: boolean;
        occlusion: boolean;
        spaceGrid: boolean;
    };
};

export const FLIGHT_CORRIDOR_LAB_CONFIG_KEY = "flight_corridor_lab_config_v3";
export const FLIGHT_CORRIDOR_LAB_SEED_KEY = "flight_corridor_lab_seed_version";
export const FLIGHT_CORRIDOR_LAB_SEED_VERSION = "three-flight-modes-v3.2";

export function createFlightCorridorPlanetaryDefaults(): CornFlightConfig {
    const config = createCornFlightDefaults();
    applyCornFlightPalettePreset(config, "default");
    applyCornFlightPlanetGeneratorPreset(config, "reference");
    config.planets.currentPreset = "reference";
    config.planets.nextPreset = "earth";
    config.planets.currentRadius = 620;
    config.planets.nextRadius = 470;
    config.planets.currentSeed = 314159;
    config.planets.nextSeed = 271828;
    config.planets.autoGenerateNext = false;
    config.transfer.distance = 3600;
    config.planets.rotationSpeed = 0.018;
    config.planets.waterRotationSpeed = 0.026;
    config.airplane.scale = 0.42;
    config.gameplay.energyDrain = 0;
    config.scene.fogNear = 600;
    config.scene.fogFar = 14000;
    config.scene.exposure = 1.12;
    return config;
}

const cameraProfile = (
    distance: number,
    height: number,
    lateral: number,
    lookAhead: number,
    fov: number,
    damping: number,
    overrides: Partial<FlightCorridorCameraProfileConfig> = {},
): FlightCorridorCameraProfileConfig => ({
    distance,
    maxHeroRadius: Math.ceil(Math.hypot(distance, height, lateral) * 1.2 / 10) * 10,
    height,
    lateral,
    lookAhead,
    fov,
    damping,
    focusResponse: damping * 1.35,
    focusMaxLag: Math.max(60, distance * 0.22),
    operatorResponse: damping,
    operatorMaxLag: Math.max(80, distance * 0.36),
    transitionDuration: 0.48,
    framingPadding: 1.08,
    heroFramingRadius: 70,
    ...overrides,
});

export function createFlightCorridorLabDefaults(): FlightCorridorLabConfig {
    return {
        controls: {
            mouseEnabled: false,
            sectorAssist: 7.5,
            sectorDeadzone: 0.16,
            sectorHysteresis: 7,
            sectorCooldown: 0.09,
            routeResponse: 4.5,
            releaseResponse: 6,
        },
        editor: {
            timeScale: 1,
            smokeOpacity: 0.34,
            smokeDepth: 1450,
            smokeSpeed: 0.018,
        },
        world: {
            chunkSize: 800,
            chunkRadiusXZ: 2,
            chunkRadiusY: 1,
        },
        planet: {
            speed: 180,
            minSpeed: 65,
            maxSpeed: 430,
            acceleration: 2.8,
            braking: 3.6,
            altitude: 48,
            minAltitude: 18,
            maxAltitude: 230,
            altitudeSpeed: 105,
            altitudeResponse: 5.2,
            turnRate: 1.15,
            turnResponse: 5.4,
            previewDistance: 1150,
            longitudeSegments: 16,
            latitudeSegments: 8,
        },
        aim: {
            slowTimeScale: 0.18,
            boostChargeRate: 0.42,
            boostMin: 0.35,
            boostMax: 1,
            steering: 0.72,
            routeDistance: 2300,
            routeSamples: 128,
            surfaceContinuationDistance: 520,
            departureBlendDistance: 680,
            departureLift: 420,
            cruiseLift: 520,
            arrivalBlendDistance: 620,
            landingContinuationDistance: 320,
            protectedDistance: 460,
            joinGuardDistance: 360,
            routeEditResponse: 7.5,
            routeEditMaxPointSpeed: 180,
        },
        space: {
            speed: 520,
            radiusX: 190,
            radiusY: 135,
            impulse: 2.1,
            response: 6.4,
            macroSteering: 0.22,
            captureRadius: 260,
            captureAssist: 0.7,
            tunnelLookAhead: 2600,
            tunnelOpacity: 0.16,
        },
        openSpace: {
            speed: 560,
            radiusX: 280,
            radiusY: 210,
            asteroidCount: 52,
            asteroidSpread: 680,
            asteroidDepth: 3400,
            centrifugeSpeed: 0.16,
        },
        capture: {
            decisionDistance: 360,
            maxApproachAngle: 48,
            maxLateralSpeed: 190,
            assistResponse: 3.8,
            completionDistance: 18,
            missContinuationDistance: 3600,
        },
        camera: {
            surface: cameraProfile(360, 135, 155, 125, 58, 5.6),
            planetAim: cameraProfile(1480, 460, 0, 80, 63, 3.8),
            tunnelChase: cameraProfile(330, 92, 0, 230, 62, 7.5),
            spaceChase: cameraProfile(430, 135, 0, 290, 66, 6.2),
            spaceAim: cameraProfile(1520, 430, 0, 100, 64, 3.6),
            transfer: cameraProfile(1500, 420, 0, 120, 64, 3.6, {
                focusMaxLag: 900,
                operatorMaxLag: 1200,
                transitionDuration: 0.72,
                framingPadding: 1.12,
                heroFramingRadius: 120,
            }),
            capture: cameraProfile(410, 145, 125, 120, 58, 4.6),
        },
        cameraSafety: {
            occlusionMargin: 95,
            sideHysteresis: 0.18,
        },
        debug: {
            surfaceGrid: false,
            surfaceCamera: false,
            planetAimCamera: false,
            spaceAimCamera: false,
            spaceCorridor: false,
            tunnelCamera: false,
            spaceCamera: false,
            transferCamera: false,
            captureCamera: false,
            motion: false,
            occlusion: false,
            spaceGrid: false,
        },
    };
}

const finite = (value: unknown, fallback: number, min: number, max: number) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
};

export function normalizeFlightCorridorLabConfig(source: unknown): FlightCorridorLabConfig {
    const defaults = createFlightCorridorLabDefaults();
    const config = source && typeof source === "object"
        ? source as FlightCorridorLabConfig
        : defaults;
    const group = <K extends keyof FlightCorridorLabConfig>(key: K) => {
        const value = config[key];
        if (!value || typeof value !== "object") (config as any)[key] = { ...defaults[key] };
        Object.keys(defaults[key]).forEach((field) => {
            if ((config[key] as any)[field] === undefined) (config[key] as any)[field] = (defaults[key] as any)[field];
        });
        return config[key] as any;
    };
    const controls = group("controls");
    controls.mouseEnabled = controls.mouseEnabled === true;
    controls.sectorAssist = finite(controls.sectorAssist, defaults.controls.sectorAssist, 0, 30);
    controls.sectorDeadzone = finite(controls.sectorDeadzone, defaults.controls.sectorDeadzone, 0, 0.95);
    controls.sectorHysteresis = finite(controls.sectorHysteresis, defaults.controls.sectorHysteresis, 0, 22.5);
    controls.sectorCooldown = finite(controls.sectorCooldown, defaults.controls.sectorCooldown, 0, 1);
    controls.routeResponse = finite(controls.routeResponse, defaults.controls.routeResponse, 0, 30);
    controls.releaseResponse = finite(controls.releaseResponse, defaults.controls.releaseResponse, 0, 30);
    const editor = group("editor");
    editor.timeScale = finite(editor.timeScale, defaults.editor.timeScale, 0, 3);
    editor.smokeOpacity = finite(editor.smokeOpacity, defaults.editor.smokeOpacity, 0, 1);
    editor.smokeDepth = finite(editor.smokeDepth, defaults.editor.smokeDepth, 100, 8000);
    editor.smokeSpeed = finite(editor.smokeSpeed, defaults.editor.smokeSpeed, -1, 1);
    const world = group("world");
    world.chunkSize = finite(world.chunkSize, defaults.world.chunkSize, 100, 4000);
    world.chunkRadiusXZ = Math.round(finite(world.chunkRadiusXZ, defaults.world.chunkRadiusXZ, 1, 6));
    world.chunkRadiusY = Math.round(finite(world.chunkRadiusY, defaults.world.chunkRadiusY, 1, 4));
    const planet = group("planet");
    planet.speed = finite(planet.speed, defaults.planet.speed, 10, 1500);
    planet.minSpeed = finite(planet.minSpeed, defaults.planet.minSpeed, 0, planet.speed);
    planet.maxSpeed = finite(planet.maxSpeed, defaults.planet.maxSpeed, planet.speed, 2500);
    planet.acceleration = finite(planet.acceleration, defaults.planet.acceleration, 0.01, 30);
    planet.braking = finite(planet.braking, defaults.planet.braking, 0.01, 30);
    planet.minAltitude = finite(planet.minAltitude, defaults.planet.minAltitude, 0, 1000);
    planet.maxAltitude = finite(planet.maxAltitude, defaults.planet.maxAltitude, planet.minAltitude, 2000);
    planet.altitude = finite(planet.altitude, defaults.planet.altitude, planet.minAltitude, planet.maxAltitude);
    planet.altitudeSpeed = finite(planet.altitudeSpeed, defaults.planet.altitudeSpeed, 1, 1000);
    planet.altitudeResponse = finite(planet.altitudeResponse, defaults.planet.altitudeResponse, 0.1, 30);
    planet.turnRate = finite(planet.turnRate, defaults.planet.turnRate, 0.01, 6);
    planet.turnResponse = finite(planet.turnResponse, defaults.planet.turnResponse, 0.1, 30);
    planet.previewDistance = finite(planet.previewDistance, defaults.planet.previewDistance, 100, 6000);
    planet.longitudeSegments = Math.round(finite(planet.longitudeSegments, defaults.planet.longitudeSegments, 4, 24));
    planet.latitudeSegments = Math.round(finite(planet.latitudeSegments, defaults.planet.latitudeSegments, 2, 16));
    const aim = group("aim");
    aim.slowTimeScale = finite(aim.slowTimeScale, defaults.aim.slowTimeScale, 0.01, 1);
    aim.boostChargeRate = finite(aim.boostChargeRate, defaults.aim.boostChargeRate, 0.01, 4);
    aim.boostMin = finite(aim.boostMin, defaults.aim.boostMin, 0, 1);
    aim.boostMax = finite(aim.boostMax, defaults.aim.boostMax, aim.boostMin, 2);
    aim.steering = finite(aim.steering, defaults.aim.steering, 0.01, 3);
    aim.routeDistance = finite(aim.routeDistance, defaults.aim.routeDistance, 200, 10000);
    aim.routeSamples = Math.round(finite(aim.routeSamples, defaults.aim.routeSamples, 24, 256));
    aim.surfaceContinuationDistance = finite(aim.surfaceContinuationDistance, defaults.aim.surfaceContinuationDistance, 20, 4000);
    aim.departureBlendDistance = finite(aim.departureBlendDistance, defaults.aim.departureBlendDistance, 20, 5000);
    aim.departureLift = finite(aim.departureLift, defaults.aim.departureLift, 0, 3000);
    aim.cruiseLift = finite(aim.cruiseLift, defaults.aim.cruiseLift, 0, 5000);
    aim.arrivalBlendDistance = finite(aim.arrivalBlendDistance, defaults.aim.arrivalBlendDistance, 20, 5000);
    aim.landingContinuationDistance = finite(aim.landingContinuationDistance, defaults.aim.landingContinuationDistance, 20, 3000);
    aim.protectedDistance = finite(aim.protectedDistance, defaults.aim.protectedDistance, 0, 3000);
    aim.joinGuardDistance = finite(aim.joinGuardDistance, defaults.aim.joinGuardDistance, 0, 3000);
    aim.routeEditResponse = finite(aim.routeEditResponse, defaults.aim.routeEditResponse, 0.1, 30);
    aim.routeEditMaxPointSpeed = finite(aim.routeEditMaxPointSpeed, defaults.aim.routeEditMaxPointSpeed, 0, 2000);
    const space = group("space");
    space.speed = finite(space.speed, defaults.space.speed, 20, 3000);
    space.radiusX = finite(space.radiusX, defaults.space.radiusX, 10, 1200);
    space.radiusY = finite(space.radiusY, defaults.space.radiusY, 10, 1200);
    space.impulse = finite(space.impulse, defaults.space.impulse, 0.01, 10);
    space.response = finite(space.response, defaults.space.response, 0.1, 30);
    space.macroSteering = finite(space.macroSteering, defaults.space.macroSteering, 0, 2);
    space.captureRadius = finite(space.captureRadius, defaults.space.captureRadius, 20, 1500);
    space.captureAssist = finite(space.captureAssist, defaults.space.captureAssist, 0, 1);
    space.tunnelLookAhead = finite(space.tunnelLookAhead, defaults.space.tunnelLookAhead, 200, 10000);
    space.tunnelOpacity = finite(space.tunnelOpacity, defaults.space.tunnelOpacity, 0, 1);
    const openSpace = group("openSpace");
    openSpace.speed = finite(openSpace.speed, defaults.openSpace.speed, 20, 3000);
    openSpace.radiusX = finite(openSpace.radiusX, defaults.openSpace.radiusX, 10, 1800);
    openSpace.radiusY = finite(openSpace.radiusY, defaults.openSpace.radiusY, 10, 1800);
    openSpace.asteroidCount = Math.round(finite(openSpace.asteroidCount, defaults.openSpace.asteroidCount, 0, 96));
    openSpace.asteroidSpread = finite(openSpace.asteroidSpread, defaults.openSpace.asteroidSpread, 80, 3000);
    openSpace.asteroidDepth = finite(openSpace.asteroidDepth, defaults.openSpace.asteroidDepth, 300, 12000);
    openSpace.centrifugeSpeed = finite(openSpace.centrifugeSpeed, defaults.openSpace.centrifugeSpeed, -2, 2);
    const capture = group("capture");
    capture.decisionDistance = finite(capture.decisionDistance, defaults.capture.decisionDistance, 20, 3000);
    capture.maxApproachAngle = finite(capture.maxApproachAngle, defaults.capture.maxApproachAngle, 1, 89);
    capture.maxLateralSpeed = finite(capture.maxLateralSpeed, defaults.capture.maxLateralSpeed, 1, 3000);
    capture.assistResponse = finite(capture.assistResponse, defaults.capture.assistResponse, 0.01, 30);
    capture.completionDistance = finite(capture.completionDistance, defaults.capture.completionDistance, 0.1, 300);
    capture.missContinuationDistance = finite(capture.missContinuationDistance, defaults.capture.missContinuationDistance, 200, 20000);
    const camera = group("camera");
    const normalizeProfile = (key: keyof Pick<typeof camera, "surface" | "planetAim" | "tunnelChase" | "spaceChase" | "spaceAim" | "transfer" | "capture">) => {
        if (!camera[key] || typeof camera[key] !== "object") camera[key] = { ...defaults.camera[key] };
        const profile = camera[key];
        const profileDefaults = defaults.camera[key];
        profile.distance = finite(profile.distance, profileDefaults.distance, 20, 6000);
        profile.maxHeroRadius = finite(profile.maxHeroRadius, profileDefaults.maxHeroRadius, 20, 8000);
        profile.height = finite(profile.height, profileDefaults.height, -1000, 3000);
        profile.lateral = finite(profile.lateral, profileDefaults.lateral, -3000, 3000);
        profile.lookAhead = finite(profile.lookAhead, profileDefaults.lookAhead, -1000, 2000);
        profile.fov = finite(profile.fov, profileDefaults.fov, 25, 110);
        profile.damping = finite(profile.damping, profileDefaults.damping, 0.1, 30);
        profile.focusResponse = finite(profile.focusResponse, profileDefaults.focusResponse, 0.1, 40);
        profile.focusMaxLag = finite(profile.focusMaxLag, profileDefaults.focusMaxLag, 0, 6000);
        profile.operatorResponse = finite(profile.operatorResponse, profileDefaults.operatorResponse, 0.1, 40);
        profile.operatorMaxLag = finite(profile.operatorMaxLag, profileDefaults.operatorMaxLag, 0, 8000);
        profile.transitionDuration = finite(profile.transitionDuration, profileDefaults.transitionDuration, 0.05, 3);
        profile.framingPadding = finite(profile.framingPadding, profileDefaults.framingPadding, 1, 2.5);
        profile.heroFramingRadius = finite(profile.heroFramingRadius, profileDefaults.heroFramingRadius, 1, 1000);
    };
    normalizeProfile("surface");
    normalizeProfile("planetAim");
    normalizeProfile("tunnelChase");
    normalizeProfile("spaceChase");
    normalizeProfile("spaceAim");
    normalizeProfile("transfer");
    normalizeProfile("capture");
    const cameraSafety = group("cameraSafety");
    cameraSafety.occlusionMargin = finite(cameraSafety.occlusionMargin, defaults.cameraSafety.occlusionMargin, 0, 800);
    cameraSafety.sideHysteresis = finite(cameraSafety.sideHysteresis, defaults.cameraSafety.sideHysteresis, 0, 1);
    const debug = group("debug");
    Object.keys(defaults.debug).forEach((key) => { debug[key] = debug[key] === true; });
    return config;
}
