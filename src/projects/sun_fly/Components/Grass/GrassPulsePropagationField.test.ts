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

// 4b. Повторное СЛАБОЕ касание уже залитой зоны не крадёт ещё светящиеся клетки
//     (репро пользователя: «шахматка через квадрат при двойной заливке»).
//     Окно рассинхрона: старая per-cell формула считала клетку отпущенной в
//     arrival + max(travel,fadeIn) + release, а рендер держит её до
//     arrival + (reach-distance)/speed + ... — в этом окне клетки светятся,
//     но раньше отдавались второй сессии (мгновенная тёмная дыра + слабый refill).
function testWeakRetouchDoesNotStealLitCells() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    // Сильная заливка в центре.
    let elapsed = drive(field, config, 4, 0, step, () => [0, 0, 0.6, 0]);
    // Ждём в окно рассинхрона: старая формула (travel+release = 1.45s) уже
    // «истекла» для приствольных клеток, а общий фейд ещё держит их яркими.
    while (elapsed < 1.7) { field.update(makeInput(elapsed, [], config)); elapsed += step; }
    const baseline = texData(field).slice();
    const res = field.resolution;

    // Слабое мерцающее повторное касание едет поперёк залитой зоны (новая сессия).
    let frame = 0;
    while (elapsed < 2.05) {
        const seeds = frame % 2 === 0 ? [-0.4 + (elapsed - 1.7) * 2, 0.15, 0.22, 0] : [];
        field.update(makeInput(elapsed, seeds, config));
        elapsed += step; frame++;
    }

    // Каждая клетка, которая по BASELINE-состоянию должна светиться СЕЙЧАС,
    // обязана сохранить свой arrival (не украдена) и остаться видимой (не дыра).
    const data = texData(field);
    let litChecked = 0, stolen = 0, holes = 0;
    for (let i = 0; i < res * res; i++) {
        const o = i * 4;
        const baseOut = cellOutput(baseline[o], baseline[o + 1], baseline[o + 2], elapsed);
        if (baseOut <= 0.05) continue;
        litChecked++;
        if (Math.abs(data[o] - baseline[o]) > 1e-4) stolen++;
        if (cellOutput(data[o], data[o + 1], data[o + 2], elapsed) <= 1e-4) holes++;
    }
    assert(litChecked >= 20, `retouch: мало проверяемых светящихся клеток (${litChecked})`);
    assert(stolen === 0, `retouch: вторая сессия украла ${stolen} ещё светящихся клеток (шахматка/дыры)`);
    assert(holes === 0, `retouch: ${holes} видимых дыр в ещё живой заливке`);
    field.dispose();
}

