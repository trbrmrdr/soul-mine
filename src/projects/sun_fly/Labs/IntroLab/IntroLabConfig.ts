export type IntroPhaseTimes = {
    originEnd: number;
    spread2dEnd: number;
    spread3dEnd: number;
    searchEnd: number;
    settleEnd: number;
    revealEnd: number;
    flashEnd: number;
};

export type IntroLabConfig = {
    selectedCharacterId: string;
    pointCount: number;
    duration: number;
    loop: boolean;
    phase: IntroPhaseTimes;
    pointSizeMin: number;
    pointSizeMax: number;
    pulseStrength: number;
    spread2dRadius: number;
    spread3dDepth: number;
    noiseAmpX: number;
    noiseAmpY: number;
    noiseAmpZ: number;
    noiseSpeed: number;
    orbitStrength: number;
    settleStrength: number;
    lineEnable: boolean;
    lineCount: number;
    lineOpacity: number;
    modelRevealEnable: boolean;
    modelOpacity: number;
    flashStrength: number;
    debugShowTargets: boolean;
    debugShowBounds: boolean;
    debugPauseOnPhase: string;
};

export const INTRO_PHASE_NAMES = [
    "origin",
    "spread2d",
    "spread3d",
    "search",
    "settle",
    "reveal",
    "flash",
] as const;

export type IntroPhaseName = typeof INTRO_PHASE_NAMES[number];

export const INTRO_LAB_LIMITS = {
    pointCount: { min: 500, max: 20000 },
    lineCount: { min: 0, max: 1500 },
    duration: { min: 2, max: 60 },
    pointSize: { min: 0.2, max: 24 },
};

export function createIntroLabDefaults(): IntroLabConfig {
    return {
        selectedCharacterId: "bird",
        pointCount: 6000,
        duration: 14,
        loop: true,
        phase: {
            originEnd: 0.08,
            spread2dEnd: 0.2,
            spread3dEnd: 0.34,
            searchEnd: 0.5,
            settleEnd: 0.68,
            revealEnd: 0.86,
            flashEnd: 1.0,
        },
        pointSizeMin: 1.6,
        pointSizeMax: 5.2,
        pulseStrength: 0.55,
        spread2dRadius: 2.6,
        spread3dDepth: 2.2,
        noiseAmpX: 0.35,
        noiseAmpY: 0.3,
        noiseAmpZ: 0.35,
        noiseSpeed: 0.9,
        orbitStrength: 0.85,
        settleStrength: 0.65,
        lineEnable: false,
        lineCount: 240,
        lineOpacity: 0.14,
        modelRevealEnable: true,
        modelOpacity: 0.32,
        flashStrength: 1.1,
        debugShowTargets: false,
        debugShowBounds: false,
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

const clampNum = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
};

const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    return Math.floor(clampNum(value, fallback, min, max));
};

export function normalizeIntroLabConfig(config: IntroLabConfig, validCharacterIds: string[] = []) {
    const def = createIntroLabDefaults();

    if (typeof config.selectedCharacterId !== "string" || !config.selectedCharacterId) {
        config.selectedCharacterId = def.selectedCharacterId;
    }
    if (validCharacterIds.length && validCharacterIds.indexOf(config.selectedCharacterId) < 0) {
        config.selectedCharacterId = validCharacterIds[0];
    }

    config.pointCount = clampInt(config.pointCount, def.pointCount, INTRO_LAB_LIMITS.pointCount.min, INTRO_LAB_LIMITS.pointCount.max);
    config.duration = clampNum(config.duration, def.duration, INTRO_LAB_LIMITS.duration.min, INTRO_LAB_LIMITS.duration.max);
    config.loop = config.loop !== false;

    // Фазовые границы: сохраняем ссылку на вложенный объект и держим их монотонными.
    if (!config.phase || typeof config.phase !== "object") {
        config.phase = { ...def.phase };
    }
    const order: (keyof IntroPhaseTimes)[] = [
        "originEnd", "spread2dEnd", "spread3dEnd", "searchEnd", "settleEnd", "revealEnd", "flashEnd",
    ];
    let prev = 0;
    order.forEach((key) => {
        const raw = clampNum(config.phase[key], def.phase[key], 0.01, 1);
        const next = Math.max(raw, prev + 0.005);
        config.phase[key] = Math.min(next, 1);
        prev = config.phase[key];
    });

    config.pointSizeMin = clampNum(config.pointSizeMin, def.pointSizeMin, INTRO_LAB_LIMITS.pointSize.min, INTRO_LAB_LIMITS.pointSize.max);
    config.pointSizeMax = clampNum(config.pointSizeMax, def.pointSizeMax, config.pointSizeMin, INTRO_LAB_LIMITS.pointSize.max);
    config.pulseStrength = clampNum(config.pulseStrength, def.pulseStrength, 0, 3);
    config.spread2dRadius = clampNum(config.spread2dRadius, def.spread2dRadius, 0.1, 12);
    config.spread3dDepth = clampNum(config.spread3dDepth, def.spread3dDepth, 0, 12);
    config.noiseAmpX = clampNum(config.noiseAmpX, def.noiseAmpX, 0, 4);
    config.noiseAmpY = clampNum(config.noiseAmpY, def.noiseAmpY, 0, 4);
    config.noiseAmpZ = clampNum(config.noiseAmpZ, def.noiseAmpZ, 0, 4);
    config.noiseSpeed = clampNum(config.noiseSpeed, def.noiseSpeed, 0, 8);
    config.orbitStrength = clampNum(config.orbitStrength, def.orbitStrength, 0, 4);
    config.settleStrength = clampNum(config.settleStrength, def.settleStrength, 0, 1);
    config.lineEnable = config.lineEnable === true;
    config.lineCount = clampInt(config.lineCount, def.lineCount, INTRO_LAB_LIMITS.lineCount.min, INTRO_LAB_LIMITS.lineCount.max);
    config.lineOpacity = clampNum(config.lineOpacity, def.lineOpacity, 0, 1);
    config.modelRevealEnable = config.modelRevealEnable !== false;
    config.modelOpacity = clampNum(config.modelOpacity, def.modelOpacity, 0, 1);
    config.flashStrength = clampNum(config.flashStrength, def.flashStrength, 0, 4);
    config.debugShowTargets = config.debugShowTargets === true;
    config.debugShowBounds = config.debugShowBounds === true;

    const pauseOptions: string[] = ["off"].concat(INTRO_PHASE_NAMES as unknown as string[]);
    if (pauseOptions.indexOf(String(config.debugPauseOnPhase)) < 0) {
        config.debugPauseOnPhase = "off";
    }

    return config;
}

export function getPhaseEnds(phase: IntroPhaseTimes): number[] {
    return [
        phase.originEnd,
        phase.spread2dEnd,
        phase.spread3dEnd,
        phase.searchEnd,
        phase.settleEnd,
        phase.revealEnd,
        phase.flashEnd,
    ];
}

export type IntroPhaseInfo = {
    index: number;
    name: IntroPhaseName;
    phaseT: number;
};

export function getIntroPhaseInfo(phase: IntroPhaseTimes, t01: number): IntroPhaseInfo {
    const ends = getPhaseEnds(phase);
    let prev = 0;
    for (let i = 0; i < ends.length; i++) {
        if (t01 < ends[i] || i === ends.length - 1) {
            const span = Math.max(ends[i] - prev, 1e-4);
            return {
                index: i,
                name: INTRO_PHASE_NAMES[i],
                phaseT: clamp01((t01 - prev) / span),
            };
        }
        prev = ends[i];
    }
    return { index: ends.length - 1, name: "flash", phaseT: 1 };
}
