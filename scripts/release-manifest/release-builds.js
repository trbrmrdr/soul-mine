const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const { ROOT } = require("./manifest.js");

const MANIFEST_PATH = path.join(__dirname, "release-builds.json");
// Сцена в проекте одна: CornFlight вынесен в HTML-Games, лаборатории — в SMLabs.
// Агрегат «собрать обе сцены» вместе с ними потерял смысл.
const ALLOWED_BUILD_SCRIPTS = new Set([
    "build:launcher",
    "build:sun-fly",
]);
const RELEVANT_DIRECTORY_EXTENSIONS = new Set([
    ".ts", ".tsx", ".js", ".cjs", ".mjs", ".json",
    ".scss", ".sass", ".css",
    ".glsl", ".vs", ".fs", ".vert", ".frag", ".cpp",
    ".woff", ".woff2", ".eot", ".ttf", ".otf",
    ".svg", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif",
]);
const RELEASE_IGNORED_DIRECTORY_NAMES = new Set(["__tests__"]);
const RELEASE_TEST_FILE_PATTERN = /\.(?:test|spec)\.[^.]+$/i;
const RELEASE_LOG_LIMIT = 600;
const RELEASE_STATUS_CACHE_MS = 10000;

function isSafeId(value) {
    return typeof value === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value);
}

function resolveInsideRoot(root, relativePath, label) {
    if (typeof relativePath !== "string" || !relativePath.trim()) throw new Error(`${label}: путь не задан`);
    const resolved = path.resolve(root, relativePath);
    if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
        throw new Error(`${label}: путь выходит за пределы проекта: ${relativePath}`);
    }
    return resolved;
}

function normalizeInput(rawInput, label) {
    if (typeof rawInput === "string") return { path: rawInput, exclude: [] };
    if (!rawInput || typeof rawInput.path !== "string") throw new Error(`${label}: неверное описание input`);
    const exclude = rawInput.exclude ?? [];
    if (!Array.isArray(exclude) || exclude.some((item) => typeof item !== "string" || !item.trim())) {
        throw new Error(`${label}: exclude должен быть массивом относительных путей`);
    }
    return { path: rawInput.path, exclude };
}

function loadReleaseBuildManifest({ root = ROOT, manifestPath = MANIFEST_PATH } = {}) {
    const source = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (source.version !== 1) throw new Error(`Release manifest: неподдерживаемая версия ${source.version}`);

    const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    const inputGroups = new Map();
    for (const [groupId, groupInputs] of Object.entries(source.inputGroups || {})) {
        if (!isSafeId(groupId) || !Array.isArray(groupInputs)) throw new Error(`Release manifest: неверная группа input ${groupId}`);
        inputGroups.set(groupId, groupInputs.map((input, index) => normalizeInput(input, `Группа ${groupId}, input ${index}`)));
    }

    if (!Array.isArray(source.bundles) || !source.bundles.length) throw new Error("Release manifest: bundles не заданы");
    const bundleIds = new Set();
    const outputs = new Set();
    const bundles = source.bundles.map((rawBundle) => {
        if (!isSafeId(rawBundle.id) || bundleIds.has(rawBundle.id)) throw new Error(`Release manifest: повторяющийся bundle id ${rawBundle.id}`);
        if (!rawBundle.name || !["launcher", "project"].includes(rawBundle.kind)) {
            throw new Error(`Release manifest: неверные name/kind у bundle ${rawBundle.id}`);
        }
        resolveInsideRoot(root, rawBundle.output, `Bundle ${rawBundle.id}, output`);
        if (outputs.has(rawBundle.output)) throw new Error(`Release manifest: повторяющийся output ${rawBundle.output}`);

        const inputs = [];
        for (const groupId of rawBundle.inputGroups || []) {
            const group = inputGroups.get(groupId);
            if (!group) throw new Error(`Bundle ${rawBundle.id}: неизвестная группа input ${groupId}`);
            inputs.push(...group);
        }
        if (!Array.isArray(rawBundle.inputs)) throw new Error(`Bundle ${rawBundle.id}: inputs не заданы`);
        inputs.push(...rawBundle.inputs.map((input, index) => normalizeInput(input, `Bundle ${rawBundle.id}, input ${index}`)));
        if (!inputs.length) throw new Error(`Bundle ${rawBundle.id}: inputs пусты`);
        for (const input of inputs) resolveInsideRoot(root, input.path, `Bundle ${rawBundle.id}, input`);

        bundleIds.add(rawBundle.id);
        outputs.add(rawBundle.output);
        return { ...rawBundle, inputs };
    });

    if (!Array.isArray(source.actions) || !source.actions.length) throw new Error("Release manifest: actions не заданы");
    const actionIds = new Set();
    const scripts = new Set();
    const actions = source.actions.map((rawAction) => {
        if (!isSafeId(rawAction.id) || actionIds.has(rawAction.id)) throw new Error(`Release manifest: повторяющийся action id ${rawAction.id}`);
        if (!rawAction.name || !ALLOWED_BUILD_SCRIPTS.has(rawAction.script)) {
            throw new Error(`Build action ${rawAction.id}: script ${rawAction.script} не входит в белый список`);
        }
        if (scripts.has(rawAction.script)) throw new Error(`Release manifest: script ${rawAction.script} зарегистрирован повторно`);
        if (!packageJson.scripts?.[rawAction.script]) throw new Error(`Build action ${rawAction.id}: package script ${rawAction.script} не найден`);
        if (!Array.isArray(rawAction.bundleIds) || !rawAction.bundleIds.length || rawAction.bundleIds.some((id) => !bundleIds.has(id))) {
            throw new Error(`Build action ${rawAction.id}: указан неизвестный release bundle`);
        }
        actionIds.add(rawAction.id);
        scripts.add(rawAction.script);
        return { ...rawAction };
    });

    if (scripts.size !== ALLOWED_BUILD_SCRIPTS.size || [...ALLOWED_BUILD_SCRIPTS].some((script) => !scripts.has(script))) {
        throw new Error("Release manifest: белый список build actions зарегистрирован не полностью");
    }

    return { version: source.version, bundles, actions };
}

