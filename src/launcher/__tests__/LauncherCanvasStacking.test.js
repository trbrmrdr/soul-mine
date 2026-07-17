const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "../../..");

test("project canvas не уходит под непрозрачный фон страницы", () => {
    const styles = fs.readFileSync(path.join(root, "styles/style.scss"), "utf8");
    const canvasContainer = styles.match(/\.canvas-container\s*\{([\s\S]*?)\}/)?.[1] || "";

    assert.match(canvasContainer, /z-index:\s*0\s*;/);
    assert.doesNotMatch(canvasContainer, /z-index:\s*-\d+/);
});