// 4c. Слабый МЕРЦАЮЩИЙ контакт (паузы > SOURCE_REARM_TIME => новая сессия каждые
//     ~0.25 c) обязан давать СПЛОШНУЮ растущую заливку, а не цепочку крошечных
//     оборванных волн (живой дамп пользователя: клочки по 1-3 клетки разного
//     возраста вдоль пути). Причина была в _queueEvent: новая сессия глобально
//     перехватывала traversal-владение и убивала расползание предыдущей волны.
function testFlutterSessionsProduceContinuousFill() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    let elapsed = 0;
    // Стационарное «еле касание»: одна вспышка на 0.25 c (пауза > 0.16 => каждая
    // вспышка = новая сессия) почти в одной точке. Шаг волны = 0.0625 c/клетку,
    // 0.25 c = ровно 4 клетки — кольца соседних сессий приходят одновременно и
    // старый глобальный epoch-перехват выбивал события старой волны с гонкой.
    let burst = 0;
    while (elapsed < 1.5) {
        const inBurst = Math.floor(elapsed / 0.25);
        const seeds = elapsed - inBurst * 0.25 < step * 0.9
            ? [(inBurst % 2) * 0.3 - 0.15, 0, 0.22, 0]
            : [];
        if (seeds.length) burst = inBurst;
        field.update(makeInput(elapsed, seeds, config));
        elapsed += step;
    }
    // Дать первой волне время идти (её никто не должен был оборвать).
    while (elapsed < 2.2) { field.update(makeInput(elapsed, [], config)); elapsed += step; }

    const data = texData(field);
    const res = field.resolution;
    const active: number[] = [];
    const lit = new Uint8Array(res * res);
    for (let i = 0; i < res * res; i++) {
        const o = i * 4;
        const v = cellOutput(data[o], data[o + 1], data[o + 2], elapsed);
        if (v > 1e-4) { lit[i] = 1; active.push(i); }
    }
    // 8-связные компоненты активной области.
    const seen = new Uint8Array(res * res);
    let components = 0;
    for (const start of active) {
        if (seen[start]) continue;
        components++;
        const stack = [start]; seen[start] = 1;
        while (stack.length) {
            const i = stack.pop()!;
            const x = i % res, z = (i / res) | 0;
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dz) continue;
                const nx = x + dx, nz = z + dz;
                if (nx < 0 || nx >= res || nz < 0 || nz >= res) continue;
                const ni = nz * res + nx;
                if (lit[ni] && !seen[ni]) { seen[ni] = 1; stack.push(ni); }
            }
        }
    }
    assert(burst >= 4, `flutter: должно быть несколько сессий (bursts=${burst + 1})`);
    // Эталон: одна непрерванная волна того же возраста/конфига из одной точки.
    const ref = new GrassPulsePropagationField();
    let refElapsed = 0;
    while (refElapsed < 0.2) { ref.update(makeInput(refElapsed, [0, 0, 0.22, 0], config)); refElapsed += step; }
    while (refElapsed < elapsed) { ref.update(makeInput(refElapsed, [], config)); refElapsed += step; }
    const refData = texData(ref);
    let refActive = 0;
    for (let i = 0; i < res * res; i++) {
        const o = i * 4;
        if (cellOutput(refData[o], refData[o + 1], refData[o + 2], refElapsed) > 1e-4) refActive++;
    }
    ref.dispose();
    // На баге: события старых волн выпадают в гонке epoch-перехвата — заливка
    // рвётся на клочки/сильно отстаёт от эталона. После фикса: фронты
    // сосуществуют, покрытие сопоставимо с непрерванной волной.
    assert(components === 1, `flutter: заливка порвана на ${components} клочков (обрыв волн новой сессией)`);
    assert(
        active.length >= refActive * 0.8,
        `flutter: мерцающие сессии затормозили волну (active=${active.length} vs эталон=${refActive})`,
    );
    field.dispose();
}

