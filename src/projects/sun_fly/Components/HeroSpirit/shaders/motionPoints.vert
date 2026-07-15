uniform sampler2D texturePosition;
uniform sampler2D texturePrevPosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform mat4 prevModelViewMatrix;
uniform float surfaceCount;
uniform float worldScale;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float wallTime;
uniform float surfaceDuration;
uniform float opacity;
uniform float activationVisibility;
varying vec2 vMotion;
varying float vVisualAlpha;
varying float vVisualCoverageSeed;

void main() {
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 prevPositionInfo = texture2D(texturePrevPosition, position.xy);
    vec4 velocityInfo = texture2D(textureVelocity, position.xy);
    vec4 defaults = texture2D(textureDefaultPosition, position.xy);
    vec4 mvPosition = modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    float surfaceActive = step(0.5, surfaceFlowEnabled) * step(0.5, surfaceCount);
    float sourceSeed = mix(
        defaults.w,
        spiritSurfaceCycleSeed(velocityInfo.w, defaults.w),
        surfaceActive
    );
    vVisualCoverageSeed = spiritVisualHash(sourceSeed * 173.17 + 11.31);
    float surfaceRelease = spiritVisualSurfaceRelease(
        velocityInfo.w,
        wallTime,
        surfaceDuration,
        sourceSeed,
        surfaceActive
    );
    float releaseAge = spiritVisualReleaseAge(velocityInfo.w, wallTime, surfaceDuration);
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
    vec4 pos = projectionMatrix * mvPosition;
    vec4 prevPos = projectionMatrix * prevModelViewMatrix * vec4(prevPositionInfo.xyz, 1.0);
    vMotion = (pos.xy / pos.w - prevPos.xy / prevPos.w) * 0.5 * step(positionInfo.w, prevPositionInfo.w);
    gl_Position = pos;
}
