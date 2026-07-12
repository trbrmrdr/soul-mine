uniform sampler2D texturePosition;
uniform float flipRatio;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying float vLife;

#include <common>
#include <shadowmap_pars_vertex>

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec3 particleVertex = (position + (positionFlip - position) * flipRatio)
        * smoothstep(0.0, 0.2, positionInfo.w);
    vec3 transformed = positionInfo.xyz + particleVertex;
    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = vec3(0.0, 0.0, 1.0);
    vLife = positionInfo.w;
    gl_Position = projectionMatrix * mvPosition;
    #include <shadowmap_vertex>
}
