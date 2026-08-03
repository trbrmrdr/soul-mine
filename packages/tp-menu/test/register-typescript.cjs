const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".scss"] = (module, filename) => {
    module._compile("", filename);
};

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const result = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            moduleResolution: ts.ModuleResolutionKind.NodeJs,
            target: ts.ScriptTarget.ES2020,
        },
        fileName: filename,
        reportDiagnostics: false,
    });
    module._compile(result.outputText, filename);
};
