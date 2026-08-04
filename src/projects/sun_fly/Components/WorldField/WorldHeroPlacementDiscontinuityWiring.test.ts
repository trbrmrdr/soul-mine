import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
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

function extractCase(source: string, phase: "input" | "commit" | "teleport") {
    const start = source.indexOf(`case "${phase}":`);
    assert(start >= 0, `moveHeroInWorld: missing ${phase} case`);
    const end = source.indexOf("break;", start);
    assert(end >= 0, `moveHeroInWorld: missing ${phase} break`);
    return source.slice(start, end + "break;".length);
}

function countMarks(source: string) {
    return source.match(/this\.worldField\.markTeleported\s*\(\s*\)/g)?.length ?? 0;
}

const appSource = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/Sun-FlayApp.ts"),
    "utf8",
);
const methodStart = appSource.indexOf("\tmoveHeroInWorld(");
assert(methodStart >= 0, "SunFlyApp.moveHeroInWorld is missing");
const methodSignatureEnd = appSource.indexOf("\n\t) {", methodStart);
assert(methodSignatureEnd >= 0, "SunFlyApp.moveHeroInWorld signature is incomplete");
const methodOpen = appSource.indexOf("{", methodSignatureEnd);
const methodEnd = findMatchingBrace(appSource, methodOpen);
const methodSource = appSource.slice(methodStart, methodEnd + 1);

assert(
    countMarks(extractCase(methodSource, "input")) === 0,
    "continuous placement input must preserve WorldField generation progress",
);
assert(
    countMarks(extractCase(methodSource, "commit")) === 1,
    "placement commit must retain one terminal WorldField discontinuity",
);
assert(
    countMarks(extractCase(methodSource, "teleport")) === 1,
    "direct teleport must not double-mark WorldField discontinuity",
);
assert(
    countMarks(methodSource) === 2,
    "only terminal commit and real teleport may mark WorldField discontinuity",
);

assert(
    !extractCase(methodSource, "input").includes("_notifyPlacementDiscontinuity"),
    "continuous placement input must not reset owner-side placement state",
);
assert(
    extractCase(methodSource, "commit").includes("_notifyPlacementDiscontinuity"),
    "placement commit must notify owner-side discontinuity once",
);

console.log("World Hero placement discontinuity wiring tests passed");
