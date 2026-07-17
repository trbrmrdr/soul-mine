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
    getIslandFieldHorizontalExtent,
    hashIslandFieldCell,
    islandFieldRecordKey,
    sampleIslandFieldSurface,
    shouldGenerateIslandFieldRecord,
} = require("../IslandFieldGenerator.ts");
const {
    createIslandFieldSolidSample,
    sampleIslandFieldRecordSolid,
} = require("../IslandFieldSolid.ts");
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
    const sideGroup = geometry.groups[1];
    let radialNormalDot = 0;
    for (let i = sideGroup.start; i < sideGroup.start + sideGroup.count; i++) {
        const vertex = index.getX(i);
        const x = position.getX(vertex);
        const z = position.getZ(vertex);
        const length = Math.hypot(x, z) || 1;
        radialNormalDot += normal.getX(vertex) * x / length
            + normal.getZ(vertex) * z / length;
    }
    assert.ok(radialNormalDot / sideGroup.count > 0.25);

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

test("collision broadphase покрывает повёрнутый irregular contour", () => {
    const config = createIslandFieldConfig();
    config.shape.radius_min_cells = 2.4;
    config.shape.radius_max_cells = 2.4;
    config.shape.boundary_irregularity = 0.7;
    config.shape.boundary_smoothness = 0;
    const shape = createIslandFieldRecordShape(9, 6, -12, config);
    Object.assign(shape, {
        radiusXCells: 3.5,
        radiusZCells: 0.8,
        rotation: Math.PI * 0.37,
        boundaryIrregularity: 0.7,
        boundarySmoothness: 0,
        contourSegments: 72,
    });
    const geometry = createIslandFieldGeometry(shape, 18, 5).geometry;
    const position = geometry.getAttribute("position");
    const extent = getIslandFieldHorizontalExtent(shape, 5);
    for (let vertex = 0; vertex < position.count; vertex++) {
        assert.ok(Math.abs(position.getX(vertex)) <= extent + 1e-5);
        assert.ok(Math.abs(position.getZ(vertex)) <= extent + 1e-5);
    }
    geometry.dispose();
});

test("Near/Mid/Far сохраняют один аналитический силуэт", () => {
    const config = createIslandFieldConfig();
    config.shape.contour_segments = 36;
    const shape = createIslandFieldRecordShape(3, 6, -9, config);
    const far = createIslandFieldGeometry(shape, 4, 5).geometry;
    const near = createIslandFieldGeometry(shape, 18, 5).geometry;
    const farBox = far.boundingBox;
    const nearBox = near.boundingBox;
    assert.ok(farBox && nearBox);
    ["x", "y", "z"].forEach((axis) => {
        assert.ok(Math.abs(farBox.min[axis] - nearBox.min[axis]) < 1e-5);
        assert.ok(Math.abs(farBox.max[axis] - nearBox.max[axis]) < 1e-5);
    });
    assert.ok(near.getAttribute("position").count > far.getAttribute("position").count);
    far.dispose();
    near.dispose();
});

test("closed solid sampler различает верх, внутренность, бок и низ", () => {
    const config = createIslandFieldConfig();
    const shape = createIslandFieldRecordShape(0, 0, 0, config);
    Object.assign(shape, {
        rotation: 0,
        boundaryIrregularity: 0,
        radiusXCells: 2,
        radiusZCells: 1.5,
    });
    const surface = { radial: 0, inside: false, top: 0, bottom: 0, sideDistance: 0 };
    const sample = createIslandFieldSolidSample();
    sampleIslandFieldSurface(0, 0, shape, 5, surface);

    sampleIslandFieldRecordSolid(new Vector3(0, surface.top + 0.5, 0), shape, 5, 0, sample);
    assert.equal(sample.region, "top");
    assert.ok(sample.phi > 0);
    assert.ok(sample.normal.y > 0.9);

    sampleIslandFieldRecordSolid(new Vector3(0, (surface.top + surface.bottom) * 0.5, 0), shape, 5, 0, sample);
    assert.ok(sample.phi < 0);

    sampleIslandFieldRecordSolid(new Vector3(shape.radiusXCells * 5 + 0.5, 0, 0), shape, 5, 0, sample);
    assert.equal(sample.region, "side");
    assert.ok(sample.phi > 0);
    assert.ok(sample.normal.x > 0.9);

    sampleIslandFieldRecordSolid(new Vector3(0, surface.bottom - 0.5, 0), shape, 5, 0, sample);
    assert.equal(sample.region, "bottom");
    assert.ok(sample.phi > 0);
    assert.ok(sample.normal.y < -0.9);
});

