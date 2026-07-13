uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform float flipRatio;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float surfacePhaseFraction;
uniform float surfaceStartSize;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying float vLife;
varying float vSeed;

#include <common>
#include <shadowmap_pars_vertex>

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec3 velocity = texture2D(textureVelocity, fboUV).xyz;
    float seed = fract(sin(dot(fboUV, vec2(127.1, 311.7))) * 43758.5453);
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
    float surfaceAge = clamp((1.0 - positionInfo.w) / max(0.0001, surfacePhaseFraction), 0.0, 1.0);
    float surfaceSize = mix(surfaceStartSize, 1.0, smoothstep(0.0, 1.0, surfaceAge));
    float sizeScale = mix(1.0, surfaceSize, step(0.5, surfaceFlowEnabled));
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
