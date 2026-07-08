export type IntroEaseName = "linear" | "smoothstep" | "easeInOut" | "easeOutCubic" | "easeInCubic";

export type IntroPhaseInterval = {
    enabled: boolean;
    start: number;
    end: number;
    ease: IntroEaseName;
};

export const INTRO_PHASE_NAMES = [
    "origin",
    "birth",
    "spread2d",
    "spread3d",
    "graph",
    "search",
    "settle",
    "reveal",
    "flash",
] as const;

export type IntroPhaseName = typeof INTRO_PHASE_NAMES[number];
export type IntroPhaseSelectName = IntroPhaseName | "off";
export type IntroPhaseMap = Record<IntroPhaseName, IntroPhaseInterval>;
export type IntroLineMode = "off" | "random" | "nearest" | "surfaceNearest";
export type IntroMountSourceMode =
    | "auto"
    | "localStorageCharacter"
    | "localStorageGlobal"
    | "lastJsonCharacter"
    | "lastJsonGlobal"
    | "profile"
    | "fallback";
export type IntroPoseCenterMode = "heroRoot" | "boundsCenter";

export type IntroVector3Config = {
    x: number;
    y: number;
    z: number;
};

export type IntroPhasePointSize = {
    min: number;
    max: number;
};

export type IntroPhasePointSizeMap = Record<IntroPhaseName, IntroPhasePointSize>;

export type IntroPhaseMotion = {
    boundsStart: IntroVector3Config;
    boundsEnd: IntroVector3Config;
    randomness: number;
    pulseStrength: number;
    pulseSpeed: number;
};

export type IntroPhaseMotionMap = Record<IntroPhaseName, IntroPhaseMotion>;

export type IntroLabConfig = {
    surfaceGraphVersion: number;
    selectedCharacterId: string;
    pointCount: number;
    duration: number;
    loop: boolean;
    phase: IntroPhaseMap;
    phasePointSize: IntroPhasePointSizeMap;
    phaseMotion: IntroPhaseMotionMap;
    selectedPhase: IntroPhaseName;
    soloPhase: IntroPhaseSelectName;
    pointSizeMin: number;
    pointSizeMax: number;
    pulseStrength: number;
    spread2dRadius: number;
    spread3dDepth: number;
    noiseAmp: IntroVector3Config;
    noiseFrequency: IntroVector3Config;
    noiseSpeed: number;
    orbitStrength: number;
    settleStrength: number;
    birth1Count: number;
    birth1At: number;
    birth2Count: number;
    birth2At: number;
    birth3Count: number;
    birth3At: number;
    birthFullAt: number;
    birthSizeBoost: number;
    birthEase: IntroEaseName;
    baseColor: string;
    baseIntensity: number;
    revealColorA: string;
    revealColorB: string;
    colorRevealStart: number;
    colorRevealStrength: number;
    whiteCoreStrength: number;
    lineMode: IntroLineMode;
    lineCount: number;
    lineOpacity: number;
    lineIntensity: number;
    lineEarlyStrength: number;
    lineMaxDistance: number;
    lineNeighbors: number;
    modelRevealEnable: boolean;
    modelOpacity: number;
    mountSourceMode: IntroMountSourceMode;
    poseCenterMode: IntroPoseCenterMode;
    revealAnimationRole: string;
    revealPoseTime01: number;
    flashStrength: number;
    debugShowTargets: boolean;
    debugShowBounds: boolean;
    debugShowPhaseBounds: boolean;
    debugPauseOnPhase: IntroPhaseSelectName;
};

export const INTRO_EASE_OPTIONS: IntroEaseName[] = [
    "linear",
    "smoothstep",
    "easeInOut",
    "easeOutCubic",
    "easeInCubic",
];

export const INTRO_LINE_MODES: IntroLineMode[] = [
    "off",
    "random",
    "nearest",
    "surfaceNearest",
];

