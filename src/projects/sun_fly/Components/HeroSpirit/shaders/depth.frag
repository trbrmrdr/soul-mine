#include <common>
#include <packing>

varying float vVisualAlpha;
varying float vVisualCoverageSeed;

void main() {
    float coverage = clamp(vVisualAlpha, 0.0, 1.0);
#ifdef POINT_PARTICLE
    float pointRadius = length(gl_PointCoord - vec2(0.5));
    if (pointRadius > 0.5) discard;
    coverage *= 1.0 - smoothstep(0.32, 0.5, pointRadius);
#endif
    if (coverage <= 0.0 || vVisualCoverageSeed >= coverage) discard;
    gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}