// 4d. Решётка «шахматки» (живой дамп пользователя: = + = + через клетку):
//     два касания с РАЗНЫМ давлением подряд (пауза > SOURCE_REARM => разные
//     сессии) делят территорию по «чей приход раньше», а граница равного
//     прихода на 8-связной сетке — дизеренная полоса: владение чередуется по
//     клеткам, и разная сила сессий рисует решётку. Быстрый re-arm обязан
//     наследовать силу прежней сессии; новая сила — только после паузы.
function testRapidResessionsKeepUniformStrength() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    let elapsed = 0;
    // Сессия A: слабое касание. Птица летит БЫСТРЕЕ волны (реальный полёт),
    // поэтому следующая сессия выигрывает переднюю область по arrival.
    elapsed = drive(field, config, 2, elapsed, step, () => [-1.5, 0, 0.22, 0]);
    // Пауза 0.25 c (> 0.16) => сессия закрыта.
    elapsed = drive(field, config, 5, elapsed, step, () => []);
    // Сессия B впереди по курсу, давление другое.
    elapsed = drive(field, config, 2, elapsed, step, () => [1.6, 0.2, 0.6, 0]);
    while (elapsed < 1.6) { field.update(makeInput(elapsed, [], config)); elapsed += step; }

    const data = texData(field);
    const res = field.resolution;
    // Метрика решётки по СИЛЕ: достигнутая клетка, чья strength отличается от
    // >= 3 из 4 достигнутых соседей = дизер владения с разной яркостью.
    let lattice = 0, reached = 0;
    const strengthSet = new Set<number>();
    for (let z = 1; z < res - 1; z++) for (let x = 1; x < res - 1; x++) {
        const i = z * res + x, o = i * 4;
        if (data[o] < 0 || data[o + 1] <= 1e-5) continue;
        reached++;
        strengthSet.add(Math.round(data[o + 1] * 1e4) / 1e4);
        let diff = 0, neighbors = 0;
        for (const d of [-1, 1, -res, res]) {
            const q = (i + d) * 4;
            if (data[q] < 0 || data[q + 1] <= 1e-5) continue;
            neighbors++;
            if (Math.abs(data[q + 1] - data[o + 1]) > 0.05) diff++;
        }
        if (neighbors === 4 && diff >= 3) lattice++;
    }
    assert(reached > 200, `lattice: волна не разлилась (${reached})`);
    assert(
        strengthSet.size === 1,
        `lattice: быстрые сессии обязаны наследовать силу, а несут разные ${JSON.stringify(Array.from(strengthSet))}`,
    );
    assert(lattice === 0, `lattice: ${lattice} клеток-решётки (соседние сессии с разной силой чередуются)`);
    field.dispose();
}

// 4e. «Держится, пока трогаешь»: при НЕПРЕРЫВНОМ (пусть мерцающем) контакте
//     на месте уже залитые клетки не имеют права гаснуть. Раньше каждое
//     поколение-сессия гасло целиком по своему глобальному фейду прямо под
//     продолжающимся касанием, а перезахват писал БУДУЩИЙ arrival (тьма до
//     прихода фронта) — суперпозиция поколений давала муар из колец
//     (живой дамп пользователя: дуги «свет/ноль» при hover-касании).
function testHeldContactKeepsFillLit() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    let elapsed = 0;
    // Мерцающий hover: вспышка каждые 0.25 c (новая сессия каждый раз), точка
    // почти на месте. fadeStart = reach/speed + max(travel,fadeIn) = 2.55 c —
    // держим контакт дольше (3.4 c), чтобы старшие поколения дошли до release.
    let snapshot: Float32Array | null = null;
    let litAtSnapshot = 0;
    let frame = 0;
    while (elapsed < 3.4) {
        // Вспышка каждый 5-й кадр (ровно 0.25 c при step 0.05): счётчик кадров,
        // а не остаток по float-времени — иначе накопление 0.05 сбивает окно.
        const seeds = frame % 5 === 0
            ? [(((frame / 5) % 2) * 0.3 - 0.15), 0, 0.3, 0]
            : [];
        field.update(makeInput(elapsed, seeds, config));
        elapsed += step; frame++;
        if (!snapshot && elapsed >= 2.0) {
            snapshot = texData(field).slice();
            const res0 = field.resolution;
            for (let i = 0; i < res0 * res0; i++) {
                if (cellOutput(snapshot[i * 4], snapshot[i * 4 + 1], snapshot[i * 4 + 2], elapsed) > 0.05) litAtSnapshot++;
            }
        }
    }
    assert(snapshot !== null && litAtSnapshot >= 100, `held: мало залитых клеток на снимке (${litAtSnapshot})`);
    // Контакт всё ещё продолжается (последняя вспышка < 0.25 c назад): всё, что
    // было залито при t=2.0, обязано светиться и сейчас.
    const data = texData(field);
    const res = field.resolution;
    let wentDark = 0;
    for (let i = 0; i < res * res; i++) {
        const o = i * 4;
        const wasLit = cellOutput(snapshot![o], snapshot![o + 1], snapshot![o + 2], 2.0) > 0.05;
        if (!wasLit) continue;
        if (cellOutput(data[o], data[o + 1], data[o + 2], elapsed) <= 1e-4) wentDark++;
    }
    assert(wentDark === 0, `held: ${wentDark} клеток погасло ПОД продолжающимся контактом (муар поколений)`);
    field.dispose();
}