function isExcluded(relativePath, excludes) {
    const normalized = relativePath.split(path.sep).join("/");
    return excludes.some((exclude) => {
        const prefix = exclude.replace(/^\.\//, "").replace(/\/$/, "");
        return normalized === prefix || normalized.startsWith(`${prefix}/`);
    });
}

function collectInputFiles(root, input) {
    const absolute = resolveInsideRoot(root, input.path, "Release input");
    let stat;
    try {
        stat = fs.statSync(absolute);
    } catch (error) {
        if (error.code === "ENOENT") return { files: [], missing: true };
        throw error;
    }
    if (stat.isFile()) return { files: [{ absolute, relative: input.path, stat }], missing: false };
    if (!stat.isDirectory()) return { files: [], missing: true };

    const files = [];
    const visit = (directory, relativeDirectory = "") => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const relative = relativeDirectory ? path.join(relativeDirectory, entry.name) : entry.name;
            if (isExcluded(relative, input.exclude)) continue;
            const entryPath = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                if (RELEASE_IGNORED_DIRECTORY_NAMES.has(entry.name)) continue;
                visit(entryPath, relative);
                continue;
            }
            if (
                !entry.isFile()
                || RELEASE_TEST_FILE_PATTERN.test(entry.name)
                || !RELEVANT_DIRECTORY_EXTENSIONS.has(path.extname(entry.name).toLowerCase())
            ) continue;
            files.push({
                absolute: entryPath,
                relative: path.join(input.path, relative).split(path.sep).join("/"),
                stat: fs.statSync(entryPath),
            });
        }
    };
    visit(absolute);
    return { files, missing: false };
}

