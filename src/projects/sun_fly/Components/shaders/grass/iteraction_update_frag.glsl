
varying vec2 vUv;

uniform sampler2D uPrevTexture;
uniform vec2 uSegmentStart;
uniform vec2 uSegmentEnd;
uniform vec2 uWindowDelta;
uniform float uHasSegment;
uniform float uWindowSize;
uniform float uDelta;
uniform float uOpenTime;
uniform float uCloseTime;
uniform float uRadius;
uniform float uSoftness;
uniform float uScatter;
uniform float uCenterBack;
uniform float uReactHeight;
uniform float uHeightAboveSurface;
uniform float uTime;

float hash12(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec2 encodeDir(vec2 dir) {
    return dir * 0.5 + 0.5;
}

vec2 decodeDir(vec2 encoded) {
    return encoded * 2.0 - 1.0;
}

vec4 samplePrevState(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        return vec4(0.5, 0.5, 0.0, 0.0);
    }
    return texture2D(uPrevTexture, uv);
}

float riseValue(float current, float target, float timeSec, float deltaTime) {
    current = clamp(current, 0.0, 1.0);
    target = clamp(target, 0.0, 1.0);
    if (target <= current + 0.00001) {
        return current;
    }
    if (timeSec <= 0.00001) {
        return target;
    }
    float stepT = min(deltaTime / timeSec, 1.0);
    return min(target, mix(current, target, easeOutCubic01(stepT)));
}

float approachValue(float current, float target, float timeSec, float deltaTime) {
    current = clamp(current, 0.0, 1.0);
    target = clamp(target, 0.0, 1.0);
    if (abs(target - current) <= 0.00001) {
        return target;
    }
    if (timeSec <= 0.00001) {
        return target;
    }
    float stepT = min(deltaTime / timeSec, 1.0);
    return mix(current, target, easeOutCubic01(stepT));
}

float fadeFromAge(float age, float closeTime) {
    age = max(0.0, age);
    if (closeTime <= 0.00001) {
        return age <= 0.00001 ? 1.0 : 0.0;
    }
    return 1.0 - easeInOutSine01(age / closeTime);
}

float strengthFromPeakAge(float peak, float age, float closeTime) {
    peak = max(0.0, peak);
    if (peak <= 0.00001) {
        return 0.0;
    }
    return peak * fadeFromAge(age, closeTime);
}

float revisitBlendFromAge(float age, float openTime, float closeTime) {
    age = max(0.0, age);
    float start = max(0.03, openTime * 0.35);
    float end = max(start + 0.05, min(max(start + 0.05, closeTime * 0.16), 0.45));
    return smoothstep(start, end, age);
}

float heightReactFactor(float heightAboveSurface, float reactHeight) {
    float height = max(0.0, heightAboveSurface);
    if (reactHeight <= 0.00001) {
        return height <= 0.00001 ? 1.0 : 0.0;
    }
    // reactHeight is the full-strength contact height.
    // We keep trail writing stable up to that altitude and only then
    // start fading it out, otherwise jumps and small vertical motion
    // kill the trail too aggressively.
    float fadeSpan = max(0.12, reactHeight * 0.65);
    return 1.0 - smoothstep(reactHeight, reactHeight + fadeSpan, height);
}

vec3 sampleStroke(vec2 pos, vec2 from, vec2 to) {
    vec2 segment = to - from;
    float segmentLen = length(segment);
    vec2 forward = segment;
    if (segmentLen <= 0.000001) {
        forward = vec2(0.0, 1.0);
        segmentLen = 0.0001;
    } else {
        forward /= segmentLen;
    }

    vec2 right = vec2(forward.y, -forward.x);
    float localAlong = clamp(dot(pos - from, forward), 0.0, segmentLen);
    vec2 closest = from + forward * localAlong;
    vec2 local = pos - closest;
    float localY = dot(local, right);
    float radial = length(local);

    // Шум края должен быть стабильным, иначе карта и трава будут дрожать каждый кадр.
    float jitter = (hash12(pos * 0.21 + vec2(17.31, -9.17)) - 0.5) * 2.0;
    float radius = max(0.001, uRadius + jitter * uRadius * uScatter);
    float edgeSoftness = max(0.001, uSoftness);
    float mask = 1.0 - smoothstep(radius, radius + edgeSoftness, radial);
    float centerBackWidth = max(0.001, radius * clamp(uCenterBack, 0.0, 0.95));
    float lateralBlend = smoothstep(
        centerBackWidth,
        centerBackWidth + max(0.001, radius * 0.18),
        abs(localY)
    );
    vec2 side = -forward;
    if (lateralBlend > 0.0001) {
        vec2 lateralDir = localY >= 0.0 ? right : -right;
        vec2 mixedDir = mix(-forward, lateralDir, lateralBlend);
        float mixedLen = length(mixedDir);
        side = mixedLen > 0.0001 ? mixedDir / mixedLen : -forward;
    }

    return vec3(side, max(0.0, mask));
}

