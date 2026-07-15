uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfaceColor;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform float flipRatio;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float wallTime;
uniform float surfaceDuration;
uniform float surfaceStartSize;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying float vLife;
varying float vSeed;
varying vec3 vSourceColor;
varying float vSurfacePhase;

#include <common>
#include <shadowmap_pars_vertex>

vec2 spiritSurfaceUv(float seed) {
    float count = max(1.0, surfaceCount);
    float index = floor(fract(seed * 91.731 + 0.173) * count);
    return (vec2(mod(index, surfaceSize.x), floor(index / surfaceSize.x)) + 0.5) / surfaceSize;
}

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec4 velocityInfo = texture2D(textureVelocity, fboUV);
    vec3 velocity = velocityInfo.xyz;
    vec4 defaults = texture2D(textureDefaultPosition, fboUV);
    float seed = defaults.w;
    vec3 flow = length(velocity) > 0.0001
        ? normalize(velocity)
        : normalize(vec3(seed - 0.5, 0.35, fract(seed * 7.17) - 0.5));
    vec3 randomAxis = normalize(vec3(
        fract(seed * 13.71) - 0.5,
        fract(seed * 31.17) - 0.5,
        fract(seed * 73.13) - 0.5
    ) + vec3(0.001));
    vec3 side = cross(flow, randomAxis);
    if (length(side) < 0.001) side = cross(flow, vec3(0.0, 1.0, 0.0));
    side = normalize(side);
    vec3 binormal = normalize(cross(side, flow));
    vec3 localVertex = position + (positionFlip - position) * flipRatio;
    float surfaceActive = step(0.5, surfaceFlowEnabled) * step(0.5, surfaceCount);
    float surfaceAge = spiritSurfaceAge(velocityInfo.w, wallTime, surfaceDuration);
    float sourceSeed = mix(
        defaults.w,
        spiritSurfaceCycleSeed(velocityInfo.w, defaults.w),
        surfaceActive
    );
    vSourceColor = texture2D(textureSurfaceColor, spiritSurfaceUv(sourceSeed)).rgb;
    vSurfacePhase = surfaceActive
        * (1.0 - smoothstep(0.72, 1.0, surfaceAge));
    float surfaceParticleScale = mix(surfaceStartSize, 1.0, smoothstep(0.0, 1.0, surfaceAge));
    float sizeScale = mix(1.0, surfaceParticleScale, surfaceActive);
    vec3 particleVertex = (
        flow * localVertex.x * 1.15
        + side * localVertex.y * 0.72
        + binormal * localVertex.y * (seed - 0.5) * 0.3
    ) * particleSize * sizeScale * smoothstep(0.0, 0.2, positionInfo.w);
    vec3 transformed = positionInfo.xyz + particleVertex;
    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = binormal;
    vLife = positionInfo.w;
    vSeed = seed;
    gl_Position = projectionMatrix * mvPosition;
    #include <shadowmap_vertex>
}
