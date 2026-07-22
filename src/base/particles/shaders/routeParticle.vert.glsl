precision highp float;

attribute vec4 aParticleData; // seedA, seedB, route slot, lane

uniform sampler2D uRouteSourcePhase;
uniform sampler2D uRouteTargetProgress;
uniform sampler2D uRouteMeta;
uniform float uRouteCapacity;
uniform float uTime;
uniform float uPointSizePx;
uniform float uOpacity;
uniform vec3 uRouteColor;
uniform vec3 uCollectorColor;
uniform vec3 uHaloColor;
uniform vec3 uBurstColor;
uniform float uWakeRadius;
uniform float uRouteArc;
uniform float uRouteJitter;
uniform float uCollectorSpiral;
uniform float uHaloRadius;
uniform float uHaloSpeed;
uniform float uBurstDistance;
uniform float uBurstSpread;
uniform vec3 uCollectorPosition;
uniform float uCollectorCharge;
uniform vec3 uBurstOrigin;
uniform vec3 uBurstDirection;
uniform float uBurstProgress;
uniform float uBurstStrength;
uniform float uBurstSeed;

varying vec3 vParticleColor;
varying float vParticleAlpha;
varying float vParticleCore;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;
const float LANE_ROUTE = 0.0;
const float LANE_COLLECTOR = 1.0;
const float LANE_HALO = 2.0;
const float PHASE_WAKE = 1.0;
const float PHASE_TO_TARGET = 2.0;
const float PHASE_AT_TARGET = 3.0;
const float PHASE_TO_COLLECTOR = 4.0;
const float PHASE_COLLECTED = 5.0;

float saturateValue(float value) {
    return clamp(value, 0.0, 1.0);
}

float smoothValue(float value) {
    value = saturateValue(value);
    return value * value * (3.0 - 2.0 * value);
}

vec3 safeDirection(vec3 value, vec3 fallbackValue) {
    float lengthSq = dot(value, value);
    return lengthSq > 0.0000001 ? value * inversesqrt(lengthSq) : fallbackValue;
}

