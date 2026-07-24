import { GrassPulsePropagationField } from "./GrassPulsePropagationField";
import { evaluateGrassPressure } from "./GrassInteractionMath";
import type { GrassInteractionIslandSpreadConfig } from "./GrassTrailConfig";

// Регрессия на равномерную заливку Island Influence.
// История:
//  - шахматка per-frame силы закрыта тем, что сила единая по сессии;
//  - неравномерность envelope (бегущий гребень + центр-первым-фейд) закрыта
//    моделью «ровное тело + общий (сессионный) фейд», 3D reveal оставлен в шейдере.
// Контракт силы: сила волны = давление ПЕРВОГО касания сессии, единая по всей
// волне: strength = FLOOR + (1-FLOOR) * evaluateGrassPressure(peak, pressure_range).

const EPS = 1e-6;
const ISLAND_STRENGTH_FLOOR = 0.35; // = ISLAND_STRENGTH_FLOOR в поле

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}
function assertNear(actual: number, expected: number, label: string, eps = EPS) {
    if (Math.abs(actual - expected) > eps) throw new Error(`${label}: expected ~${expected}, got ${actual}`);
}

// --- окружение поля ---------------------------------------------------------
const WINDOW = 8, CHUNK = 1, SAMPLES = 4;
const CENTER_X = 0, CENTER_Z = 0;
const PRESSURE_MIN = 0.15, PRESSURE_MAX = 0.75;
const TRAVEL = 0.55, SOFTNESS = 0.1;
// config-параметры envelope (совпадают с makeConfig ниже):
const SPEED = 4, RADIUS = 8, LIFE = 4, FADEIN = 0.25, RELEASE = 0.9, ENDFALLOFF = 3.6;
const REACH = Math.min(RADIUS, SPEED * LIFE);            // = 8
const FADE_START_AGE = REACH / SPEED + Math.max(TRAVEL, FADEIN);

function makeConfig(): GrassInteractionIslandSpreadConfig {
    return {
        enabled: true, color: "#ffffff", radius: RADIUS, speed: SPEED, life: LIFE,
        fade_in_time: FADEIN, end_falloff_width: ENDFALLOFF, release_time: RELEASE,
        connect: 0.5, mix: 1, cells_per_chunk: SAMPLES, debug_map_enabled: false,
        debug_channels: {} as GrassInteractionIslandSpreadConfig["debug_channels"],
    };
}
function makeInput(elapsed: number, seeds: number[], config: GrassInteractionIslandSpreadConfig) {
    return {
        elapsed, windowCenterX: CENTER_X, windowCenterZ: CENTER_Z, windowSize: WINDOW, chunkSize: CHUNK,
        samplesPerChunk: SAMPLES, maskKey: "regression", pulsePressureMin: PRESSURE_MIN, pulsePressureMax: PRESSURE_MAX,
        pulseTravelTime: TRAVEL, pulseSoftness: SOFTNESS, seeds, config,
        sampleEffectiveDensity: () => 1,   // сплошная маска: проверяем силу/фейд, не дыры
    };
}
const texData = (f: GrassPulsePropagationField): Float32Array =>
    (f.texture as unknown as { image: { data: Float32Array } }).image.data;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
// Ожидаемая единая сила сессии от давления первого касания.
const expectedSessionStrength = (peak: number) =>
    ISLAND_STRENGTH_FLOOR + (1 - ISLAND_STRENGTH_FLOOR) * evaluateGrassPressure(peak, { min: PRESSURE_MIN, max: PRESSURE_MAX });