export const INTRO_MOUNT_SOURCE_MODES: IntroMountSourceMode[] = [
    "auto",
    "localStorageCharacter",
    "localStorageGlobal",
    "lastJsonCharacter",
    "lastJsonGlobal",
    "profile",
    "fallback",
];

export const INTRO_POSE_CENTER_MODES: IntroPoseCenterMode[] = [
    "heroRoot",
    "boundsCenter",
];

export const INTRO_LAB_LIMITS = {
    pointCount: { min: 500, max: 20000 },
    lineCount: { min: 0, max: 5000 },
    lineNeighbors: { min: 2, max: 6 },
    duration: { min: 2, max: 60 },
    pointSize: { min: 0.2, max: 24 },
};

function phaseInterval(start: number, end: number, ease: IntroEaseName = "smoothstep", enabled = true): IntroPhaseInterval {
    return { enabled, start, end, ease };
}

function phasePointSize(min: number, max: number): IntroPhasePointSize {
    return { min, max };
}

function v3(x: number, y: number, z: number): IntroVector3Config {
    return { x, y, z };
}

function phaseMotion(
    boundsStart: IntroVector3Config,
    boundsEnd: IntroVector3Config,
    randomness: number,
    pulseStrength: number,
    pulseSpeed: number,
): IntroPhaseMotion {
    return { boundsStart, boundsEnd, randomness, pulseStrength, pulseSpeed };
}

export function createIntroLabDefaults(): IntroLabConfig {
    return {
        surfaceGraphVersion: 5,
        selectedCharacterId: "bird",
        pointCount: 6000,
        duration: 14,
        loop: true,
        phase: {
            origin: phaseInterval(0, 0.055, "smoothstep"),
            birth: phaseInterval(0.02, 0.18, "smoothstep"),
            spread2d: phaseInterval(0.16, 0.3, "easeOutCubic"),
            spread3d: phaseInterval(0.28, 0.42, "smoothstep"),
            graph: phaseInterval(0.36, 0.55, "smoothstep"),
            search: phaseInterval(0.42, 0.58, "smoothstep"),
            settle: phaseInterval(0.54, 0.72, "smoothstep"),
            reveal: phaseInterval(0.68, 0.86, "smoothstep"),
            flash: phaseInterval(0.84, 1, "easeOutCubic"),
        },
        phasePointSize: {
            origin: phasePointSize(7.5, 18),
            birth: phasePointSize(4.4, 12),
            spread2d: phasePointSize(2.2, 6.2),
            spread3d: phasePointSize(1.8, 5.2),
            graph: phasePointSize(1.5, 4.4),
            search: phasePointSize(1.4, 3.8),
            settle: phasePointSize(1.2, 3.2),
            reveal: phasePointSize(1.0, 2.8),
            flash: phasePointSize(3.5, 9.5),
        },
        phaseMotion: {
            origin: phaseMotion(v3(0.015, 0.015, 0.015), v3(0.035, 0.035, 0.035), 0.02, 1.1, 1.2),
            birth: phaseMotion(v3(0.035, 0.035, 0.02), v3(0.85, 0.58, 0.2), 0.55, 1.45, 2.6),
            spread2d: phaseMotion(v3(0.72, 0.48, 0.16), v3(1.55, 0.92, 0.22), 0.28, 0.85, 1.8),
            spread3d: phaseMotion(v3(1.35, 0.82, 0.2), v3(1.7, 1.08, 0.92), 0.2, 0.65, 1.35),
            graph: phaseMotion(v3(1.58, 1.02, 0.82), v3(1.35, 0.88, 0.68), 0.08, 0.45, 1.15),
            search: phaseMotion(v3(1.35, 0.88, 0.68), v3(1.15, 0.74, 0.55), 0.06, 0.35, 0.95),
            settle: phaseMotion(v3(1.1, 0.7, 0.52), v3(0.34, 0.26, 0.22), 0.03, 0.3, 0.75),
            reveal: phaseMotion(v3(0.34, 0.26, 0.22), v3(0.08, 0.08, 0.08), 0.02, 0.22, 0.55),
            flash: phaseMotion(v3(0.08, 0.08, 0.08), v3(1.8, 1.2, 0.9), 0.18, 0.9, 2.6),
        },
        selectedPhase: "birth",
        soloPhase: "off",
        pointSizeMin: 1.6,
        pointSizeMax: 5.2,
        pulseStrength: 0.55,
        spread2dRadius: 2.6,
        spread3dDepth: 2.2,
        noiseAmp: { x: 0.35, y: 0.3, z: 0.35 },
        noiseFrequency: { x: 1.13, y: 0.97, z: 1.31 },
        noiseSpeed: 0.9,
        orbitStrength: 0.85,
        settleStrength: 0.65,
        birth1Count: 1,
        birth1At: 0,
        birth2Count: 2,
        birth2At: 0.28,
        birth3Count: 6,
        birth3At: 0.55,
        birthFullAt: 0.94,
        birthSizeBoost: 2.4,
        birthEase: "smoothstep",
        baseColor: "#fff8e8",
        baseIntensity: 1.2,
        revealColorA: "#79d7ff",
        revealColorB: "#ffd36c",
        colorRevealStart: 0.58,
        colorRevealStrength: 0.9,
        whiteCoreStrength: 0.55,
        lineMode: "surfaceNearest",
        lineCount: 1800,
        lineOpacity: 0.34,
        lineIntensity: 2.4,
        lineEarlyStrength: 0.62,
        lineMaxDistance: 0.16,
        lineNeighbors: 2,
        modelRevealEnable: true,
        modelOpacity: 0.32,
        mountSourceMode: "auto",
        poseCenterMode: "heroRoot",
        revealAnimationRole: "fly_forward",
        revealPoseTime01: 0.35,
        flashStrength: 1.1,
        debugShowTargets: false,
        debugShowBounds: false,
        debugShowPhaseBounds: false,
        debugPauseOnPhase: "off",
    };
}