void main() {
    // Карта trail живёт как скользящее окно памяти, а не как тор.
    // Когда центр окна сдвинулся, подтягиваем старый кадр из прошлого UV,
    // а всё, что вышло за границы, автоматически обнуляется.
    float safeWindowSize = max(0.0001, uWindowSize);
    vec2 prevUv = vUv + uWindowDelta / safeWindowSize;
    vec4 prev = samplePrevState(prevUv);
    vec2 prevDir = decodeDir(prev.xy);
    float prevPeak = max(0.0, prev.z);
    float prevAge = max(0.0, prev.w);
    float deltaTime = max(0.0, uDelta);

    if (length(prevDir) > 0.01) {
        prevDir = normalize(prevDir);
    } else {
        prevDir = vec2(0.0);
    }

    vec2 pos = (vUv - 0.5) * uWindowSize;
    float carriedPrevAge = prevPeak > 0.00001 ? prevAge + deltaTime : 0.0;
    float carriedPrevStrength = strengthFromPeakAge(prevPeak, carriedPrevAge, uCloseTime);
    vec2 carriedPrevDir = carriedPrevStrength > 0.00001 ? prevDir : vec2(0.0);

    vec3 bestStroke = vec3(0.0, 1.0, 0.0);

    if (uHasSegment > 0.5) {
        bestStroke = sampleStroke(pos, uSegmentStart, uSegmentEnd);
    }

    float stamp = bestStroke.z;
    stamp *= heightReactFactor(uHeightAboveSurface, uReactHeight);
    vec2 stampDir = bestStroke.xy;
    float stampDirLen = length(stampDir);
    if (stampDirLen > 0.01) {
        stampDir /= stampDirLen;
    } else {
        stampDir = vec2(0.0, 0.0);
    }

    vec2 nextDir = carriedPrevDir;
    float nextPeak = carriedPrevStrength > 0.00001 ? prevPeak : 0.0;
    float nextAge = carriedPrevStrength > 0.00001 ? carriedPrevAge : 0.0;

    if (stamp > 0.001) {
        // Continuous contact should hold the pressure mask itself.
        // Only a real revisit after some time is allowed to deepen the imprint.
        float holdTarget = clamp(stamp, 0.0, 1.0);
        float revisitBlend = revisitBlendFromAge(carriedPrevAge, uOpenTime, uCloseTime);
        float additiveTarget = clamp(carriedPrevStrength + stamp, 0.0, 1.0);
        float targetPeak = mix(holdTarget, additiveTarget, revisitBlend);
        float openedPeak = approachValue(carriedPrevStrength, targetPeak, uOpenTime, deltaTime);

        nextPeak = clamp(openedPeak, 0.0, 1.0);
        nextAge = 0.0;

        if (carriedPrevStrength <= 0.00001 || length(carriedPrevDir) <= 0.01) {
            nextDir = stampDir;
        } else if (length(stampDir) > 0.01) {
            float turnAmount = 0.5 - 0.5 * clamp(dot(carriedPrevDir, stampDir), -1.0, 1.0);
            float turnBlend = revisitBlend * smoothstep(0.02, 0.98, turnAmount);
            vec2 approxDir = mix(carriedPrevDir, stampDir, turnBlend);
            float approxDirLen = length(approxDir);
            if (approxDirLen > 0.0001) {
                nextDir = approxDir / approxDirLen;
            }
        }
    }

    float nextStrength = strengthFromPeakAge(nextPeak, nextAge, uCloseTime);
    if (nextStrength <= 0.00001) {
        nextDir = vec2(0.0);
        nextPeak = 0.0;
        nextAge = 0.0;
    } else if (length(nextDir) <= 0.01) {
        if (length(stampDir) > 0.01) {
            nextDir = stampDir;
        } else if (length(prevDir) > 0.01) {
            nextDir = prevDir;
        }
    }

    gl_FragColor = vec4(encodeDir(nextDir), clamp(nextPeak, 0.0, 1.0), max(0.0, nextAge));
}
