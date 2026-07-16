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

const {
    SUNFLY_CLOUD_FIELD_OWNER,
    SUNFLY_SKY_TIME_HOUR_PATH,
    SunFlyUnrealConfigProjection,
} = require("../SunFlyUnrealConfigProjection.ts");

class FakeClient {
    constructor() {
        this.listener = null;
        this.proposals = [];
    }

    subscribe(listener) {
        this.listener = listener;
        return () => { this.listener = null; };
    }

    proposePatch(changes) {
        this.proposals.push(changes);
        return `mutation-${this.proposals.length}`;
    }

    emit(event) {
        this.listener?.(event);
    }
}

function createHarness() {
    const client = new FakeClient();
    const config = { sky_time: { hour: 3 } };
    let refreshes = 0;
    const projection = new SunFlyUnrealConfigProjection({
        client,
        cloudFieldConfig: config,
        refreshGui: () => { refreshes += 1; },
    });
    projection.attach();
    return { client, config, projection, get refreshes() { return refreshes; } };
}

const authoritativeChange = (value) => ({
    ownerId: SUNFLY_CLOUD_FIELD_OWNER,
    op: "replace",
    path: SUNFLY_SKY_TIME_HOUR_PATH,
    value,
});

test("snapshot establishes the Unreal-authoritative browser value", () => {
    const harness = createHarness();
    harness.client.emit({
        type: "snapshot",
        snapshot: {
            projectId: "sun-fly",
            revision: 4,
            owners: {
                [SUNFLY_CLOUD_FIELD_OWNER]: { sky_time: { hour: 16.34 } },
            },
        },
    });
    assert.equal(harness.projection.authoritativeHour, 16.34);
    assert.equal(harness.config.sky_time.hour, 16.34);
    assert.equal(harness.refreshes, 1);
});

test("Tweakpane draft is rolled back until authoritative ack", () => {
    const harness = createHarness();
    harness.client.emit({
        type: "snapshot",
        snapshot: {
            projectId: "sun-fly",
            revision: 4,
            owners: {
                [SUNFLY_CLOUD_FIELD_OWNER]: { sky_time: { hour: 16.34 } },
            },
        },
    });
    harness.config.sky_time.hour = 18.507;
    const mutationId = harness.projection.proposeSkyTimeHourDraft(18.507);

    assert.equal(mutationId, "mutation-1");
    assert.equal(harness.config.sky_time.hour, 16.34);
    assert.deepEqual(harness.client.proposals[0], [authoritativeChange(18.507)]);

    harness.client.emit({
        type: "applied",
        message: { changes: [authoritativeChange(18.51)] },
    });
    assert.equal(harness.projection.authoritativeHour, 18.51);
    assert.equal(harness.config.sky_time.hour, 18.51);
});

test("rejection restores the last ack and changed broadcasts update it", () => {
    const harness = createHarness();
    harness.client.emit({
        type: "snapshot",
        snapshot: {
            projectId: "sun-fly",
            revision: 1,
            owners: {
                [SUNFLY_CLOUD_FIELD_OWNER]: { sky_time: { hour: 8 } },
            },
        },
    });
    harness.config.sky_time.hour = 9;
    harness.client.emit({ type: "rejected", message: { changes: [] } });
    assert.equal(harness.config.sky_time.hour, 8);

    harness.client.emit({
        type: "changed",
        message: { changes: [authoritativeChange(10.25)] },
    });
    assert.equal(harness.projection.authoritativeHour, 10.25);
    assert.equal(harness.config.sky_time.hour, 10.25);
});

test("draft cannot be sent before a valid Unreal snapshot", () => {
    const harness = createHarness();
    assert.throws(() => harness.projection.proposeSkyTimeHourDraft(5), /before the Unreal snapshot/);
    assert.throws(() => harness.projection.proposeSkyTimeHourDraft(Number.NaN), /must be finite/);
    assert.equal(harness.client.proposals.length, 0);
});
