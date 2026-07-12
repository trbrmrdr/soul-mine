#include <common>
#include <packing>

void main() {
#ifdef POINT_PARTICLE
    if (length(gl_PointCoord - vec2(0.5)) > 0.5) discard;
#endif
    gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}
