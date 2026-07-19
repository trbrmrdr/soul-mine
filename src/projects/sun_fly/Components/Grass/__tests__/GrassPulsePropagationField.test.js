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
    fade_in_time: 0.25,
    end_falloff_width: 3,
    release_time: 0.9,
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

test("рост radius сохраняет залитый цвет и продолжает волну", () => {
    const field = new GrassPulsePropagationField();
    const config = { ...islandConfig, radius: 1.2, speed: 20, life: 4 };
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 8,
        chunkSize: 2,
        samplesPerChunk: 4,
        maskKey: "radius-no-wipe",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config,
        sampleEffectiveDensity: () => 1,
    };
    const near = [0.75, 0.25];
    const far = [3.25, 0.25];

    field.update({ ...common, elapsed: 0, seeds: [0.25, 0.25, 1, 0] });
    field.update({ ...common, elapsed: 0.05, seeds: [] });
    field.update({ ...common, elapsed: 0.1, seeds: [] });
    assert.ok(((field.sampleDebugPacked(...near) >>> 8) & 255) > 0, "near cell is painted");
    assert.equal((field.sampleDebugPacked(...far) >>> 8) & 255, 0, "far cell is beyond the small radius");

    const grown = { ...config, radius: 8 };
    field.update({ ...common, config: grown, elapsed: 0.15, seeds: [] });
    assert.ok(
        ((field.sampleDebugPacked(...near) >>> 8) & 255) > 0,
        "radius change must not wipe already painted cells",
    );

    field.update({ ...common, config: grown, elapsed: 0.2, seeds: [] });
    field.update({ ...common, config: grown, elapsed: 0.25, seeds: [] });
    assert.ok(
        ((field.sampleDebugPacked(...far) >>> 8) & 255) > 0,
        "grown radius continues the wave from live cells",
    );
    field.dispose();
});

test("кламп разрешения сохраняет кратность чанку и сдвиг окна не стирает волну", () => {
    const { NearestFilter } = require("three");
    const field = new GrassPulsePropagationField();
    const config = { ...islandConfig, speed: 20 };
    const common = {
        windowCenterZ: 0,
        windowSize: 62,
        chunkSize: 1,
        samplesPerChunk: 8,
        maskKey: "clamped-shift",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config,
        sampleEffectiveDensity: () => 1,
    };
    const painted = [0.625, 0.125];

    field.update({ ...common, windowCenterX: 0, elapsed: 0, seeds: [0.125, 0.125, 1, 0] });
    assert.equal(field.resolution % 62, 0, "resolution stays a multiple of window chunks under the cap");
    assert.equal(field.texture.minFilter, NearestFilter, "arrival texture must not be linearly filtered");
    field.update({ ...common, windowCenterX: 0, elapsed: 0.05, seeds: [] });
    assert.ok(((field.sampleDebugPacked(...painted) >>> 8) & 255) > 0, "cell is painted before the shift");

    const resolutionBefore = field.resolution;
    field.update({ ...common, windowCenterX: 1, elapsed: 0.1, seeds: [] });
    assert.equal(field.resolution, resolutionBefore, "chunk shift keeps the grid layout");
    assert.ok(
        ((field.sampleDebugPacked(...painted) >>> 8) & 255) > 0,
        "one-chunk window shift must keep the painted wave",
    );
    field.dispose();
});

test("Island shader вычисляет выход в центрах клеток, а не фильтрует arrival", () => {
    const grassVertexShader = fs.readFileSync(
        require.resolve("../../shaders/grass/vertex.glsl"),
        "utf8",
    );
    assert.match(
        grassVertexShader,
        /islandSpreadOutputAt\s*\(/,
        "spread output must be evaluated per cell center and interpolated afterwards",
    );
    assert.doesNotMatch(
        grassVertexShader,
        /texture2D\s*\(\s*uInteractionPulseSpreadMap\s*,\s*interactionUv\s*\)/,
        "direct linear sampling of the arrival map lights grass before the front arrives",
    );
    assert.match(grassVertexShader, /pathDistance\s*=\s*max\(0\.0,\s*state\.b\)/);
    assert.match(grassVertexShader, /activation\s*=\s*fadeInTime/);
    assert.match(grassVertexShader, /\(reach\s*-\s*pathDistance\)\s*\/\s*endFalloff/);
});

test("внешний spatial falloff уменьшает максимум без жёсткого обрыва", () => {
    const field = new GrassPulsePropagationField();
    const config = {
        ...islandConfig,
        radius: 4,
        speed: 20,
        life: 1,
        fade_in_time: 0,
        end_falloff_width: 2,
        release_time: 10,
    };
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 8,
        chunkSize: 2,
        samplesPerChunk: 4,
        maskKey: "edge-falloff",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.1,
        pulseSoftness: 0.1,
        config,
        sampleEffectiveDensity: () => 1,
    };

    field.update({ ...common, elapsed: 0, seeds: [-3.25, 0.25, 1, 0] });
    field.update({ ...common, elapsed: 0.4, seeds: [] });

    const full = (field.sampleDebugPacked(-1.75, 0.25) >>> 8) & 255;
    const edge = (field.sampleDebugPacked(-0.25, 0.25) >>> 8) & 255;
    const boundary = (field.sampleDebugPacked(0.75, 0.25) >>> 8) & 255;
    assert.ok(full > edge, "inside full reach the attainable color is stronger");
    assert.ok(edge > 0, "the outer band remains partially visible");
    assert.equal(boundary, 0, "the exact maximum reach resolves to zero without a hard colored rim");
    field.dispose();
});

