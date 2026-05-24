#!/usr/bin/env node

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");

const DEFAULT_FILES = [
  "public/assets/sun_fly/bird/glb_common_kingfisher_runtime/scene.gltf",
  "public/assets/sun_fly/05- Eurasian.Tree.Sparrow/runtime/sparrow_runtime.gltf",
  "public/assets/sun_fly/05- Platypus/ae648e2107d94387b316943e15f714fc_Textured.gltf",
  "public/assets/sun_fly/08- Cheetah/runtime/cheetah_runtime.gltf",
  "public/assets/sun_fly/04- Humpback.Whale/model.gltf",
];

const COMPONENT_COUNTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

const COMPONENT_BYTES = {
  5120: 1,
  5121: 1,
  5122: 2,
  5123: 2,
  5125: 4,
  5126: 4,
};

function readGlb(filePath) {
  const buffer = fs.readFileSync(filePath);
  if (buffer.toString("utf8", 0, 4) !== "glTF") {
    throw new Error("Not a GLB file");
  }

  let offset = 12;
  let json = null;
  const bins = [];

  while (offset < buffer.length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.toString("utf8", offset + 4, offset + 8);
    const chunk = buffer.subarray(offset + 8, offset + 8 + chunkLength);

    if (chunkType === "JSON") {
      json = JSON.parse(chunk.toString("utf8"));
    } else if (chunkType === "BIN\0") {
      bins.push(chunk);
    }

    offset += 8 + chunkLength;
  }

  if (!json) {
    throw new Error("GLB JSON chunk not found");
  }

  return { gltf: json, embeddedBuffers: bins };
}

function loadGltf(inputFile) {
  const filePath = path.resolve(ROOT, inputFile);
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".glb") {
    const parsed = readGlb(filePath);
    return { filePath, ...parsed };
  }

  const gltf = JSON.parse(fs.readFileSync(filePath, "utf8"));
  return { filePath, gltf, embeddedBuffers: [] };
}

function loadBuffer(filePath, gltf, embeddedBuffers, index) {
  const bufferDef = gltf.buffers && gltf.buffers[index];
  if (!bufferDef) {
    return null;
  }

  if (!bufferDef.uri) {
    return embeddedBuffers[index] || embeddedBuffers[0] || null;
  }

  if (bufferDef.uri.startsWith("data:")) {
    const base64 = bufferDef.uri.slice(bufferDef.uri.indexOf(",") + 1);
    return Buffer.from(base64, "base64");
  }

  return fs.readFileSync(path.resolve(path.dirname(filePath), bufferDef.uri));
}

function accessorSummary(filePath, gltf, embeddedBuffers, accessorIndex) {
  const accessor = gltf.accessors && gltf.accessors[accessorIndex];
  if (!accessor) {
    return "missing accessor";
  }

  const typeSize = COMPONENT_COUNTS[accessor.type] || 1;
  const componentSize = COMPONENT_BYTES[accessor.componentType] || 0;
  const view = gltf.bufferViews && gltf.bufferViews[accessor.bufferView];
  let range = "";

  if (view && accessor.type === "VEC2" && accessor.componentType === 5126) {
    const buffer = loadBuffer(filePath, gltf, embeddedBuffers, view.buffer || 0);
    if (buffer) {
      const stride = view.byteStride || typeSize * componentSize;
      const start = (view.byteOffset || 0) + (accessor.byteOffset || 0);
      let minU = Infinity;
      let minV = Infinity;
      let maxU = -Infinity;
      let maxV = -Infinity;

      for (let i = 0; i < accessor.count; i += 1) {
        const at = start + i * stride;
        const u = buffer.readFloatLE(at);
        const v = buffer.readFloatLE(at + 4);
        minU = Math.min(minU, u);
        minV = Math.min(minV, v);
        maxU = Math.max(maxU, u);
        maxV = Math.max(maxV, v);
      }

      range = ` range=[${minU.toFixed(3)},${minV.toFixed(3)} -> ${maxU.toFixed(3)},${maxV.toFixed(3)}]`;
    }
  }

  return `${accessor.type}/${accessor.count}${range}`;
}

function textureLikeImages(gltf) {
  return (gltf.images || [])
    .map((image) => image.uri || image.name || "")
    .filter(Boolean)
    .filter((name) => /uv2|fur|feather|hair|sheen|subsur/i.test(name));
}

function inspect(inputFile) {
  const { filePath, gltf, embeddedBuffers } = loadGltf(inputFile);
  const rel = path.relative(ROOT, filePath);
  let primitiveCount = 0;
  let texcoord0Count = 0;
  let texcoord1Count = 0;

  console.log(`\n${rel}`);
  console.log(`images with detail names: ${textureLikeImages(gltf).join(", ") || "none"}`);

  for (const mesh of gltf.meshes || []) {
    for (const primitive of mesh.primitives || []) {
      primitiveCount += 1;
      const attrs = primitive.attributes || {};
      const material = (gltf.materials && gltf.materials[primitive.material]) || {};
      const texAttrs = Object.keys(attrs).filter((key) => key.startsWith("TEXCOORD_"));

      if (attrs.TEXCOORD_0 !== undefined) {
        texcoord0Count += 1;
      }
      if (attrs.TEXCOORD_1 !== undefined) {
        texcoord1Count += 1;
      }

      const uvSummary = texAttrs
        .map((key) => `${key}:${accessorSummary(filePath, gltf, embeddedBuffers, attrs[key])}`)
        .join(" | ");

      console.log(
        `- ${mesh.name || "mesh"} / ${material.name || "material"} / ${uvSummary || "no TEXCOORD attrs"}`
      );
    }
  }

  console.log(
    `summary: primitives=${primitiveCount}, with TEXCOORD_0=${texcoord0Count}, with TEXCOORD_1=${texcoord1Count}`
  );
}

const inputs = process.argv.slice(2);
const files = inputs.length ? inputs : DEFAULT_FILES;

for (const file of files) {
  inspect(file);
}
