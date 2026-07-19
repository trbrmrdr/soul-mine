const path = require("path");
const fs = require("fs");

const ROOT = path.resolve(__dirname, "../..");
const VERSIONED_MANIFEST_NAME = "dev-targets.json";
const LOCAL_MANIFEST_NAME = "dev-targets.local.json";
const LOCAL_PROJECTS_DIRECTORY = ".local-projects";
const TARGET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function loadAndValidateTargets({ root = ROOT, controlPort = 3399, checkWebpack = true } = {}) {
    const resolvedRoot = path.resolve(root);
    const versionedManifestPath = path.join(resolvedRoot, VERSIONED_MANIFEST_NAME);
    const localManifestPath = path.join(resolvedRoot, LOCAL_MANIFEST_NAME);
    const versionedTargets = readManifest(versionedManifestPath, "Основной dev manifest");
    const localTargets = readManifest(localManifestPath, "Локальный dev manifest", { optional: true });
    const packageJson = readJsonFile(path.join(resolvedRoot, "package.json"), "Корневой package.json");
    const ids = new Set();
    const ports = new Set([controlPort]);
    const outputs = new Set();

    for (const target of versionedTargets) {
        reserveCommonFields(target, { ids, ports, outputs, outputRequired: true });
        validateVersionedTarget(target, resolvedRoot, packageJson);
    }

    const activeLocalTargets = [];
    for (const target of localTargets) {
        reserveCommonFields(target, { ids, ports, outputs, outputRequired: false });
        validateLocalTargetShape(target);
    }
    for (const target of localTargets) {
        const activeTarget = resolveLocalTarget(target, resolvedRoot);
        if (activeTarget) activeLocalTargets.push(activeTarget);
    }

    if (checkWebpack) validateWebpackConfigs(versionedTargets, resolvedRoot);
    const activeVersionedTargets = versionedTargets.map((target) => ({
        ...target,
        cwd: resolvedRoot,
    }));
    return [...activeVersionedTargets, ...activeLocalTargets];
}

function readManifest(manifestPath, label, { optional = false } = {}) {
    let source;
    try {
        source = fs.readFileSync(manifestPath, "utf8");
    } catch (error) {
        if (optional && error.code === "ENOENT") return [];
        throw new Error(`${label}: не удалось прочитать ${manifestPath}: ${error.message}`);
    }

    let value;
    try {
        value = JSON.parse(source);
    } catch (error) {
        throw new Error(`${label}: некорректный JSON в ${manifestPath}: ${error.message}`);
    }
    if (!Array.isArray(value)) throw new Error(`${label}: корнем ${manifestPath} должен быть массив`);
    return value;
}

function readJsonFile(filePath, label) {
    let source;
    try {
        source = fs.readFileSync(filePath, "utf8");
    } catch (error) {
        throw new Error(`${label}: не удалось прочитать ${filePath}: ${error.message}`);
    }
    try {
        return JSON.parse(source);
    } catch (error) {
        throw new Error(`${label}: некорректный JSON в ${filePath}: ${error.message}`);
    }
}

function reserveCommonFields(target, { ids, ports, outputs, outputRequired }) {
    if (!target || typeof target !== "object" || Array.isArray(target)) {
        throw new Error("Dev target должен быть JSON-объектом");
    }
    if (typeof target.id !== "string" || target.id.length > 80 || !TARGET_ID_PATTERN.test(target.id)) {
        throw new Error(`Неверный dev target id: ${target.id}`);
    }
    if (ids.has(target.id)) throw new Error(`Повторяющийся dev target id: ${target.id}`);
    if (!Number.isInteger(target.port) || target.port < 1 || target.port > 65535 || ports.has(target.port)) {
        throw new Error(`Повторяющийся или неверный порт dev target ${target.id}: ${target.port}`);
    }

    if (outputRequired && (!target.output || outputs.has(target.output))) {
        throw new Error(`Повторяющийся или пустой output dev target ${target.id}: ${target.output}`);
    }
    if (!outputRequired && target.output !== undefined) {
        if (typeof target.output !== "string" || !target.output || outputs.has(target.output)) {
            throw new Error(`Повторяющийся или пустой output dev target ${target.id}: ${target.output}`);
        }
    }

    ids.add(target.id);
    ports.add(target.port);
    if (target.output) outputs.add(target.output);
}

function validateCommandShape(target) {
    if (!Array.isArray(target.command) || target.command.length !== 3 || target.command[0] !== "npm" || target.command[1] !== "run" || typeof target.command[2] !== "string" || !target.command[2]) {
        throw new Error(`Для dev target ${target.id} разрешена только command-маска npm run <script>`);
    }
}

