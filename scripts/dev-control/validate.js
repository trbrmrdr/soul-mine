const { loadAndValidateTargets } = require("./manifest.js");
const { inspectReleaseBundles, loadReleaseBuildManifest } = require("./release-builds.js");

try {
    const targets = loadAndValidateTargets();
    const releaseManifest = loadReleaseBuildManifest();
    const releaseBundles = inspectReleaseBundles(releaseManifest);
    process.stdout.write(`Soulmine dev manifest: ${targets.length} target(s), проверка пройдена.\n`);
    for (const target of targets) {
        process.stdout.write(`- ${target.id}: ${target.port} -> ${target.output || target.healthUrl || target.openUrls[0]}\n`);
    }
    process.stdout.write(`Soulmine release manifest: ${releaseManifest.actions.length} action(s), проверка пройдена.\n`);
    for (const bundle of releaseBundles) {
        process.stdout.write(`- ${bundle.id}: ${bundle.status} -> ${bundle.output}\n`);
    }
} catch (error) {
    process.stderr.write(`Soulmine dev manifest: ${error.message}\n`);
    process.exitCode = 1;
}