// НОВЫЙ top-down выход = strength * edge * globalFade (без гребня/activation).
function cellOutput(arrival: number, strength: number, distance: number, elapsed: number): number {
    if (arrival < 0 || strength <= 1e-5 || elapsed + 1e-5 < arrival) return 0;
    const sessionAge = Math.max(0, elapsed - arrival) + distance / SPEED;
    const globalFade = sessionAge <= FADE_START_AGE
        ? 1 : RELEASE <= 1e-5 ? 0 : clamp01(1 - (sessionAge - FADE_START_AGE) / RELEASE);
    if (globalFade <= 1e-5) return 0;
    const falloff = Math.min(REACH, ENDFALLOFF);
    const edge = distance > REACH + 1e-5 ? 0 : falloff <= 1e-5 ? 1 : clamp01((REACH - distance) / falloff);
    return strength * edge * globalFade;
}
const cvOf = (v: number[]) => {
    if (v.length < 2) return 0;
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length) / Math.max(1e-6, m);
};
function cellIndex(f: GrassPulsePropagationField, fx: number, fz: number): number {
    const res = f.resolution, cell = WINDOW / res, minX = CENTER_X - WINDOW * 0.5, minZ = CENTER_Z - WINDOW * 0.5;
    const x = Math.floor((fx - minX) / cell), z = Math.floor((fz - minZ) / cell);
    return x < 0 || x >= res || z < 0 || z >= res ? -1 : z * res + x;
}
function drive(f: GrassPulsePropagationField, config: GrassInteractionIslandSpreadConfig, frames: number, start: number, step: number, seedFn: (frame: number) => number[]): number {
    let e = start;
    for (let i = 0; i < frames; i++) { f.update(makeInput(e, seedFn(i), config)); e += step; }
    return e;
}
// Достигнутые проходимые клетки: strength(G), distance(B), output.
function collectReached(f: GrassPulsePropagationField, elapsed: number) {
    const d = texData(f), res = f.resolution;
    const strengths: number[] = [], outputs: number[] = [], interior: number[] = [], births: number[] = [];
    for (let i = 0; i < res * res; i++) {
        const o = i * 4, arrival = d[o], strength = d[o + 1], distance = d[o + 2];
        if (d[o + 3] < 0.5 || arrival < 0 || strength <= 1e-5) continue;
        const out = cellOutput(arrival, strength, distance, elapsed);
        if (out <= 1e-4) continue;
        strengths.push(strength); outputs.push(out); births.push(arrival - distance / SPEED);
        if (distance <= REACH - ENDFALLOFF - 1e-3) interior.push(out); // зона полного края (edge=1)
    }
    return { strengths, outputs, interior, births };
}

// 1. Движущийся seed с меняющимся давлением -> сила ЕДИНАЯ по всей волне и равна
//    давлению ПЕРВОГО касания (нет per-frame мозаики).
function testMovingSeedUniformSessionStrength() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const firstPeak = 0.30; // кадр 0
    drive(field, config, 14, 0, 0.05, (frame) => [-1.5 + frame * 0.25, 0, frame % 2 === 0 ? firstPeak : 0.55, 0]);

    const { strengths } = collectReached(field, 0.6);
    assert(strengths.length >= 5, `moving seed: мало клеток (${strengths.length})`);
    const distinct = [...new Set(strengths.map((s) => Math.round(s * 1e5) / 1e5))];
    assert(distinct.length === 1, `moving seed: сила должна быть однородной, а уровни ${JSON.stringify(distinct)} (мозаика)`);
    assertNear(distinct[0], expectedSessionStrength(firstPeak), "moving seed: сила = давление первого касания", 1e-4);
    field.dispose();
}

// 2. Давление -> насыщенность: выше давление = насыщеннее, но всегда равномерно и
//    видимо (>= FLOOR). Слабый и сильный импульс различимы.
function testPressureControlsUniformSaturation() {
    const run = (peak: number) => {
        const field = new GrassPulsePropagationField();
        drive(field, makeConfig(), 4, 0, 0.05, () => [0, 0, peak, 0]);
        const { strengths } = collectReached(field, 0.3);
        field.dispose();
        return strengths;
    };
    const weak = run(0.22), strong = run(0.70);
    assert(weak.length >= 5 && strong.length >= 5, "pressure: волна не выросла");
    assert(cvOf(weak) < 0.01 && cvOf(strong) < 0.01, "pressure: сила должна быть равномерной по волне");
    assert(weak[0] >= ISLAND_STRENGTH_FLOOR - EPS, `слабый импульс всё ещё видим (>= FLOOR): ${weak[0]}`);
    assert(strong[0] > weak[0] + 0.1, `сильное давление насыщеннее слабого: ${strong[0]} vs ${weak[0]}`);
    assert(strong[0] <= 1 + EPS, `сила не превышает 1: ${strong[0]}`);
}

// 3. Заливка РАВНОМЕРНАЯ по телу во время роста/удержания (главная жалоба).
//    Внутренняя зона (edge=1) не имеет разброса яркости — нет гребня и мозаики.
function testUniformBodyDuringFill() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    let e = drive(field, config, 4, 0, 0.05, () => [0, 0, 0.6, 0]);
    while (e < 1.2) { field.update(makeInput(e, [], config)); e += 0.05; } // рост/удержание, до фейда
    const { interior } = collectReached(field, e);
    assert(interior.length >= 8, `fill: мало внутренних клеток (${interior.length})`);
    assert(cvOf(interior) < 0.02, `fill: тело волны должно быть равномерным, CV=${(cvOf(interior) * 100).toFixed(0)}%`);
    field.dispose();
}