function assertPackageScript(target, packageJson, packageLabel) {
    const script = packageJson.scripts?.[target.command[2]];
    if (typeof script !== "string" || !script.trim()) {
        throw new Error(`Dev target ${target.id}: не найден package script ${target.command[2]} в ${packageLabel}`);
    }
}

function validateOpenUrls(target) {
    if (!Array.isArray(target.openUrls) || !target.openUrls.length) {
        throw new Error(`Dev target ${target.id}: openUrls не заданы`);
    }
    for (const url of target.openUrls) validateLocalUrl(target, url, "URL");
}

function validateProjectId(target, { required = false } = {}) {
    if (target.projectId === undefined && !required) return;
    if (typeof target.projectId !== "string" || target.projectId.length > 80 || !TARGET_ID_PATTERN.test(target.projectId)) {
        throw new Error(`Dev target ${target.id}: неверный projectId ${target.projectId}`);
    }
}

function validateLocalUrl(target, value, label) {
    if (typeof value !== "string" || !value.trim()) {
        throw new Error(`Dev target ${target.id}: ${label} должен быть непустой строкой URL`);
    }
    let parsed;
    try {
        parsed = new URL(value);
    } catch {
        throw new Error(`Dev target ${target.id}: ${label} ${value} не является корректным URL`);
    }
    if (parsed.protocol !== "http:") {
        throw new Error(`Dev target ${target.id}: ${label} ${value} должен использовать protocol http:`);
    }
    if (parsed.username || parsed.password) {
        throw new Error(`Dev target ${target.id}: ${label} не должен содержать username или password`);
    }
    if (!["localhost", "127.0.0.1"].includes(parsed.hostname) || Number(parsed.port) !== target.port) {
        throw new Error(`Dev target ${target.id}: ${label} ${value} не соответствует порту ${target.port}`);
    }
}

function validateVersionedTarget(target, root, packageJson) {
    validateProjectId(target, { required: true });
    validateCommandShape(target);
    assertPackageScript(target, packageJson, "корневом package.json");

    for (const requiredPath of [target.sourceRoot, target.entry, target.html, target.webpackConfig]) {
        if (!requiredPath || !fs.existsSync(path.join(root, requiredPath))) {
            throw new Error(`Dev target ${target.id}: не найден ${requiredPath}`);
        }
    }
    if (target.kind !== "launcher") {
        const standaloneHtml = fs.readFileSync(path.join(root, target.html), "utf8");
        const loaderCss = "/runtime/soulmine-loader.css";
        const loaderScript = "/runtime/soulmine-loader.js";
        const loaderIndex = standaloneHtml.indexOf(loaderScript);
        const bundleIndex = standaloneHtml.indexOf(target.output);
        if (!standaloneHtml.includes(loaderCss) || loaderIndex < 0) {
            throw new Error(`Dev target ${target.id}: standalone HTML не подключает общий Soulmine Loader`);
        }
        if (bundleIndex >= 0 && loaderIndex > bundleIndex) {
            throw new Error(`Dev target ${target.id}: Soulmine Loader должен подключаться раньше bundle`);
        }
    }
    validateOpenUrls(target);
}

function validateLocalTargetShape(target) {
    if (target.kind !== "external-app") {
        throw new Error(`Локальный dev target ${target.id}: поддерживается только kind external-app`);
    }
    if (typeof target.name !== "string" || !target.name.trim()) {
        throw new Error(`Локальный dev target ${target.id}: name не задан`);
    }
    validateProjectId(target);
    validateCommandShape(target);
    validateOpenUrls(target);
    if (typeof target.healthUrl !== "string" || !target.healthUrl) {
        throw new Error(`Локальный dev target ${target.id}: healthUrl не задан`);
    }
    validateLocalUrl(target, target.healthUrl, "healthUrl");
    validateWorkspaceRootValue(target);
}

function validateWorkspaceRootValue(target) {
    const workspaceRoot = target.workspaceRoot;
    if (typeof workspaceRoot !== "string" || !workspaceRoot.trim()) {
        throw new Error(`Локальный dev target ${target.id}: workspaceRoot не задан`);
    }
    if (path.isAbsolute(workspaceRoot) || path.win32.isAbsolute(workspaceRoot)) {
        throw new Error(`Локальный dev target ${target.id}: абсолютный workspaceRoot запрещён`);
    }
    if (workspaceRoot.includes("\\")) {
        throw new Error(`Локальный dev target ${target.id}: workspaceRoot должен использовать разделитель /`);
    }

    const segments = workspaceRoot.split("/");
    if (segments.includes("..")) {
        throw new Error(`Локальный dev target ${target.id}: .. в workspaceRoot запрещён`);
    }
    const normalizedSegments = segments.filter((segment) => segment && segment !== ".");
    if (normalizedSegments[0] !== LOCAL_PROJECTS_DIRECTORY || normalizedSegments.length < 2) {
        throw new Error(`Локальный dev target ${target.id}: workspaceRoot должен находиться внутри ${LOCAL_PROJECTS_DIRECTORY}/`);
    }
}

