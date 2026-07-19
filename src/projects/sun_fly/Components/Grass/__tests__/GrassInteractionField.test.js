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

require.extensions[".glsl"] = (module, filename) => {
    module.exports = fs.readFileSync(filename, "utf8");
};

const projectConfigPath = require.resolve("../../../config.ts");
require.cache[projectConfigPath] = {
    id: projectConfigPath,
    filename: projectConfigPath,
    loaded: true,
    exports: {
        normalizeChSize: (value, minimum = 1) => {
            const rounded = Math.max(minimum, Math.round(Number(value) || minimum));
            return rounded % 2 === 0 ? rounded + 1 : rounded;
        },
    },
};

const { Group, Vector3 } = require("three");
const { GrassInteractionField } = require("../GrassInteractionField.ts");
const { GrassTrailConfigModel } = require("../GrassTrailConfig.ts");
const grassVertexShader = fs.readFileSync(
    require.resolve("../../shaders/grass/vertex.glsl"),
    "utf8",
);
const grassFragmentShader = fs.readFileSync(
    require.resolve("../../shaders/grass/fragment.glsl"),
    "utf8",
);

const makeWorldField = () => ({
    chunkConfig: { chunkSize: 2 },
    origin: { y: 0 },
    generator: {
        getChunkIndex: (value, chunkSize) => Math.round(value / chunkSize),
    },
    worldToFieldPosition: (position, out) => out.set(position.x, position.z),
    fieldToWorldPosition: (fieldX, fieldZ, y, out) => out.set(fieldX, y, fieldZ),
    sampleHeightWorld: () => 0,
});

const makeState = (x, z) => ({
    position: new Vector3(x, 0, z),
    forward: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
    heightAboveSurface: 0,
});

const makeActorState = (x, z) => ({
    ...makeState(x, z),
    bottomHeightAboveSurface: 0.049,
    radius: 0.073,
    height: 0.112,
    pressure: 1,
    softness: 0.0256,
});

const makeConfig = (atlasUpdateMode) => {
    const config = GrassTrailConfigModel.createDefaults();
    config.atlas_update_mode = atlasUpdateMode;
    config.resolution = 48;
    config.radius = 0.42;
    config.softness = 0.08;
    config.front_fade = 0;
    config.scatter = 0;
    config.open = 0;
    config.close = 2;
    config.pulse.pressure_range = { min: 0.08, max: 0.2 };
    config.pulse.island.enabled = true;
    return config;
};

const textureData = (field) => Array.from(field.texture.image.data);

test("Full Atlas и Dirty Chunks дают одинаковый RGBA atlas", () => {
    const worldField = makeWorldField();
    const full = new GrassInteractionField(new Group());
    const dirty = new GrassInteractionField(new Group());
    const fullConfig = makeConfig("full_atlas");
    const dirtyConfig = makeConfig("dirty_chunks");
    const frames = [
        { elapsed: 0, state: makeState(0, 0) },
        { elapsed: 0.1, state: makeState(0.35, 0) },
        { elapsed: 0.2, state: makeState(2.25, 0.15) },
        { elapsed: 0.35, state: null },
    ];

    frames.forEach(({ elapsed, state }, frameIndex) => {
        full.update(null, 0.1, elapsed, state, worldField, 6, fullConfig, 0.35);
        dirty.update(null, 0.1, elapsed, state, worldField, 6, dirtyConfig, 0.35);
        assert.deepEqual(
            textureData(dirty),
            textureData(full),
            `atlas differs on frame ${frameIndex}`,
        );
    });

    assert.equal(full.debugState.atlas_mode, 0);
    assert.equal(dirty.debugState.atlas_mode, 1);
    assert.ok(
        dirty.debugState.atlas_pixels_written < full.debugState.atlas_pixels_written,
        "steady Dirty Chunks frame writes fewer CPU pixels",
    );
    full.dispose();
    dirty.dispose();
});

test("atlas mode можно переключать без сброса или изменения следа", () => {
    const worldField = makeWorldField();
    const reference = new GrassInteractionField(new Group());
    const switched = new GrassInteractionField(new Group());
    const referenceConfig = makeConfig("full_atlas");
    const switchedConfig = makeConfig("full_atlas");
    const frames = [
        { elapsed: 0, state: makeState(0, 0), mode: "full_atlas" },
        { elapsed: 0.08, state: makeState(0.3, 0.1), mode: "dirty_chunks" },
        { elapsed: 0.16, state: makeState(2.2, 0.2), mode: "dirty_chunks" },
        { elapsed: 0.28, state: null, mode: "full_atlas" },
    ];

    frames.forEach(({ elapsed, state, mode }, frameIndex) => {
        switchedConfig.atlas_update_mode = mode;
        reference.update(null, 0.08, elapsed, state, worldField, 6, referenceConfig, 0.35);
        switched.update(null, 0.08, elapsed, state, worldField, 6, switchedConfig, 0.35);
        assert.deepEqual(
            textureData(switched),
            textureData(reference),
            `mode switch differs on frame ${frameIndex}`,
        );
    });

    reference.dispose();
    switched.dispose();
});

