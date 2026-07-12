export type CornFlightPalette = {
    red: string;
    white: string;
    brown: string;
    brownDark: string;
    pink: string;
    yellow: string;
    blue: string;
    skyTop: string;
    skyBottom: string;
    fog: string;
};

export type CornFlightPalettePreset = "default" | "neon" | "night" | "vintage" | "custom";

export type CornFlightPlanetPreset = "reference" | "sand" | "earth" | "night" | "neon" | "ice";
export type CornFlightInputSource = "keyboard" | "mouse" | "touch" | "disabled";
export type CornFlightFlightMode = "arcade" | "chase";

export type CornFlightPlanetGeneratorPreset = {
    roughness: number;
    segments: number;
    continentScale: number;
    continentOctaves: number;
    seaLevel: number;
    coastWidth: number;
    sandWidth: number;
    terrainHeight: number;
    waterWaveAmplitude: number;
    waterWaveFrequency: number;
    waterWaveSpeed: number;
    rotationSpeed: number;
    waterRotationSpeed: number;
    biomeDensity: number;
};

export type CornFlightPlanetPalette = {
    surface: string;
    surfaceDark: string;
    sand: string;
    land: string;
    landDark: string;
    biome: string;
    atmosphere: string;
    skyTop: string;
    skyBottom: string;
    fog: string;
};

export const CORN_FLIGHT_PLANET_PRESETS: Record<CornFlightPlanetPreset, CornFlightPlanetPalette> = {
    reference: {
        surface: "#68c3c0",
        surfaceDark: "#4f9d98",
        sand: "#f4ce93",
        land: "#7ca56c",
        landDark: "#8f6a4f",
        biome: "#5f7d4d",
        atmosphere: "#f4ce93",
        skyTop: "#e4e0ba",
        skyBottom: "#f7d9aa",
        fog: "#f7d9aa",
    },
    sand: {
        surface: "#68c3c0",
        surfaceDark: "#4f9d98",
        sand: "#d7bd78",
        land: "#c8c46f",
        landDark: "#7ca56c",
        biome: "#6f8b59",
        atmosphere: "#f4ce93",
        skyTop: "#e4e0ba",
        skyBottom: "#f7d9aa",
        fog: "#f7d9aa",
    },
    earth: {
        surface: "#5eb9bd",
        surfaceDark: "#397f82",
        sand: "#d2b87a",
        land: "#789b58",
        landDark: "#76543c",
        biome: "#426c35",
        atmosphere: "#d9e3c0",
        skyTop: "#a9ced1",
        skyBottom: "#f1d4a4",
        fog: "#d8cfad",
    },
    night: {
        surface: "#172c4c",
        surfaceDark: "#091426",
        sand: "#59637f",
        land: "#35476c",
        landDark: "#18233d",
        biome: "#7d87b8",
        atmosphere: "#516b95",
        skyTop: "#030611",
        skyBottom: "#101c33",
        fog: "#0c1729",
    },
    neon: {
        surface: "#40105f",
        surfaceDark: "#170024",
        sand: "#ffca66",
        land: "#9b3bd1",
        landDark: "#421060",
        biome: "#00f5d4",
        atmosphere: "#00f5d4",
        skyTop: "#100024",
        skyBottom: "#500066",
        fog: "#2a0041",
    },
    ice: {
        surface: "#8dd5e7",
        surfaceDark: "#417b9b",
        sand: "#d7edf1",
        land: "#dff4f6",
        landDark: "#83aec8",
        biome: "#ffffff",
        atmosphere: "#e8fbff",
        skyTop: "#b8d7e8",
        skyBottom: "#edf7f8",
        fog: "#d8eef4",
    },
};

