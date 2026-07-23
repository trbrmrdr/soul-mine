const DEG_TO_RAD = Math.PI / 180;

/**
 * Нормализованная постоянная нагрузка ветра. Функция не зависит от Three.js и
 * служит CPU-эталоном для переноса того же контракта в другой renderer.
 */
export function computeGrassWindLoadedPoseLoad(
    physicalSpeed: number,
    fullLeanSpeed: number,
) {
    const speed = Number.isFinite(physicalSpeed) ? Math.abs(physicalSpeed) : 0;
    const fullSpeed = Number.isFinite(fullLeanSpeed)
        ? Math.max(0.0001, fullLeanSpeed)
        : 1;
    const linear = Math.max(0, Math.min(1, speed / fullSpeed));
    return linear * linear * (3 - 2 * linear);
}

/**
 * Legacy keeps the original physical-speed phase. Loaded Pose instead uses
 * speed only to choose the equilibrium and advances one bounded artistic
 * phase, so a strong constant wind cannot turn into high-frequency tip noise.
 */
export function computeGrassWindPhaseRate(
    physicalSpeed: number,
    phaseScale: number,
    loadedPoseEnabled: boolean,
    loadedPoseLoad: number,
) {
    const speed = Number.isFinite(physicalSpeed) ? Math.abs(physicalSpeed) : 0;
    const scale = Number.isFinite(phaseScale) ? Math.max(0, phaseScale) : 0;
    if (!loadedPoseEnabled) return speed * scale;
    if (speed <= 0.0001) return 0;
    const load = Math.max(0, Math.min(1, Number(loadedPoseLoad) || 0));
    return scale * (0.2 + 0.8 * load);
}

export function grassWindDegreesToRadians(degrees: number) {
    return (Number.isFinite(degrees) ? degrees : 0) * DEG_TO_RAD;
}
