// Position/life half of the Spirit simulation. Surface mode respawns on the
// animated character atlas; point mode remains available as a rollback.
uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfacePosition;
uniform sampler2D textureSurfaceNormal;
uniform sampler2D textureSurfaceTangent;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform vec3 emitterPosition;
uniform float radius;
uniform float delta;
uniform float flowDelta;
uniform float birthDelta;
uniform float spawnDelta;
uniform float wallTime;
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
uniform float surfaceDuration;
uniform float surfacePhaseFollow;
uniform float surfaceClearance;
uniform float surfaceJitter;
uniform float surfaceCoatFraction;
uniform float surfaceSlide;
uniform vec3 worldAdvectionDelta;
uniform float worldLock;

varying vec2 vUv;

float spiritGeneratorHash(float seed) {
    return fract(sin(seed) * 43758.5453123);
}

float spiritEmissionRank(float seed) {
    return fract(sin(seed * 127.1 + 311.7) * 43758.5453123);
}

float spiritEmissionGate(float seed) {
    float amount = clamp(emit, 0.0, 1.0);
    return step(0.000001, amount) * step(spiritEmissionRank(seed), amount);
}

vec2 spiritSurfaceUv(float seed) {
    float count = max(1.0, surfaceCount);
    float index = floor(fract(seed * 91.731 + 0.173) * count);
    return (vec2(mod(index, surfaceSize.x), floor(index / surfaceSize.x)) + 0.5) / surfaceSize;
}

vec3 spiritSurfaceTangent(vec3 normal, vec3 storedTangent, float seed) {
    vec3 tangent = storedTangent - normal * dot(storedTangent, normal);
    if (dot(tangent, tangent) < 0.000001) {
        vec3 fallbackAxis = abs(normal.y) < 0.92
            ? vec3(0.0, 1.0, 0.0)
            : vec3(1.0, 0.0, 0.0);
        tangent = cross(fallbackAxis, normal);
    }
    tangent = normalize(tangent);
    if (spiritGeneratorHash(seed * 29.71 + 2.17) < 0.5) tangent *= -1.0;
    return tangent;
}

