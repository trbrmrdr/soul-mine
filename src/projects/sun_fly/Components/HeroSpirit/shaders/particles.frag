// Particle color ported from edankwan/The-Spirit (MIT), updated for Three r169 shadows.
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>

uniform vec3 color1;
uniform vec3 color2;
uniform vec3 spiritBgColor;
uniform float emissiveIntensity;
uniform float shadowDarkness;
uniform float opacity;
varying float vLife;
varying float vSeed;

void main() {
    if (vLife <= 0.0) discard;
#ifdef POINT_PARTICLE
    float pointRadius = length(gl_PointCoord - vec2(0.5));
    if (pointRadius > 0.5) discard;
#endif
    vec3 outgoingLight = mix(color2, color1, smoothstep(0.0, 0.7, vLife));
    float shadowMask = getShadowMask();
    outgoingLight *= mix(1.0, shadowMask, shadowDarkness);
    float deathFog = 1.0 - smoothstep(0.0, 0.12, vLife);
    outgoingLight = mix(outgoingLight, spiritBgColor, deathFog * 0.18);
    outgoingLight *= emissiveIntensity;
    float fadeIn = smoothstep(0.0, 0.08, 1.0 - vLife);
    float fadeOut = smoothstep(0.0, 0.14, vLife);
    float alpha = opacity * fadeIn * fadeOut;
#ifdef POINT_PARTICLE
    alpha *= 1.0 - smoothstep(0.32, 0.5, pointRadius);
#endif
    gl_FragColor = vec4(outgoingLight, alpha);
}