export const CORN_FLIGHT_PLANET_GENERATOR_PRESETS: Record<CornFlightPlanetPreset, CornFlightPlanetGeneratorPreset> = {
    reference: {
        roughness: 7,
        segments: 44,
        continentScale: 1.35,
        continentOctaves: 4,
        seaLevel: 0.08,
        coastWidth: 0.08,
        sandWidth: 0.12,
        terrainHeight: 28,
        waterWaveAmplitude: 4,
        waterWaveFrequency: 3.2,
        waterWaveSpeed: 0.55,
        rotationSpeed: 0.055,
        waterRotationSpeed: 0.025,
        biomeDensity: 0.32,
    },
    sand: {
        roughness: 11,
        segments: 44,
        continentScale: 1.2,
        continentOctaves: 4,
        seaLevel: -0.03,
        coastWidth: 0.1,
        sandWidth: 0.34,
        terrainHeight: 34,
        waterWaveAmplitude: 5,
        waterWaveFrequency: 3.5,
        waterWaveSpeed: 0.62,
        rotationSpeed: 0.065,
        waterRotationSpeed: 0.03,
        biomeDensity: 0.24,
    },
    earth: {
        roughness: 15,
        segments: 52,
        continentScale: 1.55,
        continentOctaves: 5,
        seaLevel: 0.1,
        coastWidth: 0.07,
        sandWidth: 0.11,
        terrainHeight: 48,
        waterWaveAmplitude: 4.5,
        waterWaveFrequency: 3.8,
        waterWaveSpeed: 0.7,
        rotationSpeed: 0.05,
        waterRotationSpeed: 0.025,
        biomeDensity: 0.68,
    },
    night: {
        roughness: 18,
        segments: 48,
        continentScale: 1.75,
        continentOctaves: 4,
        seaLevel: 0.06,
        coastWidth: 0.06,
        sandWidth: 0.08,
        terrainHeight: 52,
        waterWaveAmplitude: 3,
        waterWaveFrequency: 4.2,
        waterWaveSpeed: 0.42,
        rotationSpeed: 0.04,
        waterRotationSpeed: 0.018,
        biomeDensity: 0.44,
    },
    neon: {
        roughness: 21,
        segments: 44,
        continentScale: 1.9,
        continentOctaves: 4,
        seaLevel: 0.04,
        coastWidth: 0.04,
        sandWidth: 0.07,
        terrainHeight: 58,
        waterWaveAmplitude: 7,
        waterWaveFrequency: 4.8,
        waterWaveSpeed: 0.95,
        rotationSpeed: 0.07,
        waterRotationSpeed: 0.045,
        biomeDensity: 0.55,
    },
    ice: {
        roughness: 17,
        segments: 52,
        continentScale: 1.45,
        continentOctaves: 5,
        seaLevel: 0.02,
        coastWidth: 0.05,
        sandWidth: 0.08,
        terrainHeight: 50,
        waterWaveAmplitude: 2.5,
        waterWaveFrequency: 4,
        waterWaveSpeed: 0.38,
        rotationSpeed: 0.045,
        waterRotationSpeed: 0.015,
        biomeDensity: 0.38,
    },
};

export const CORN_FLIGHT_PALETTE_PRESETS: Record<Exclude<CornFlightPalettePreset, "custom">, CornFlightPalette> = {
    default: {
        red: "#f25346",
        white: "#d8d0d1",
        brown: "#59332e",
        brownDark: "#23190f",
        pink: "#f5986e",
        yellow: "#f4ce93",
        blue: "#68c3c0",
        skyTop: "#e4e0ba",
        skyBottom: "#f7d9aa",
        fog: "#f7d9aa",
    },
    neon: {
        red: "#ff2e88",
        white: "#ecf9ff",
        brown: "#5b2a86",
        brownDark: "#12002f",
        pink: "#ff8bd1",
        yellow: "#ffe66d",
        blue: "#00f5d4",
        skyTop: "#16003b",
        skyBottom: "#52006a",
        fog: "#310052",
    },
    night: {
        red: "#e45756",
        white: "#cad7e5",
        brown: "#3b2f45",
        brownDark: "#0a0f1f",
        pink: "#b98ea7",
        yellow: "#e8c77b",
        blue: "#246a86",
        skyTop: "#050816",
        skyBottom: "#152642",
        fog: "#101a2e",
    },
    vintage: {
        red: "#b85c4b",
        white: "#e8dcc4",
        brown: "#6f4e37",
        brownDark: "#2f261f",
        pink: "#c98f76",
        yellow: "#d7b56d",
        blue: "#6f9b95",
        skyTop: "#b8a88a",
        skyBottom: "#dfc89f",
        fog: "#c7b28e",
    },
};

