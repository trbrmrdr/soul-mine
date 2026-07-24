import { GrassPulsePropagationField } from "./GrassPulsePropagationField";
import { evaluateGrassPressure } from "./GrassInteractionMath";
import type { GrassInteractionIslandSpreadConfig } from "./GrassTrailConfig";

// Регрессия на «шахматную заливку» Island Influence.
// Причина бага: движущийся seed каждый кадр давал разную принятую pressure,
// и поле сохраняло в каждой клетке силу конкретного кадра/seed -> клеточная
// мозаика per-frame силы. Фикс: pressure_range.min — только порог запуска,
// а сама волна получает нормализованную strength = 1 (яркость даёт island.mix).

const EPS = 1e-6;

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertNear(actual: number, expected: number, label: string, eps = EPS) {
    if (Math.abs(actual - expected) > eps) {
        throw new Error(`${label}: expected ~${expected}, got ${actual}`);
    }
}

// --- окружение поля ---------------------------------------------------------
const WINDOW = 8;      // world units окна
const CHUNK = 1;       // -> 8 чанков окна
const SAMPLES = 4;     // -> resolution 32, cellSize 0.25
const CENTER_X = 0;
const CENTER_Z = 0;
const PRESSURE_MIN = 0.15;
const PRESSURE_MAX = 0.75;
const TRAVEL = 0.55;
const SOFTNESS = 0.1;

// Envelope-константы = дефолты поля (GrassPulsePropagationField.ts:169-175),
// используются только чтобы посчитать active output клетки из R/G/B текстуры.
const ENV = { travel: TRAVEL, fadeIn: 0.25, release: 0.9, softness: SOFTNESS, reach: 8, endFalloff: 3.6 };

function makeConfig(): GrassInteractionIslandSpreadConfig {
    return {
        enabled: true,
        color: "#ffffff",
        radius: 8,
        speed: 4,           // reach = min(radius, speed*life) = min(8, 16) = 8
        life: 4,
        fade_in_time: ENV.fadeIn,
        end_falloff_width: ENV.endFalloff,
        release_time: ENV.release,
        connect: 0.5,
        mix: 1,
        cells_per_chunk: SAMPLES,
        debug_map_enabled: false,
        debug_channels: {} as GrassInteractionIslandSpreadConfig["debug_channels"],
    };
}

// seeds: плоский буфер [fieldX, fieldZ, peak, age] на каждый seed кадра.
function makeInput(elapsed: number, seeds: number[], config: GrassInteractionIslandSpreadConfig) {
    return {
        elapsed,
        windowCenterX: CENTER_X,
        windowCenterZ: CENTER_Z,
        windowSize: WINDOW,
        chunkSize: CHUNK,
        samplesPerChunk: SAMPLES,
        maskKey: "regression-solid-mask",
        pulsePressureMin: PRESSURE_MIN,
        pulsePressureMax: PRESSURE_MAX,
        pulseTravelTime: TRAVEL,
        pulseSoftness: SOFTNESS,
        seeds,
        config,
        // Сплошная passable mask: контролируем, что дело в силе, а не в маске.
        sampleEffectiveDensity: () => 1,
    };
}

function texData(field: GrassPulsePropagationField): Float32Array {
    return (field.texture as unknown as { image: { data: Float32Array } }).image.data;
}

