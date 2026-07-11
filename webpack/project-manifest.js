const path = require("path");
const manifest = require("../project-manifest.json");

const root = path.resolve(__dirname, "..");

const projects = Object.fromEntries(manifest.map((definition) => [definition.id, {
    ...definition,
    entry: definition.devEntry,
    sourceRoot: path.join(root, definition.sourceRoot),
    output: definition.devOutput,
    open: definition.devOpen,
    port: definition.devPort,
}]));

function getProject(id) {
    const project = projects[id];
    if (project) return project;
    throw new Error(`Unknown PROJECT=${id}. Available: ${Object.keys(projects).join(", ")}`);
}

module.exports = {
    projects,
    getProject,
};