export function clamp01(value: number) {
    return Math.max(0, Math.min(1, value));
}

export function smoothstep01(edge0: number, edge1: number, value: number) {
    const t = clamp01((value - edge0) / Math.max(edge1 - edge0, 1e-6));
    return t * t * (3 - 2 * t);
}

export function applyIntroEase(value: number, ease: IntroEaseName = "linear") {
    const t = clamp01(value);
    switch (ease) {
        case "smoothstep":
            return t * t * (3 - 2 * t);
        case "easeInOut":
            return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) * 0.5;
        case "easeOutCubic": {
            const f = 1 - t;
            return 1 - f * f * f;
        }
        case "easeInCubic":
            return t * t * t;
        case "linear":
        default:
            return t;
    }
}

export function getIntroEaseCode(ease: IntroEaseName) {
    const index = INTRO_EASE_OPTIONS.indexOf(ease);
    return index < 0 ? 0 : index;
}

const clampNum = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
};

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.floor(clampNum(value, fallback, min, max));
};

function normalizeStringOption<T extends string>(value: unknown, fallback: T, valid: readonly T[]): T {
    const str = String(value ?? "");
    return valid.indexOf(str as T) >= 0 ? str as T : fallback;
}

function normalizeVector3Config(target: any, fallback: IntroVector3Config, min: number, max: number): IntroVector3Config {
    const out = target && typeof target === "object" ? target : {};
    out.x = clampNum(out.x, fallback.x, min, max);
    out.y = clampNum(out.y, fallback.y, min, max);
    out.z = clampNum(out.z, fallback.z, min, max);
    return out as IntroVector3Config;
}

