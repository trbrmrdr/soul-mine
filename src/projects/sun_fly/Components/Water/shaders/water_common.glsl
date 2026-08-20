// Общая часть vertex/fragment шейдеров воды: uniforms волн и следа, Gerstner и
// wake-функции. Подключается после WorldField-партиалов (getPosInMesh) в обеих
// стадиях; precision объявляет WaterMaterial.ts первой строкой.
// Gerstner — формулы GPU Gems 1, гл. 1 (собственная реализация, код не заимствован).

#define WATER_WAVE_MAX 8
#define WATER_WAKE_MAX 32

uniform highp float uWaterTime;
// field → world: world = field + uWaterFieldOrigin (текущий scroll shift внутри).
uniform vec3 uWaterFieldOrigin;
uniform float uWaterLevel;
// Несглаженный якорь сетки в data-field XZ и (start, end) затухания волн по Чебышёву.
uniform vec2 uWaterAnchor;
uniform vec2 uWaterWaveFade;
uniform float uWaterShoreWaveDepth;
uniform float uWaterSpectralReady;
uniform float uWaterSpectralSize;
uniform sampler2D uWaterDisplacementMap;
uniform sampler2D uWaterNormalMap;

uniform int uWaveCount;
// (A амплитуда, k волновое число, ω угловая частота, Q крутизна)
uniform vec4 uWaveParams[WATER_WAVE_MAX];
uniform vec2 uWaveDir[WATER_WAVE_MAX];

uniform int uWakeCount;
// (fieldX, fieldZ, birth time, strength)
uniform vec4 uWakeA[WATER_WAKE_MAX];
// (radius, 0, 0, 0)
uniform vec4 uWakeB[WATER_WAKE_MAX];
// (life, ring speed, ring k, ring height)
uniform vec4 uWakeParams;
// (cx, cz, r, enabled) — bounding circle всех живых точек следа в field XZ.
uniform vec4 uWakeBounds;

float waterChebyshev(vec2 v) {
    return max(abs(v.x), abs(v.y));
}

// Затухание волн к границе ближней сетки: 1 у якоря, 0 на границе (без скачка при snap).
float waterWaveFade(vec2 fieldPos) {
    return 1.0 - smoothstep(uWaterWaveFade.x, uWaterWaveFade.y, waterChebyshev(fieldPos - uWaterAnchor));
}

// Смещение Gerstner (xz — горизонтальный дрейф к гребню, y — высота) и
// «сжатие» Σ Q·A·k·sin — оно растёт на гребнях и питает пену.
vec3 waterGerstnerOffset(vec2 p, float time, float fade, out float crest) {
    vec3 offset = vec3(0.0);
    float compress = 0.0;
    for(int i = 0; i < WATER_WAVE_MAX; i++) {
        if(i >= uWaveCount) break;
        vec4 w = uWaveParams[i];
        vec2 d = uWaveDir[i];
        float f = w.y * dot(d, p) - w.z * time;
        float s = sin(f);
        float c = cos(f);
        offset.xz += d * (w.w * w.x * c);
        offset.y += w.x * s;
        compress += w.w * w.x * w.y * s;
    }
    crest = max(0.0, compress) * fade;
    return offset * fade;
}

// Наклон нормали от Gerstner: (−Σ d.x·A·k·cos, 1 − Σ Q·A·k·sin, −Σ d.z·A·k·cos).
// За полосой затухания (дальнее кольцо, край сетки) цикл не выполняется.
vec3 waterGerstnerNormal(vec2 p, float time, float fade) {
    vec3 n = vec3(0.0, 1.0, 0.0);
    if(fade <= 0.0001) return n;
    for(int i = 0; i < WATER_WAVE_MAX; i++) {
        if(i >= uWaveCount) break;
        vec4 w = uWaveParams[i];
        vec2 d = uWaveDir[i];
        float f = w.y * dot(d, p) - w.z * time;
        float ak = w.x * w.y * fade;
        n.xz -= d * (ak * cos(f));
        n.y -= w.w * ak * sin(f);
    }
    return n;
}

// След: каждая точка излучает один расходящийся волновой пакет (гауссово кольцо
// с косинусом внутри) и пятно пены; сила гаснет как (1 − age/life)².
void waterWake(vec2 p, float time, out float height, out vec2 grad, out float foam) {
    height = 0.0;
    grad = vec2(0.0);
    foam = 0.0;
    if(uWakeBounds.w < 0.5) return;
    vec2 dc = p - uWakeBounds.xy;
    if(dot(dc, dc) > uWakeBounds.z * uWakeBounds.z) return;
    float life = uWakeParams.x;
    float ringSpeed = uWakeParams.y;
    float ringK = uWakeParams.z;
    float amp = uWakeParams.w;
    float packet = 6.2831853 / max(ringK, 0.001);
    float invW2 = 1.0 / max(packet * packet, 0.0001);
    for(int i = 0; i < WATER_WAKE_MAX; i++) {
        if(i >= uWakeCount) break;
        vec4 a = uWakeA[i];
        float age = time - a.z;
        if(age < 0.0 || age >= life) continue;
        vec2 dv = p - a.xy;
        float d = length(dv);
        float radius = max(uWakeB[i].x, 0.01);
        float t01 = age / life;
        float env = a.w * (1.0 - t01) * (1.0 - t01);
        float front = radius + ringSpeed * age;
        float x = d - front;
        float g = exp(-x * x * invW2);
        float ph = ringK * x;
        float h = amp * env * cos(ph) * g;
        // dh/dd = amp·env·(−k·sin·g + cos·g′), g′ = −2x/w²·g
        float dh = amp * env * (-ringK * sin(ph) * g - 2.0 * x * invW2 * cos(ph) * g);
        height += h;
        grad += (d > 0.0001 ? dv / d : vec2(0.0)) * dh;
        float spot = exp(-(d * d) / (radius * radius));
        foam += env * (spot + 0.35 * g);
    }
}
