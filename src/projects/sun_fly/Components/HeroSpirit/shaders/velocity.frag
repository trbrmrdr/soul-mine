// Velocity/seed half of the surface Spirit simulation.
uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfaceNormal;
uniform sampler2D textureSurfaceTangent;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform vec3 emitterPosition;
uniform vec3 heroVelocity;
uniform vec3 airVelocity;
uniform vec3 releasedAirVelocity;
uniform float motionWorldLocked;
uniform float movementMix;
uniform float releaseInherit;
uniform vec3 trailP0;
uniform vec3 trailP1;
uniform vec3 trailP2;
uniform vec3 trailP3;
uniform float time;
uniform float delta;
uniform float birthDelta;
uniform float spawnDelta;
uniform float wallTime;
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
uniform float surfaceDuration;
uniform float surfacePhaseFollow;
uniform float surfaceTangentWind;
uniform float surfaceLift;
uniform float surfaceCurlForce;
uniform float surfaceCoatFraction;
uniform float surfaceJitter;
uniform float surfaceSlide;
uniform float surfaceLaneRetention;
uniform float surfaceGuideDelay;
uniform float surfaceGuideTravelTime;
uniform vec3 worldCurlOffset;

varying vec2 vUv;

float spiritHash(float n) {
    return fract(sin(n) * 43758.5453123);
}

float spiritEmissionRank(float seed) {
    return fract(sin(seed * 127.1 + 311.7) * 43758.5453123);
}