vec3 perpendicularTo(vec3 direction) {
    vec3 reference = abs(direction.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    return safeDirection(cross(direction, reference), vec3(1.0, 0.0, 0.0));
}

vec3 routeNoise(float seedA, float seedB, float timeValue) {
    return vec3(
        sin(timeValue * 1.31 + seedA * TAU),
        cos(timeValue * 1.67 + seedB * TAU),
        sin(timeValue * 1.13 + (seedA + seedB) * PI)
    );
}

void main() {
    float seedA = aParticleData.x;
    float seedB = aParticleData.y;
    float routeSlot = aParticleData.z;
    float lane = aParticleData.w;
    vec2 routeUv = vec2((routeSlot + 0.5) / max(1.0, uRouteCapacity), 0.5);
    vec4 sourcePhase = texture2D(uRouteSourcePhase, routeUv);
    vec4 targetProgress = texture2D(uRouteTargetProgress, routeUv);
    vec4 routeMeta = texture2D(uRouteMeta, routeUv);
    vec3 sourcePosition = sourcePhase.xyz;
    vec3 targetPosition = targetProgress.xyz;
    float phase = sourcePhase.w;
    float progress = saturateValue(targetProgress.w);
    float routeActive = step(0.5, routeMeta.z);
    float intensity = max(0.0, routeMeta.y);
    float routeSeed = fract(routeMeta.x + seedA * 0.754877666);

    vec3 particlePosition = sourcePosition;
    vec3 particleColor = uRouteColor;
    float particleAlpha = 0.0;
    float particleScale = mix(0.72, 1.25, seedB);
    float particleCore = 0.65;

    if (lane < LANE_COLLECTOR - 0.5) {
        if (abs(phase - PHASE_WAKE) < 0.25) {
            vec3 wakeNoise = routeNoise(seedA, seedB, uTime + routeSeed * 3.0);
            particlePosition = sourcePosition + wakeNoise * uWakeRadius * mix(0.35, 1.0, seedB);
            particleAlpha = routeActive * intensity * smoothValue(progress);
        } else if (abs(phase - PHASE_TO_TARGET) < 0.25) {
            float staggered = saturateValue(progress * 1.3 - seedB * 0.3);
            float pathT = smoothValue(staggered);
            vec3 delta = targetPosition - sourcePosition;
            vec3 direction = safeDirection(delta, vec3(0.0, 1.0, 0.0));
            vec3 side = perpendicularTo(direction);
            vec3 arc = vec3(0.0, sin(pathT * PI) * uRouteArc, 0.0);
            arc += side * sin(pathT * PI) * (seedA * 2.0 - 1.0) * uRouteArc * 0.45;
            vec3 jitter = routeNoise(seedA, seedB, uTime * 1.4 + routeSeed * 5.0)
                * uRouteJitter * sin(pathT * PI);
            particlePosition = mix(sourcePosition, targetPosition, pathT) + arc + jitter;
            particleAlpha = routeActive * intensity
                * smoothstep(0.0, 0.08, progress)
                * (1.0 - smoothstep(0.96, 1.0, pathT) * 0.35);
        } else if (abs(phase - PHASE_AT_TARGET) < 0.25) {
            float staggered = saturateValue(progress * 1.3 - seedB * 0.3);
            float segmentT = smoothValue(staggered);
            float meetAt = routeMeta.w;
            vec3 segmentStart = sourcePosition;
            vec3 segmentEnd = targetPosition;
            if (meetAt >= 0.0) {
                vec3 meetingPosition = mix(sourcePosition, targetPosition, saturateValue(meetAt));
                segmentStart = seedA < 0.5 ? sourcePosition : targetPosition;
                segmentEnd = meetingPosition;
            }
            vec3 targetNoise = routeNoise(seedA, seedB, uTime * 1.8 + routeSeed * 7.0)
                * uRouteJitter * 0.22 * sin(segmentT * PI);
            particlePosition = mix(segmentStart, segmentEnd, segmentT) + targetNoise;
            particleAlpha = routeActive * intensity
                * smoothstep(0.0, 0.06, progress)
                * (1.0 - smoothstep(0.96, 1.0, segmentT) * 0.3);
            particleCore = 0.9;
        }
    } else if (lane < LANE_HALO - 0.5) {
        particleColor = uCollectorColor;
        if (abs(phase - PHASE_TO_COLLECTOR) < 0.25) {
            float staggered = saturateValue(progress * 1.35 - seedA * 0.35);
            float pathT = smoothValue(staggered);
            vec3 delta = uCollectorPosition - targetPosition;
            vec3 direction = safeDirection(delta, vec3(0.0, 1.0, 0.0));
            vec3 side = perpendicularTo(direction);
            vec3 up = safeDirection(cross(side, direction), vec3(0.0, 1.0, 0.0));
            float angle = pathT * TAU * mix(0.75, 2.5, seedB) + seedA * TAU;
            vec3 spiral = (side * cos(angle) + up * sin(angle))
                * uCollectorSpiral * sin(pathT * PI) * mix(0.25, 1.0, seedB);
            particlePosition = mix(targetPosition, uCollectorPosition, pathT) + spiral;
            particleAlpha = routeActive * intensity * smoothstep(0.0, 0.08, progress)
                * (1.0 - smoothstep(0.94, 1.0, pathT) * 0.5);
            particleCore = 0.9;
        } else if (abs(phase - PHASE_COLLECTED) < 0.25) {
            float angle = uTime * uHaloSpeed + seedA * TAU;
            float radius = uHaloRadius * mix(0.15, 0.55, seedB);
            particlePosition = uCollectorPosition + vec3(cos(angle), sin(angle * 1.37) * 0.45, sin(angle)) * radius;
            particleAlpha = routeActive * intensity * (1.0 - smoothValue(progress));
            particleCore = 1.0;
        }
    } else if (lane < LANE_HALO + 0.5) {
        particleColor = uHaloColor;
        float angle = uTime * uHaloSpeed * mix(0.65, 1.35, seedB) + seedA * TAU;
        float radius = uHaloRadius * mix(0.45, 1.25, seedB) * mix(0.6, 1.0, uCollectorCharge);
        particlePosition = uCollectorPosition + vec3(
            cos(angle) * radius,
            sin(angle * 1.71 + seedB * TAU) * radius * 0.45,
            sin(angle) * radius
        );
        particleAlpha = smoothValue(uCollectorCharge) * mix(0.3, 0.9, seedA);
        particleScale *= mix(0.7, 1.15, uCollectorCharge);
        particleCore = 1.0;
    } else {
        particleColor = uBurstColor;
        float burstT = saturateValue(uBurstProgress * 1.4 - seedA * 0.4);
        vec3 direction = safeDirection(uBurstDirection, vec3(0.0, 0.0, 1.0));
        vec3 side = perpendicularTo(direction);
        vec3 up = safeDirection(cross(side, direction), vec3(0.0, 1.0, 0.0));
        float angle = seedB * TAU + uBurstSeed;
        float radialScale = uBurstSpread * mix(0.2, 1.0, seedA) * (0.25 + burstT);
        vec3 radial = (side * cos(angle) + up * sin(angle)) * radialScale;
        particlePosition = uBurstOrigin
            + direction * uBurstDistance * smoothValue(burstT) * mix(0.65, 1.2, seedB)
            + radial;
        float burstActivation = smoothstep(0.0, 0.08, burstT);
        particleAlpha = min(1.4, uBurstStrength) * 0.55
            * burstActivation
            * (1.0 - smoothValue(uBurstProgress))
            * mix(0.25, 0.9, seedB);
        particleScale *= 0.9 + min(1.5, uBurstStrength) * 0.2;
        particleCore = 0.95;
    }

    vec4 modelPosition = modelMatrix * vec4(particlePosition, 1.0);
    vec4 viewPosition = viewMatrix * modelPosition;
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(uPointSizePx * particleScale, 1.0, 256.0);
    vParticleColor = particleColor;
    vParticleAlpha = max(0.0, particleAlpha) * uOpacity;
    vParticleCore = particleCore;
}
