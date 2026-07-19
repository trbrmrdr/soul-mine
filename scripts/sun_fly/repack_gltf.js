#!/usr/bin/env node
// Перепаковка .gltf: выносит embedded base64-буферы (data:-URI) во внешний .bin.
// Геометрия, скелет, анимации и текстуры не меняются — меняется только контейнер:
// JSON перестаёт содержать base64, GLTFLoader грузит .bin асинхронно без фриза
// главного потока. Формат результата совпадает с эталонной упаковкой bird
// (scene.gltf + scene.bin + внешние текстуры).
//
// Использование:
//   node scripts/sun_fly/repack_gltf.js <input.gltf> <output.gltf>
// input может совпадать с output (перепаковка на месте: гепард/воробей).
// Относительные URI текстур переписываются относительно папки output.

const fs = require("fs");
const path = require("path");

function fail(message) {
    console.error(`[repack_gltf] ERROR: ${message}`);
    process.exit(1);
}

const [, , inputArg, outputArg] = process.argv;
if (!inputArg || !outputArg) {
    fail("usage: node scripts/sun_fly/repack_gltf.js <input.gltf> <output.gltf>");
}

const inputPath = path.resolve(inputArg);
const outputPath = path.resolve(outputArg);
if (!fs.existsSync(inputPath)) fail(`input not found: ${inputPath}`);

const inputDir = path.dirname(inputPath);
const outputDir = path.dirname(outputPath);
const binName = `${path.basename(outputPath, path.extname(outputPath))}.bin`;

const sourceSize = fs.statSync(inputPath).size;
const gltf = JSON.parse(fs.readFileSync(inputPath, "utf8"));

if (!Array.isArray(gltf.buffers) || gltf.buffers.length === 0) {
    fail("gltf has no buffers");
}

const DATA_URI_PREFIX = /^data:.*?;base64,/;
let embeddedCount = 0;

// 1. Декодируем каждый буфер (data: → bytes, внешний .bin читаем с диска),
//    склеиваем в один бинарник с выравниванием чанков по 4 байта.
const chunks = [];
const bufferBaseOffsets = [];
let totalLength = 0;

gltf.buffers.forEach((buffer, index) => {
    let bytes;
    const uri = String(buffer.uri || "");
    if (DATA_URI_PREFIX.test(uri)) {
        embeddedCount++;
        bytes = Buffer.from(uri.replace(DATA_URI_PREFIX, ""), "base64");
    } else if (uri) {
        const externalPath = path.resolve(inputDir, decodeURIComponent(uri));
        if (!fs.existsSync(externalPath)) fail(`external buffer not found: ${externalPath}`);
        bytes = fs.readFileSync(externalPath);
    } else {
        fail(`buffer ${index} has no uri (GLB?) — not supported`);
    }
    if (buffer.byteLength != null && bytes.length < buffer.byteLength) {
        fail(`buffer ${index}: decoded ${bytes.length} < declared byteLength ${buffer.byteLength}`);
    }
    bufferBaseOffsets[index] = totalLength;
    chunks.push(bytes);
    totalLength += bytes.length;
    const padding = (4 - (totalLength % 4)) % 4;
    if (padding) {
        chunks.push(Buffer.alloc(padding));
        totalLength += padding;
    }
});

if (embeddedCount === 0 && gltf.buffers.length === 1) {
    console.log(`[repack_gltf] already external, nothing to do: ${inputPath}`);
    process.exit(0);
}

// 2. Все bufferViews переводим на единственный буфер 0 со смещением своего чанка.
(gltf.bufferViews || []).forEach((view) => {
    const base = bufferBaseOffsets[view.buffer || 0];
    if (base == null) fail(`bufferView references missing buffer ${view.buffer}`);
    view.buffer = 0;
    view.byteOffset = (view.byteOffset || 0) + base;
});

gltf.buffers = [{ byteLength: totalLength, uri: binName }];

// 3. Относительные URI (текстуры и пр.) переписываем относительно папки output.
const relativePrefix = path.relative(outputDir, inputDir);
if (relativePrefix) {
    const rewriteUri = (owner) => {
        const uri = owner && typeof owner.uri === "string" ? owner.uri : "";
        if (!uri || DATA_URI_PREFIX.test(uri) || /^[a-z][a-z0-9+.-]*:/i.test(uri)) return;
        owner.uri = path.posix.join(relativePrefix.split(path.sep).join("/"), uri);
    };
    (gltf.images || []).forEach(rewriteUri);
}

// 4. Пишем bin и gltf атомарно (temp + rename), чтобы in-place не портил файл.
fs.mkdirSync(outputDir, { recursive: true });
const binPath = path.join(outputDir, binName);
const bin = Buffer.concat(chunks, totalLength);
fs.writeFileSync(`${binPath}.tmp`, bin);
fs.renameSync(`${binPath}.tmp`, binPath);

const json = JSON.stringify(gltf);
fs.writeFileSync(`${outputPath}.tmp`, json);
fs.renameSync(`${outputPath}.tmp`, outputPath);

// 5. Контроль: перечитываем результат и сверяем границы bufferViews.
const check = JSON.parse(fs.readFileSync(outputPath, "utf8"));
const maxEnd = (check.bufferViews || []).reduce(
    (max, view) => Math.max(max, (view.byteOffset || 0) + (view.byteLength || 0)),
    0,
);
if (maxEnd > totalLength) fail(`validation failed: bufferView end ${maxEnd} > bin ${totalLength}`);

const mb = (value) => `${(value / 1024 / 1024).toFixed(1)} MB`;
console.log(
    `[repack_gltf] ${path.basename(inputPath)} (${mb(sourceSize)}, embedded buffers: ${embeddedCount})`
    + ` -> ${path.basename(outputPath)} (${mb(json.length)}) + ${binName} (${mb(totalLength)})`,
);