float spiritEmissionGate(float seed) {
    float amount = clamp(emit, 0.0, 1.0);
    return step(0.000001, amount) * step(spiritEmissionRank(seed), amount);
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

vec3 spiritSurfaceTangent(vec3 normal, vec3 storedTangent, float seed) {
    vec3 tangent = storedTangent - normal * dot(storedTangent, normal);
    if (dot(tangent, tangent) < 0.000001) {
        vec3 fallbackAxis = abs(normal.y) < 0.92
            ? vec3(0.0, 1.0, 0.0)
            : vec3(1.0, 0.0, 0.0);
        tangent = cross(fallbackAxis, normal);
    }
    tangent = normalize(tangent);
    if (spiritHash(seed * 29.71 + 2.17) < 0.5) tangent *= -1.0;
    return tangent;
}

float spiritSurfaceReleaseAtAge(float surfaceAge, float cycleSeed) {
    float peelAge = spiritSurfacePeelAge(
        surfaceAge,
        surfaceCoatFraction,
        surfaceJitter,
        cycleSeed
    );
    return clamp(texture2D(surfaceReleaseCurve, vec2(peelAge, 0.5)).r, 0.0, 1.0);
}

void main() {
    vec4 positionInfo = texture2D(texturePosition, vUv);
    vec4 previousVelocity = texture2D(textureVelocity, vUv);
    vec4 defaults = texture2D(textureDefaultPosition, vUv);
    float baseSeed = defaults.w;
    float flowEnabled = step(0.5, surfaceFlowEnabled);
    float useSurface = step(0.5, surfaceMode) * step(0.5, surfaceCount);
    float birthWallTime = previousVelocity.w;
    float respawnsNow = positionInfo.w <= 0.0
        ? step(0.0, positionInfo.w + birthDelta * emissionRate) * spiritEmissionGate(baseSeed)
        : 0.0;
    if (flowEnabled > 0.5 && respawnsNow > 0.5) birthWallTime = wallTime;
    float cycleSeed = mix(
        baseSeed,
        spiritSurfaceCycleSeed(birthWallTime, baseSeed),
        flowEnabled
    );
    vec2 sourceUv = spiritSurfaceUv(cycleSeed);
    vec3 surfaceNormal = normalize(texture2D(textureSurfaceNormal, sourceUv).xyz + vec3(0.0001));
    vec3 surfaceTangent = spiritSurfaceTangent(
        surfaceNormal,
        texture2D(textureSurfaceTangent, sourceUv).xyz,
        cycleSeed
    );
    vec3 randomDirection = spiritRandomDirection(cycleSeed);
    vec3 velocity = previousVelocity.xyz;
    float motionSpeed = length(heroVelocity);
    vec3 motionDirection = motionSpeed > 0.0001
        ? heroVelocity / motionSpeed
        : vec3(0.0);
    float movementWeight = clamp(movementMix, 0.0, 1.0);
    vec3 legacyReleaseFlow = airVelocity * windInfluence
        - heroVelocity * velocityInherit * movementWeight;
    vec3 releaseFlow = mix(legacyReleaseFlow, airVelocity, flowEnabled);
    float worldMotion = step(0.5, motionWorldLocked) * flowEnabled * useSurface;

    // При отделении частица сразу уходит против фактического XYZ-вектора птицы.
    // Ветер и шум могут дать боковой дрейф, но не стартовый выброс вперёд.
    if (flowEnabled < 0.5 && motionSpeed > 0.0001) {
        float minBackwardSpeed = motionSpeed * movementWeight * max(0.04, velocityInherit);
        float releaseForwardSpeed = dot(releaseFlow, motionDirection);
        releaseFlow -= motionDirection * max(0.0, releaseForwardSpeed + minBackwardSpeed);
    }

    if (positionInfo.w <= 0.0) {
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
            if (flowEnabled > 0.5 && useSurface > 0.5) {
                vec3 projectedFlow = releaseFlow - surfaceNormal * dot(releaseFlow, surfaceNormal);
                if (dot(projectedFlow, projectedFlow) > 0.000001
                    && dot(surfaceTangent, projectedFlow) < 0.0) {
                    surfaceTangent *= -1.0;
                }
                float tangentSpeed = max(length(projectedFlow), max(0.0, surfaceSlide));
                vec3 tangentFlow = surfaceTangent * tangentSpeed;
                velocity = tangentFlow * surfaceTangentWind
                    + surfaceTangent * surfaceSlide
                    + surfaceNormal * surfaceLift;
            }
        } else {
            velocity = vec3(0.0);
        }
    } else {
        float age = clamp(1.0 - positionInfo.w, 0.0, 1.0);
        float legacyAttached = (1.0 - smoothstep(0.0, max(0.0001, attachFraction), age)) * useSurface;
        float surfaceAttached = 0.0;
        float surfaceAge = 0.0;
        float surfaceElapsed = 0.0;
        float surfaceRelease = 0.0;
        float previousSurfaceRelease = 0.0;
        if (flowEnabled > 0.5) {
            surfaceElapsed = spiritSurfaceElapsed(birthWallTime, wallTime);
            surfaceAge = spiritSurfaceAge(birthWallTime, wallTime, surfaceDuration);
            surfaceRelease = spiritSurfaceReleaseAtAge(surfaceAge, cycleSeed);
            float previousElapsed = max(0.0, surfaceElapsed - max(0.0, spawnDelta));
            float previousAge = clamp(previousElapsed / max(0.0001, surfaceDuration), 0.0, 1.0);
            previousSurfaceRelease = spiritSurfaceReleaseAtAge(previousAge, cycleSeed);
            float surfaceRemaining = 1.0 - surfaceRelease;
            surfaceAttached = surfaceRemaining * surfaceRemaining * useSurface;
        }
        float attached = mix(legacyAttached, surfaceAttached, flowEnabled);
        float released = 1.0 - attached;

        if (flowEnabled > 0.5 && useSurface > 0.5) {
            vec3 projectedFlow = releaseFlow - surfaceNormal * dot(releaseFlow, surfaceNormal);
            if (dot(projectedFlow, projectedFlow) > 0.000001
                && dot(surfaceTangent, projectedFlow) < 0.0) {
                surfaceTangent *= -1.0;
            }
            float tangentSpeed = max(length(projectedFlow), max(0.0, surfaceSlide));
            vec3 tangentFlow = surfaceTangent * tangentSpeed;
            vec3 surfaceVelocity = tangentFlow * surfaceTangentWind
                + surfaceTangent * surfaceSlide
                + surfaceNormal * surfaceLift;
            float followAlpha = 1.0 - exp(
                -30.0 * max(0.0, surfacePhaseFollow) * max(0.0, spawnDelta)
            );
            float tangentOwnership = surfaceAttached * surfaceAttached;
            velocity = mix(
                velocity,
                surfaceVelocity,
                clamp(followAlpha * tangentOwnership, 0.0, 1.0)
            );
            vec3 surfaceCurl = spiritCurl(
                positionInfo.xyz * curlSize + randomDirection * 0.35,
                time,
                0.2
            );
            surfaceCurl -= surfaceNormal * dot(surfaceCurl, surfaceNormal);
            velocity += surfaceCurl * surfaceCurlForce * attached * delta;

            // While coating and peeling, never seed an inward velocity that
            // would make the particle visibly cut through a wing card.
            float inwardSpeed = dot(velocity, surfaceNormal);
            velocity += surfaceNormal * max(0.0, -inwardSpeed) * attached;
        } else {
            velocity = mix(velocity, releaseFlow, clamp(surfaceFollow * attached * 0.35, 0.0, 1.0));
        }
        float drag = 1.0 - exp(-max(0.0, airDrag) * delta);
        float releaseStep = max(0.0, surfaceRelease - previousSurfaceRelease);
        velocity += heroVelocity
            * clamp(releaseInherit, 0.0, 1.0)
            * releaseStep
            * worldMotion;
        vec3 freeDragTarget = mix(releaseFlow, releasedAirVelocity, worldMotion);
        velocity = mix(velocity, freeDragTarget, clamp(drag * released, 0.0, 1.0));

        vec3 curlPosition = mix(
            positionInfo.xyz,
            positionInfo.xyz - worldCurlOffset,
            worldMotion
        );
        vec3 curl = spiritCurl(
            curlPosition * curlSize + randomDirection * 0.35 * worldMotion,
            time,
            0.11 + age * 0.13
        );
        velocity += curl * curlForce * released * delta;

        if (flowEnabled > 0.5 && useSurface > 0.5) {
            float releasedElapsed = max(0.0, surfaceElapsed - max(0.0, surfaceDuration));
            float guideStart = max(0.0, surfaceGuideDelay);
            float guideAge = smoothstep(
                guideStart,
                guideStart + max(0.1, surfaceGuideTravelTime),
                releasedElapsed
            );
            float fullyReleased = step(0.999, surfaceRelease);
            vec3 trailDirection = trailP1 - trailP0;
            if (dot(trailDirection, trailDirection) < 0.000001) {
                trailDirection = trailP3 - trailP0;
            }
            trailDirection = normalize(trailDirection + vec3(0.0001));
            vec3 guideCenter = spiritBezier(guideAge);
            vec3 guideOffset = positionInfo.xyz - guideCenter;
            vec3 currentLane = guideOffset
                - trailDirection * dot(guideOffset, trailDirection);
            // Retention = 1 оставляет текущую поперечную полосу частицы и
            // направляет её только вдоль Trail. Полоса больше не читается из
            // анимированного skinned-anchor после Peel, поэтому released Trail
            // не повторяет последующие взмахи крыла и не схлопывается в центр.
            vec3 guide = guideCenter
                + currentLane * clamp(surfaceLaneRetention, 0.0, 1.0);
            velocity += (guide - positionInfo.xyz)
                * guideStrength
                * released
                * fullyReleased
                * guideAge
                * delta;
        } else {
            vec3 guide = spiritBezier(smoothstep(max(0.0001, attachFraction), 1.0, age));
            velocity += (guide - positionInfo.xyz) * guideStrength * released * delta;
        }

        if (useSurface < 0.5) {
            velocity += (emitterPosition - positionInfo.xyz) * attraction * delta;
        }
    }

    gl_FragColor = vec4(velocity, mix(baseSeed, birthWallTime, flowEnabled));
}
