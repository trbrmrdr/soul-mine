#include <common>
#include <packing>

uniform float activationVisibility;
varying float vActivationSeed;

void main() {
    if (vActivationSeed > clamp(activationVisibility, 0.0, 1.0)) discard;
#ifdef POINT_PARTICLE
    if (length(gl_PointCoord - vec2(0.5)) > 0.5) discard;
#endif
    gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}