function normalizePhaseInterval(target: any, fallback: IntroPhaseInterval): IntroPhaseInterval {
    const out = target && typeof target === "object" ? target : {};
    out.enabled = out.enabled !== false;
    out.start = clampNum(out.start, fallback.start, 0, 1);
    out.end = clampNum(out.end, fallback.end, 0, 1);
    if (out.end < out.start + 0.001) {
        out.end = Math.min(1, out.start + 0.001);
        if (out.end <= out.start) out.start = Math.max(0, out.end - 0.001);
    }
    out.ease = normalizeStringOption(out.ease, fallback.ease, INTRO_EASE_OPTIONS);
    return out as IntroPhaseInterval;
}

function normalizePhasePointSize(target: any, fallback: IntroPhasePointSize): IntroPhasePointSize {
    const out = target && typeof target === "object" ? target : {};
    out.min = clampNum(out.min, fallback.min, INTRO_LAB_LIMITS.pointSize.min, INTRO_LAB_LIMITS.pointSize.max);
    out.max = clampNum(out.max, fallback.max, out.min, INTRO_LAB_LIMITS.pointSize.max);
    return out as IntroPhasePointSize;
}

function normalizePhaseMotion(target: any, fallback: IntroPhaseMotion): IntroPhaseMotion {
    const out = target && typeof target === "object" ? target : {};
    out.boundsStart = normalizeVector3Config(out.boundsStart, fallback.boundsStart, 0.001, 8);
    out.boundsEnd = normalizeVector3Config(out.boundsEnd, fallback.boundsEnd, 0.001, 8);
    out.randomness = clampNum(out.randomness, fallback.randomness, 0, 1);
    out.pulseStrength = clampNum(out.pulseStrength, fallback.pulseStrength, 0, 4);
    out.pulseSpeed = clampNum(out.pulseSpeed, fallback.pulseSpeed, 0, 8);
    return out as IntroPhaseMotion;
}

function migrateLegacyPhaseEnds(phase: any, defaults: IntroPhaseMap) {
    if (!phase || typeof phase !== "object") return;
    const hasLegacy = [
        "originEnd",
        "spread2dEnd",
        "spread3dEnd",
        "searchEnd",
        "settleEnd",
        "revealEnd",
        "flashEnd",
    ].some((key) => Object.prototype.hasOwnProperty.call(phase, key));
    if (!hasLegacy) return;

    const originEnd = clampNum(phase.originEnd, defaults.birth.end, 0.01, 1);
    const spread2dEnd = clampNum(phase.spread2dEnd, defaults.spread2d.end, originEnd, 1);
    const spread3dEnd = clampNum(phase.spread3dEnd, defaults.spread3d.end, spread2dEnd, 1);
    const searchEnd = clampNum(phase.searchEnd, defaults.search.end, spread3dEnd, 1);
    const settleEnd = clampNum(phase.settleEnd, defaults.settle.end, searchEnd, 1);
    const revealEnd = clampNum(phase.revealEnd, defaults.reveal.end, settleEnd, 1);
    const flashEnd = clampNum(phase.flashEnd, defaults.flash.end, revealEnd, 1);

    phase.origin = phaseInterval(0, Math.min(originEnd * 0.45, originEnd), "smoothstep");
    phase.birth = phaseInterval(0, originEnd, "smoothstep");
    phase.spread2d = phaseInterval(originEnd, spread2dEnd, "easeOutCubic");
    phase.spread3d = phaseInterval(spread2dEnd, spread3dEnd, "smoothstep");
    phase.graph = phaseInterval(spread3dEnd, searchEnd, "smoothstep");
    phase.search = phaseInterval(spread3dEnd, searchEnd, "smoothstep");
    phase.settle = phaseInterval(searchEnd, settleEnd, "smoothstep");
    phase.reveal = phaseInterval(settleEnd, revealEnd, "smoothstep");
    phase.flash = phaseInterval(revealEnd, flashEnd, "easeOutCubic");

    delete phase.originEnd;
    delete phase.spread2dEnd;
    delete phase.spread3dEnd;
    delete phase.searchEnd;
    delete phase.settleEnd;
    delete phase.revealEnd;
    delete phase.flashEnd;
}

