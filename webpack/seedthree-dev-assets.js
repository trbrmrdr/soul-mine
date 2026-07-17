const fs = require("fs");
const path = require("path");

const workspaceRoot = path.resolve(__dirname, "..");
const sourceAssetsRoot = path.join(workspaceRoot, "Resources", "SeedThree", "assets");
const generatedPackRoot = path.join(workspaceRoot, ".dev-control", "seedthree-packs");

function getSeedThreeDevStaticEntries() {
    fs.mkdirSync(generatedPackRoot, { recursive: true });
    const entries = [{
        directory: generatedPackRoot,
        publicPath: "/__seedthree-packs__",
        serveIndex: false,
        watch: false,
    }];
    if (fs.existsSync(sourceAssetsRoot)) {
        entries.push({
            directory: sourceAssetsRoot,
            publicPath: "/__seedthree-assets__",
            serveIndex: false,
            watch: false,
        });
    }
    return entries;
}

module.exports = {
    generatedPackRoot,
    getSeedThreeDevStaticEntries,
    sourceAssetsRoot,
};
