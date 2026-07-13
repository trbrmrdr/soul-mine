uniform sampler2D texturePosition;
uniform float worldScale;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float surfacePhaseFraction;
uniform float surfaceStartSize;
varying float vLife;
varying float vSeed;

#include <common>
#include <shadowmap_pars_vertex>

void main() {
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 worldPosition = modelMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
    vLife = positionInfo.w;
    vSeed = position.x * 173.17 + position.y * 317.31;
    float surfaceAge = clamp((1.0 - positionInfo.w) / max(0.0001, surfacePhaseFraction), 0.0, 1.0);
    float surfaceSize = mix(surfaceStartSize, 1.0, smoothstep(0.0, 1.0, surfaceAge));
    float sizeScale = mix(1.0, surfaceSize, step(0.5, surfaceFlowEnabled));
    gl_PointSize = 1300.0 * worldScale * particleSize * sizeScale / max(0.0001, length(mvPosition.xyz)) * smoothstep(0.0, 0.2, positionInfo.w);
    gl_Position = projectionMatrix * mvPosition;
    #include <shadowmap_vertex>
}