// 4. Общий фейд: волна гаснет ВСЯ вместе (не из центра). waveBirth однороден для
//    стационарного касания, поэтому внутренняя зона равномерна и во время фейда,
//    затем полностью исчезает.
function testGlobalFadeNotCenterFirst() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    let e = drive(field, config, 4, 0, 0.05, () => [0, 0, 0.6, 0]);
    // Момент затухания: sessionAge > FADE_START_AGE, но волна ещё видна.
    while (e < FADE_START_AGE + RELEASE * 0.5) { field.update(makeInput(e, [], config)); e += 0.05; }
    const mid = collectReached(field, e);
    assert(mid.interior.length >= 8, `fade: волна должна быть ещё видна (${mid.interior.length})`);
    const birthSpread = Math.max(...mid.births) - Math.min(...mid.births);
    assert(birthSpread < 0.05, `fade: waveBirth однороден для стационара (spread=${birthSpread.toFixed(3)}s)`);
    assert(cvOf(mid.interior) < 0.02, `fade: тело гаснет равномерно, а не из центра (CV=${(cvOf(mid.interior) * 100).toFixed(0)}%)`);
    assert(mid.interior[0] < 0.6 * mid.strengths[0], "fade: во время фейда яркость реально снижена");
    // Полное затухание: после конца жизни ничего не осталось.
    while (e < FADE_START_AGE + RELEASE + 0.3) { field.update(makeInput(e, [], config)); e += 0.05; }
    assert(collectReached(field, e).outputs.length === 0, "fade: волна полностью исчезает в конце");
    field.dispose();
}

// 5. pressure_range.min — только порог запуска; локальная pressure-зависимость
//    (тот же evaluateGrassPressure, что кормит Local Pressure Pulse) сохранена.
function testPressureRangeIsLaunchThresholdOnly() {
    const range = { min: PRESSURE_MIN, max: PRESSURE_MAX };
    assertNear(evaluateGrassPressure(0.10, range), 0, "ниже порога seed нет");
    assert(evaluateGrassPressure(0.20, range) > 0, "выше порога seed есть");
    const w = evaluateGrassPressure(0.30, range), s = evaluateGrassPressure(0.55, range);
    assert(w > 0 && w < 1 && s > w + 0.05, `Local Pressure Pulse различает слабое/сильное (${w} vs ${s})`);
}

// 6. Новая contact-session не стирает активную старую волну (overlap ownership).
function testNewSessionDoesNotEraseOldWave() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    let elapsed = drive(field, config, 6, 0, step, () => [-0.5, 0, 0.6, 0]);
    const idxA = cellIndex(field, -0.5, 0);
    assert(idxA >= 0, "session-1: A вне окна");
    const d1 = texData(field);
    const arrivalA1 = d1[idxA * 4], strengthA1 = d1[idxA * 4 + 1];
    assert(arrivalA1 >= 0 && strengthA1 > 1e-5, "session-1: A получила фронт");
    assert(cellOutput(arrivalA1, strengthA1, d1[idxA * 4 + 2], elapsed) > 0, "session-1: A видима");

    elapsed = drive(field, config, 5, elapsed, step, () => []);          // пауза > SOURCE_REARM_TIME
    elapsed = drive(field, config, 10, elapsed, step, () => [0.7, 0, 0.6, 0]); // сессия 2

    const d2 = texData(field);
    assert(d2[cellIndex(field, 0.7, 0) * 4] >= 0, "session-2: своя волна существует");
    assertNear(d2[idxA * 4], arrivalA1, "overlap: arrival старой активной клетки сохранён", 1e-4);
    assertNear(d2[idxA * 4 + 1], strengthA1, "overlap: strength старой клетки сохранён", 1e-4);
    field.dispose();
}

testMovingSeedUniformSessionStrength();
testPressureControlsUniformSaturation();
testUniformBodyDuringFill();
testGlobalFadeNotCenterFirst();
testPressureRangeIsLaunchThresholdOnly();
testNewSessionDoesNotEraseOldWave();

console.log("GrassPulsePropagationField tests passed");
