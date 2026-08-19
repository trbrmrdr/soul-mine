precision highp float;
// Roses VAT vertex shader — порт vatMaterial.ts из False Earth (Ming-Jyun Hung,
// MIT — LICENSE.momentchan-false-earth.txt): позиция и нормаль вершины берутся
// из VAT-текстур по UV1 и кадру раскрытия (наш lifecycle grow → hold → die,
// die = анимация назад), поворот по seed с довортом к герою, наклон по рельефу,
// качание по полю ветра (сдвиг верхней части) и плавный radial push от героя.
// Перед файлом RosesMaterial подключает WorldField-партиалы: getPosInMesh().
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;
uniform highp vec3 cameraPosition;

attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec2 uv1;
attribute vec4 color;
attribute vec2 iField;
attribute float iSeed;
attribute vec4 iTiming;

uniform float uRoseTime;
uniform vec3 uRoseFieldOrigin;
uniform vec2 uRoseWindDir;
uniform float uRoseWindLoad;
uniform mediump float uRoseContactEnabled;
uniform vec3 uRoseContactPos;
uniform float uRoseContactStrength;

uniform sampler2D uVatPosTex;
uniform sampler2D uVatNrmTex;
uniform float uVatFrames;
uniform float uVatTexWidth;
uniform float uVatCompressNormal;
uniform float uVatMaxHeight;
// Масштаб world/VAT-единица: min..max по seed.
uniform vec2 uVatScale;
uniform vec2 uVatLodBand;
uniform float uVatLookAt;
uniform float uVatSway;
uniform float uVatWindMode;
uniform float uVatWindScale;
uniform float uVatWindSpeed;
uniform float uVatWindStrength;
uniform float uVatPushRadius;
uniform float uVatPushAmount;
uniform float uVatPushDown;
uniform float uVatSlopeAlign;
uniform float uVatFrustumCull;

varying vec3 vNormalW;
varying vec3 vTangentW;
varying highp vec3 vWorldPos;
varying vec2 vUv;
varying float vPart;
varying float vSeed;
varying float vProgress;

float vatHash(float n) {
    return fract(sin(n) * 43758.5453123);
}

vec3 vatRotateAxis(vec3 v, vec3 axis, float a) {
    float c = cos(a);
    float s = sin(a);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

// Oct-encoded нормаль (decodeVatNormal оригинала).
vec3 vatDecodeNormal(vec4 texel) {
    if(uVatCompressNormal < 0.5) return normalize(texel.rgb * 2.0 - 1.0);
    vec2 encoded = texel.xy * 2.0 - 1.0;
    float vZ = 1.0 - abs(encoded.x) - abs(encoded.y);
    vec3 v = vec3(encoded.x, encoded.y, vZ);
    vec2 s = sign(v.xy);
    vec2 adj = (1.0 - abs(v.yx)) * s;
    vec2 finalXY = mix(adj, v.xy, step(0.0, v.z));
    return normalize(vec3(finalXY.x, finalXY.y, v.z));
}

float vatFbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    float total = 0.0;
    for(int i = 0; i < 4; i++) {
        value += snoise(p) * amplitude;
        total += amplitude;
        p = p * 2.02 + vec2(17.3, 9.1);
        amplitude *= 0.5;
    }
    return value / total;
}

