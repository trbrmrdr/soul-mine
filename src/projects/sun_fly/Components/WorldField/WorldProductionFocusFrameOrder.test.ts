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

const appSource = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/Sun-FlayApp.ts"),
    "utf8",
);
const morphSource = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/Components/MorphMesh/MorphMesh.ts"),
    "utf8",
);

const authoritativeWrites = appSource.match(
    /this\.worldField\.setProductionFocus\s*\(/g,
) ?? [];
const nestedMorphWrites = morphSource.match(
    /this\.worldField\.setProductionFocus\s*\(/g,
) ?? [];

assert(
    authoritativeWrites.length === 1,
    `SunFlyApp must have one authoritative WorldField.setProductionFocus call, got ${authoritativeWrites.length}`,
);
assert(
    nestedMorphWrites.length === 0,
    `MorphMesh fan-out must not write WorldField.setProductionFocus, got ${nestedMorphWrites.length}`,
);

assertBefore(
    appSource,
    "this.hero.finishFrame(",
    "this._productionFocus.sample(",
    "final Hero state before ProductionFocus sample",
);
assertBefore(
    appSource,
    "this._productionFocus.sample(",
    "this.worldField.setProductionFocus(productionFocus)",
    "snapshot sample before WorldField relocation",
);
assertBefore(
    appSource,
    "this.worldField.setProductionFocus(productionFocus)",
    "this.worldField?.advanceBackgroundGeneration(this.webGLRenderer)",
    "WorldField focus request before the sole generation frame step",
);
assertBefore(
    appSource,
    "this.worldField?.advanceBackgroundGeneration(this.webGLRenderer)",
    "productionFocus.setTravelRevision(this.worldField.travelRevision)",
    "atomic generation publication before final snapshot revision",
);
assertBefore(
    appSource,
    "productionFocus.setTravelRevision(this.worldField.travelRevision)",
    "this.morph_mesh?.setProductionFocus(productionFocus)",
    "final snapshot revision before Morph fan-out",
);
assertBefore(
    appSource,
    "this.morph_mesh?.setProductionFocus(productionFocus)",
    "this.grass?.setProductionFocus(productionFocus)",
    "Morph before Grass fan-out",
);
assertBefore(
    appSource,
    "this.grass?.setProductionFocus(productionFocus)",
    "this.worldWind?.setProductionFocus(productionFocus)",
    "Grass before Wind fan-out",
);
assertBefore(
    appSource,
    "this.worldWind?.setProductionFocus(productionFocus)",
    "this._worldMap?.setProductionFocus(productionFocus)",
    "Wind before Map fan-out",
);

console.log("World ProductionFocus frame-order tests passed");
