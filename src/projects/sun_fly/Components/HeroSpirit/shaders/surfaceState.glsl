// velocity.w stores the unscaled wall-clock timestamp of the latest actual
// birth. It is stable for the whole life, so every pass reconstructs the same
// Surface age and per-birth seed without another texture or accumulated error.
float spiritSurfaceElapsed(float birthWallTime, float wallTime) {
    return birthWallTime < 0.0 ? 0.0 : max(0.0, wallTime - birthWallTime);
}

float spiritSurfaceCycleSeed(float birthWallTime, float baseSeed) {
    float stableBirth = max(0.0, birthWallTime);
    return fract(sin(baseSeed * 127.1 + stableBirth * 311.7 + 17.13) * 43758.5453123);
}

float spiritSurfaceAge(float birthWallTime, float wallTime, float duration) {
    return clamp(
        spiritSurfaceElapsed(birthWallTime, wallTime) / max(0.0001, duration),
        0.0,
        1.0
    );
}

float spiritSurfacePeelAge(
    float surfaceAge,
    float coatFraction,
    float jitter,
    float cycleSeed
) {
    float temporalOffset = (
        fract(sin(cycleSeed * 193.17 + 5.31) * 43758.5453123) - 0.5
    ) * clamp(jitter, 0.0, 1.0) * 0.24;
    // Jitter moves the start of Peel, not its endpoint: every particle still
    // reaches release=1 exactly at the end of surfaceDuration.
    float coatEnd = clamp(coatFraction + temporalOffset, 0.0, 0.98);
    return clamp(
        (surfaceAge - coatEnd) / max(0.0001, 1.0 - coatEnd),
        0.0,
        1.0
    );
}