test("Space: cells_per_chunk и reach попадают в debug-состояние и snapshot", () => {
    const field = new GrassPulsePropagationField();
    const config = { ...islandConfig, radius: 6, speed: 2, life: 1 };
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 8,
        chunkSize: 2,
        samplesPerChunk: 6,
        maskKey: "space-monitors",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config,
        sampleEffectiveDensity: () => 1,
    };

    field.update({ ...common, elapsed: 0, seeds: [0.5, 0.5, 1, 0] });
    assert.equal(field.resolution, 24, "resolution = window chunks x cells per chunk");
    assert.equal(field.debugState.spread_window_world, 8, "window monitor mirrors the inherited window");
    assert.ok(
        Math.abs(field.debugState.spread_reach_world - 2) < 1e-6,
        "reach = min(radius, speed x life) = 2 wu",
    );
    const snapshot = field.getDebugSnapshot();
    assert.ok(Math.abs(snapshot.reachWorld - 2) < 1e-6, "snapshot exposes the effective reach for the dock circles");
    assert.equal(snapshot.fullReachWorld, 0, "falloff wider than reach starts at the seed");
    field.dispose();
});

test("история кругов: сессии контакта остаются и умирают по своей жизни", () => {
    const field = new GrassPulsePropagationField();
    const config = { ...islandConfig, radius: 6, speed: 20, life: 1, release_time: 0.9 };
    const common = {
        windowCenterX: 0,
        windowCenterZ: 0,
        windowSize: 8,
        chunkSize: 2,
        samplesPerChunk: 4,
        maskKey: "session-circles",
        pulsePressureMin: 0.08,
        pulsePressureMax: 0.2,
        pulseTravelTime: 0.55,
        pulseSoftness: 0.1,
        config,
        sampleEffectiveDensity: () => 1,
    };

    // Сессия A, пауза > 0.16 s, сессия B в другом месте.
    field.update({ ...common, elapsed: 0, seeds: [0.5, 0.5, 1, 0] });
    field.update({ ...common, elapsed: 0.3, seeds: [] });
    field.update({ ...common, elapsed: 0.35, seeds: [-1.5, -0.5, 1, 0] });

    let snapshot = field.getDebugSnapshot();
    assert.equal(snapshot.circles.length, 2, "two contact sessions leave two circles");
    assert.equal(field.debugState.spread_circles, 2, "circles monitor mirrors the alive session count");
    assert.equal(snapshot.circles[0].fieldX, 0.5);
    assert.equal(snapshot.circles[1].fieldX, -1.5);
    assert.ok(
        snapshot.circles[1].lifeK > snapshot.circles[0].lifeK,
        "the newer circle has more remaining life",
    );

    // dieAt(A) = 0 + min(1, 6/20) + 0.55 + 0.9 = 1.75; dieAt(B) = 0.35 + 1.75 = 2.1.
    field.update({ ...common, elapsed: 1.9, seeds: [] });
    snapshot = field.getDebugSnapshot();
    assert.equal(snapshot.circles.length, 1, "expired session circle is pruned");
    assert.equal(snapshot.circles[0].fieldX, -1.5, "the surviving circle belongs to the newer session");

    field.update({ ...common, elapsed: 2.3, seeds: [] });
    assert.equal(field.getDebugSnapshot().circles.length, 0, "all circles die with their waves");
    field.dispose();
});
