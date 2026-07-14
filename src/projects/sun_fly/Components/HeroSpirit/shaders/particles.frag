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
uniform float activationVisibility;
uniform float surfaceFlowEnabled;
uniform float sourceColorMix;
uniform float surfaceShellPass;
uniform float surfaceShellOpacity;
uniform float surfaceCount;
uniform float cloudInteractionMode;
uniform float cloudHashCoverage;
uniform float cloudHashAlphaCutoff;
varying float vLife;
varying float vSeed;
varying vec3 vSourceColor;
varying float vSurfacePhase;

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
    float legacyFadeIn = smoothstep(0.0, 0.08, 1.0 - vLife);
    // В Surface плотность первого кадра уже задаёт стабильный activation seed.
    // Дополнительный alpha fade скрывал Coat после фактического рождения и
    // расходился с немедленно видимыми depth/motion proxy.
    float fadeIn = mix(legacyFadeIn, 1.0, surfaceActive);
    float fadeOut = smoothstep(0.0, 0.14, vLife);
    float activationFade = clamp(activationVisibility, 0.0, 1.0);
    float lifecycleFade = fadeIn * fadeOut * activationFade;
    float particleAlpha = opacity * lifecycleFade;
#ifdef POINT_PARTICLE
    particleAlpha *= 1.0 - smoothstep(0.32, 0.5, pointRadius);
#endif

    float depthHashEnabled = step(0.5, cloudInteractionMode)
        * (1.0 - step(1.5, cloudInteractionMode));
    float surfaceCoverage = clamp(surfaceShellOpacity, 0.0, 1.0)
        * vSurfacePhase
        * lifecycleFade;
    float trailCoverage = clamp(cloudHashCoverage, 0.0, 1.0)
        * (1.0 - vSurfacePhase)
        * activationFade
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

    vec3 lifecycleColor = mix(color2, color1, smoothstep(0.0, 0.7, vLife));
    float earlySource = 1.0 - smoothstep(0.08, 0.55, 1.0 - vLife);
    float sourceWeight = clamp(sourceColorMix, 0.0, 1.0)
        * step(0.5, surfaceFlowEnabled)
        * max(vSurfacePhase, earlySource);
    vec3 outgoingLight = mix(lifecycleColor, vSourceColor, sourceWeight);
    float shadowMask = getShadowMask();
    outgoingLight *= mix(1.0, shadowMask, shadowDarkness);

    if (surfaceShellPass > 0.5) {
        // The legacy surface shell remains an opaque stochastic owner. Depth
        // Hash uses normal alpha blending, so moving a pixel from main to the
        // depth-writing shell does not brighten the particle.
        float shellAlpha = mix(lifecycleFade, particleAlpha, depthHashEnabled);
        gl_FragColor = vec4(outgoingLight * emissiveIntensity, shellAlpha);
        return;
    }

    float deathFog = 1.0 - smoothstep(0.0, 0.12, vLife);
    outgoingLight = mix(outgoingLight, spiritBgColor, deathFog * 0.18);
    outgoingLight *= emissiveIntensity;
    float alpha = particleAlpha;
    // Off/depth-composite retain the original expected surface-shell mix.
    // Depth-hash instead uses disjoint shell/main particle membership.
    alpha *= mix(1.0 - surfaceCoverage, 1.0, depthHashEnabled);
    gl_FragColor = vec4(outgoingLight, alpha);
}