function inspectReleaseBundle(bundle, root = ROOT) {
    const outputPath = resolveInsideRoot(root, bundle.output, `Bundle ${bundle.id}, output`);
    let outputStat = null;
    try {
        const stat = fs.statSync(outputPath);
        if (stat.isFile() && stat.size > 0) outputStat = stat;
    } catch (error) {
        if (error.code !== "ENOENT") throw error;
    }

    let newestInput = null;
    let inputFileCount = 0;
    const missingInputs = [];
    for (const input of bundle.inputs) {
        const collected = collectInputFiles(root, input);
        if (collected.missing) missingInputs.push(input.path);
        for (const file of collected.files) {
            inputFileCount++;
            if (!newestInput || file.stat.mtimeMs > newestInput.mtimeMs) {
                newestInput = { path: file.relative, mtimeMs: file.stat.mtimeMs };
            }
        }
    }

    let status = "fresh";
    let reason = "Bundle на диске актуален: он не старше отслеживаемых исходников.";
    if (!outputStat) {
        status = "missing";
        reason = "Bundle на диске не собран или пуст.";
    } else if (missingInputs.length) {
        status = "stale";
        reason = `Актуальность не подтверждена: не найдены inputs ${missingInputs.join(", ")}`;
    } else if (newestInput && newestInput.mtimeMs > outputStat.mtimeMs) {
        status = "stale";
        reason = `Исходники новее bundle: ${newestInput.path}`;
    }

    return {
        id: bundle.id,
        name: bundle.name,
        kind: bundle.kind,
        output: bundle.output,
        status,
        reason,
        size: outputStat?.size ?? 0,
        modifiedAt: outputStat?.mtimeMs ?? null,
        inputFileCount,
        newestInput,
        missingInputs,
    };
}

function inspectReleaseBundles(manifest, root = ROOT) {
    return manifest.bundles.map((bundle) => inspectReleaseBundle(bundle, root));
}

function combineBundleStatus(bundleIds, bundleStatuses) {
    const selected = bundleIds.map((id) => bundleStatuses.get(id)).filter(Boolean);
    if (selected.some((bundle) => bundle.status === "missing")) return "missing";
    if (selected.some((bundle) => bundle.status === "stale")) return "stale";
    return "fresh";
}

class ReleaseBuildController {
    constructor({
        root = ROOT,
        manifest = loadReleaseBuildManifest({ root }),
        logStore = null,
        sessionId,
        broadcast = () => {},
        broadcastState = () => {},
        spawnProcess = spawn,
        getBlockingJob = () => null,
    }) {
        this.root = root;
        this.manifest = manifest;
        this.logStore = logStore;
        this.sessionId = sessionId;
        this.broadcast = broadcast;
        this.broadcastState = broadcastState;
        this.spawnProcess = spawnProcess;
        this.getBlockingJob = getBlockingJob;
        this.activeActionId = null;
        this.bundleStatusCache = null;
        this.runtimes = new Map();

        for (const action of manifest.actions) {
            let logs = [];
            if (logStore) {
                try {
                    logs = logStore.load(this.logTargetId(action.id)).slice(-RELEASE_LOG_LIMIT);
                } catch (error) {
                    process.stderr.write(`Soulmine Dev Control: не удалось прочитать журнал build ${action.id}: ${error.message}\n`);
                }
            }
            this.runtimes.set(action.id, {
                action,
                child: null,
                jobId: null,
                status: "idle",
                startedAt: null,
                finishedAt: null,
                exitCode: null,
                signal: null,
                logs,
            });
        }
    }

    logTargetId(actionId) {
        return `build-${actionId}`;
    }