test("streaming transition удерживает outgoing record до fade-out", () => {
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
    config.residency.mid_window = 1;
    config.residency.far_window = 1;
    config.residency.preload_window = 1;
	config.residency.max_records = 1;
    config.transition.appear_seconds = 0.5;
    config.transition.disappear_seconds = 0.5;
    const field = new IslandField({ worldField, config });
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    field.update(camera, 0.1);
    let first = null;
    field.forEachRecord(record => { if (!first) first = record; });
    assert.ok(first);
    assert.ok(first.renderFade > 0 && first.renderFade < 1);
    const firstKey = first.key;
	field.update(camera, 0.5);

    camera.position.x = 20;
    camera.lookAt(20, 0, 0);
    camera.updateMatrixWorld(true);
    field.update(camera, 0.1);
    let outgoing = null;
    field.forEachRecord(record => { if (record.key === firstKey) outgoing = record; });
    assert.ok(outgoing);
    assert.equal(outgoing.retained, false);
    assert.ok(outgoing.renderFade > 0);

	for (const x of [40, 60, 80]) {
		camera.position.x = x;
		camera.lookAt(x, 0, 0);
		camera.updateMatrixWorld(true);
		field.update(camera, 0.01);
		assert.ok(field.metrics.residentRecords <= config.residency.max_records * 2);
	}

    field.update(camera, 1);
    let stillPresent = false;
    field.forEachRecord(record => { if (record.key === firstKey) stillPresent = true; });
    assert.equal(stillPresent, false);
    field.dispose();
});

test("стабильный resident island не повторяет appearance после поворота камеры", () => {
    const origin = new Vector3();
    const worldField = {
        chunkConfig: { chunkSize: 5 },
        origin,
        worldToLayoutFieldXZ(worldX, worldZ, out) {
            return out.set(worldX - origin.x, worldZ - origin.z);
        },
        layoutFieldToWorldPosition(fieldX, fieldZ, y, out) {
            return out.set(origin.x + fieldX, y, origin.z + fieldZ);
        },
    };
    const config = createIslandFieldConfig();
    config.enabled = true;
    config.generation.density = 1;
    config.generation.spacing_cells = 1;
    config.generation.min_cell_y = 0;
    config.generation.max_cell_y = 0;
    config.generation.horizontal_jitter_cells = 0;
    config.generation.vertical_jitter_cells = 0;
    config.shape.radius_min_cells = 0.2;
    config.shape.radius_max_cells = 0.2;
    config.shape.top_relief_cells = 0;
    config.shape.edge_depth_cells = 0.05;
    config.shape.core_depth_cells = 0.05;
    config.residency.near_window = 5;
    config.residency.mid_window = 5;
    config.residency.far_window = 5;
    config.residency.preload_window = 5;
    config.transition.appear_seconds = 0.5;
    config.transition.frustum_margin_cells = 0;
    const field = new IslandField({ worldField, config });
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 30);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    field.update(camera, 0.5);
	field.update(camera, 0.5);

    const targetKey = "0:0:4";
    let target = null;
    field.forEachRecord(record => { if (record.key === targetKey) target = record; });
    assert.ok(target?.hasMesh);
    assert.equal(target.renderFade, 1);

    camera.lookAt(0, 0, 60);
    camera.updateMatrixWorld(true);
    field.update(camera, 1);
    target = null;
    field.forEachRecord(record => { if (record.key === targetKey) target = record; });
    assert.ok(target);
    assert.equal(target.hasMesh, false);
    assert.equal(target.renderFade, 1);
    assert.equal(target.renderScale, 1);

    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    field.update(camera, 0.1);
    target = null;
    field.forEachRecord(record => { if (record.key === targetKey) target = record; });
    assert.ok(target?.hasMesh);
    assert.equal(target.renderFade, 1);
    assert.equal(target.renderScale, 1);
    assert.equal(target.visible, true);
    field.dispose();
});

