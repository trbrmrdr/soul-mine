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

export function grassWindDegreesToRadians(degrees: number) {
    return (Number.isFinite(degrees) ? degrees : 0) * DEG_TO_RAD;
}