function normalizePhaseMap(config: IntroLabConfig, defaults: IntroLabConfig) {
    if (!config.phase || typeof config.phase !== "object") {
        config.phase = { ...defaults.phase };
    }
    migrateLegacyPhaseEnds(config.phase, defaults.phase);
    INTRO_PHASE_NAMES.forEach((name) => {
        config.phase[name] = normalizePhaseInterval((config.phase as any)[name], defaults.phase[name]);
    });
}

function normalizePhasePointSizeMap(config: IntroLabConfig, defaults: IntroLabConfig) {
    if (!config.phasePointSize || typeof config.phasePointSize !== "object") {
        config.phasePointSize = { ...defaults.phasePointSize };
    }
    INTRO_PHASE_NAMES.forEach((name) => {
        config.phasePointSize[name] = normalizePhasePointSize(
            (config.phasePointSize as any)[name],
            defaults.phasePointSize[name],
        );
    });
}

function normalizePhaseMotionMap(config: IntroLabConfig, defaults: IntroLabConfig) {
    if (!config.phaseMotion || typeof config.phaseMotion !== "object") {
        config.phaseMotion = { ...defaults.phaseMotion };
    }
    INTRO_PHASE_NAMES.forEach((name) => {
        config.phaseMotion[name] = normalizePhaseMotion(
            (config.phaseMotion as any)[name],
            defaults.phaseMotion[name],
        );
    });
}