test("frustum preload не проигрывает appearance за пределами реального кадра", () => {
    const origin = new Vector3();
    const worldField = {
        chunkConfig: { chunkSize: 5 },
        origin,
        worldToLayoutFieldXZ(worldX, worldZ, out) {
            return out.set(worldX - origin.x, worldZ - origin.z);
        },
        layoutFieldToWorldPosition(fieldX, fieldZ, y, out) {
            return out.set(origin.x + fieldX, y, origin.z + fieldZ);
        },
    };
    const config = createIslandFieldConfig();
    config.enabled = true;
    config.generation.density = 1;
    config.generation.spacing_cells = 1;
    config.generation.min_cell_y = 0;
    config.generation.max_cell_y = 0;
    config.generation.horizontal_jitter_cells = 0;
    config.generation.vertical_jitter_cells = 0;
    config.shape.radius_min_cells = 0.2;
    config.shape.radius_max_cells = 0.2;
    config.shape.top_relief_cells = 0;
    config.shape.edge_depth_cells = 0.05;
    config.shape.core_depth_cells = 0.05;
    config.residency.near_window = 5;
    config.residency.mid_window = 5;
    config.residency.far_window = 5;
    config.residency.preload_window = 5;
    config.transition.appear_seconds = 0.5;
    config.transition.frustum_margin_cells = 8;
    const field = new IslandField({ worldField, config });
    const camera = new PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 30);
    camera.lookAt(30, 0, 30);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    field.update(camera, 1);
    field.update(camera, 1);
    const targetKey = "0:0:4";
    let target = null;
    field.forEachRecord(record => { if (record.key === targetKey) target = record; });
    assert.ok(target?.hasMesh);
    assert.equal(target.frustumVisible, false);
    assert.equal(target.renderFade, 0);

    camera.lookAt(0, 0, 20);
    camera.updateMatrixWorld(true);
    field.update(camera, 0.1);
    target = null;
    field.forEachRecord(record => { if (record.key === targetKey) target = record; });
    assert.ok(target?.frustumVisible);
    assert.ok(target.renderFade > 0 && target.renderFade < 1);
    field.dispose();
});

test("установленная коллизия не исчезает при повороте камеры от острова", () => {
    const origin = new Vector3();
    const worldField = {
        chunkConfig: { chunkSize: 5 },
        origin,
        worldToLayoutFieldXZ(worldX, worldZ, out) {
            return out.set(worldX - origin.x, worldZ - origin.z);
        },
        layoutFieldToWorldPosition(fieldX, fieldZ, y, out) {
            return out.set(origin.x + fieldX, y, origin.z + fieldZ);
        },
    };
    const config = createIslandFieldConfig();
    config.enabled = true;
    config.physics.enabled = true;
    config.generation.density = 1;
    config.generation.spacing_cells = 1;
    config.generation.min_cell_y = 0;
    config.generation.max_cell_y = 0;
    config.generation.horizontal_jitter_cells = 0;
    config.generation.vertical_jitter_cells = 0;
    config.residency.near_window = 9;
    config.residency.mid_window = 9;
    config.residency.far_window = 9;
    config.residency.preload_window = 9;
    config.transition.appear_seconds = 1;
    config.transition.disappear_seconds = 0.1;
    const field = new IslandField({ worldField, config });
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 15);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    field.update(camera, 0.1);

    let target = null;
    field.forEachRecord(record => { if (record.key === "0:0:0") target = record; });
    assert.ok(target?.frustumVisible);
    assert.ok(target.renderFade > 0 && target.renderFade < 1);
    const surface = { radial: 0, inside: false, top: 0, bottom: 0, sideDistance: 0 };
    sampleIslandFieldSurface(0, 0, target.shape, 5, surface);
    const appearingQuery = new Vector3(
        target.localX,
        target.localY + surface.top * target.renderScale + 0.05,
        target.localZ,
    );
    assert.equal(
        field.sampleSolidWorld(appearingQuery, createIslandFieldSolidSample()),
        true,
    );

    for (let step = 0; step < 4; step++) field.update(camera, 0.25);
    target = null;
    field.forEachRecord(record => { if (record.key === "0:0:0") target = record; });
    assert.equal(target.renderFade, 1);
    const queryPosition = new Vector3(
        target.localX,
        target.localY + surface.top + 0.1,
        target.localZ,
    );
    const solidBefore = createIslandFieldSolidSample();
    assert.equal(field.sampleSolidWorld(queryPosition, solidBefore), true);
    assert.equal(solidBefore.recordKey, target.key);

    camera.lookAt(0, 0, 30);
    camera.updateMatrixWorld(true);
    field.update(camera, 0.25);
    target = null;
    field.forEachRecord(record => { if (record.key === "0:0:0") target = record; });
    assert.ok(target);
    assert.equal(target.frustumVisible, false);
    assert.equal(target.renderFade, 1);
    const solidAfter = createIslandFieldSolidSample();
    assert.equal(field.sampleSolidWorld(queryPosition, solidAfter), true);
    assert.equal(solidAfter.recordKey, "0:0:0");
    assert.ok(Math.abs(solidAfter.phi - solidBefore.phi) < 1e-6);
    field.dispose();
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
