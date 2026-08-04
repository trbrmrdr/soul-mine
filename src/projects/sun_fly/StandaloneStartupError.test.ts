import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function assert(condition: unknown, label: string): asserts condition {
    if (!condition) throw new Error(label);
}

const source = readFileSync(
    resolve(process.cwd(), "src/projects/sun_fly/standalone.ts"),
    "utf8",
);

assert(
    source.includes('loader?.fail?.();'),
    "startup overlay must reuse the canonical SoulmineLoader error state",
);
assert(
    source.includes('banner.dataset.sunFlyStartupError = "true";'),
    "startup failure must expose a stable full-screen overlay marker",
);
assert(
    source.includes('window.sunFlyStandaloneApp = new SunFlyApp(root, canvas);'),
    "standalone constructor wiring is missing",
);
assert(
    source.includes('reportStandaloneStartupError("SUNFLY STARTUP ERROR", error);'),
    "constructor failures must be reported on screen",
);
assert(
    source.includes('startSunFlyStandalone().catch((error) => {'),
    "rejected async startup must have a terminal catch",
);
assert(
    source.includes('reportStandaloneStartupError("SUNFLY ASYNC STARTUP ERROR", error);'),
    "async startup failures must use the same visible overlay",
);
assert(
    source.includes('reportStandaloneStartupError("AGENT PROFILE ERROR", error);'),
    "agent-profile failures must keep their exact category in the shared overlay",
);

console.log("SunFly standalone startup error visibility tests passed");
