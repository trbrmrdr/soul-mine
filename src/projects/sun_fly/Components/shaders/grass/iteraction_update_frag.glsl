
varying vec2 vUv;

uniform sampler2D uPrevTexture;
uniform vec2 uSegmentStart;
uniform vec2 uSegmentEnd;
uniform vec2 uFlowDelta;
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

float refreshFromStamp(float stamp) {
    stamp = clamp(stamp, 0.0, 1.0);
    return smoothstep(0.04, 0.82, stamp);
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
    vec2 forward = to - from;
    float forwardLen = length(forward);
    if (forwardLen <= 0.000001) {
        forward = vec2(0.0, 1.0);
        forwardLen = 0.0001;
    } else {
        forward /= forwardLen;
    }

    vec2 right = vec2(forward.y, -forward.x);
    vec2 local = pos - from;
    float localX = dot(local, forward);
    float localY = dot(local, right);

    // Шум края должен быть стабильным, иначе карта и трава будут дрожать каждый кадр.
    float jitter = (hash12(pos * 0.21 + vec2(17.31, -9.17)) - 0.5) * 2.0;
    float maxHalfWidth = max(0.001, uRadius + jitter * uRadius * uScatter);
    float noseHalfWidth = max(maxHalfWidth * 0.12, uSoftness * 0.35);
    float x01 = clamp(localX / max(forwardLen, 0.0001), 0.0, 1.0);
    float halfWidth = mix(maxHalfWidth, noseHalfWidth, easeInOutSoft01(x01));
    float sideMask = 1.0 - smoothstep(halfWidth, halfWidth + max(0.001, uSoftness), abs(localY));
    float frontMask = smoothstep(0.0, max(0.001, uSoftness * 0.9), localX);
    float tipMask = 1.0 - smoothstep(forwardLen, forwardLen + max(0.001, uSoftness), localX);
    float mask = sideMask * frontMask * tipMask;
    float centerBackWidth = max(0.001, maxHalfWidth * clamp(uCenterBack, 0.0, 0.95));
    float lateralBlend = smoothstep(
        centerBackWidth,
        centerBackWidth + max(0.001, maxHalfWidth * 0.18),
        abs(localY)
    );
    vec2 side = -forward;
    if (lateralBlend > 0.0001) {
        vec2 lateralDir = localY >= 0.0 ? right : -right;
        vec2 mixedDir = mix(-forward, lateralDir, lateralBlend);
        float mixedLen = length(mixedDir);
        side = mixedLen > 0.0001 ? mixedDir / mixedLen : -forward;
    }

    // Клин односторонний: широкая база у текущей точки контакта, остриё впереди.
    // Позади героя active-mask вообще не пишет в trail-карту.
    if (localX <= 0.0) {
        mask = 0.0;
    }

    return vec3(side, max(0.0, mask));
}

void main() {
    // Trail-карта живёт в собственном interaction-окне и не циклическая.
    // Сначала переносим предыдущий кадр на дельту прокрутки мира,
    // а затем добавляем новый штамп героя.
    vec2 flowUv = abs(uWindowSize) > 0.0001
        ? uFlowDelta / uWindowSize
        : vec2(0.0);
    vec4 prev = samplePrevState(vUv - flowUv);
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
        float targetPeak = max(prevPeak, stamp);
        float openedPeak = riseValue(prevPeak, targetPeak, uOpenTime, deltaTime);
        float refreshWeight = refreshFromStamp(stamp);
        float refreshedAge = mix(carriedPrevAge, 0.0, refreshWeight);

        nextPeak = max(openedPeak, stamp);
        nextAge = refreshedAge;

        vec2 mixedDir = stampDir * stamp + carriedPrevDir * carriedPrevStrength;
        float mixedDirLen = length(mixedDir);
        if (mixedDirLen > 0.0001) {
            nextDir = mixedDir / mixedDirLen;
        } else if (length(stampDir) > 0.01) {
            nextDir = stampDir;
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
