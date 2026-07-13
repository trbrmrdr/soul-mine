// Velocity/seed half of the surface Spirit simulation.
uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfacePosition;
uniform sampler2D textureSurfaceNormal;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform vec3 emitterPosition;
uniform vec3 heroVelocity;
uniform vec3 airVelocity;
uniform vec3 trailP0;
uniform vec3 trailP1;
uniform vec3 trailP2;
uniform vec3 trailP3;
uniform float time;
uniform float delta;
uniform float emit;
uniform float emissionRate;
uniform float surfaceMode;
uniform float attachFraction;
uniform float surfaceFollow;
uniform float detachSpeed;
uniform float spread;
uniform float velocityInherit;
uniform float airDrag;
uniform float windInfluence;
uniform float curlSize;
uniform float curlForce;
uniform float guideStrength;
uniform float attraction;
uniform sampler2D surfaceReleaseCurve;
uniform float surfaceFlowEnabled;
uniform float surfacePhaseFraction;
uniform float surfacePhaseFollow;
uniform float surfaceTangentWind;
uniform float surfaceLift;
uniform float surfaceCurlForce;

varying vec2 vUv;

float spiritHash(float n) {
    return fract(sin(n) * 43758.5453123);
}

vec3 spiritRandomDirection(float seed) {
    vec3 value = vec3(
        spiritHash(seed * 13.17 + 0.1),
        spiritHash(seed * 31.73 + 1.7),
        spiritHash(seed * 73.31 + 4.2)
    ) * 2.0 - 1.0;
    return normalize(value + vec3(0.0001));
}

vec2 spiritSurfaceUv(float seed) {
    float count = max(1.0, surfaceCount);
    float index = floor(fract(seed * 91.731 + 0.173) * count);
    return (vec2(mod(index, surfaceSize.x), floor(index / surfaceSize.x)) + 0.5) / surfaceSize;
}

vec3 spiritBezier(float t) {
    float inv = 1.0 - t;
    return inv * inv * inv * trailP0
        + 3.0 * inv * inv * t * trailP1
        + 3.0 * inv * t * t * trailP2
        + t * t * t * trailP3;
}

vec3 spiritRemoveForwardComponent(vec3 value, vec3 motionDirection) {
    return value - motionDirection * max(0.0, dot(value, motionDirection));
}

void main() {
    vec4 positionInfo = texture2D(texturePosition, vUv);
    vec4 previousVelocity = texture2D(textureVelocity, vUv);
    vec4 defaults = texture2D(textureDefaultPosition, vUv);
    float seed = defaults.w;
    float useSurface = step(0.5, surfaceMode) * step(0.5, surfaceCount);
    vec2 sourceUv = spiritSurfaceUv(seed);
    vec3 surfacePosition = texture2D(textureSurfacePosition, sourceUv).xyz;
    vec3 surfaceNormal = normalize(texture2D(textureSurfaceNormal, sourceUv).xyz + vec3(0.0001));
    vec3 randomDirection = spiritRandomDirection(seed);
    vec3 velocity = previousVelocity.xyz;
    float motionSpeed = length(heroVelocity);
    vec3 motionDirection = motionSpeed > 0.0001
        ? heroVelocity / motionSpeed
        : vec3(0.0);
    vec3 releaseFlow = airVelocity * windInfluence - heroVelocity * velocityInherit;

    // При отделении частица сразу уходит против фактического XYZ-вектора птицы.
    // Ветер и шум могут дать боковой дрейф, но не стартовый выброс вперёд.
    if (motionSpeed > 0.0001) {
        float minBackwardSpeed = motionSpeed * max(0.04, velocityInherit);
        float releaseForwardSpeed = dot(releaseFlow, motionDirection);
        releaseFlow -= motionDirection * max(0.0, releaseForwardSpeed + minBackwardSpeed);
    }

    if (positionInfo.w <= 0.0) {
        float respawnsNow = step(0.0, positionInfo.w + delta * emissionRate) * step(0.5, emit);
        if (respawnsNow > 0.5) {
            vec3 normal = normalize(mix(randomDirection, surfaceNormal, useSurface));
            vec3 detachDirection = normal;
            vec3 spreadDirection = randomDirection;
            if (motionSpeed > 0.0001) {
                detachDirection = spiritRemoveForwardComponent(detachDirection, motionDirection);
                spreadDirection = spiritRemoveForwardComponent(spreadDirection, motionDirection);
            }
            velocity = releaseFlow
                + detachDirection * detachSpeed
                + spreadDirection * spread;
            if (surfaceFlowEnabled > 0.5 && useSurface > 0.5) {
                vec3 tangentFlow = releaseFlow - surfaceNormal * dot(releaseFlow, surfaceNormal);
                velocity = tangentFlow * surfaceTangentWind + surfaceNormal * surfaceLift;
            }
        } else {
            velocity = vec3(0.0);
        }
    } else {
        float age = clamp(1.0 - positionInfo.w, 0.0, 1.0);
        float legacyAttached = (1.0 - smoothstep(0.0, max(0.0001, attachFraction), age)) * useSurface;
        float flowEnabled = step(0.5, surfaceFlowEnabled);
        float surfaceAttached = 0.0;
        if (flowEnabled > 0.5) {
            float surfaceAge = clamp(age / max(0.0001, surfacePhaseFraction), 0.0, 1.0);
            surfaceAttached = (1.0 - texture2D(surfaceReleaseCurve, vec2(surfaceAge, 0.5)).r) * useSurface;
        }
        float attached = mix(legacyAttached, surfaceAttached, flowEnabled);
        float released = 1.0 - attached;

        if (flowEnabled > 0.5 && useSurface > 0.5) {
            vec3 tangentFlow = releaseFlow - surfaceNormal * dot(releaseFlow, surfaceNormal);
            vec3 surfaceVelocity = tangentFlow * surfaceTangentWind + surfaceNormal * surfaceLift;
            velocity = mix(velocity, surfaceVelocity, clamp(surfacePhaseFollow * attached, 0.0, 1.0));
            vec3 surfaceCurl = spiritCurl(surfacePosition * curlSize, time, 0.2);
            surfaceCurl -= surfaceNormal * dot(surfaceCurl, surfaceNormal);
            velocity += surfaceCurl * surfaceCurlForce * attached * delta;
        } else {
            velocity = mix(velocity, releaseFlow, clamp(surfaceFollow * attached * 0.35, 0.0, 1.0));
        }
        float drag = 1.0 - exp(-max(0.0, airDrag) * delta);
        velocity = mix(velocity, releaseFlow, clamp(drag * released, 0.0, 1.0));

        vec3 curl = spiritCurl(positionInfo.xyz * curlSize, time, 0.11 + age * 0.13);
        velocity += curl * curlForce * released * delta;

        vec3 guide = spiritBezier(smoothstep(max(0.0001, attachFraction), 1.0, age));
        velocity += (guide - positionInfo.xyz) * guideStrength * released * delta;

        if (useSurface < 0.5) {
            velocity += (emitterPosition - positionInfo.xyz) * attraction * delta;
        }
    }

    gl_FragColor = vec4(velocity, seed);
}