test("Actor Auto не уменьшает Contact Footprint своими scale и пишет след в обоих atlas modes", () => {
    const worldField = makeWorldField();

    for (const atlasUpdateMode of ["full_atlas", "dirty_chunks"]) {
        const field = new GrassInteractionField(new Group());
        const config = makeConfig(atlasUpdateMode);
        Object.assign(config, {
            radius: 0.1,
            softness: 0.2,
            react_height: 1.12,
            actor_radius_scale: 0.247,
            actor_height_scale: 0.782,
            actor_pressure_gain: 1.755,
            actor_softness_scale: 3.635,
            pressure: 0.69,
        });

        field.update(null, 1 / 60, 0, makeActorState(0, 0), worldField, 6, config, 0.35);

        assert.ok(Math.abs(field.debugState.resolved_radius - 0.1) < 1e-6);
        assert.ok(Math.abs(field.debugState.resolved_softness - 0.2) < 1e-6);
        assert.ok(Math.abs(field.debugState.grass_react_h - 1.12) < 1e-6);
        assert.ok(field.debugState.height_factor > 0.9, "saved contact reach remains active near the surface");
        assert.ok(field.debugState.stamp_force > 0, `${atlasUpdateMode} writes a visible actor contact`);
        field.dispose();
    }
});

test("Island получает один явный seed текущего контакта", () => {
    const worldField = makeWorldField();
    const field = new GrassInteractionField(new Group());
    const config = makeConfig("dirty_chunks");

    field.update(null, 1 / 60, 0, makeState(0.4, -0.2), worldField, 6, config, 0.35);
    assert.equal(field.getPulseSeeds().length, 4, "contact emits one x/z/strength/age seed");
    assert.equal(field.getPulseSeeds()[0], 0.4);
    assert.equal(field.getPulseSeeds()[1], -0.2);
    assert.equal(field.getPulseSeeds()[3], 0);

    field.update(null, 1 / 60, 1 / 60, null, worldField, 6, config, 0.35);
    assert.equal(field.getPulseSeeds().length, 0, "historic trail pixels do not emit new seeds");
    field.dispose();
});