function cellIndex(field: GrassPulsePropagationField, fieldX: number, fieldZ: number): number {
    const res = field.resolution;
    const cell = WINDOW / res;
    const minX = CENTER_X - WINDOW * 0.5;
    const minZ = CENTER_Z - WINDOW * 0.5;
    const x = Math.floor((fieldX - minX) / cell);
    const z = Math.floor((fieldZ - minZ) / cell);
    if (x < 0 || x >= res || z < 0 || z >= res) return -1;
    return z * res + x;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smoothstep01 = (e0: number, e1: number, v: number) => {
    if (e1 <= e0 + 1e-5) return v >= e1 ? 1 : 0;
    const t = clamp01((v - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
};

// Дословный перенос _cellOutput поверх R/G/B текселя (для проверки яркости).
function cellOutputFromTexel(arrival: number, strength: number, distance: number, elapsed: number): number {
    if (arrival < 0 || strength <= 1e-5 || elapsed + 1e-5 < arrival) return 0;
    const age = Math.max(0, elapsed - arrival);
    const activation = ENV.fadeIn <= 1e-5 ? 1 : clamp01(age / ENV.fadeIn);
    const releaseStart = Math.max(ENV.travel, ENV.fadeIn);
    const release = age < releaseStart ? 1 : ENV.release <= 1e-5 ? 0 : 1 - clamp01((age - releaseStart) / ENV.release);
    const path = Math.max(0, distance);
    const falloff = Math.min(ENV.reach, ENV.endFalloff);
    const edge = path > ENV.reach + 1e-5 ? 0 : falloff <= 1e-5 ? 1 : clamp01((ENV.reach - path) / falloff);
    if (activation <= 1e-5 || release <= 1e-5 || edge <= 1e-5) return 0;
    const front = 1 - clamp01(age / ENV.travel);
    let fill = 0;
    for (let s = 0; s <= 4; s++) fill += smoothstep01(front - ENV.softness, front, s * 0.25);
    return strength * edge * activation * release * fill / 5;
}

// Прогон нескольких кадров. seedFn(frame, elapsed) -> плоский seed-буфер кадра.
function drive(
    field: GrassPulsePropagationField,
    config: GrassInteractionIslandSpreadConfig,
    frames: number,
    startElapsed: number,
    step: number,
    seedFn: (frame: number, elapsed: number) => number[],
): number {
    let elapsed = startElapsed;
    for (let frame = 0; frame < frames; frame++) {
        field.update(makeInput(elapsed, seedFn(frame, elapsed), config));
        elapsed += step;
    }
    return elapsed;
}

// Собрать G (strength) всех «достигнутых» клеток: passable + фронт пришёл.
function reachedStrengths(field: GrassPulsePropagationField): number[] {
    const data = texData(field);
    const out: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
        const arrival = data[i];
        const strength = data[i + 1];
        const mask = data[i + 3];
        if (mask > 0.5 && arrival >= 0 && strength > 1e-5) out.push(strength);
    }
    return out;
}

// 1. Движущийся seed с меняющимся принятым давлением -> вся достигнутая
//    сплошная область имеет strength ровно 1 и одно значение (без мозаики).
function testMovingSeedNormalizedStrength() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    // Герой едет по X, давление колеблется кадр-в-кадр (0.30/0.55 -> 0.156/0.741
    // в старой реализации). z фиксирован.
    drive(field, config, 14, 0, 0.05, (frame) => {
        const x = -1.5 + frame * 0.25;   // проходит несколько клеток
        const peak = frame % 2 === 0 ? 0.30 : 0.55;
        return [x, 0, peak, 0];
    });

    const strengths = reachedStrengths(field);
    assert(strengths.length >= 5, `moving seed: слишком мало достигнутых клеток (${strengths.length})`);
    const distinct = [...new Set(strengths.map((s) => Math.round(s * 1e6) / 1e6))];
    assert(
        distinct.length === 1,
        `moving seed: сила должна быть однородной, но встретились уровни ${JSON.stringify(distinct)} (шахматка)`,
    );
    assertNear(distinct[0], 1, "moving seed: нормализованная strength достигнутой клетки");
    // Нет чередующихся нулевых клеток внутри достигнутой области.
    const minStrength = Math.min(...strengths);
    assertNear(minStrength, 1, "moving seed: минимальная сила в достигнутой области (нет нулевых провалов)");
}

// 2. Низкое и высокое принятое давление дают одинаковую волну.
function testLowVsHighPressureSameWave() {
    const runConstant = (peak: number) => {
        const config = makeConfig();
        const field = new GrassPulsePropagationField();
        drive(field, config, 14, 0, 0.05, (frame) => [-1.5 + frame * 0.25, 0, peak, 0]);
        return reachedStrengths(field);
    };
    const low = runConstant(0.22);   // чуть выше порога
    const high = runConstant(0.70);  // почти макс
    assert(low.length >= 5 && high.length >= 5, "const pressure: волна не выросла");
    for (const s of low) assertNear(s, 1, "low pressure strength");
    for (const s of high) assertNear(s, 1, "high pressure strength");
}

// 3. pressure_range.min — только порог запуска; локальная pressure-зависимость
//    (тот же evaluateGrassPressure, что кормит Local Pressure Pulse) сохранена.
function testPressureRangeIsLaunchThresholdOnly() {
    const range = { min: PRESSURE_MIN, max: PRESSURE_MAX };
    // Порог запуска: ниже min seed отсутствует, выше — есть.
    assertNear(evaluateGrassPressure(0.10, range), 0, "ниже порога seed нет");
    assert(evaluateGrassPressure(0.20, range) > 0, "выше порога seed есть");
    // Local Pressure Pulse всё ещё различает слабое и сильное давление.
    const weak = evaluateGrassPressure(0.30, range);
    const strong = evaluateGrassPressure(0.55, range);
    assert(weak > 0 && weak < 1, `local pulse weak в (0,1): ${weak}`);
    assert(strong > 0 && strong <= 1, `local pulse strong в (0,1]: ${strong}`);
    assert(strong > weak + 0.05, `local pulse: сильное давление ярче слабого (${strong} vs ${weak})`);
}

// 4. Новая contact-session не стирает активную старую волну (overlap ownership).
function testNewSessionDoesNotEraseOldWave() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;

    // Сессия 1: seed у A, ждём, пока клетка A активна.
    let elapsed = drive(field, config, 6, 0, step, () => [-0.5, 0, 0.6, 0]);
    const idxA = cellIndex(field, -0.5, 0);
    assert(idxA >= 0, "session-1: клетка A вне окна");
    const data1 = texData(field);
    const arrivalA1 = data1[idxA * 4];
    const strengthA1 = data1[idxA * 4 + 1];
    assert(arrivalA1 >= 0, "session-1: A должна получить фронт");
    assertNear(strengthA1, 1, "session-1: strength A = 1");
    const outputA1 = cellOutputFromTexel(arrivalA1, strengthA1, data1[idxA * 4 + 2], elapsed);
    assert(outputA1 > 0, "session-1: A должна быть видимой");

    // Пауза без seed > SOURCE_REARM_TIME (0.16s): сессия закрывается,
    // но A ещё в пределах своего visible lifetime (~arrival + 1.45s).
    elapsed = drive(field, config, 5, elapsed, step, () => []);

    // Сессия 2: seed у B (в стороне). Её волна поедет через окно к A.
    elapsed = drive(field, config, 10, elapsed, step, () => [0.7, 0, 0.6, 0]);

    const idxB = cellIndex(field, 0.7, 0);
    const data2 = texData(field);
    assert(data2[idxB * 4] >= 0, "session-2: собственная волна должна существовать");

    // Ключ: A НЕ переписана более поздним arrival сессии 2 (иначе fade
    // рестартует — тёмная вспышка). arrival и сила A сохранены.
    assertNear(data2[idxA * 4], arrivalA1, "overlap: arrival старой активной клетки сохранён", 1e-4);
    assertNear(data2[idxA * 4 + 1], 1, "overlap: strength старой клетки остаётся 1");

    field.dispose();
}

testMovingSeedNormalizedStrength();
testLowVsHighPressureSameWave();
testPressureRangeIsLaunchThresholdOnly();
testNewSessionDoesNotEraseOldWave();

console.log("GrassPulsePropagationField tests passed");
