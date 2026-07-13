// Position/life half of the Spirit simulation. Surface mode respawns on the
// animated character atlas; point mode remains available as a rollback.
uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfacePosition;
uniform sampler2D textureSurfaceNormal;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform vec3 emitterPosition;
uniform float radius;
uniform float delta;
uniform float emit;
uniform float emissionRate;
uniform vec2 spawnDelayRange;
uniform vec2 lifetimeRange;
uniform float surfaceMode;
uniform float surfaceOffset;
uniform float attachFraction;
uniform float surfaceFollow;
uniform sampler2D surfaceReleaseCurve;
uniform float surfaceFlowEnabled;
uniform float surfacePhaseFraction;
uniform float surfacePhaseFollow;

varying vec2 vUv;

float spiritGeneratorHash(float seed) {
    return fract(sin(seed) * 43758.5453123);
}

vec2 spiritSurfaceUv(float seed) {
    float count = max(1.0, surfaceCount);
    float index = floor(fract(seed * 91.731 + 0.173) * count);
    return (vec2(mod(index, surfaceSize.x), floor(index / surfaceSize.x)) + 0.5) / surfaceSize;
}

void main() {
    vec4 previous = texture2D(texturePosition, vUv);
    vec3 velocity = texture2D(textureVelocity, vUv).xyz;
    vec4 defaults = texture2D(textureDefaultPosition, vUv);
    float seed = defaults.w;
    float lifetime = mix(lifetimeRange.x, lifetimeRange.y, spiritGeneratorHash(seed * 83.17 + 9.41));
    float spawnDelay = mix(spawnDelayRange.x, spawnDelayRange.y, spiritGeneratorHash(seed * 47.73 + 3.19));
    float life = previous.w;
    float useSurface = step(0.5, surfaceMode) * step(0.5, surfaceCount);
    vec2 sourceUv = spiritSurfaceUv(defaults.w);
    vec3 surfacePosition = texture2D(textureSurfacePosition, sourceUv).xyz;
    vec3 surfaceNormal = normalize(texture2D(textureSurfaceNormal, sourceUv).xyz + vec3(0.0001));
    vec3 target = surfacePosition + surfaceNormal * surfaceOffset;
    vec3 position = previous.xyz;

    if (previous.w <= 0.0) {
        if (emit > 0.5) {
            life = previous.w + delta * emissionRate;
        }
        if (life >= 0.0 && emit > 0.5) {
            vec3 pointSpawn = emitterPosition + defaults.xyz * 0.4 * radius;
            position = mix(pointSpawn, target, useSurface);
            life = 1.0;
        }
    } else {
        life = previous.w - delta / max(0.0001, lifetime);
        float age = clamp(1.0 - life, 0.0, 1.0);
        float legacyAttached = (1.0 - smoothstep(0.0, max(0.0001, attachFraction), age)) * useSurface;
        float flowEnabled = step(0.5, surfaceFlowEnabled);
        float surfaceAttached = 0.0;
        if (flowEnabled > 0.5) {
            float surfaceAge = clamp(age / max(0.0001, surfacePhaseFraction), 0.0, 1.0);
            surfaceAttached = (1.0 - texture2D(surfaceReleaseCurve, vec2(surfaceAge, 0.5)).r) * useSurface;
        }
        float attached = mix(legacyAttached, surfaceAttached, flowEnabled);
        float follow = mix(surfaceFollow, surfacePhaseFollow, flowEnabled);
        vec3 integrated = position + velocity * delta;
        vec3 surfaceTarget = target;
        position = mix(integrated, surfaceTarget, clamp(follow * attached, 0.0, 1.0));
        if (life <= 0.0) {
            // Отрицательное значение хранит оставшееся время ожидания. Даже
            // нулевая пауза занимает один кадр и не образует синхронный burst.
            life = -max(spawnDelay, delta * max(0.01, emissionRate));
        }
    }

    gl_FragColor = vec4(position, life);
}
