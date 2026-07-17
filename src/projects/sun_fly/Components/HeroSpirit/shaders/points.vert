uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfaceColor;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform float worldScale;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float wallTime;
uniform float surfaceDuration;
uniform float opacity;
uniform float activationVisibility;
varying float vLife;
varying float vSeed;
varying vec3 vSourceColor;
varying float vSourceColorValidity;
varying float vSurfacePhase;
varying float vSourcePhase;
varying float vColorFade;
varying float vVisualAlpha;

#include <common>
#ifndef HERO_SPIRIT_UNLIT_COLOR_PASS
#include <shadowmap_pars_vertex>
#endif

vec2 spiritSurfaceUv(float seed) {
    float count = max(1.0, surfaceCount);
    float index = floor(fract(seed * 91.731 + 0.173) * count);
    return (vec2(mod(index, surfaceSize.x), floor(index / surfaceSize.x)) + 0.5) / surfaceSize;
}

void main() {
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 velocityInfo = texture2D(textureVelocity, position.xy);
    vec4 defaults = texture2D(textureDefaultPosition, position.xy);
    vec4 worldPosition = modelMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
    vLife = positionInfo.w;
    vSeed = defaults.w;
    float surfaceActive = step(0.5, surfaceFlowEnabled) * step(0.5, surfaceCount);
    float surfaceAge = spiritSurfaceAge(velocityInfo.w, wallTime, surfaceDuration);
    float sourceSeed = mix(
        defaults.w,
        spiritSurfaceCycleSeed(velocityInfo.w, defaults.w),
        surfaceActive
    );
    vec4 sourceSample = texture2D(textureSurfaceColor, spiritSurfaceUv(sourceSeed));
    vSourceColor = sourceSample.rgb;
    vSourceColorValidity = step(0.5, sourceSample.a);
    float surfaceRelease = spiritVisualSurfaceRelease(
        velocityInfo.w,
        wallTime,
        surfaceDuration,
        sourceSeed,
        surfaceActive
    );
    float releaseAge = spiritVisualReleaseAge(velocityInfo.w, wallTime, surfaceDuration);
    vSurfacePhase = surfaceActive * (1.0 - surfaceRelease);
    vSourcePhase = surfaceActive * max(
        1.0 - surfaceRelease,
        1.0 - spiritVisualRangeProgress(visualSourceToPrimaryRange, releaseAge)
    );
    vColorFade = spiritVisualRangeProgress(visualPrimaryToFadeRange, releaseAge);
    vVisualAlpha = spiritVisualAlpha(
        positionInfo.w,
        surfaceActive,
        surfaceRelease,
        releaseAge,
        sourceSeed,
        opacity,
        activationVisibility
    );
    float sizeScale = spiritVisualSizeScale(surfaceActive, releaseAge);
    float legacyLifeScale = mix(smoothstep(0.0, 0.2, positionInfo.w), 1.0, surfaceActive);
    gl_PointSize = 1300.0 * worldScale * particleSize * sizeScale
        / max(0.0001, length(mvPosition.xyz))
        * legacyLifeScale
        * step(0.000001, vVisualAlpha);
    gl_Position = projectionMatrix * mvPosition;
#ifndef HERO_SPIRIT_UNLIT_COLOR_PASS
    #include <shadowmap_vertex>
#endif
}