export function normalizeIntroLabConfig(config: IntroLabConfig, validCharacterIds: string[] = []) {
    const def = createIntroLabDefaults();
    const graphVersion = Math.floor(Number(config.surfaceGraphVersion) || 0);

    if (typeof config.selectedCharacterId !== "string" || !config.selectedCharacterId) {
        config.selectedCharacterId = def.selectedCharacterId;
    }
    if (validCharacterIds.length && validCharacterIds.indexOf(config.selectedCharacterId) < 0) {
        config.selectedCharacterId = validCharacterIds[0];
    }

    config.pointCount = clampInt(config.pointCount, def.pointCount, INTRO_LAB_LIMITS.pointCount.min, INTRO_LAB_LIMITS.pointCount.max);
    config.duration = clampNum(config.duration, def.duration, INTRO_LAB_LIMITS.duration.min, INTRO_LAB_LIMITS.duration.max);
    config.loop = config.loop !== false;

    normalizePhaseMap(config, def);
    normalizePhasePointSizeMap(config, def);
    normalizePhaseMotionMap(config, def);
    if (graphVersion < 5) {
        const birth = config.phaseMotion.birth;
        const birthDefaults = def.phaseMotion.birth;
        birth.boundsEnd.x = Math.max(birth.boundsEnd.x, birthDefaults.boundsEnd.x);
        birth.boundsEnd.y = Math.max(birth.boundsEnd.y, birthDefaults.boundsEnd.y);
        birth.boundsEnd.z = Math.max(birth.boundsEnd.z, birthDefaults.boundsEnd.z);
        birth.randomness = Math.max(birth.randomness, birthDefaults.randomness);
        birth.pulseStrength = Math.max(birth.pulseStrength, birthDefaults.pulseStrength);
        birth.pulseSpeed = Math.max(birth.pulseSpeed, birthDefaults.pulseSpeed);
    }
    config.selectedPhase = normalizeStringOption(config.selectedPhase, def.selectedPhase, INTRO_PHASE_NAMES);
    config.soloPhase = normalizeStringOption(config.soloPhase, def.soloPhase, ["off", ...INTRO_PHASE_NAMES] as const);

    config.pointSizeMin = clampNum(config.pointSizeMin, def.pointSizeMin, INTRO_LAB_LIMITS.pointSize.min, INTRO_LAB_LIMITS.pointSize.max);
    config.pointSizeMax = clampNum(config.pointSizeMax, def.pointSizeMax, config.pointSizeMin, INTRO_LAB_LIMITS.pointSize.max);
    config.pulseStrength = clampNum(config.pulseStrength, def.pulseStrength, 0, 3);
    config.spread2dRadius = clampNum(config.spread2dRadius, def.spread2dRadius, 0.1, 12);
    config.spread3dDepth = clampNum(config.spread3dDepth, def.spread3dDepth, 0, 12);

    const legacyNoiseAmpX = (config as any).noiseAmpX;
    const legacyNoiseAmpY = (config as any).noiseAmpY;
    const legacyNoiseAmpZ = (config as any).noiseAmpZ;
    if (!config.noiseAmp && (legacyNoiseAmpX != null || legacyNoiseAmpY != null || legacyNoiseAmpZ != null)) {
        config.noiseAmp = {
            x: Number(legacyNoiseAmpX),
            y: Number(legacyNoiseAmpY),
            z: Number(legacyNoiseAmpZ),
        };
    }
    delete (config as any).noiseAmpX;
    delete (config as any).noiseAmpY;
    delete (config as any).noiseAmpZ;
    config.noiseAmp = normalizeVector3Config(config.noiseAmp, def.noiseAmp, 0, 4);
    config.noiseFrequency = normalizeVector3Config(config.noiseFrequency, def.noiseFrequency, 0.01, 8);
    config.noiseSpeed = clampNum(config.noiseSpeed, def.noiseSpeed, 0, 8);
    config.orbitStrength = clampNum(config.orbitStrength, def.orbitStrength, 0, 4);
    config.settleStrength = clampNum(config.settleStrength, def.settleStrength, 0, 1);

    config.birth1Count = clampInt(config.birth1Count, def.birth1Count, 1, 20);
    config.birth2Count = clampInt(config.birth2Count, def.birth2Count, config.birth1Count, 40);
    config.birth3Count = clampInt(config.birth3Count, def.birth3Count, config.birth2Count, 80);
    config.birth1At = clampNum(config.birth1At, def.birth1At, 0, 1);
    config.birth2At = clampNum(config.birth2At, def.birth2At, config.birth1At, 1);
    config.birth3At = clampNum(config.birth3At, def.birth3At, config.birth2At, 1);
    config.birthFullAt = clampNum(config.birthFullAt, def.birthFullAt, config.birth3At, 1);
    config.birthSizeBoost = clampNum(config.birthSizeBoost, def.birthSizeBoost, 0, 6);
    config.birthEase = normalizeStringOption(config.birthEase, def.birthEase, INTRO_EASE_OPTIONS);

    config.baseColor = typeof config.baseColor === "string" ? config.baseColor : def.baseColor;
    config.baseIntensity = clampNum(config.baseIntensity, def.baseIntensity, 0, 4);
    config.revealColorA = typeof config.revealColorA === "string" ? config.revealColorA : def.revealColorA;
    config.revealColorB = typeof config.revealColorB === "string" ? config.revealColorB : def.revealColorB;
    config.colorRevealStart = clampNum(config.colorRevealStart, def.colorRevealStart, 0, 1);
    config.colorRevealStrength = clampNum(config.colorRevealStrength, def.colorRevealStrength, 0, 2);
    config.whiteCoreStrength = clampNum(config.whiteCoreStrength, def.whiteCoreStrength, 0, 1);

    const legacyLineEnable = (config as any).lineEnable;
    if (!config.lineMode) {
        config.lineMode = legacyLineEnable === false ? "off" : def.lineMode;
    }
    delete (config as any).lineEnable;
    config.lineMode = normalizeStringOption(config.lineMode, def.lineMode, INTRO_LINE_MODES);
    config.lineCount = clampInt(config.lineCount, def.lineCount, INTRO_LAB_LIMITS.lineCount.min, INTRO_LAB_LIMITS.lineCount.max);
    config.lineOpacity = clampNum(config.lineOpacity, def.lineOpacity, 0, 1);
    config.lineIntensity = clampNum(config.lineIntensity, def.lineIntensity, 0.2, 6);
    config.lineEarlyStrength = clampNum(config.lineEarlyStrength, def.lineEarlyStrength, 0, 1);
    config.lineMaxDistance = clampNum(config.lineMaxDistance, def.lineMaxDistance, 0.02, 10);
    config.lineNeighbors = clampInt(config.lineNeighbors, def.lineNeighbors, INTRO_LAB_LIMITS.lineNeighbors.min, INTRO_LAB_LIMITS.lineNeighbors.max);
    if (graphVersion < def.surfaceGraphVersion && config.lineMode === "surfaceNearest") {
        config.lineMaxDistance = Math.min(config.lineMaxDistance, def.lineMaxDistance);
        config.lineNeighbors = Math.min(config.lineNeighbors, def.lineNeighbors);
        config.lineCount = Math.max(config.lineCount, def.lineCount);
        config.lineOpacity = Math.max(config.lineOpacity, def.lineOpacity);
        config.lineIntensity = Math.max(config.lineIntensity, def.lineIntensity);
        config.lineEarlyStrength = Math.max(config.lineEarlyStrength, def.lineEarlyStrength);
    }
    config.surfaceGraphVersion = def.surfaceGraphVersion;

    config.modelRevealEnable = config.modelRevealEnable !== false;
    config.modelOpacity = clampNum(config.modelOpacity, def.modelOpacity, 0, 1);
    config.mountSourceMode = normalizeStringOption(config.mountSourceMode, def.mountSourceMode, INTRO_MOUNT_SOURCE_MODES);
    config.poseCenterMode = normalizeStringOption(config.poseCenterMode, def.poseCenterMode, INTRO_POSE_CENTER_MODES);
    config.revealAnimationRole = String(config.revealAnimationRole || def.revealAnimationRole);
    config.revealPoseTime01 = clampNum(config.revealPoseTime01, def.revealPoseTime01, 0, 1);
    config.flashStrength = clampNum(config.flashStrength, def.flashStrength, 0, 4);
    config.debugShowTargets = config.debugShowTargets === true;
    config.debugShowBounds = config.debugShowBounds === true;
    config.debugShowPhaseBounds = config.debugShowPhaseBounds === true;
    config.debugPauseOnPhase = normalizeStringOption(config.debugPauseOnPhase, def.debugPauseOnPhase, ["off", ...INTRO_PHASE_NAMES] as const);

    return config;
}