function resolveLocalTarget(target, root) {
    const localProjectsPath = path.join(root, LOCAL_PROJECTS_DIRECTORY);
    const workspacePath = path.resolve(root, target.workspaceRoot);
    const lexicalRelative = path.relative(localProjectsPath, workspacePath);
    if (!lexicalRelative || lexicalRelative.startsWith(`..${path.sep}`) || lexicalRelative === ".." || path.isAbsolute(lexicalRelative)) {
        throw new Error(`Локальный dev target ${target.id}: workspaceRoot должен находиться внутри ${LOCAL_PROJECTS_DIRECTORY}/`);
    }

    if (!pathExists(localProjectsPath) || !pathExists(workspacePath)) return null;

    let realRootPath;
    let realLocalProjectsPath;
    let realWorkspacePath;
    try {
        realRootPath = fs.realpathSync(root);
        realLocalProjectsPath = fs.realpathSync(localProjectsPath);
        realWorkspacePath = fs.realpathSync(workspacePath);
    } catch (error) {
        throw new Error(`Локальный dev target ${target.id}: не удалось определить realpath workspaceRoot: ${error.message}`);
    }

    if (realLocalProjectsPath !== path.join(realRootPath, LOCAL_PROJECTS_DIRECTORY)) {
        throw new Error(`Локальный dev target ${target.id}: ${LOCAL_PROJECTS_DIRECTORY} не может быть symlink за пределы корня Soulmine`);
    }

    const realRelative = path.relative(realLocalProjectsPath, realWorkspacePath);
    if (!realRelative || realRelative.startsWith(`..${path.sep}`) || realRelative === ".." || path.isAbsolute(realRelative)) {
        throw new Error(`Локальный dev target ${target.id}: workspaceRoot выходит за пределы ${LOCAL_PROJECTS_DIRECTORY}/ после realpath`);
    }
    if (!fs.statSync(realWorkspacePath).isDirectory()) {
        throw new Error(`Локальный dev target ${target.id}: workspaceRoot не является каталогом`);
    }

    const workspacePackagePath = path.join(realWorkspacePath, "package.json");
    const workspacePackageJson = readJsonFile(workspacePackagePath, `Локальный dev target ${target.id}, package.json workspace`);
    assertPackageScript(target, workspacePackageJson, workspacePackagePath);
    return { ...target, cwd: realWorkspacePath };
}

function pathExists(filePath) {
    try {
        fs.lstatSync(filePath);
        return true;
    } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
    }
}

function validateWebpackConfigs(targets, root = ROOT) {
    const oldControlled = process.env.SOULMINE_CONTROLLED;
    const oldProject = process.env.PROJECT;
    process.env.SOULMINE_CONTROLLED = "true";
    try {
        for (const target of targets) {
            const configPath = path.join(root, target.webpackConfig);
            if (target.webpackConfig.endsWith("webpack.project-dev.js")) process.env.PROJECT = target.id;
            delete require.cache[require.resolve(configPath)];
            const config = require(configPath);
            const entries = Array.isArray(config.entry) ? config.entry : [config.entry];
            const expectedEntry = `./${target.entry.replace(/^\.\//, "")}`;
            if (config.devServer?.port !== target.port) throw new Error(`${target.id}: webpack port не совпадает с manifest`);
            if (config.devServer?.host !== "0.0.0.0") throw new Error(`${target.id}: webpack devServer.host должен быть 0.0.0.0 для доступа из локальной сети`);
            if (config.output?.filename !== target.output) throw new Error(`${target.id}: webpack output не совпадает с manifest`);
            if (!entries.includes(expectedEntry)) throw new Error(`${target.id}: webpack entry не совпадает с manifest`);
        }
    } finally {
        if (oldControlled === undefined) delete process.env.SOULMINE_CONTROLLED;
        else process.env.SOULMINE_CONTROLLED = oldControlled;
        if (oldProject === undefined) delete process.env.PROJECT;
        else process.env.PROJECT = oldProject;
    }
}

module.exports = { ROOT, loadAndValidateTargets };
