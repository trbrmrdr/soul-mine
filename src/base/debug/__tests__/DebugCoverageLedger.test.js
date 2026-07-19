const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const { auditDebugCoverageLedger } = require("../DebugCoverageLedger.ts");

function setMeta() {
    return {
        ownerId: "owner",
        items: [
            { key: "velocity", kind: "vector" },
            { key: "takeoff_phase", kind: "phase" },
        ],
    };
}

test("coverage: полный ledger проходит аудит", () => {
    const result = auditDebugCoverageLedger({
        ownerId: "owner",
        entries: [
            {
                field: "motion.velocity",
                consumer: "HeroMotion.finishFrame",
                datum: "velocity",
                backend: "gizmo",
                status: "active",
            },
            {
                field: "motion.takeoff.duration",
                consumer: "HeroMotion.updateTakeoff",
                datum: "takeoff_phase",
                backend: "gizmo",
                status: "dependent",
                note: "duration нормализует общую фазу takeoff",
            },
            {
                field: "motion.legacy_boost",
                consumer: null,
                datum: null,
                backend: "none",
                status: "legacy",
            },
        ],
    }, setMeta(), {
        expectedFields: ["motion.velocity", "motion.takeoff.duration", "motion.legacy_boost"],
    });
    assert.equal(result.valid, true);
    assert.deepEqual(result.issues, []);
});

test("coverage: неизвестные/пропущенные связи видны одним отчётом", () => {
    const result = auditDebugCoverageLedger({
        ownerId: "wrong_owner",
        entries: [
            { field: "a", consumer: null, datum: "missing", backend: "gizmo", status: "active" },
            { field: "a", consumer: "runtime", datum: null, backend: "monitor", status: "unused" },
        ],
    }, setMeta(), { expectedFields: ["a", "b"] });

    assert.equal(result.valid, false);
    const codes = new Set(result.issues.map((issue) => issue.code));
    assert.equal(codes.has("owner_mismatch"), true);
    assert.equal(codes.has("duplicate_field"), true);
    assert.equal(codes.has("missing_consumer"), true);
    assert.equal(codes.has("unknown_datum"), true);
    assert.equal(codes.has("unexpected_runtime_reference"), true);
    assert.equal(codes.has("missing_field"), true);
    assert.equal(codes.has("uncovered_datum"), true);
});

test("coverage: duplicate metadata key не скрывается Set-ом", () => {
    const meta = setMeta();
    meta.items.push({ key: "velocity", kind: "scalar" });
    const result = auditDebugCoverageLedger({
        ownerId: "owner",
        entries: [
            { field: "motion.velocity", consumer: "runtime", datum: "velocity", backend: "gizmo", status: "active" },
            { field: "motion.takeoff", consumer: "runtime", datum: "takeoff_phase", backend: "gizmo", status: "active" },
        ],
    }, meta);
    assert.equal(result.valid, false);
    assert.equal(result.issues.some((issue) => issue.code === "duplicate_datum"), true);
});

test("coverage: monitor/info не обязаны создавать ложный world datum", () => {
    const result = auditDebugCoverageLedger({
        ownerId: "owner",
        entries: [
            { field: "budget", consumer: "runtime", datum: null, backend: "monitor", status: "active" },
            { field: "curve", consumer: "runtime", datum: null, backend: "info", status: "dependent" },
            { field: "velocity", consumer: "runtime", datum: "velocity", backend: "gizmo", status: "active" },
            { field: "takeoff", consumer: "runtime", datum: "takeoff_phase", backend: "gizmo", status: "active" },
        ],
    }, setMeta());
    assert.equal(result.valid, true);
});