export type CornFlightConfig = {
    flightMode: CornFlightFlightMode;
    palettePreset: CornFlightPalettePreset;
    palette: CornFlightPalette;
    scene: {
        fogNear: number;
        fogFar: number;
        exposure: number;
    };
    lights: {
        hemisphereSky: string;
        hemisphereGround: string;
        hemisphereIntensity: number;
        ambientColor: string;
        ambientIntensity: number;
        sunColor: string;
        sunIntensity: number;
        sunX: number;
        sunY: number;
        sunZ: number;
        shadows: boolean;
    };
    airplane: {
        scale: number;
        defaultHeight: number;
        rangeX: number;
        rangeY: number;
        response: number;
        rollFactor: number;
        pitchFactor: number;
        propellerSpeed: number;
        hairSpeed: number;
    };
    sea: {
        radius: number;
        length: number;
        opacity: number;
        rotationSpeed: number;
        wavesMinAmplitude: number;
        wavesMaxAmplitude: number;
        wavesMinSpeed: number;
        wavesMaxSpeed: number;
    };
    sky: {
        cloudCount: number;
        minHeight: number;
        heightSpread: number;
        minDepth: number;
        depthSpread: number;
        minScale: number;
        maxScale: number;
        rotationSpeed: number;
    };
    planets: {
        currentPreset: CornFlightPlanetPreset;
        nextPreset: CornFlightPlanetPreset;
        currentRadius: number;
        nextRadius: number;
        currentSeed: number;
        nextSeed: number;
        roughness: number;
        segments: number;
        continentScale: number;
        continentOctaves: number;
        seaLevel: number;
        coastWidth: number;
        sandWidth: number;
        landCoverage: number;
        terrainHeight: number;
        waterWaveAmplitude: number;
        waterWaveFrequency: number;
        waterWaveSpeed: number;
        rotationSpeed: number;
        waterRotationSpeed: number;
        biomeDensity: number;
        autoGenerateNext: boolean;
        randomRadiusMin: number;
        randomRadiusMax: number;
    };
    transfer: {
        enabled: boolean;
        distance: number;
        duration: number;
        arcHeight: number;
        lateralArc: number;
        departureArcAngle: number;
        departureLift: number;
        arrivalArcAngle: number;
        arrivalClearance: number;
        takeoffBank: number;
        endpointHandle: number;
        midpointHandle: number;
        departureSpeedScale: number;
        arrivalSpeedScale: number;
    };
    input: {
        source: CornFlightInputSource;
        keyboardSensitivity: number;
        pointerSensitivity: number;
        keyboardPressDuration: number;
        keyboardReleaseDuration: number;
        doubleTapDelay: number;
        doubleTapDistance: number;
        orbitInclinationSpeed: number;
        maxOrbitInclination: number;
    };
    chase: {
        minSpeed: number;
        maxSpeed: number;
        acceleration: number;
        brake: number;
        turnRate: number;
        orbitSpeedScale: number;
        minAltitude: number;
        maxAltitude: number;
        climbSpeed: number;
        climbResponse: number;
        cameraDistance: number;
        cameraHeight: number;
        cameraLookAhead: number;
        cameraDamping: number;
        cameraFov: number;
        previewRefresh: number;
    };
    camera: {
        followDistance: number;
        followHeight: number;
        lookAhead: number;
        damping: number;
        cinematicFov: number;
        transferFitPadding: number;
        transferOverviewHeight: number;
        transferLookAheadScale: number;
        transferPlaneFramingWeight: number;
        transferMinDistance: number;
        transferMaxDistance: number;
        transferOverviewStart: number;
        transferOverviewEnd: number;
        transferPathTension: number;
    };
    gameplay: {
        enabled: boolean;
        baseSpeed: number;
        maxSpeed: number;
        acceleration: number;
        energyDrain: number;
        coinEnergy: number;
        coinSpawnDistance: number;
        obstacleSpawnDistance: number;
        coinCollisionRadius: number;
        obstacleCollisionRadius: number;
        planetRingCount: number;
        planetObstacleCount: number;
    };
    debug: {
        paused: boolean;
        wireframe: boolean;
        showCollisionRadii: boolean;
        transferDevelopment: boolean;
        transferPreviewProgress: number;
        showTransferPath: boolean;
        showCameraPath: boolean;
        showTransferFrames: boolean;
    };
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export function createCornFlightDefaults(): CornFlightConfig {
    return {
        flightMode: "arcade",
        palettePreset: "default",
        palette: clone(CORN_FLIGHT_PALETTE_PRESETS.default),
        scene: {
            fogNear: 100,
            fogFar: 950,
            exposure: 1,
        },
        lights: {
            hemisphereSky: "#aaaaaa",
            hemisphereGround: "#000000",
            hemisphereIntensity: 0.9,
            ambientColor: "#dc8874",
            ambientIntensity: 0.5,
            sunColor: "#ffffff",
            sunIntensity: 0.9,
            sunX: 150,
            sunY: 350,
            sunZ: 350,
            shadows: true,
        },
        airplane: {
            scale: 0.25,
            defaultHeight: 100,
            rangeX: 100,
            rangeY: 75,
            response: 7.5,
            rollFactor: 0.0128,
            pitchFactor: 0.0064,
            propellerSpeed: 18,
            hairSpeed: 8,
        },
        sea: {
            radius: 600,
            length: 800,
            opacity: 0.8,
            rotationSpeed: 0.3,
            wavesMinAmplitude: 5,
            wavesMaxAmplitude: 20,
            wavesMinSpeed: 0.8,
            wavesMaxSpeed: 2.4,
        },
        sky: {
            cloudCount: 20,
            minHeight: 750,
            heightSpread: 200,
            minDepth: -800,
            depthSpread: 500,
            minScale: 1,
            maxScale: 3,
            rotationSpeed: 0.6,
        },
        planets: {
            currentPreset: "reference",
            nextPreset: "earth",
            currentRadius: 600,
            nextRadius: 480,
            currentSeed: 13579,
            nextSeed: 24680,
            roughness: 7,
            segments: 44,
            continentScale: 1.35,
            continentOctaves: 4,
            seaLevel: 0.08,
            coastWidth: 0.08,
            sandWidth: 0.12,
            landCoverage: 0.46,
            terrainHeight: 28,
            waterWaveAmplitude: 4,
            waterWaveFrequency: 3.2,
            waterWaveSpeed: 0.55,
            rotationSpeed: 0.055,
            waterRotationSpeed: 0.025,
            biomeDensity: 0.32,
            autoGenerateNext: true,
            randomRadiusMin: 360,
            randomRadiusMax: 820,
        },
        transfer: {
            enabled: true,
            distance: 1800,
            duration: 4.8,
            arcHeight: 520,
            lateralArc: 180,
            departureArcAngle: 42,
            departureLift: 260,
            arrivalArcAngle: 38,
            arrivalClearance: 320,
            takeoffBank: 0.28,
            endpointHandle: 0.28,
            midpointHandle: 0.15,
            departureSpeedScale: 1,
            arrivalSpeedScale: 1,
        },
        input: {
            source: "keyboard",
            keyboardSensitivity: 1,
            pointerSensitivity: 1,
            keyboardPressDuration: 0.42,
            keyboardReleaseDuration: 0.58,
            doubleTapDelay: 280,
            doubleTapDistance: 40,
            orbitInclinationSpeed: 0.7,
            maxOrbitInclination: 1.15,
        },
        chase: {
            minSpeed: 0.28,
            maxSpeed: 1.8,
            acceleration: 0.85,
            brake: 1.15,
            turnRate: 1.35,
            orbitSpeedScale: 0.22,
            minAltitude: -35,
            maxAltitude: 220,
            climbSpeed: 105,
            climbResponse: 5.5,
            cameraDistance: 330,
            cameraHeight: 95,
            cameraLookAhead: 120,
            cameraDamping: 5.2,
            cameraFov: 58,
            previewRefresh: 0.08,
        },
        camera: {
            followDistance: 230,
            followHeight: 45,
            lookAhead: 34,
            damping: 4.5,
            cinematicFov: 65,
            transferFitPadding: 1.18,
            transferOverviewHeight: 0.38,
            transferLookAheadScale: 0.28,
            transferPlaneFramingWeight: 0.35,
            transferMinDistance: 220,
            transferMaxDistance: 2600,
            transferOverviewStart: 0.18,
            transferOverviewEnd: 0.82,
            transferPathTension: 0.35,
        },
        gameplay: {
            enabled: true,
            baseSpeed: 0.35,
            maxSpeed: 1.6,
            acceleration: 0.012,
            energyDrain: 1.15,
            coinEnergy: 3,
            coinSpawnDistance: 100,
            obstacleSpawnDistance: 50,
            coinCollisionRadius: 15,
            obstacleCollisionRadius: 12,
            planetRingCount: 48,
            planetObstacleCount: 28,
        },
        debug: {
            paused: false,
            wireframe: false,
            showCollisionRadii: false,
            transferDevelopment: false,
            transferPreviewProgress: 0,
            showTransferPath: false,
            showCameraPath: false,
            showTransferFrames: false,
        },
    };
}

const number = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const color = (value: unknown, fallback: string) =>
    typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

const object = <T extends object>(value: unknown, fallback: T): T => {
    const target = value && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, unknown>
        : {};
    Object.keys(fallback).forEach((key) => {
        if (target[key] === undefined) target[key] = clone((fallback as any)[key]);
    });
    return target as T;
};

export function normalizeCornFlightConfig(source: unknown): CornFlightConfig {
    const defaults = createCornFlightDefaults();
    const config = object(source, defaults) as CornFlightConfig;

    config.flightMode = ["arcade", "chase"].includes(config.flightMode)
        ? config.flightMode
        : defaults.flightMode;

    config.palettePreset = ["default", "neon", "night", "vintage", "custom"].includes(config.palettePreset)
        ? config.palettePreset
        : defaults.palettePreset;

    config.palette = object(config.palette, defaults.palette);
    Object.keys(defaults.palette).forEach((key) => {
        (config.palette as any)[key] = color((config.palette as any)[key], (defaults.palette as any)[key]);
    });

    config.scene = object(config.scene, defaults.scene);
    config.scene.fogNear = number(config.scene.fogNear, defaults.scene.fogNear, 0, 5000);
    config.scene.fogFar = number(config.scene.fogFar, defaults.scene.fogFar, config.scene.fogNear + 1, 20000);
    config.scene.exposure = number(config.scene.exposure, defaults.scene.exposure, 0.1, 4);

    config.lights = object(config.lights, defaults.lights);
    config.lights.hemisphereSky = color(config.lights.hemisphereSky, defaults.lights.hemisphereSky);
    config.lights.hemisphereGround = color(config.lights.hemisphereGround, defaults.lights.hemisphereGround);
    config.lights.ambientColor = color(config.lights.ambientColor, defaults.lights.ambientColor);
    config.lights.sunColor = color(config.lights.sunColor, defaults.lights.sunColor);
    config.lights.hemisphereIntensity = number(config.lights.hemisphereIntensity, defaults.lights.hemisphereIntensity, 0, 5);
    config.lights.ambientIntensity = number(config.lights.ambientIntensity, defaults.lights.ambientIntensity, 0, 5);
    config.lights.sunIntensity = number(config.lights.sunIntensity, defaults.lights.sunIntensity, 0, 8);
    config.lights.sunX = number(config.lights.sunX, defaults.lights.sunX, -2000, 2000);
    config.lights.sunY = number(config.lights.sunY, defaults.lights.sunY, -2000, 2000);
    config.lights.sunZ = number(config.lights.sunZ, defaults.lights.sunZ, -2000, 2000);
    config.lights.shadows = config.lights.shadows !== false;

    config.airplane = object(config.airplane, defaults.airplane);
    config.airplane.scale = number(config.airplane.scale, defaults.airplane.scale, 0.03, 3);
    config.airplane.defaultHeight = number(config.airplane.defaultHeight, defaults.airplane.defaultHeight, -500, 1000);
    config.airplane.rangeX = number(config.airplane.rangeX, defaults.airplane.rangeX, 1, 800);
    config.airplane.rangeY = number(config.airplane.rangeY, defaults.airplane.rangeY, 1, 800);
    config.airplane.response = number(config.airplane.response, defaults.airplane.response, 0.1, 40);
    config.airplane.rollFactor = number(config.airplane.rollFactor, defaults.airplane.rollFactor, 0, 0.1);
    config.airplane.pitchFactor = number(config.airplane.pitchFactor, defaults.airplane.pitchFactor, 0, 0.1);
    config.airplane.propellerSpeed = number(config.airplane.propellerSpeed, defaults.airplane.propellerSpeed, 0, 100);
    config.airplane.hairSpeed = number(config.airplane.hairSpeed, defaults.airplane.hairSpeed, 0, 50);

    config.sea = object(config.sea, defaults.sea);
    config.sea.radius = number(config.sea.radius, defaults.sea.radius, 100, 4000);
    config.sea.length = number(config.sea.length, defaults.sea.length, 100, 4000);
    config.sea.opacity = number(config.sea.opacity, defaults.sea.opacity, 0, 1);
    config.sea.rotationSpeed = number(config.sea.rotationSpeed, defaults.sea.rotationSpeed, -5, 5);
    config.sea.wavesMinAmplitude = number(config.sea.wavesMinAmplitude, defaults.sea.wavesMinAmplitude, 0, 200);
    config.sea.wavesMaxAmplitude = number(config.sea.wavesMaxAmplitude, defaults.sea.wavesMaxAmplitude, config.sea.wavesMinAmplitude, 300);
    config.sea.wavesMinSpeed = number(config.sea.wavesMinSpeed, defaults.sea.wavesMinSpeed, 0, 20);
    config.sea.wavesMaxSpeed = number(config.sea.wavesMaxSpeed, defaults.sea.wavesMaxSpeed, config.sea.wavesMinSpeed, 30);

    config.sky = object(config.sky, defaults.sky);
    config.sky.cloudCount = Math.round(number(config.sky.cloudCount, defaults.sky.cloudCount, 1, 80));
    config.sky.minHeight = number(config.sky.minHeight, defaults.sky.minHeight, 100, 4000);
    config.sky.heightSpread = number(config.sky.heightSpread, defaults.sky.heightSpread, 0, 2000);
    config.sky.minDepth = number(config.sky.minDepth, defaults.sky.minDepth, -5000, 500);
    config.sky.depthSpread = number(config.sky.depthSpread, defaults.sky.depthSpread, 0, 3000);
    config.sky.minScale = number(config.sky.minScale, defaults.sky.minScale, 0.05, 10);
    config.sky.maxScale = number(config.sky.maxScale, defaults.sky.maxScale, config.sky.minScale, 15);
    config.sky.rotationSpeed = number(config.sky.rotationSpeed, defaults.sky.rotationSpeed, -5, 5);

    config.planets = object(config.planets, defaults.planets);
    config.planets.currentPreset = ["reference", "sand", "earth", "night", "neon", "ice"].includes(config.planets.currentPreset)
        ? config.planets.currentPreset
        : defaults.planets.currentPreset;
    config.planets.nextPreset = ["reference", "sand", "earth", "night", "neon", "ice"].includes(config.planets.nextPreset)
        ? config.planets.nextPreset
        : defaults.planets.nextPreset;
    config.planets.currentRadius = number(config.planets.currentRadius, defaults.planets.currentRadius, 220, 1600);
    config.planets.nextRadius = number(config.planets.nextRadius, defaults.planets.nextRadius, 220, 1600);
    config.planets.currentSeed = Math.round(number(config.planets.currentSeed, defaults.planets.currentSeed, 1, 99999999));
    config.planets.nextSeed = Math.round(number(config.planets.nextSeed, defaults.planets.nextSeed, 1, 99999999));
    config.planets.roughness = number(config.planets.roughness, defaults.planets.roughness, 0, 120);
    config.planets.segments = Math.round(number(config.planets.segments, defaults.planets.segments, 12, 96));
    config.planets.continentScale = number(config.planets.continentScale, defaults.planets.continentScale, 0.25, 8);
    config.planets.continentOctaves = Math.round(number(config.planets.continentOctaves, defaults.planets.continentOctaves, 1, 7));
    config.planets.seaLevel = number(config.planets.seaLevel, defaults.planets.seaLevel, -0.65, 0.65);
    config.planets.coastWidth = number(config.planets.coastWidth, defaults.planets.coastWidth, 0.005, 0.4);
    config.planets.sandWidth = number(config.planets.sandWidth, defaults.planets.sandWidth, 0.005, 0.55);
    config.planets.landCoverage = number(config.planets.landCoverage, defaults.planets.landCoverage, 0.05, 0.95);
    config.planets.terrainHeight = number(config.planets.terrainHeight, defaults.planets.terrainHeight, 0, 120);
    config.planets.waterWaveAmplitude = number(config.planets.waterWaveAmplitude, defaults.planets.waterWaveAmplitude, 0, 30);
    config.planets.waterWaveFrequency = number(config.planets.waterWaveFrequency, defaults.planets.waterWaveFrequency, 0.2, 16);
    config.planets.waterWaveSpeed = number(config.planets.waterWaveSpeed, defaults.planets.waterWaveSpeed, 0, 5);
    config.planets.rotationSpeed = number(config.planets.rotationSpeed, defaults.planets.rotationSpeed, -1, 1);
    config.planets.waterRotationSpeed = number(config.planets.waterRotationSpeed, defaults.planets.waterRotationSpeed, -1, 1);
    config.planets.biomeDensity = number(config.planets.biomeDensity, defaults.planets.biomeDensity, 0, 1);
    config.planets.autoGenerateNext = config.planets.autoGenerateNext !== false;
    config.planets.randomRadiusMin = number(config.planets.randomRadiusMin, defaults.planets.randomRadiusMin, 220, 1600);
    config.planets.randomRadiusMax = number(
        config.planets.randomRadiusMax,
        defaults.planets.randomRadiusMax,
        config.planets.randomRadiusMin,
        1600,
    );

    config.transfer = object(config.transfer, defaults.transfer);
    config.transfer.enabled = config.transfer.enabled !== false;
    config.transfer.distance = number(config.transfer.distance, defaults.transfer.distance, 600, 8000);
    config.transfer.duration = number(config.transfer.duration, defaults.transfer.duration, 1.5, 12);
    config.transfer.arcHeight = number(config.transfer.arcHeight, defaults.transfer.arcHeight, 0, 3000);
    config.transfer.lateralArc = number(config.transfer.lateralArc, defaults.transfer.lateralArc, -2000, 2000);
    config.transfer.departureArcAngle = number(config.transfer.departureArcAngle, defaults.transfer.departureArcAngle, 5, 120);
    config.transfer.departureLift = number(config.transfer.departureLift, defaults.transfer.departureLift, 0, 1600);
    config.transfer.arrivalArcAngle = number(config.transfer.arrivalArcAngle, defaults.transfer.arrivalArcAngle, 5, 120);
    config.transfer.arrivalClearance = number(config.transfer.arrivalClearance, defaults.transfer.arrivalClearance, 0, 1600);
    config.transfer.takeoffBank = number(config.transfer.takeoffBank, defaults.transfer.takeoffBank, 0, 1.2);
    config.transfer.endpointHandle = number(config.transfer.endpointHandle, defaults.transfer.endpointHandle, 0.02, 0.8);
    config.transfer.midpointHandle = number(config.transfer.midpointHandle, defaults.transfer.midpointHandle, 0.02, 0.6);
    config.transfer.departureSpeedScale = number(config.transfer.departureSpeedScale, defaults.transfer.departureSpeedScale, 0.05, 5);
    config.transfer.arrivalSpeedScale = number(config.transfer.arrivalSpeedScale, defaults.transfer.arrivalSpeedScale, 0.05, 5);

    config.input = object(config.input, defaults.input);
    config.input.source = ["keyboard", "mouse", "touch", "disabled"].includes(config.input.source)
        ? config.input.source
        : defaults.input.source;
    config.input.keyboardSensitivity = number(config.input.keyboardSensitivity, defaults.input.keyboardSensitivity, 0.1, 3);
    config.input.pointerSensitivity = number(config.input.pointerSensitivity, defaults.input.pointerSensitivity, 0.1, 3);
    config.input.keyboardPressDuration = number(config.input.keyboardPressDuration, defaults.input.keyboardPressDuration, 0.05, 2.5);
    config.input.keyboardReleaseDuration = number(config.input.keyboardReleaseDuration, defaults.input.keyboardReleaseDuration, 0.05, 3);
    config.input.doubleTapDelay = number(config.input.doubleTapDelay, defaults.input.doubleTapDelay, 120, 500);
    config.input.doubleTapDistance = number(config.input.doubleTapDistance, defaults.input.doubleTapDistance, 8, 120);
    config.input.orbitInclinationSpeed = number(
        config.input.orbitInclinationSpeed,
        defaults.input.orbitInclinationSpeed,
        0.05,
        3,
    );
    config.input.maxOrbitInclination = number(
        config.input.maxOrbitInclination,
        defaults.input.maxOrbitInclination,
        0.1,
        1.45,
    );

    config.chase = object(config.chase, defaults.chase);
    config.chase.minSpeed = number(config.chase.minSpeed, defaults.chase.minSpeed, 0.02, 4);
    config.chase.maxSpeed = number(config.chase.maxSpeed, defaults.chase.maxSpeed, config.chase.minSpeed, 8);
    config.chase.acceleration = number(config.chase.acceleration, defaults.chase.acceleration, 0.01, 8);
    config.chase.brake = number(config.chase.brake, defaults.chase.brake, 0.01, 12);
    config.chase.turnRate = number(config.chase.turnRate, defaults.chase.turnRate, 0.05, 5);
    config.chase.orbitSpeedScale = number(config.chase.orbitSpeedScale, defaults.chase.orbitSpeedScale, 0.02, 1);
    config.chase.minAltitude = number(config.chase.minAltitude, defaults.chase.minAltitude, -300, 0);
    config.chase.maxAltitude = number(config.chase.maxAltitude, defaults.chase.maxAltitude, 0, 1200);
    config.chase.climbSpeed = number(config.chase.climbSpeed, defaults.chase.climbSpeed, 1, 600);
    config.chase.climbResponse = number(config.chase.climbResponse, defaults.chase.climbResponse, 0.1, 20);
    config.chase.cameraDistance = number(config.chase.cameraDistance, defaults.chase.cameraDistance, 40, 1600);
    config.chase.cameraHeight = number(config.chase.cameraHeight, defaults.chase.cameraHeight, -200, 800);
    config.chase.cameraLookAhead = number(config.chase.cameraLookAhead, defaults.chase.cameraLookAhead, 0, 800);
    config.chase.cameraDamping = number(config.chase.cameraDamping, defaults.chase.cameraDamping, 0.1, 20);
    config.chase.cameraFov = number(config.chase.cameraFov, defaults.chase.cameraFov, 30, 100);
    config.chase.previewRefresh = number(config.chase.previewRefresh, defaults.chase.previewRefresh, 0.02, 0.5);

    config.camera = object(config.camera, defaults.camera);
    config.camera.followDistance = number(config.camera.followDistance, defaults.camera.followDistance, 80, 900);
    config.camera.followHeight = number(config.camera.followHeight, defaults.camera.followHeight, -200, 500);
    config.camera.lookAhead = number(config.camera.lookAhead, defaults.camera.lookAhead, 0, 400);
    config.camera.damping = number(config.camera.damping, defaults.camera.damping, 0.1, 20);
    config.camera.cinematicFov = number(config.camera.cinematicFov, defaults.camera.cinematicFov, 35, 100);
    config.camera.transferFitPadding = number(config.camera.transferFitPadding, defaults.camera.transferFitPadding, 1, 3);
    config.camera.transferOverviewHeight = number(config.camera.transferOverviewHeight, defaults.camera.transferOverviewHeight, -1, 2);
    config.camera.transferLookAheadScale = number(config.camera.transferLookAheadScale, defaults.camera.transferLookAheadScale, 0, 1);
    config.camera.transferPlaneFramingWeight = number(
        config.camera.transferPlaneFramingWeight,
        defaults.camera.transferPlaneFramingWeight,
        0,
        1,
    );
    config.camera.transferMinDistance = number(config.camera.transferMinDistance, defaults.camera.transferMinDistance, 20, 4000);
    config.camera.transferMaxDistance = number(
        config.camera.transferMaxDistance,
        defaults.camera.transferMaxDistance,
        config.camera.transferMinDistance,
        8000,
    );
    config.camera.transferOverviewStart = number(config.camera.transferOverviewStart, defaults.camera.transferOverviewStart, 0.02, 0.48);
    config.camera.transferOverviewEnd = number(
        config.camera.transferOverviewEnd,
        defaults.camera.transferOverviewEnd,
        Math.max(0.52, config.camera.transferOverviewStart + 0.04),
        0.98,
    );
    config.camera.transferPathTension = number(config.camera.transferPathTension, defaults.camera.transferPathTension, 0, 1);

    config.gameplay = object(config.gameplay, defaults.gameplay);
    config.gameplay.enabled = config.gameplay.enabled !== false;
    config.gameplay.baseSpeed = number(config.gameplay.baseSpeed, defaults.gameplay.baseSpeed, 0.01, 5);
    config.gameplay.maxSpeed = number(config.gameplay.maxSpeed, defaults.gameplay.maxSpeed, config.gameplay.baseSpeed, 10);
    config.gameplay.acceleration = number(config.gameplay.acceleration, defaults.gameplay.acceleration, 0, 2);
    config.gameplay.energyDrain = number(config.gameplay.energyDrain, defaults.gameplay.energyDrain, 0, 20);
    config.gameplay.coinEnergy = number(config.gameplay.coinEnergy, defaults.gameplay.coinEnergy, 0, 100);
    config.gameplay.coinSpawnDistance = number(config.gameplay.coinSpawnDistance, defaults.gameplay.coinSpawnDistance, 10, 2000);
    config.gameplay.obstacleSpawnDistance = number(config.gameplay.obstacleSpawnDistance, defaults.gameplay.obstacleSpawnDistance, 10, 2000);
    config.gameplay.coinCollisionRadius = number(config.gameplay.coinCollisionRadius, defaults.gameplay.coinCollisionRadius, 1, 100);
    config.gameplay.obstacleCollisionRadius = number(config.gameplay.obstacleCollisionRadius, defaults.gameplay.obstacleCollisionRadius, 1, 100);
    config.gameplay.planetRingCount = Math.round(number(config.gameplay.planetRingCount, defaults.gameplay.planetRingCount, 4, 240));
    config.gameplay.planetObstacleCount = Math.round(number(
        config.gameplay.planetObstacleCount,
        defaults.gameplay.planetObstacleCount,
        0,
        160,
    ));

    config.debug = object(config.debug, defaults.debug);
    config.debug.paused = config.debug.paused === true;
    config.debug.wireframe = config.debug.wireframe === true;
    config.debug.showCollisionRadii = config.debug.showCollisionRadii === true;
    config.debug.transferDevelopment = config.debug.transferDevelopment === true;
    config.debug.transferPreviewProgress = number(config.debug.transferPreviewProgress, defaults.debug.transferPreviewProgress, 0, 1);
    config.debug.showTransferPath = config.debug.showTransferPath === true;
    config.debug.showCameraPath = config.debug.showCameraPath === true;
    config.debug.showTransferFrames = config.debug.showTransferFrames === true;
    return config;
}

export function applyCornFlightPalettePreset(
    config: CornFlightConfig,
    preset: Exclude<CornFlightPalettePreset, "custom">,
) {
    const source = CORN_FLIGHT_PALETTE_PRESETS[preset];
    Object.keys(source).forEach((key) => {
        (config.palette as any)[key] = (source as any)[key];
    });
    config.palettePreset = preset;
    return config.palette;
}

export function getCornFlightPlanetGeneratorPreset(preset: CornFlightPlanetPreset) {
    return { ...CORN_FLIGHT_PLANET_GENERATOR_PRESETS[preset] };
}

export function applyCornFlightPlanetGeneratorPreset(
    config: CornFlightConfig,
    preset: CornFlightPlanetPreset,
) {
    const source = CORN_FLIGHT_PLANET_GENERATOR_PRESETS[preset];
    Object.keys(source).forEach((key) => {
        (config.planets as any)[key] = (source as any)[key];
    });
    config.planets.currentPreset = preset;
    return config.planets;
}
