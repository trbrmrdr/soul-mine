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

const { GrassPulsePropagationField } = require("../GrassPulsePropagationField.ts");

const islandConfig = {
    enabled: true,
    radius: 6,
    speed: 20,
    life: 1,
    fade: 0.9,
    connect: 0.12,
    mix: 0.8,
    debug_map_enabled: true,
    debug_channels: {
        passable: true,
        reachable: true,
        seed: true,
        frontier: true,
        active: true,
    },
};

test("Island Influence распространяется только по связной production-маске", () => {
    const field = new GrassPulsePropagationField();
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 8,
        chunkSize: 2,
        samplesPerChunk: 4,
        maskKey: "two-islands",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config: islandConfig,
        sampleEffectiveDensity: (x) => Math.abs(x) < 0.55 ? 0 : 1,
    };

    field.update({
        ...common,
        elapsed: 0,
        seeds: [-1.25, 0.25, 1, 0],
    });
    field.update({
        ...common,
        elapsed: 0.5,
        seeds: [],
    });

    const sourceIsland = field.sampleDebugPacked(-1.25, 0.25);
    const disconnectedIsland = field.sampleDebugPacked(1.25, 0.25);

    assert.equal(field.ready, true);
    assert.equal(sourceIsland & 1, 1, "source cell belongs to the production mask");
    assert.equal(sourceIsland & 8, 8, "source island is reachable from the seed");
    assert.ok(((sourceIsland >>> 8) & 255) > 0, "source island receives shader output");
    assert.equal(disconnectedIsland & 1, 1, "second island is present in the same density map");
    assert.equal(disconnectedIsland & 8, 0, "zero-density gap blocks debug reachability");
    assert.equal((disconnectedIsland >>> 8) & 255, 0, "zero-density gap blocks production propagation");

    field.reset();
    assert.equal(field.ready, false);
    assert.equal(field.texture.name, "grass_pulse_spread_empty");
    assert.equal(field.getDebugSnapshot(), null);
    field.dispose();
});

test("Island Influence не переносит seed из пустоты на соседний остров", () => {
    const field = new GrassPulsePropagationField();
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 8,
        chunkSize: 2,
        samplesPerChunk: 4,
        maskKey: "contact-gap",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config: islandConfig,
        sampleEffectiveDensity: (x) => x > 0.5 ? 1 : 0,
    };

    field.update({
        ...common,
        elapsed: 0,
        seeds: [0.25, 0.25, 1, 0],
    });

    assert.equal(field.debugState.spread_seed_cells, 0, "empty contact cell rejects the seed");
    assert.equal(
        (field.sampleDebugPacked(0.75, 0.25) >>> 8) & 255,
        0,
        "nearby passable grass stays inactive until direct contact",
    );
    field.dispose();
});

test("Island D не удерживает debug arrays после выключения", () => {
    const field = new GrassPulsePropagationField();
    field.update({
        elapsed: 0,
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 4,
        chunkSize: 2,
        samplesPerChunk: 2,
        maskKey: "debug-on",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        seeds: [0.5, 0.5, 1, 0],
        config: islandConfig,
        sampleEffectiveDensity: () => 1,
    });
    assert.notEqual(field.getDebugSnapshot(), null);

    field.update({
        elapsed: 0.05,
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 4,
        chunkSize: 2,
        samplesPerChunk: 2,
        maskKey: "debug-on",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        seeds: [],
        config: { ...islandConfig, debug_map_enabled: false },
        sampleEffectiveDensity: () => 1,
    });

    assert.equal(field.ready, true, "production field stays alive while Island is enabled");
    assert.equal(field.getDebugSnapshot(), null, "debug view is released independently");
    field.dispose();
});

test("Island Influence распространяется симметрично по восьми соседям", () => {
    const field = new GrassPulsePropagationField();
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 4,
        chunkSize: 2,
        samplesPerChunk: 2,
        maskKey: "eight-neighbors",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config: islandConfig,
        sampleEffectiveDensity: () => 1,
    };

    field.update({ ...common, elapsed: 0, seeds: [-0.5, -0.5, 1, 0] });
    field.update({ ...common, elapsed: 0.08, seeds: [] });

    const neighbors = [
        [-1.5, -0.5], [0.5, -0.5], [-0.5, -1.5], [-0.5, 0.5],
        [-1.5, -1.5], [0.5, -1.5], [-1.5, 0.5], [0.5, 0.5],
    ];
    neighbors.forEach(([x, z]) => {
        const packed = field.sampleDebugPacked(x, z);
        assert.ok(((packed >>> 8) & 255) > 0, `neighbor ${x},${z} receives production output`);
    });
    field.dispose();
});

test("Island Influence заранее хранит arrival и не включает будущую клетку скачком CPU", () => {
    const field = new GrassPulsePropagationField();
    const config = {
        ...islandConfig,
        radius: 4,
        speed: 1,
        life: 4,
    };
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 4,
        chunkSize: 2,
        samplesPerChunk: 2,
        maskKey: "future-arrival",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config,
        sampleEffectiveDensity: () => 1,
    };
    const futureCell = [0.5, -0.5];

    field.update({ ...common, elapsed: 0, seeds: [-0.5, -0.5, 1, 0] });
    const snapshot = field.getDebugSnapshot();
    const cellSize = snapshot.worldSize / snapshot.resolution;
    const futureX = Math.floor((futureCell[0] - snapshot.centerFieldX + snapshot.worldSize * 0.5) / cellSize);
    const futureZ = Math.floor((futureCell[1] - snapshot.centerFieldZ + snapshot.worldSize * 0.5) / cellSize);
    const futureIndex = futureZ * snapshot.resolution + futureX;
    assert.ok(Math.abs(field.texture.image.data[futureIndex * 4] - 1) < 1e-6, "arrival is scheduled up front");
    assert.equal((field.sampleDebugPacked(...futureCell) >>> 8) & 255, 0, "future cell is still visually off");

    field.update({ ...common, elapsed: 0.5, seeds: [] });
    assert.equal((field.sampleDebugPacked(...futureCell) >>> 8) & 255, 0, "cell stays off before arrival");

    field.update({ ...common, elapsed: 1.05, seeds: [] });
    assert.ok(((field.sampleDebugPacked(...futureCell) >>> 8) & 255) > 0, "elapsed time activates the scheduled cell");
    field.dispose();
});