void main() {
    vec4 previous = texture2D(texturePosition, vUv);
    vec4 velocityInfo = texture2D(textureVelocity, vUv);
    vec3 velocity = velocityInfo.xyz;
    vec4 defaults = texture2D(textureDefaultPosition, vUv);
    float baseSeed = defaults.w;
    float flowEnabled = step(0.5, surfaceFlowEnabled);
    float cycleSeed = mix(
        baseSeed,
        spiritSurfaceCycleSeed(velocityInfo.w, baseSeed),
        flowEnabled
    );
    float lifetime = mix(lifetimeRange.x, lifetimeRange.y, spiritGeneratorHash(cycleSeed * 83.17 + 9.41));
    float spawnDelay = mix(spawnDelayRange.x, spawnDelayRange.y, spiritGeneratorHash(cycleSeed * 47.73 + 3.19));
    float life = previous.w;
    float useSurface = step(0.5, surfaceMode) * step(0.5, surfaceCount);
    vec2 sourceUv = spiritSurfaceUv(cycleSeed);
    vec4 surfacePositionInfo = texture2D(textureSurfacePosition, sourceUv);
    vec3 surfacePosition = surfacePositionInfo.xyz;
    vec3 surfaceNormal = normalize(texture2D(textureSurfaceNormal, sourceUv).xyz + vec3(0.0001));
    vec3 surfaceTangent = spiritSurfaceTangent(
        surfaceNormal,
        texture2D(textureSurfaceTangent, sourceUv).xyz,
        cycleSeed
    );
    vec3 surfaceBitangent = normalize(cross(surfaceNormal, surfaceTangent));
    float jitterAngle = spiritGeneratorHash(cycleSeed * 61.91 + 7.31) * 6.28318530718;
    float jitterRadius = sqrt(spiritGeneratorHash(cycleSeed * 17.37 + 1.93))
        * clamp(surfacePositionInfo.w, 0.002, 0.12)
        * max(0.0, surfaceJitter);
    vec3 surfaceJitterOffset = (
        surfaceTangent * cos(jitterAngle)
        + surfaceBitangent * sin(jitterAngle)
    ) * jitterRadius;
    vec3 legacyTarget = surfacePosition + surfaceNormal * surfaceOffset;
    vec3 surfaceBase = surfacePosition + surfaceJitterOffset;
    vec3 surfaceTarget = surfaceBase + surfaceNormal * (surfaceOffset + max(0.0, surfaceClearance));
    float integrationDelta = mix(delta, flowDelta, flowEnabled);
    vec3 target = mix(legacyTarget, surfaceTarget, flowEnabled);
    vec3 position = previous.xyz;
    float emissionGate = spiritEmissionGate(baseSeed);

    if (previous.w <= 0.0) {
        if (emissionGate > 0.5) {
            // A waiting texel advances in wall seconds. Emission rate controls
            // the interval of later cycles, but no longer stretches the first
            // visible birth after the activation gate opens.
            life = previous.w + birthDelta;
        }
        if (life >= 0.0 && emissionGate > 0.5) {
            vec3 pointSpawn = emitterPosition + defaults.xyz * 0.4 * radius;
            position = mix(pointSpawn, target, useSurface);
            life = 1.0;
        }
    } else {
        life = previous.w - delta / max(0.0001, lifetime);
        float age = clamp(1.0 - life, 0.0, 1.0);
        float legacyAttached = (1.0 - smoothstep(0.0, max(0.0001, attachFraction), age)) * useSurface;
        float surfaceAttached = 0.0;
        float surfaceTangentAttached = 0.0;
        float surfaceAge = 0.0;
        float surfaceElapsed = 0.0;
        float surfaceRelease = 0.0;
        if (flowEnabled > 0.5) {
            surfaceElapsed = spiritSurfaceElapsed(velocityInfo.w, wallTime);
            surfaceAge = spiritSurfaceAge(velocityInfo.w, wallTime, surfaceDuration);
            float peelAge = spiritSurfacePeelAge(
                surfaceAge,
                surfaceCoatFraction,
                surfaceJitter,
                cycleSeed
            );
            surfaceRelease = clamp(texture2D(surfaceReleaseCurve, vec2(peelAge, 0.5)).r, 0.0, 1.0);
            float surfaceRemaining = 1.0 - surfaceRelease;
            // Normal contact survives longer than tangential ownership. This
            // lets a particle leave a flapping wing without cutting through it
            // or continuing to draw a rigid clock-hand arc around the anchor.
            surfaceAttached = surfaceRemaining * surfaceRemaining * useSurface;
            surfaceTangentAttached = surfaceAttached * surfaceAttached;
        }
        float attached = mix(legacyAttached, surfaceAttached, flowEnabled);
        float released = clamp(1.0 - attached, 0.0, 1.0);
        float follow = mix(surfaceFollow, surfacePhaseFollow, flowEnabled);
        float worldAdvection = step(0.5, worldLock)
            * flowEnabled
            * useSurface
            * released;
        vec3 integrated = position + velocity * integrationDelta;

        if (flowEnabled > 0.5 && useSurface > 0.5) {
            vec3 projectedVelocity = velocity - surfaceNormal * dot(velocity, surfaceNormal);
            vec3 slideTangent = surfaceTangent;
            if (dot(projectedVelocity, projectedVelocity) > 0.000001
                && dot(slideTangent, projectedVelocity) < 0.0) {
                slideTangent *= -1.0;
            }
            float slideProgress = smoothstep(0.0, 1.0, surfaceAge);
            surfaceTarget += slideTangent * surfaceSlide * slideProgress;

            // Keep freshly peeled particles outside the animated source plane.
            // The guard fades shortly after the dedicated surface phase, so it
            // cannot pull an established trail back towards the character.
            float guard = 1.0 - smoothstep(
                surfaceDuration,
                surfaceDuration + 0.08,
                surfaceElapsed
            );
            float clearance = surfaceOffset + max(0.0, surfaceClearance);
            float signedDistance = dot(integrated - surfaceBase, surfaceNormal);
            integrated += surfaceNormal
                * max(0.0, clearance - signedDistance)
                * guard
                * surfaceAttached;
        }

        position = mix(integrated, target, clamp(follow * attached, 0.0, 1.0));
        if (flowEnabled > 0.5) {
            float followAlpha = 1.0 - exp(
                -30.0 * max(0.0, surfacePhaseFollow) * max(0.0, spawnDelta)
            );
            vec3 correction = surfaceTarget - integrated;
            vec3 normalCorrection = surfaceNormal * dot(correction, surfaceNormal);
            vec3 tangentCorrection = correction - normalCorrection;
            position = integrated
                + normalCorrection * clamp(followAlpha * surfaceAttached, 0.0, 1.0)
                + tangentCorrection * clamp(followAlpha * surfaceTangentAttached, 0.0, 1.0);
        }
        position += worldAdvectionDelta * worldAdvection;
        if (life <= 0.0) {
            // Отрицательное значение хранит оставшееся время ожидания. Даже
            // нулевая пауза занимает один кадр и не образует синхронный burst.
            life = -max(
                spawnDelay / max(0.01, emissionRate),
                birthDelta * 0.01
            );
        }
    }

    gl_FragColor = vec4(position, life);
}
