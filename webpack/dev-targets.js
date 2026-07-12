const path = require("path");
const manifest = require("../dev-targets.json");

const root = path.resolve(__dirname, "..");
const targets = Object.fromEntries(manifest.map((definition) => [definition.id, {
    ...definition,
    entry: `./${definition.entry.replace(/^\.\//, "")}`,
    sourceRoot: path.resolve(root, definition.sourceRoot),
    open: definition.openUrls.map((url) => {
        const parsed = new URL(url);
        return `${parsed.pathname}${parsed.search}`;
    }),
}]));

function getDevTarget(id) {
    const target = targets[id];
    if (target) return target;
    throw new Error(`Unknown dev target ${id}. Available: ${Object.keys(targets).join(", ")}`);
}

module.exports = { targets, getDevTarget };
