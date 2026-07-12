// Particle color ported from edankwan/The-Spirit (MIT), updated for Three r169 shadows.
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>

uniform vec3 color1;
uniform vec3 color2;
uniform vec3 spiritBgColor;
uniform float shadowDarkness;
varying float vLife;

void main() {
    if (vLife <= 0.0) discard;
    vec3 outgoingLight = mix(color2, color1, smoothstep(0.0, 0.7, vLife));
    float shadowMask = getShadowMask();
    outgoingLight *= mix(1.0, shadowMask, shadowDarkness);
    float deathFog = 1.0 - smoothstep(0.0, 0.12, vLife);
    outgoingLight = mix(outgoingLight, spiritBgColor, deathFog * 0.18);
    gl_FragColor = vec4(outgoingLight, 1.0);
}