test("Grass shader сохраняет линейное затухание силы до конца trail", () => {
    assert.match(
        grassVertexShader,
        /float interactionMixFiltered\s*=\s*clamp\(\s*interactionState\.z/,
        "pose strength must come from the hardware-filtered pre-evaluated B channel",
    );
    assert.doesNotMatch(
        grassVertexShader,
        /interactionFadeFromAge|interactionBendFromState/,
        "fade must be evaluated on CPU during compose, not re-derived per vertex",
    );
    assert.doesNotMatch(
        grassVertexShader,
        /mix\s*\(\s*interactionMixCenter\s*,\s*interactionMixLinear/,
        "texel-center strength causes square restoration pops",
    );
});

test("Wind Glow нормализован по resolved wind activity", () => {
    assert.match(grassVertexShader, /uniform float uWindGlowActivity/);
    assert.match(grassVertexShader, /envelopeRange[\s\S]*uWindGlowActivity/);
    assert.doesNotMatch(
        grassVertexShader,
        /bendVelocity\s*=\s*\([^;]+uWindBendStrength/,
        "glow threshold must not depend on the old absolute bend amplitude",
    );
});

test("Island и Pressure имеют разные цвета без двойной яркости", () => {
    assert.match(grassFragmentShader, /uniform vec4 uInteractionPulseIslandColor/);
    assert.match(
        grassFragmentShader,
        /islandVisible\s*=\s*islandPulse\s*\*\s*\(1\.0\s*-\s*localPulse\)/,
    );
    assert.match(grassFragmentShader, /mix\(\s*uInteractionPulseIslandColor\.rgb[\s\S]*uInteractionPulseColor\.rgb/);
});

// Зеркало контракта атласа: B — готовый bend, A — peak/age
// только фактического контакта. Без predictive front они совпадают.
const INTERACTION_AGE_SCALE = 256;

const shaderFadeFromAge = (age, closeTime) => {
    const safeAge = Math.max(0, age);
    if (closeTime <= 0.00001) return safeAge <= 0.00001 ? 1 : 0;
    const closeTail = Math.max(0.22, Math.min(1.5, closeTime * 0.04));
    const t = Math.max(0, Math.min(1, safeAge / (closeTime + closeTail)));
    return 1 - (0.5 - 0.5 * Math.cos(Math.PI * t));
};

const texelState = (data, resolution, ix, iz) => {
    const clampIndex = (value) => Math.max(0, Math.min(resolution - 1, value));
    const index = (clampIndex(iz) * resolution + clampIndex(ix)) * 4;
    const packed = Math.max(0, data[index + 3]);
    return {
        strength: Math.max(0, data[index + 2]),
        peak: Math.floor(packed) / 255,
        age: (packed - Math.floor(packed)) * INTERACTION_AGE_SCALE,
    };
};

const bilinearCorners = (resolution, u, v) => {
    const posX = u * resolution - 0.5;
    const posZ = v * resolution - 0.5;
    const baseX = Math.floor(posX);
    const baseZ = Math.floor(posZ);
    return {
        baseX,
        baseZ,
        fx: Math.max(0, Math.min(1, posX - baseX)),
        fz: Math.max(0, Math.min(1, posZ - baseZ)),
    };
};

// evaluate -> interpolate: аппаратная билинейная фильтрация готового канала B.
const sampleMixEvaluated = (data, resolution, u, v) => {
    const { baseX, baseZ, fx, fz } = bilinearCorners(resolution, u, v);
    const value = (ix, iz) => texelState(data, resolution, ix, iz).strength;
    const top = value(baseX, baseZ) * (1 - fx) + value(baseX + 1, baseZ) * fx;
    const bottom = value(baseX, baseZ + 1) * (1 - fx) + value(baseX + 1, baseZ + 1) * fx;
    return top * (1 - fz) + bottom * fz;
};

// interpolate -> evaluate: прежняя схема, скачущая в кадр смерти текселя.
const sampleMixInterpolatedState = (data, resolution, u, v, closeTime) => {
    const { baseX, baseZ, fx, fz } = bilinearCorners(resolution, u, v);
    const lerpChannel = (key) => {
        const value = (ix, iz) => texelState(data, resolution, ix, iz)[key];
        const top = value(baseX, baseZ) * (1 - fx) + value(baseX + 1, baseZ) * fx;
        const bottom = value(baseX, baseZ + 1) * (1 - fx) + value(baseX + 1, baseZ + 1) * fx;
        return top * (1 - fz) + bottom * fz;
    };
    const peak = lerpChannel("peak");
    if (peak <= 0.00001) return 0;
    return peak * shaderFadeFromAge(lerpChannel("age"), closeTime);
};

test("применённая сила не скачет в кадр смерти trail-текселя", () => {
    const worldField = makeWorldField();
    const field = new GrassInteractionField(new Group());
    const config = makeConfig("full_atlas");
    const closeTime = config.close;
    const dt = 0.1;

    const sampleFrame = () => {
        const data = field.texture.image.data;
        const resolution = field.texture.image.width;
        const gridStep = 1 / (resolution * 3);
        const samplePoints = [];
        for (let v = 0.35; v <= 0.65; v += gridStep) {
            for (let u = 0.35; u <= 0.65; u += gridStep) {
                samplePoints.push([u, v]);
            }
        }
        // Согласованность упаковки: B обязан равняться peak * fade(age),
        // восстановленным из канала A, с точностью до квантования.
        let contractError = 0;
        for (let iz = 0; iz < resolution; iz++) {
            for (let ix = 0; ix < resolution; ix++) {
                const state = texelState(data, resolution, ix, iz);
                if (state.strength <= 0.001) continue;
                contractError = Math.max(contractError, Math.abs(
                    state.strength - state.peak * shaderFadeFromAge(state.age, closeTime),
                ));
            }
        }
        return {
            evaluated: samplePoints.map(([u, v]) =>
                sampleMixEvaluated(data, resolution, u, v)),
            interpolated: samplePoints.map(([u, v]) =>
                sampleMixInterpolatedState(data, resolution, u, v, closeTime)),
            contractError,
        };
    };

    // Контакт стоит на месте, затем отпускаем и проходим весь fade + cleanup.
    let elapsed = 0;
    for (let i = 0; i < 3; i++) {
        field.update(null, dt, elapsed, makeState(0, 0), worldField, 6, config, 0.35);
        elapsed += dt;
    }

    let previous = sampleFrame();
    let maxDeltaEvaluated = 0;
    let maxDeltaInterpolated = 0;
    let maxContractError = previous.contractError;
    let sawTrail = false;
    const closeTail = Math.max(0.22, Math.min(1.5, closeTime * 0.04));
    const fadeEndsAt = elapsed + closeTime + closeTail * 2 + 1;
    while (elapsed <= fadeEndsAt) {
        field.update(null, dt, elapsed, null, worldField, 6, config, 0.35);
        const current = sampleFrame();
        for (let i = 0; i < current.evaluated.length; i++) {
            maxDeltaEvaluated = Math.max(
                maxDeltaEvaluated,
                Math.abs(current.evaluated[i] - previous.evaluated[i]),
            );
            maxDeltaInterpolated = Math.max(
                maxDeltaInterpolated,
                Math.abs(current.interpolated[i] - previous.interpolated[i]),
            );
            if (current.evaluated[i] > 0.05) sawTrail = true;
        }
        maxContractError = Math.max(maxContractError, current.contractError);
        previous = current;
        elapsed += dt;
    }

    assert.ok(sawTrail, "sample grid must cover the pressed trail area");
    assert.ok(
        maxContractError < 0.02,
        `B channel must equal peak * fade(age) unpacked from A: ${maxContractError}`,
    );
    // Аналитический предел скорости fade: peak * (PI/2) * dt / effectiveClose.
    const frameBound = (Math.PI / 2) * dt / (closeTime + closeTail) + 0.02;
    assert.ok(
        maxDeltaEvaluated <= frameBound,
        `evaluate->interpolate must stay continuous: ${maxDeltaEvaluated} > ${frameBound}`,
    );
    assert.ok(
        maxDeltaInterpolated > maxDeltaEvaluated * 2,
        `interpolate->evaluate must expose the texel-death snap this test guards against: `
        + `${maxDeltaInterpolated} vs ${maxDeltaEvaluated}`,
    );
    field.dispose();
});

test("front_fade плавно разгорает давление перед героем", () => {
    const worldField = makeWorldField();
    const appliedAt = (field, x, z) => ((field.sampleDebugPacked(x, z) >>> 24) & 255) / 255;
    const pressureAt = (field, x, z) => ((field.sampleDebugPacked(x, z) >>> 8) & 255) / 255;
    const run = (frontFade) => {
        const field = new GrassInteractionField(new Group());
        const config = makeConfig("full_atlas");
        config.front_fade = frontFade;
        config.pulse.debug_map_enabled = true;
        // Кадр на месте, затем быстрый рывок вперёд: speed = 6 wu/s,
        // зона фронта = speed * front_fade.
        field.update(null, 0.1, 0, makeState(0, 0), worldField, 6, config, 0.35);
        field.update(null, 0.1, 0.1, makeState(0.6, 0), worldField, 6, config, 0.35);
        const applied = {
            near: appliedAt(field, 1.0, 0),
            mid: appliedAt(field, 1.5, 0),
            tail: appliedAt(field, 2.2, 0),
            beyond: appliedAt(field, 2.6, 0),
            side: appliedAt(field, 1.5, 0.8),
            midContact: pressureAt(field, 1.5, 0),
        };
        field.dispose();
        return applied;
    };

    const withFront = run(0.3);
    assert.ok(withFront.near > 0.5, `front zone starts strong near the hero: ${withFront.near}`);
    assert.ok(
        withFront.near > withFront.mid && withFront.mid > withFront.tail,
        `pressure must fall off smoothly along the front zone: ${withFront.near} > ${withFront.mid} > ${withFront.tail}`,
    );
    assert.ok(withFront.mid > 0.2 && withFront.mid < 0.85, `mid front stays partial: ${withFront.mid}`);
    assert.ok(withFront.beyond < 0.02, `no pressure beyond speed * front_fade: ${withFront.beyond}`);
    assert.ok(withFront.side < 0.02, `front zone keeps the lateral radius bound: ${withFront.side}`);
    assert.ok(
        withFront.midContact < 0.02,
        `predictive bend must not trigger contact color before the collider arrives: ${withFront.midContact}`,
    );

    const withoutFront = run(0);
    assert.ok(
        withoutFront.mid < 0.02,
        `front_fade = 0 must not write ahead of the contact capsule: ${withoutFront.mid}`,
    );
});