    appendLog(runtime, stream, line) {
        const cleanLine = String(line).replace(/\u001b\[[0-9;]*m/g, "").replace(/\r/g, "");
        if (!cleanLine) return;
        const entry = { at: Date.now(), sessionId: this.sessionId, stream, line: cleanLine };
        runtime.logs.push(entry);
        if (runtime.logs.length > RELEASE_LOG_LIMIT) runtime.logs.splice(0, runtime.logs.length - RELEASE_LOG_LIMIT);
        if (this.logStore) {
            try {
                this.logStore.append(this.logTargetId(runtime.action.id), entry);
            } catch (error) {
                process.stderr.write(`Soulmine Dev Control: не удалось записать журнал build ${runtime.action.id}: ${error.message}\n`);
                this.logStore = null;
            }
        }
        this.broadcast({ type: "build-log", actionId: runtime.action.id, entry });
    }

    pipeLines(runtime, stream, readable) {
        let pending = "";
        readable.on("data", (chunk) => {
            pending += String(chunk).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
            const lines = pending.split("\n");
            pending = lines.pop() || "";
            for (const line of lines) this.appendLog(runtime, stream, line);
        });
        readable.on("end", () => {
            if (pending) this.appendLog(runtime, stream, pending);
            pending = "";
        });
    }

    createState() {
        const now = Date.now();
        if (!this.bundleStatusCache || now - this.bundleStatusCache.checkedAt >= RELEASE_STATUS_CACHE_MS) {
            this.bundleStatusCache = {
                checkedAt: now,
                bundles: inspectReleaseBundles(this.manifest, this.root),
            };
        }
        const { bundles, checkedAt } = this.bundleStatusCache;
        const bundleStatuses = new Map(bundles.map((bundle) => [bundle.id, bundle]));
        const actions = this.manifest.actions.map((action) => {
            const runtime = this.runtimes.get(action.id);
            return {
                id: action.id,
                name: action.name,
                script: action.script,
                command: `npm run ${action.script}`,
                bundleIds: action.bundleIds,
                freshness: combineBundleStatus(action.bundleIds, bundleStatuses),
                status: runtime.status,
                pid: runtime.child?.pid ?? null,
                jobId: runtime.jobId,
                startedAt: runtime.startedAt,
                finishedAt: runtime.finishedAt,
                exitCode: runtime.exitCode,
                signal: runtime.signal,
                logs: runtime.logs,
            };
        });
        return { bundles, actions, activeActionId: this.activeActionId, checkedAt };
    }

    invalidateBundleStatusCache() {
        this.bundleStatusCache = null;
    }

    run(actionId) {
        const runtime = this.runtimes.get(actionId);
        if (!runtime) throw Object.assign(new Error(`Неизвестный build action: ${actionId}`), { statusCode: 404 });
        const blockingJob = this.getBlockingJob();
        if (blockingJob) {
            throw Object.assign(new Error(`Сборка занята процессом: ${blockingJob}`), { statusCode: 409 });
        }
        if (runtime.child || this.activeActionId) {
            const active = this.activeActionId || actionId;
            throw Object.assign(new Error(`Уже выполняется build action: ${active}`), { statusCode: 409 });
        }

        runtime.status = "running";
        runtime.startedAt = Date.now();
        runtime.finishedAt = null;
        runtime.exitCode = null;
        runtime.signal = null;
        runtime.jobId = `${new Date(runtime.startedAt).toISOString().replace(/[-:.]/g, "")}-${process.pid}`;
        this.activeActionId = actionId;
        this.appendLog(runtime, "control", `Одноразовая сборка: npm run ${runtime.action.script}`);

        let child;
        try {
            child = this.spawnProcess("npm", ["run", runtime.action.script], {
                cwd: this.root,
                env: { ...process.env, FORCE_COLOR: "0" },
                detached: process.platform !== "win32",
                shell: false,
                stdio: ["ignore", "pipe", "pipe"],
            });
        } catch (error) {
            runtime.status = "error";
            runtime.finishedAt = Date.now();
            this.activeActionId = null;
            this.appendLog(runtime, "stderr", error.stack || error.message);
            this.broadcastState();
            throw error;
        }

        runtime.child = child;
        this.pipeLines(runtime, "stdout", child.stdout);
        this.pipeLines(runtime, "stderr", child.stderr);
        let spawnError = null;
        child.on("error", (error) => {
            spawnError = error;
            this.appendLog(runtime, "stderr", error.stack || error.message);
        });
        child.on("close", (code, signal) => {
            if (runtime.child !== child) return;
            runtime.child = null;
            runtime.finishedAt = Date.now();
            runtime.exitCode = code;
            runtime.signal = signal;
            runtime.status = !spawnError && code === 0 ? "success" : "error";
            this.activeActionId = null;
            this.bundleStatusCache = null;
            this.appendLog(runtime, "control", runtime.status === "success"
                ? "Release-сборка завершена успешно; свежесть артефактов обновлена."
                : `Release-сборка завершилась с ошибкой: code=${code ?? "null"}, signal=${signal ?? "none"}`);
            this.broadcastState();
        });
        this.broadcastState();
        return this.createState().actions.find((action) => action.id === actionId);
    }

    async stopAll() {
        const running = [...this.runtimes.values()].filter((runtime) => runtime.child?.pid);
        for (const runtime of running) {
            this.appendLog(runtime, "control", "Dev Control завершает принадлежащую ему release-сборку…");
            try {
                if (process.platform !== "win32") process.kill(-runtime.child.pid, "SIGTERM");
                else runtime.child.kill("SIGTERM");
            } catch (error) {
                if (error.code !== "ESRCH") throw error;
            }
        }
    }
}

module.exports = {
    ALLOWED_BUILD_SCRIPTS,
    ReleaseBuildController,
    combineBundleStatus,
    inspectReleaseBundle,
    inspectReleaseBundles,
    loadReleaseBuildManifest,
};
