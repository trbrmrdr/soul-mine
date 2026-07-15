// Shared visual lifecycle for color, alpha, size, shadow depth and motion.
// Physics starts at birth; these controls only decide when the result becomes
// visible after the real Surface Peel.
uniform sampler2D surfaceReleaseCurve;
uniform vec2 lifetimeRange;
uniform float simulationSpeed;
uniform float surfaceCoatFraction;
uniform float surfaceJitter;
uniform vec2 visualRevealRange;
uniform vec2 visualSourceToPrimaryRange;
uniform vec2 visualPrimaryToFadeRange;
uniform vec2 visualSizeTransitionRange;
uniform float visualFadeOut;
uniform float visualSurfaceOpacity;
uniform float visualStartSizeScale;
uniform float visualEndSizeScale;

float spiritVisualRangeProgress(vec2 rangeValue, float timeValue) {
    float left = min(rangeValue.x, rangeValue.y);
    float right = max(rangeValue.x, rangeValue.y);
    if (right - left <= 0.000001) return step(left, timeValue);
    return smoothstep(left, right, timeValue);
}

float spiritVisualHash(float seed) {
    return fract(sin(seed) * 43758.5453123);
}

float spiritVisualSurfaceRelease(
    float birthWallTime,
    float wallTimeValue,
    float surfaceDurationValue,
    float cycleSeed,
    float surfaceActive
) {
    float surfaceAge = spiritSurfaceAge(
        birthWallTime,
        wallTimeValue,
        surfaceDurationValue
    );
    float peelAge = spiritSurfacePeelAge(
        surfaceAge,
        surfaceCoatFraction,
        surfaceJitter,
        cycleSeed
    );
    float surfaceRelease = clamp(
        texture2D(surfaceReleaseCurve, vec2(peelAge, 0.5)).r,
        0.0,
        1.0
    );
    return mix(1.0, surfaceRelease, surfaceActive);
}

float spiritVisualReleaseAge(
    float birthWallTime,
    float wallTimeValue,
    float surfaceDurationValue
) {
    return max(
        0.0,
        spiritSurfaceElapsed(birthWallTime, wallTimeValue)
            - max(0.0, surfaceDurationValue)
    );
}

float spiritVisualFadeOut(float life, float cycleSeed) {
    if (visualFadeOut <= 0.000001) {
        return step(0.000001, life);
    }
    float lifetime = mix(
        lifetimeRange.x,
        lifetimeRange.y,
        spiritVisualHash(cycleSeed * 83.17 + 9.41)
    );
    float remainingWallTime = max(0.0, life)
        * max(0.0001, lifetime)
        / max(0.0001, simulationSpeed);
    return smoothstep(0.0, visualFadeOut, remainingWallTime);
}

float spiritVisualAlpha(
    float life,
    float surfaceActive,
    float surfaceRelease,
    float releaseAge,
    float cycleSeed,
    float trailOpacity,
    float activationVisibility
) {
    float legacyFadeIn = smoothstep(0.0, 0.08, 1.0 - life);
    float legacyFadeOut = smoothstep(0.0, 0.14, life);
    float legacyAlpha = trailOpacity * legacyFadeIn * legacyFadeOut;
    float trailReveal = spiritVisualRangeProgress(visualRevealRange, releaseAge);
    float coatAlpha = clamp(visualSurfaceOpacity, 0.0, 1.0);
    float surfaceAlphaToTrail = mix(
        coatAlpha,
        trailOpacity * trailReveal,
        surfaceRelease
    );
    float lifecycleAlpha = surfaceAlphaToTrail * spiritVisualFadeOut(life, cycleSeed);
    return mix(legacyAlpha, lifecycleAlpha, surfaceActive)
        * clamp(activationVisibility, 0.0, 1.0);
}

float spiritVisualSizeScale(float surfaceActive, float releaseAge) {
    float sizeProgress = spiritVisualRangeProgress(
        visualSizeTransitionRange,
        releaseAge
    );
    float surfaceSize = mix(
        max(0.001, visualStartSizeScale),
        max(0.001, visualEndSizeScale),
        sizeProgress
    );
    return mix(1.0, surfaceSize, surfaceActive);
}
