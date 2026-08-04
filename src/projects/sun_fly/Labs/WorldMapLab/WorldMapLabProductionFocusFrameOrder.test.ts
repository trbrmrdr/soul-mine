import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

function assertBefore(source: string, first: string, second: string, label: string) {
    const firstIndex = source.indexOf(first);
    const secondIndex = source.indexOf(second);
    assert(firstIndex >= 0, `${label}: missing ${first}`);
    assert(secondIndex >= 0, `${label}: missing ${second}`);
    assert(firstIndex < secondIndex, `${label}: ${first} must precede ${second}`);
}

function findMatchingBrace(source: string, openingBrace: number) {
    assert(source[openingBrace] === "{", "matching brace: opening token is not a brace");
    let depth = 0;
    for (let index = openingBrace; index < source.length; index += 1) {
        if (source[index] === "{") depth += 1;
        if (source[index] !== "}") continue;
        depth -= 1;
        if (depth === 0) return index;
    }
    throw new Error("matching brace: closing token is missing");
}

const appSource = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/Labs/WorldMapLab/WorldMapLabApp.ts"),
    "utf8",
);
const methodStart = appSource.indexOf("protected override beforeMainSceneRender(");
assert(methodStart >= 0, "WorldMapLab frame method is missing");
const methodOpen = appSource.indexOf("{", methodStart);
const methodEnd = findMatchingBrace(appSource, methodOpen);
const frameSource = appSource.slice(methodStart, methodEnd + 1);

const focusWrites = frameSource.match(/this\._worldField\.setProductionFocus\s*\(/g) ?? [];
const generationSteps = frameSource.match(/this\._worldField\.advanceBackgroundGeneration\s*\(/g) ?? [];
assert(
    focusWrites.length === 1,
    `WorldMapLab must have one authoritative WorldField focus write, got ${focusWrites.length}`,
);
assert(
    generationSteps.length === 1,
    `WorldMapLab must have one background-generation frame step, got ${generationSteps.length}`,
);

assertBefore(
    frameSource,
    "this._hero.finishFrame(",
    "this._productionFocus.sample(",
    "final live Hero state before ProductionFocus sample",
);
assertBefore(
    frameSource,
    "this._productionFocus.sample(",
    "this._worldField.setProductionFocus(productionFocus)",
    "snapshot sample before WorldField relocation",
);
assertBefore(
    frameSource,
    "this._worldField.setProductionFocus(productionFocus)",
    "this._worldField.advanceBackgroundGeneration(this.webGLRenderer)",
    "WorldField focus request before generation step",
);
assertBefore(
    frameSource,
    "this._worldField.advanceBackgroundGeneration(this.webGLRenderer)",
    "productionFocus.setTravelRevision(this._worldField.travelRevision)",
    "atomic publication before final snapshot revision",
);
assertBefore(
    frameSource,
    "productionFocus.setTravelRevision(this._worldField.travelRevision)",
    "this._morphMesh.setProductionFocus(productionFocus)",
    "final snapshot revision before Morph fan-out",
);
assertBefore(
    frameSource,
    "this._morphMesh.setProductionFocus(productionFocus)",
    "this._grass.setProductionFocus(productionFocus)",
    "Morph before Grass fan-out",
);
assertBefore(
    frameSource,
    "this._grass.setProductionFocus(productionFocus)",
    "this._map.setProductionFocus(productionFocus)",
    "Grass before Map fan-out",
);
assertBefore(
    frameSource,
    "this._map.setProductionFocus(productionFocus)",
    "this._morphMesh.draw(",
    "all focus consumers before live production work",
);

const firstLiveBlock = frameSource.indexOf("if (productionLive) {");
assert(firstLiveBlock >= 0, "initial live-only simulation block is missing");
const firstLiveOpen = frameSource.indexOf("{", firstLiveBlock);
const firstLiveEnd = findMatchingBrace(frameSource, firstLiveOpen);
const sampleIndex = frameSource.indexOf("this._productionFocus.sample(");
const generationIndex = frameSource.indexOf("this._worldField.advanceBackgroundGeneration(");
const secondLiveBlock = frameSource.indexOf("if (productionLive) {", firstLiveEnd + 1);
assert(secondLiveBlock >= 0, "live-only production-consumer block is missing");
assert(
    sampleIndex > firstLiveEnd && generationIndex > firstLiveEnd,
    "Paused Map must still sample focus and advance background generation",
);
assert(
    generationIndex < secondLiveBlock,
    "background generation must stay outside the live-only consumer block",
);

assert(
    /this\._worldVisualLab\.update\([\s\S]*?productionFocus,\s*\);/.test(frameSource),
    "WorldVisualLab must receive the shared external ProductionFocus snapshot",
);

console.log("World Map Lab ProductionFocus frame-order tests passed");