void main() {
    float growStart = iTiming.x;
    float growEnd = iTiming.y;
    float holdEnd = iTiming.z;
    float dieEnd = iTiming.w;
    float t = uRoseTime;
    bool alive = growStart >= 0.0 && t < dieEnd && t >= growStart;
    vec3 rootWorld = vec3(iField.x, 0.0, iField.y) + uRoseFieldOrigin;
    if(!alive) {
        vNormalW = vec3(0.0, 1.0, 0.0);
        vTangentW = vec3(1.0, 0.0, 0.0);
        vWorldPos = rootWorld;
        vUv = uv;
        vPart = color.r;
        vSeed = iSeed;
        vProgress = 0.0;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }
    float groundY = getPosInMesh(rootWorld.xz - uDpos.xz);
    vec3 baseWorld = rootWorld + vec3(0.0, groundY, 0.0);

    // LOD-полоса по дистанции до камеры и frustum-cull (как в compute оригинала:
    // isInFront && |clip.xy| <= w + запас, либо ближе 5 м): чужой LOD и розы вне
    // камеры вырождаются в точку до выборки VAT-текстур.
    float camDist = distance(cameraPosition, baseWorld);
    bool culled = camDist < uVatLodBand.x || camDist >= uVatLodBand.y;
    if(!culled && uVatFrustumCull > 0.5 && camDist > 5.0) {
        vec4 clipPos = projectionMatrix * modelViewMatrix * vec4(baseWorld + vec3(0.0, 0.5, 0.0), 1.0);
        float limit = clipPos.w + 2.0;
        culled = clipPos.w < -2.0 || abs(clipPos.x) > limit || abs(clipPos.y) > limit;
    }
    if(culled) {
        vNormalW = vec3(0.0, 1.0, 0.0);
        vTangentW = vec3(1.0, 0.0, 0.0);
        vWorldPos = baseWorld;
        vUv = uv;
        vPart = color.r;
        vSeed = iSeed;
        vProgress = 0.0;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }

    // ---- lifecycle → кадр VAT (die = раскрытие назад, как в оригинале) ----
    float growDur = max(growEnd - growStart, 0.001);
    float frame;
    if(t < growEnd) {
        frame = clamp((t - growStart) / growDur, 0.0, 1.0);
    } else if(t < holdEnd) {
        frame = 1.0;
    } else {
        frame = 1.0 - clamp((t - holdEnd) / max(dieEnd - holdEnd, 0.001), 0.0, 1.0);
    }
    float progress = clamp((t - growStart) / max(dieEnd - growStart, 0.001), 0.0, 1.0);

    // ---- VAT sample ----
    float frameIndex = (uVatFrames - 1.0) * frame;
    // Строки VAT идут сверху вниз (Unity-экспорт), EXR/PNG в WebGL — снизу вверх:
    // v = 1 - uv1.y (проверено по геометрии: лепестки сверху, листья по стеблю).
    vec2 sampleUV = vec2(uv1.x + frameIndex / uVatTexWidth, 1.0 - uv1.y);
    vec3 vatPos = texture2D(uVatPosTex, sampleUV).rgb;
    vec3 vatNormal = vatDecodeNormal(texture2D(uVatNrmTex, sampleUV));
    // Служебные texel-ы (padding) содержат мусор: такие вершины схлопываются в корень.
    if(dot(vatPos, vatPos) > 4.0 * uVatMaxHeight * uVatMaxHeight * 100.0) {
        vatPos = vec3(0.0);
    }

    // ---- per-instance ----
    float h1 = vatHash(iSeed * 12.9898 + 1.0);
    float scale = mix(uVatScale.x, uVatScale.y, h1);
    float heightT = clamp(vatPos.y / max(uVatMaxHeight, 0.0001), 0.0, 1.5);

    // Поворот: случайный yaw по seed с довортом к герою в 3 м (20 % в оригинале).
    float randomAngle = iSeed * 6.2831853;
    vec2 randDir = vec2(sin(randomAngle), cos(randomAngle));
    vec2 toChar = uRoseContactPos.xz - rootWorld.xz;
    float charDist = length(toChar);
    vec2 charDir = charDist > 1e-4 ? toChar / charDist : randDir;
    float lookFactor = smoothstep(3.0, 0.5, charDist) * uVatLookAt * uRoseContactEnabled;
    vec2 finalDir = normalize(mix(randDir, charDir, lookFactor) + vec2(1e-6));
    float cosT = finalDir.y;
    float sinT = finalDir.x;
    vec3 local = vatPos * scale;
    local = vec3(local.x * cosT - local.z * sinT, local.y, local.x * sinT + local.z * cosT);
    vec3 n = vec3(vatNormal.x * cosT - vatNormal.z * sinT, vatNormal.y, vatNormal.x * sinT + vatNormal.z * cosT);
    vec3 tangent = vec3(cosT, 0.0, sinT);

    // Наклон по нормали рельефа (две доп. выборки высоты).
    if(uVatSlopeAlign > 0.5) {
        float eps = 0.35;
        float hx = getPosInMesh(rootWorld.xz - uDpos.xz + vec2(eps, 0.0));
        float hz = getPosInMesh(rootWorld.xz - uDpos.xz + vec2(0.0, eps));
        vec3 tn = normalize(vec3(groundY - hx, eps, groundY - hz));
        vec3 up = vec3(0.0, 1.0, 0.0);
        vec3 axis = cross(up, tn);
        float axisLen = length(axis);
        if(axisLen > 0.001) {
            float angle = acos(clamp(dot(up, tn), -1.0, 1.0));
            axis /= axisLen;
            local = vatRotateAxis(local, axis, angle);
            n = vatRotateAxis(n, axis, angle);
            tangent = vatRotateAxis(tangent, axis, angle);
        }
    }

    // Качание: как в оригинале, heightFactor = smoothstep(0, 0.08 VAT-ед., y) · 0.2 —
    // 0.08 ед. ≈ 77 % высоты меша (0.104): нижняя часть почти неподвижна, головка качается.
    float heightFactor = smoothstep(0.0, 0.77, heightT) * 0.2;
    float windStrength;
    if(uVatWindMode > 0.5) {
        windStrength = clamp(uRoseWindLoad * uVatWindStrength, 0.0, 1.0);
    } else {
        vec2 windUv = rootWorld.xz * uVatWindScale + uRoseWindDir * uRoseTime * uVatWindSpeed;
        windStrength = clamp((vatFbm(windUv) * 0.5 + 0.5) * uVatWindStrength, 0.0, 1.0);
    }
    vec3 sway = vec3(uRoseWindDir.x, 0.0, uRoseWindDir.y) * (windStrength * heightFactor * uVatSway * 5.0);

    // Толчок героя: в радиусе от героя цветок плавно отклоняется от него и вниз.
    vec3 pushVec = vec3(0.0);
    if(uRoseContactEnabled > 0.5) {
        vec2 dirToFlower = rootWorld.xz - uRoseContactPos.xz;
        float dist = length(dirToFlower);
        float pushFactor = smoothstep(uVatPushRadius, uVatPushRadius * 0.2, dist) * clamp(uRoseContactStrength, 0.0, 1.0);
        vec2 pushDir = dist > 1e-4 ? dirToFlower / dist : vec2(1.0, 0.0);
        pushVec = vec3(pushDir.x, uVatPushDown, pushDir.y) * (pushFactor * uVatPushAmount * heightFactor);
    }

    vec3 modelPos = baseWorld + local + sway + pushVec;
    vec4 mvPosition = modelViewMatrix * vec4(modelPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    vNormalW = normalize(mat3(modelMatrix) * n);
    vTangentW = normalize(mat3(modelMatrix) * tangent);
    vWorldPos = (modelMatrix * vec4(modelPos, 1.0)).xyz;
    vUv = uv;
    vPart = color.r;
    vSeed = iSeed;
    vProgress = progress;
}
