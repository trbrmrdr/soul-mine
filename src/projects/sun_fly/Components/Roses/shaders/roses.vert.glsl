precision highp float;
// Roses vertex shader. Перед этим файлом RosesMaterial.ts подключает те же
// WorldField GLSL-партиалы, что трава: getPosInMesh() даёт высоту поверхности
// в точке world - uDpos, поэтому розы стоят на живом рельефе без CPU-выборок.
// Lifecycle grow → hold → die и push от контакта адаптированы из VAT-роз
// False Earth (Ming-Jyun Hung, MIT — LICENSE.momentchan-false-earth.txt).
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;

attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute float aPart;
attribute float aHeightT;
attribute vec3 aAxis;
attribute vec3 aPivot;
attribute float aOrder;
attribute float aOpenAngle;
// Instance: canonical data-field XZ, seed и абсолютные секунды фаз.
attribute vec2 iField;
attribute float iSeed;
// x: начало роста, y: конец роста, z: конец удержания, w: конец увядания.
// x < 0 — слот мёртв.
attribute vec4 iTiming;

uniform float uRoseTime;
// world = field + uRoseFieldOrigin (data-field → world с текущим scroll shift).
uniform vec3 uRoseFieldOrigin;
uniform vec2 uRoseSize;
uniform vec2 uRoseStemHeight;
uniform float uRoseOpenAngle;
uniform float uRoseWiltDroop;
uniform float uRoseWiltBend;
uniform vec2 uRoseWindDir;
uniform float uRoseWindSway;
uniform float uRoseWindLoad;
uniform float uRoseWindFreq;
uniform mediump float uRoseContactEnabled;
uniform vec3 uRoseContactPos;
uniform float uRoseContactRadius;
uniform float uRoseContactPush;
uniform float uRoseContactFlatten;
uniform float uRoseContactStrength;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vUv;
varying float vPart;
varying float vWilt;
varying float vSeed;
varying float vHeightT;

float roseHash(float n) {
    return fract(sin(n) * 43758.5453123);
}

