// Particle color ported from edankwan/The-Spirit (MIT), updated for Three r169 shadows.
#include <common>
#include <packing>
#ifndef HERO_SPIRIT_UNLIT_COLOR_PASS
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
#endif

uniform vec3 color1;
uniform vec3 color2;
uniform vec3 spiritBgColor;
uniform float emissiveIntensity;
uniform float shadowDarkness;
uniform float opacity;
uniform float activationVisibility;
uniform float surfaceFlowEnabled;
uniform float sourceColorMix;
uniform float surfaceShellPass;
uniform float surfaceCount;
uniform float cloudInteractionMode;
uniform float cloudHashCoverage;
uniform float cloudHashAlphaCutoff;
varying float vLife;
varying float vSeed;
varying vec3 vSourceColor;
varying float vSourceColorValidity;
varying float vSurfacePhase;
varying float vSourcePhase;
varying float vColorFade;
varying float vVisualAlpha;

float spiritParticleHash(float seed) {
    return fract(sin(seed * 91.731 + 17.173) * 43758.5453123);
}

void main() {
    if (vLife <= 0.0) discard;
#ifdef POINT_PARTICLE
    float pointRadius = length(gl_PointCoord - vec2(0.5));
    if (pointRadius > 0.5) discard;
#endif

    float surfaceActive = step(0.5, surfaceFlowEnabled) * step(0.5, surfaceCount);
    float particleAlpha = clamp(vVisualAlpha, 0.0, 1.0);
#ifdef POINT_PARTICLE
    particleAlpha *= 1.0 - smoothstep(0.32, 0.5, pointRadius);
#endif

    float depthHashEnabled = step(0.5, cloudInteractionMode)
        * (1.0 - step(1.5, cloudInteractionMode));
    float surfaceCoverage = vSurfacePhase * particleAlpha;
    float trailCoverage = clamp(cloudHashCoverage, 0.0, 1.0)
        * (1.0 - vSurfacePhase)
        * particleAlpha
        * step(clamp(cloudHashAlphaCutoff, 0.0, 1.0), particleAlpha);
    float shellCoverage = mix(
        surfaceCoverage,
        max(surfaceCoverage, trailCoverage),
        depthHashEnabled
    );
    float shellPixel = step(spiritParticleHash(vSeed), shellCoverage);
#ifdef POINT_PARTICLE
    shellPixel *= step(pointRadius, 0.47);
#endif

    // Shell is the camera-depth owner. Reject non-members before lighting and
    // shadow sampling; the main pass rejects the exact complementary members.
    if (surfaceShellPass > 0.5) {
        if (max(surfaceActive, depthHashEnabled) < 0.5 || shellCoverage <= 0.0 || shellPixel < 0.5) discard;
    } else if (depthHashEnabled > 0.5 && shellPixel > 0.5) {
        discard;
    }

    vec3 legacyColor = mix(color2, color1, smoothstep(0.0, 0.7, vLife));
    vec3 timedColor = mix(color1, color2, clamp(vColorFade, 0.0, 1.0));
    vec3 lifecycleColor = mix(legacyColor, timedColor, surfaceActive);
    float sourceWeight = clamp(sourceColorMix, 0.0, 1.0)
        * step(0.5, surfaceFlowEnabled)
        * clamp(vSourcePhase, 0.0, 1.0)
        * clamp(vSourceColorValidity, 0.0, 1.0);
    vec3 outgoingLight = mix(lifecycleColor, vSourceColor, sourceWeight);
    float shadowMask = 1.0;
#ifndef HERO_SPIRIT_UNLIT_COLOR_PASS
    shadowMask = getShadowMask();
#endif
    outgoingLight *= mix(1.0, shadowMask, shadowDarkness);

    if (surfaceShellPass > 0.5) {
        // The legacy surface shell remains an opaque stochastic owner. Depth
        // Hash uses normal alpha blending, so moving a pixel from main to the
        // depth-writing shell does not brighten the particle.
        gl_FragColor = vec4(outgoingLight * emissiveIntensity, particleAlpha);
        return;
    }

    float deathFog = 1.0 - smoothstep(0.0, 0.12, vLife);
    outgoingLight = mix(outgoingLight, spiritBgColor, deathFog * 0.18);
    outgoingLight *= emissiveIntensity;
    gl_FragColor = vec4(outgoingLight, particleAlpha);
}
