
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

float phaseProgress(float age, float duration) {
    if (duration <= 0.00001) {
        return 1.0;
    }
    return saturate01(age / duration);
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

float decayValue(float value, float timeSec, float deltaTime) {
    value = max(0.0, value);
    if (value <= 0.00001) {
        return 0.0;
    }
    if (timeSec <= 0.00001) {
        return 0.0;
    }
    return max(0.0, value - deltaTime / timeSec);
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
    float prevStrength = max(0.0, prev.z);
    float prevRecent = max(0.0, prev.w);
    float deltaTime = max(0.0, uDelta);

    if (length(prevDir) > 0.01) {
        prevDir = normalize(prevDir);
    } else {
        prevDir = vec2(0.0);
    }

    vec2 pos = (vUv - 0.5) * uWindowSize;
    float carriedPrevStrength = decayValue(prevStrength, uCloseTime, deltaTime);
    float carriedPrevRecent = decayValue(prevRecent, uCloseTime, deltaTime);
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

    vec2 nextDir = vec2(0.0);
    float nextStrength = 0.0;
    float nextRecent = 0.0;

    if (stamp > 0.001) {
        float targetStrength = max(carriedPrevStrength, stamp);
        nextStrength = riseValue(carriedPrevStrength, targetStrength, uOpenTime, deltaTime);
        nextRecent = 1.0;

        nextDir = stampDir;
        if (length(carriedPrevDir) > 0.01 && carriedPrevStrength > 0.00001) {
            vec2 mixedDir = mix(
                carriedPrevDir,
                stampDir,
                clamp(stamp / max(stamp + carriedPrevStrength, 0.0001), 0.0, 1.0)
            );
            float mixedLen = length(mixedDir);
            nextDir = mixedLen > 0.0001 ? mixedDir / mixedLen : stampDir;
        }
    } else if (carriedPrevStrength > 0.00001) {
        nextDir = carriedPrevDir;
        nextStrength = carriedPrevStrength;
        nextRecent = carriedPrevRecent;
    }

    if (length(nextDir) <= 0.01) {
        if (nextStrength <= 0.00001) {
            nextDir = vec2(0.0);
            nextStrength = 0.0;
            nextRecent = 0.0;
        } else if (length(prevDir) > 0.01) {
            nextDir = prevDir;
        } else if (length(stampDir) > 0.01) {
            nextDir = stampDir;
        }
    }

    gl_FragColor = vec4(encodeDir(nextDir), nextStrength, nextRecent);
}