// 4f. Удержание НЕ копит поле: держится только зона текущего касания (диск
//     reach вокруг последнего seed). Хвост позади непрерывного полёта обязан
//     гаснуть штатно. Иначе при автополёте (контакт почти всегда жив)
//     удержание всего окна копило вечно живое поле часами: в микропаузы
//     контакта вся громада разом гасла/перезахватывалась => накопительная
//     мозаика, плюс full-window скан 61k клеток на каждом 30 Гц тике.
function testTrailBehindFadesWhileFlying() {
    const config = { ...makeConfig(), radius: 3, life: 2 };  // reach = min(3, 8) = 3
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    let elapsed = 0;
    // Непрерывный контакт (seed каждый кадр — сессия не закрывается), птица
    // летит по X со скоростью 1 u/s от -3 к +3 за 6 секунд.
    while (elapsed < 6.0) {
        field.update(makeInput(elapsed, [-3 + elapsed, 0, 0.3, 0], config));
        elapsed += step;
    }
    // Контакт продолжается у x ~ +3. Хвост у x <= -2.25 давно вне зоны касания
    // (дальше reach от всех поздних seed) и обязан быть полностью погасшим:
    // fadeStart = reach/speed + max(travel, fadeIn) = 1.3, full release = 2.2 c.
    const data = texData(field);
    const res = field.resolution;
    const cell = WINDOW / res, minX = CENTER_X - WINDOW * 0.5;
    let tailLit = 0, tailChecked = 0;
    for (let i = 0; i < res * res; i++) {
        const x = minX + ((i % res) + 0.5) * cell;
        if (x > -2.25) continue;
        const o = i * 4;
        if (data[o] < 0 || data[o + 1] <= 1e-5) continue;
        tailChecked++;
        // выход по модели рендера с ТЕКУЩИМИ конфиг-таймингами
        const sa = Math.max(0, elapsed - data[o]) + data[o + 2] / config.speed;
        const fs = Math.min(config.radius, config.speed * config.life) / config.speed
            + Math.max(TRAVEL, config.fade_in_time);
        const gf = sa <= fs ? 1 : Math.max(0, 1 - (sa - fs) / config.release_time);
        if (gf > 0.05) tailLit++;
    }
    assert(tailChecked >= 20, `trail-fade: хвост не был залит (${tailChecked})`);
    assert(
        tailLit === 0,
        `trail-fade: ${tailLit} клеток хвоста всё ещё держатся при контакте далеко впереди (накопление поля)`,
    );
    field.dispose();
}

