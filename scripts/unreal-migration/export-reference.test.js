const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const repoRoot = path.resolve(__dirname, "../..");
const migrationRoot = path.resolve(repoRoot, "../SoulmineUnreal/Migration");
const exporterPath = path.join(__dirname, "export-reference.js");

function sha256(value) {
    return crypto.createHash("sha256").update(value).digest("hex");
}

function stableValue(value) {
    if (Array.isArray(value)) return value.map(stableValue);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.keys(value)
                .sort()
                .map((key) => [key, stableValue(value[key])]),
        );
    }
    return value;
}

function float32Bytes(values) {
    const bytes = Buffer.alloc(values.length * Float32Array.BYTES_PER_ELEMENT);
    values.forEach((value, index) => {
        bytes.writeFloatLE(value, index * Float32Array.BYTES_PER_ELEMENT);
    });
    return bytes;
}

test("checked-in Unreal migration references match the browser source", () => {
    const result = spawnSync(process.execPath, [exporterPath, migrationRoot, "--check"], {
        cwd: repoRoot,
        encoding: "utf8",
    });

    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /OK Golden\/reference-v1\.json/);
    assert.match(result.stdout, /OK Config\/sunfly-config-v1\.json/);
    assert.match(result.stdout, /OK Config\/sunfly-owner-manifest-v1\.json/);
    assert.match(result.stdout, /OK Assets\/asset-import-manifest-v1\.json/);
});

test("typed owner manifest exposes only the proven CloudField live paths", () => {
    const manifest = JSON.parse(
        fs.readFileSync(path.join(migrationRoot, "Config/sunfly-owner-manifest-v1.json"), "utf8"),
    );
    assert.equal(manifest.schema, "soulmine.sunfly.owner-manifest");
    assert.equal(manifest.owners.length, 1);
    assert.equal(manifest.owners[0].ownerId, "sunfly.cloud-field");
    assert.deepEqual(
        manifest.owners[0].paths.map((entry) => entry.path),
        ["/sky_time/hour", "/height"],
    );
    assert.equal(manifest.owners[0].paths[0].minimum, 0);
    assert.equal(manifest.owners[0].paths[0].maximum, 24);
    assert.equal(manifest.owners[0].paths[0].step, 0.01);
    assert.equal(manifest.owners[0].paths[1].minimum, 0);
    assert.equal(manifest.owners[0].paths[1].maximum, 80);
    assert.equal(manifest.owners[0].paths[1].step, 0.01);
});

test("migration envelope uses the effective Project Save catalog snapshot", () => {
    const envelope = JSON.parse(
        fs.readFileSync(path.join(migrationRoot, "Config/sunfly-config-v1.json"), "utf8"),
    );
    assert.equal(Object.keys(envelope.storage).length, 53);
    assert.equal(Object.hasOwn(envelope.storage, "hero_spirit_config"), false);
    assert.equal(Object.hasOwn(envelope.storage, "color_energy_config_v1"), false);
    assert.equal(Object.hasOwn(envelope.storage, "island_field_config"), true);
    assert.equal(Object.hasOwn(envelope.storage, "world_transition_config_v1"), false);
    assert.equal(Object.keys(envelope.storage).some((key) => /_v\d+$/.test(key)), false);
});

test("golden fixture preserves deterministic terrain and coordinate invariants", () => {
    const golden = JSON.parse(
        fs.readFileSync(path.join(migrationRoot, "Golden/reference-v1.json"), "utf8"),
    );

    assert.equal(golden.schema, "soulmine.sunfly.core-golden");
    assert.equal(golden.version, 1);
    assert.equal(golden.coordinates.unrealAdapter.X, "+sourceZ");
    assert.equal(golden.coordinates.unrealAdapter.Y, "-sourceX");
    assert.equal(golden.coordinates.unrealAdapter.Z, "+sourceY");
    assert.equal(golden.input.world_mode.world_motion, "WORLD_SCROLL");
    assert.equal(golden.input.hero.air_capability, "POWERED_FLIGHT");

    const canonicalInput = `${JSON.stringify(stableValue(golden.input), null, 2)}\n`;
    assert.equal(sha256(canonicalInput), golden.source.selectedConfigSha256);

    assert.equal(golden.cases.heightChunks.length, 3);
    for (const chunk of golden.cases.heightChunks) {
        const expectedCount = (chunk.resolution + 1) ** 2;
        assert.equal(chunk.valuesF32.length, expectedCount);
        assert.equal(sha256(float32Bytes(chunk.valuesF32)), chunk.sha256F32LE);
    }

    for (const seam of golden.cases.heightSeams) {
        assert.equal(seam.bitExact, true, seam.id);
        assert.equal(seam.maxAbsDifference, 0, seam.id);
        assert.equal(seam.firstSha256F32LE, seam.secondSha256F32LE, seam.id);
    }
});

test("required first-slice assets and their glTF dependencies exist", () => {
    const manifest = JSON.parse(
        fs.readFileSync(path.join(migrationRoot, "Assets/asset-import-manifest-v1.json"), "utf8"),
    );
    const required = manifest.entries.filter((entry) => entry.required);

    assert.ok(required.length > 0);
    for (const entry of required) {
        assert.equal(entry.exists, true, entry.id);
        assert.match(entry.sha256, /^[0-9a-f]{64}$/);
        assert.equal(entry.license.exists, true, `${entry.id}: license`);
        assert.match(entry.license.sha256, /^[0-9a-f]{64}$/);
        for (const dependency of entry.dependencies) {
            assert.equal(dependency.exists, true, `${entry.id}: ${dependency.uri}`);
            assert.match(dependency.sha256, /^[0-9a-f]{64}$/);
        }
    }
});
