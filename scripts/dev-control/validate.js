const { loadAndValidateTargets } = require("./manifest.js");

try {
    const targets = loadAndValidateTargets();
    process.stdout.write(`Soulmine dev manifest: ${targets.length} target(s), проверка пройдена.\n`);
    for (const target of targets) {
        process.stdout.write(`- ${target.id}: ${target.port} -> ${target.output}\n`);
    }
} catch (error) {
    process.stderr.write(`Soulmine dev manifest: ${error.message}\n`);
    process.exitCode = 1;
}