// Rodrigues: поворот v вокруг единичной оси axis на угол a.
vec3 roseRotateAxis(vec3 v, vec3 axis, float a) {
    float c = cos(a);
    float s = sin(a);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

vec3 roseRotateY(vec3 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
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
        // Мёртвый или ещё не начавший расти слот: все вершины в одну точку —
        // треугольники вырождены и не растеризуются.
        vNormalW = vec3(0.0, 1.0, 0.0);
        vWorldPos = rootWorld;
        vUv = uv;
        vPart = aPart;
        vWilt = 0.0;
        vSeed = iSeed;
        vHeightT = 0.0;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
    }
    // Высота рельефа под корнем через общий контракт WorldField.
    float groundY = getPosInMesh(rootWorld.xz - uDpos.xz);

    // ---- lifecycle ----
    float growDur = max(growEnd - growStart, 0.001);
    // Досрочное увядание может начаться до конца роста: держим достигнутую фазу.
    float peak = clamp((holdEnd - growStart) / growDur, 0.0, 1.0);
    float grow = min(clamp((t - growStart) / growDur, 0.0, 1.0), peak);
    float growE = grow * grow * (3.0 - 2.0 * grow);
    float wilt = t > holdEnd
        ? clamp((t - holdEnd) / max(dieEnd - holdEnd, 0.001), 0.0, 1.0)
        : 0.0;
    float vanish = 1.0 - smoothstep(0.62, 1.0, wilt);

    // ---- per-instance ----
    float h1 = roseHash(iSeed * 12.9898 + 1.0);
    float h2 = roseHash(iSeed * 78.233 + 2.0);
    float h3 = roseHash(iSeed * 37.719 + 3.0);
    float size = mix(uRoseSize.x, uRoseSize.y, h1);
    float stemHeight = mix(uRoseStemHeight.x, uRoseStemHeight.y, h2);
    float yaw = h3 * 6.2831853;

    // Стадии роста: стебель → листья → бутон → раскрытие (внешние лепестки первыми).
    float stemGrow = smoothstep(0.0, 0.6, growE);
    float leafGrow = smoothstep(0.25, 0.7, growE);
    float budGrow = smoothstep(0.35, 0.8, growE);
    float openK = smoothstep(0.55 + 0.3 * aOrder, 0.92 + 0.08 * aOrder, growE);

    vec3 local = position;
    vec3 n = normal;
    vec3 attach = vec3(0.0, aHeightT * stemHeight * stemGrow, 0.0);
    if(aPart < 0.5) {
        // Стебель: ширина масштабируется размером, высота — ростом.
        local = vec3(position.x * size, 0.0, position.z * size);
    } else if(aPart < 1.5) {
        // Лист: раскрывается вверх при росте, поникает при увядании.
        float droop = uRoseWiltDroop * wilt * 1.1 - (1.0 - leafGrow) * 1.0;
        local = roseRotateAxis(position * size * leafGrow, aAxis, droop);
        n = roseRotateAxis(n, aAxis, droop);
    } else if(aPart < 2.5) {
        // Лепесток: раскрытие вокруг оси через основание, при увядании — дальше вниз.
        float open = uRoseOpenAngle * aOpenAngle * openK
            + uRoseWiltDroop * (0.6 + 0.4 * aOpenAngle) * wilt;
        vec3 rel = position - aPivot;
        rel = roseRotateAxis(rel, aAxis, open);
        local = (aPivot + rel) * size * budGrow;
        n = roseRotateAxis(n, aAxis, open);
    } else {
        // Бутон.
        local = position * size * budGrow;
    }
    local = roseRotateY(local, yaw);
    n = roseRotateY(n, yaw);
    vec3 p = attach + local;

    // Увядание: стебель клонится в устойчивую сторону, верхушка опускается.
    float heightW = clamp(p.y / max(stemHeight, 0.001), 0.0, 1.5);
    float lean = uRoseWiltBend * wilt;
    vec2 leanDir = vec2(cos(yaw * 1.7 + 0.4), sin(yaw * 1.7 + 0.4));
    p.xz += leanDir * (p.y * lean * 0.9);
    p.y -= p.y * lean * 0.3 * heightW;

    // Ветер: верхушка качается вдоль потока пропорционально высоте².
    if(uRoseWindLoad > 0.0001 && uRoseWindSway > 0.0001) {
        float phase = iSeed * 6.2831853 + dot(rootWorld.xz, uRoseWindDir) * 0.35;
        float sway = 0.35
            + 0.6 * sin(uRoseTime * uRoseWindFreq * 6.2831853 + phase)
            + 0.25 * sin(uRoseTime * uRoseWindFreq * 14.4513 + phase * 1.7);
        p.xz += uRoseWindDir * (sway * uRoseWindSway * uRoseWindLoad * heightW * heightW);
    }

    // Контакт: отталкивание от actor и приминание по высоте (без физики).
    if(uRoseContactEnabled > 0.5) {
        vec2 diff = rootWorld.xz - uRoseContactPos.xz;
        float dist = length(diff);
        float pushK = smoothstep(uRoseContactRadius, uRoseContactRadius * 0.15, dist)
            * clamp(uRoseContactStrength, 0.0, 1.0);
        if(pushK > 0.0001) {
            vec2 dir = dist > 0.0001 ? diff / dist : vec2(1.0, 0.0);
            p.xz += dir * (uRoseContactPush * pushK * heightW * heightW);
            p.y *= 1.0 - clamp(uRoseContactFlatten, 0.0, 1.0) * pushK * heightW;
        }
    }

    p *= vanish;
    vec3 modelPos = rootWorld + vec3(0.0, groundY, 0.0) + p;
    vec4 mvPosition = modelViewMatrix * vec4(modelPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    vNormalW = normalize(mat3(modelMatrix) * n);
    vWorldPos = (modelMatrix * vec4(modelPos, 1.0)).xyz;
    vUv = uv;
    vPart = aPart;
    vWilt = wilt;
    vSeed = iSeed;
    vHeightT = heightW;
}