export function getIntroPhaseProgress(interval: IntroPhaseInterval, t01: number, eased = true) {
    if (!interval?.enabled) return 0;
    const t = clamp01((t01 - interval.start) / Math.max(interval.end - interval.start, 1e-6));
    return eased ? applyIntroEase(t, interval.ease) : t;
}

export function getIntroPhaseProgressByName(phase: IntroPhaseMap, name: IntroPhaseName, t01: number, eased = true) {
    return getIntroPhaseProgress(phase[name], t01, eased);
}

export type IntroPhaseInfo = {
    index: number;
    name: IntroPhaseName;
    phaseT: number;
};

export function getIntroPhaseInfo(phase: IntroPhaseMap, t01: number): IntroPhaseInfo {
    let fallbackIndex = 0;
    for (let i = 0; i < INTRO_PHASE_NAMES.length; i++) {
        const name = INTRO_PHASE_NAMES[i];
        const interval = phase[name];
        if (!interval?.enabled) continue;
        if (t01 >= interval.start && t01 <= interval.end) {
            return {
                index: i,
                name,
                phaseT: getIntroPhaseProgress(interval, t01),
            };
        }
        if (t01 > interval.end) fallbackIndex = i;
    }

    const name = INTRO_PHASE_NAMES[fallbackIndex];
    return {
        index: fallbackIndex,
        name,
        phaseT: getIntroPhaseProgress(phase[name], t01),
    };
}