// 4g. Удержание НЕ воскрешает погасшие клетки: pin действует только в узком
//     catch-up окне у порога фейда. Возврат птицы в давно погасшую зону не
//     имеет права мгновенно вздёрнуть древние клетки на полную яркость (без
//     reveal) — их перезажигает только настоящий новый фронт волны. Иначе
//     внутри зоны касания чередуются «воскрешённые полные» и тёмные клетки —
//     жёсткая шахматка полный/ноль (живой дамп: @ через клетку).
function testHoldDoesNotResurrectReleasedCells() {
    const config = makeConfig();
    const field = new GrassPulsePropagationField();
    const step = 0.05;
    // Сессия A: заливка у центра, затем полное затухание.
    let elapsed = drive(field, config, 4, 0, step, () => [0, 0, 0.6, 0]);
    while (elapsed < FADE_START_AGE + RELEASE + 0.8) {
        field.update(makeInput(elapsed, [], config));
        elapsed += step;
    }
    {
        const data = texData(field);
        const res = field.resolution;
        let lit = 0;
        for (let i = 0; i < res * res; i++) {
            if (cellOutput(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], elapsed) > 1e-4) lit++;
        }
        assert(lit === 0, `resurrect: перед повторным касанием всё должно погаснуть (lit=${lit})`);
    }
    // Повторное касание рядом: 0.15 c контакта. Новый фронт успевает пройти
    // только speed*0.15 = 0.6 world (~2-3 клетки радиуса).
    const retouchStart = elapsed;
    let frame = 0;
    while (elapsed < retouchStart + 0.15) {
        field.update(makeInput(elapsed, frame % 2 === 0 ? [0.3, 0, 0.6, 0] : [], config));
        elapsed += step; frame++;
    }
    const data = texData(field);
    const res = field.resolution;
    let lit = 0;
    for (let i = 0; i < res * res; i++) {
        if (cellOutput(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], elapsed) > 0.05) lit++;
    }
    // Радиус нового фронта ~0.6+2 клетки запаса => площадь << 80 клеток.
    // На resurrect-баге pin мгновенно поднимал СОТНИ древних клеток.
    assert(lit <= 80, `resurrect: ${lit} клеток вспыхнули мгновенно при повторном касании (воскрешение погасших pin-ом)`);
    field.dispose();
}

// 4h. Точность обхода на ПОЗДНЕМ игровом времени: arrival — абсолютные секунды,
//     и очередь обхода обязана хранить их в Float64. С Float32 после ~3 минут
//     (точность f32 ~2e-5 на 300 c > EPS 1e-5) запись округлялась вниз и
//     валидные события выбрасывались как «протухшие»: клетка получала
//     queuedEpoch, но НИКОГДА не заявлялась — вечные «надгробия»-решётка
//     (живой дамп пользователя: неДостигнута=79, qe=7, qaRel<0, heap=0;
//     повторялось стабильно через 5-10 минут игры).
function testLateGameTraversalPrecision() {
    const config = makeConfig();
    for (const base of [300, 600, 1800]) {
        const field = new GrassPulsePropagationField();
        const step = 0.05;
        let elapsed = base;
        // Одна свежая волна по нетронутым клеткам на позднем времени.
        while (elapsed < base + 0.3) {
            field.update(makeInput(elapsed, [0, 0, 0.5, 0], config));
            elapsed += step;
        }
        while (elapsed < base + 4) {
            field.update(makeInput(elapsed, [], config));
            elapsed += step;
        }
        const data = texData(field);
        const res = field.resolution;
        const qe = (field as unknown as { _queuedEpoch: Uint32Array })._queuedEpoch;
        const qa = (field as unknown as { _queuedArrival: Float64Array })._queuedArrival;
        const mask = (field as unknown as { _mask: Uint8Array })._mask;
        let tombstones = 0, reached = 0;
        for (let i = 0; i < res * res; i++) {
            if (mask[i] === 0) continue;
            if (data[i * 4] >= 0) { reached++; continue; }
            if (qe[i] > 0 && qa[i] < elapsed - 1) tombstones++;
        }
        field.dispose();
        assert(reached >= 200, `late-game(base=${base}): волна не разлилась (${reached})`);
        assert(
            tombstones === 0,
            `late-game(base=${base}): ${tombstones} надгробий обхода (события потеряны из-за точности времени)`,
        );
    }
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
testWeakRetouchDoesNotStealLitCells();
testFlutterSessionsProduceContinuousFill();
testRapidResessionsKeepUniformStrength();
testHeldContactKeepsFillLit();
testTrailBehindFadesWhileFlying();
testHoldDoesNotResurrectReleasedCells();
testLateGameTraversalPrecision();
testPressureRangeIsLaunchThresholdOnly();
testNewSessionDoesNotEraseOldWave();

console.log("GrassPulsePropagationField tests passed");
