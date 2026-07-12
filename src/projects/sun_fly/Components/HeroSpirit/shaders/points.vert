uniform sampler2D texturePosition;
uniform float worldScale;
varying float vLife;

#include <common>
#include <shadowmap_pars_vertex>

void main() {
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 worldPosition = modelMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
    vLife = positionInfo.w;
    gl_PointSize = 1300.0 * worldScale / max(0.0001, length(mvPosition.xyz)) * smoothstep(0.0, 0.2, positionInfo.w);
    gl_Position = projectionMatrix * mvPosition;
    #include <shadowmap_vertex>
}
