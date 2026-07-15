uniform sampler2D texturePosition;
uniform sampler2D texturePrevPosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform float surfaceCount;
uniform float flipRatio;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float wallTime;
uniform float surfaceDuration;
uniform float opacity;
uniform float activationVisibility;
uniform mat4 prevModelViewMatrix;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying vec2 vMotion;
varying float vVisualAlpha;
varying float vVisualCoverageSeed;

vec3 spiritParticleVertex(vec3 localVertex, vec3 velocity, float seed) {
    vec3 flow = length(velocity) > 0.0001
        ? normalize(velocity)
        : normalize(vec3(seed - 0.5, 0.35, fract(seed * 7.17) - 0.5));
    vec3 axis = normalize(vec3(fract(seed * 13.71) - 0.5, fract(seed * 31.17) - 0.5, fract(seed * 73.13) - 0.5) + vec3(0.001));
    vec3 side = cross(flow, axis);
    if (length(side) < 0.001) side = cross(flow, vec3(0.0, 1.0, 0.0));
    side = normalize(side);
    vec3 binormal = normalize(cross(side, flow));
    return (flow * localVertex.x * 1.15 + side * localVertex.y * 0.72 + binormal * localVertex.y * (seed - 0.5) * 0.3) * particleSize;
}

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec4 prevPositionInfo = texture2D(texturePrevPosition, fboUV);
    vec4 velocityInfo = texture2D(textureVelocity, fboUV);
    vec3 velocity = velocityInfo.xyz;
    vec4 defaults = texture2D(textureDefaultPosition, fboUV);
    float seed = defaults.w;
    vec3 localVertex = position + (positionFlip - position) * flipRatio;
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
    vec3 particleVertex = spiritParticleVertex(localVertex, velocity, seed)
        * sizeScale
        * legacyLifeScale
        * step(0.000001, vVisualAlpha);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz + particleVertex, 1.0);
    vec4 pos = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 prevPos = projectionMatrix * prevModelViewMatrix * vec4(prevPositionInfo.xyz, 1.0);
    vMotion = (pos.xy / pos.w - prevPos.xy / prevPos.w) * 0.5 * step(positionInfo.w, prevPositionInfo.w);
}
