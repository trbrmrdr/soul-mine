const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const {
    WIND_DISSOLVE_DEFAULTS,
    normalizeWindDissolveConfig,
    resolveWindDissolveTimeline,
    windDissolveDirectionVector,
    windDissolveProgressAt,
} = require("../WindDissolveMath.ts");

test("wind dissolve config нормализует GUI-поля и не принимает случайный цвет", () => {
    const config = normalizeWindDissolveConfig({
        lifetimeMs: -1,
        speed: 200,
        directionDeg: -90,
        noiseScale: 0,
        turbulence: 4,
        smear: -2,
        edgeSoftness: 9,
        color: "not-a-color",
    });

    assert.equal(config.lifetimeMs, 16);
    assert.equal(config.speed, 20);
    assert.equal(config.directionDeg, 270);
    assert.equal(config.noiseScale, 0.25);
    assert.equal(config.turbulence, 1);
    assert.equal(config.smear, 0);
    assert.equal(config.edgeSoftness, 0.25);
    assert.equal(config.color, WIND_DISSOLVE_DEFAULTS.color);
});

test("directionDeg превращается в детерминированный единичный вектор", () => {
    const [x, y] = windDissolveDirectionVector(90);
    assert.ok(Math.abs(x) < 1e-12);
    assert.ok(Math.abs(y - 1) < 1e-12);
    assert.deepEqual(windDissolveDirectionVector(Number.NaN), windDissolveDirectionVector(12));
});

test("out timeline растворяет только старый кадр", () => {
    assert.deepEqual(resolveWindDissolveTimeline(0, "out"), {
        progress: 0,
        oldDissolve: 0,
        newReveal: 0,
    });
    assert.deepEqual(resolveWindDissolveTimeline(1, "out"), {
        progress: 1,
        oldDissolve: 1,
        newReveal: 0,
    });
});

test("old-to-new timeline перекрывает две краски и заканчивается новым кадром", () => {
    const start = resolveWindDissolveTimeline(0, "old-to-new");
    const middle = resolveWindDissolveTimeline(0.5, "old-to-new");
    const end = resolveWindDissolveTimeline(1, "old-to-new");

    assert.deepEqual(start, { progress: 0, oldDissolve: 0, newReveal: 0 });
    assert.ok(middle.oldDissolve > 0 && middle.oldDissolve < 1);
    assert.ok(middle.newReveal > 0 && middle.newReveal < 1);
    assert.ok(Math.abs(middle.oldDissolve - middle.newReveal) < 1e-12);
    assert.deepEqual(end, { progress: 1, oldDissolve: 1, newReveal: 1 });
});

test("in timeline проявляет только новый кадр из полностью закрытого cover", () => {
    const start = resolveWindDissolveTimeline(0, "in");
    const middle = resolveWindDissolveTimeline(0.5, "in");
    const end = resolveWindDissolveTimeline(1, "in");

    assert.deepEqual(start, { progress: 0, oldDissolve: 1, newReveal: 0 });
    assert.equal(middle.oldDissolve, 1);
    assert.ok(middle.newReveal > 0 && middle.newReveal < 1);
    assert.deepEqual(end, { progress: 1, oldDissolve: 1, newReveal: 1 });
});

test("RAF progress ограничен длительностью и не зависит от количества кадров", () => {
    assert.equal(windDissolveProgressAt(-10, 1000), 0);
    assert.equal(windDissolveProgressAt(250, 1000), 0.25);
    assert.equal(windDissolveProgressAt(2000, 1000), 1);
});

test("shader/runtime не используют Math.random", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../WindDissolveEffect.ts"), "utf8");
    assert.doesNotMatch(source, /Math\.random/);
    assert.match(source, /new WebGLRenderer/);
    assert.match(source, /requestAnimationFrame/);
});
