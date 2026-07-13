uniform sampler2D texturePosition;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfaceColor;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform float worldScale;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float surfacePhaseFraction;
uniform float surfaceStartSize;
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
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 defaults = texture2D(textureDefaultPosition, position.xy);
    vec4 worldPosition = modelMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
    vLife = positionInfo.w;
    vSeed = defaults.w;
    float surfaceAge = clamp((1.0 - positionInfo.w) / max(0.0001, surfacePhaseFraction), 0.0, 1.0);
    vSourceColor = texture2D(textureSurfaceColor, spiritSurfaceUv(defaults.w)).rgb;
    float surfaceActive = step(0.5, surfaceFlowEnabled) * step(0.5, surfaceCount);
    vSurfacePhase = surfaceActive
        * (1.0 - smoothstep(0.72, 1.0, surfaceAge));
    float surfaceParticleScale = mix(surfaceStartSize, 1.0, smoothstep(0.0, 1.0, surfaceAge));
    float sizeScale = mix(1.0, surfaceParticleScale, surfaceActive);
    gl_PointSize = 1300.0 * worldScale * particleSize * sizeScale / max(0.0001, length(mvPosition.xyz)) * smoothstep(0.0, 0.2, positionInfo.w);
    gl_Position = projectionMatrix * mvPosition;
    #include <shadowmap_vertex>
}
