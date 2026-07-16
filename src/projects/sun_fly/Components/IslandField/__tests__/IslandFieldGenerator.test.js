const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { PerspectiveCamera, Vector2, Vector3 } = require("three");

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
require.extensions[".scss"] = (module) => { module._compile("", "noop.scss"); };

const {
    createIslandFieldConfig,
    normalizeIslandFieldConfig,
} = require("../IslandFieldConfig.ts");
const {
    createIslandFieldGeometry,
    createIslandFieldRecordShape,
    hashIslandFieldCell,
    islandFieldRecordKey,
    shouldGenerateIslandFieldRecord,
} = require("../IslandFieldGenerator.ts");
const { IslandField } = require("../IslandField.ts");

test("seed + signed XYZ дают стабильную identity и форму", () => {
    const config = createIslandFieldConfig();
    const shapeA = createIslandFieldRecordShape(-6, 3, 9, config);
    const shapeB = createIslandFieldRecordShape(-6, 3, 9, config);
    assert.deepEqual(shapeA, shapeB);
    assert.equal(islandFieldRecordKey(-6, 3, 9), "-6:3:9");
    assert.equal(
        hashIslandFieldCell(-6, 3, 9, config.generation.seed, 7),
        hashIslandFieldCell(-6, 3, 9, config.generation.seed, 7),
    );
    assert.notEqual(
        hashIslandFieldCell(-6, 3, 9, config.generation.seed, 7),
        hashIslandFieldCell(-6, 3, 10, config.generation.seed, 7),
    );
});

test("sparse records существуют только на spacing grid и внутри Y band", () => {
    const config = createIslandFieldConfig();
    config.generation.density = 1;
    config.generation.spacing_cells = 3;
    config.generation.min_cell_y = 2;
    config.generation.max_cell_y = 8;
    assert.equal(shouldGenerateIslandFieldRecord(0, 3, -6, config), true);
    assert.equal(shouldGenerateIslandFieldRecord(1, 3, -6, config), false);
    assert.equal(shouldGenerateIslandFieldRecord(0, 2, -6, config), false);
    assert.equal(shouldGenerateIslandFieldRecord(0, 9, -6, config), false);
});

test("normalize сохраняет nested object references и упорядочивает LOD", () => {
    const config = createIslandFieldConfig();
    const generation = config.generation;
    const residency = config.residency;
    config.residency.near_window = 10;
    config.residency.mid_window = 3;
    config.residency.far_window = 2;
    config.residency.preload_window = 1;
    config.residency.near_resolution = 12;
    config.residency.mid_resolution = 40;
    config.residency.far_resolution = 50;
    normalizeIslandFieldConfig(config, config);
    assert.equal(config.generation, generation);
    assert.equal(config.residency, residency);
    assert.equal(config.residency.near_window % 2, 1);
    assert.ok(config.residency.mid_window >= config.residency.near_window);
    assert.ok(config.residency.far_window >= config.residency.mid_window);
    assert.ok(config.residency.preload_window >= config.residency.far_window);
    assert.ok(config.residency.mid_resolution <= config.residency.near_resolution);
    assert.ok(config.residency.far_resolution <= config.residency.mid_resolution);
});

test("geometry содержит верх, бок, низ и не оставляет открытых геометрических рёбер", () => {
    const config = createIslandFieldConfig();
    const shape = createIslandFieldRecordShape(0, 3, 0, config);
    const result = createIslandFieldGeometry(shape, 18, 5);
    const geometry = result.geometry;
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const index = geometry.getIndex();
    assert.ok(position.count > 0);
    assert.ok(index.count > 0);
    assert.equal(geometry.groups.length, 3);
    assert.ok(geometry.groups.every(group => group.count > 0));
    assert.equal(result.triangles, index.count / 3);
    assert.ok(result.bytes > position.array.byteLength);
    assert.ok(geometry.boundingBox);
    assert.ok(geometry.boundingSphere);

    const averageNormalY = (group) => {
        let sum = 0;
        for (let i = group.start; i < group.start + group.count; i++) {
            sum += normal.getY(index.getX(i));
        }
        return sum / group.count;
    };
    assert.ok(averageNormalY(geometry.groups[0]) > 0.25);
    assert.ok(averageNormalY(geometry.groups[2]) < -0.25);

    const edgeCounts = new Map();
    const keyForVertex = (vertexIndex) => {
        const fixed = value => Number(value.toFixed(5)).toFixed(5);
        const x = fixed(position.getX(vertexIndex));
        const y = fixed(position.getY(vertexIndex));
        const z = fixed(position.getZ(vertexIndex));
        return `${x},${y},${z}`;
    };
    const addEdge = (a, b) => {
        const keyA = keyForVertex(a);
        const keyB = keyForVertex(b);
        const key = keyA < keyB ? `${keyA}|${keyB}` : `${keyB}|${keyA}`;
        edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    };
    for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        const b = index.getX(i + 1);
        const c = index.getX(i + 2);
        addEdge(a, b);
        addEdge(b, c);
        addEdge(c, a);
    }
    const openEdges = [...edgeCounts.values()].filter(count => count === 1);
    assert.deepEqual(openEdges, []);
    geometry.dispose();
});

test("enabled=false полностью освобождает runtime resources и update остаётся пустым", () => {
    const origin = new Vector3();
    const scroll = new Vector2();
    const worldField = {
        chunkConfig: { chunkSize: 5 },
        origin,
        worldToLayoutFieldXZ(worldX, worldZ, out) {
            return out.set(worldX - origin.x - scroll.x, worldZ - origin.z - scroll.y);
        },
        layoutFieldToWorldPosition(fieldX, fieldZ, y, out) {
            return out.set(origin.x + fieldX + scroll.x, y, origin.z + fieldZ + scroll.y);
        },
    };
    const config = createIslandFieldConfig();
    config.enabled = true;
    config.generation.density = 1;
    config.generation.spacing_cells = 1;
    config.generation.min_cell_y = 0;
    config.generation.max_cell_y = 0;
    config.residency.near_window = 1;
    config.residency.mid_window = 3;
    config.residency.far_window = 3;
    config.residency.preload_window = 3;
    config.residency.near_resolution = 6;
    config.residency.mid_resolution = 5;
    config.residency.far_resolution = 4;
    const field = new IslandField({ worldField, config });
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    field.update(camera);
    assert.ok(field.metrics.residentRecords > 0);
    assert.ok(field.metrics.meshCount > 0);
    assert.ok(field.children.length > 0);

    let notification = null;
    const unsubscribe = field.subscribeConfig((_, change) => { notification = change; });
    field.setEnabled(false);
    assert.deepEqual(notification, { reason: "quick", commit: true });
    assert.equal(field.metrics.residentRecords, 0);
    assert.equal(field.metrics.meshCount, 0);
    assert.equal(field.metrics.geometryBytes, 0);
    assert.equal(field.children.length, 0);
    field.update(camera);
    assert.equal(field.children.length, 0);
    unsubscribe();
    field.dispose();
});
