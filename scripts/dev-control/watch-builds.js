const path = require("path");
const { spawn } = require("child_process");

const { ROOT } = require("./manifest.js");

const WATCH_BUILD_LOG_LIMIT = 600;
const WATCH_BUILD_DEBOUNCE_MS = 450;
const WATCH_BUILD_LOG_TARGET = "watch-build";
const WATCH_EVENT_PREFIX = "__SOULMINE_WATCH_EVENT__";
const WATCH_WORKER_PATH = path.join(__dirname, "watch-build-worker.js");

const WATCH_BUILD_PROJECTS = Object.freeze({
    "sun-fly": Object.freeze({
        actionId: "sun-fly",
        bundleId: "sun-fly",
        name: "SunFly release",
        script: "build:sun-fly",
        config: "webpack/webpack.sun-fly-main.js",
    }),
    "corn-flight": Object.freeze({
        actionId: "corn-flight",
        bundleId: "corn-flight",
        name: "CornFlight release",
        script: "build:corn-flight",
        config: "webpack/webpack.corn-flight-main.js",
    }),
});

function createHttpError(message, statusCode) {
    return Object.assign(new Error(message), { statusCode });
}

function terminateProcessGroup(child, signal) {
    if (!child?.pid) return;
    try {
        if (process.platform !== "win32") process.kill(-child.pid, signal);
        else child.kill(signal);
    } catch (error) {
        if (error.code !== "ESRCH") throw error;
    }
}

class WatchBuildController {
    constructor({
        root = ROOT,
        manifest,
        logStore = null,
        sessionId,
        broadcast = () => {},
        broadcastState = () => {},
        spawnProcess = spawn,
        terminateProcess = terminateProcessGroup,
        getActiveReleaseJob = () => null,
        onBuildFinished = () => {},
        debounceMs = WATCH_BUILD_DEBOUNCE_MS,
    }) {
        if (!manifest?.actions || !manifest?.bundles) throw new Error("WATCH BUILD: release manifest не передан");
        this.root = root;
        this.logStore = logStore;
        this.sessionId = sessionId;
        this.broadcast = broadcast;
        this.broadcastState = broadcastState;
        this.spawnProcess = spawnProcess;
        this.terminateProcess = terminateProcess;
        this.getActiveReleaseJob = getActiveReleaseJob;
        this.onBuildFinished = onBuildFinished;
        this.debounceMs = Math.max(100, Number(debounceMs) || WATCH_BUILD_DEBOUNCE_MS);
        this.operationPromise = null;
        this.intentionalStop = false;
        this.stopResolve = null;

        const manifestActions = new Map(manifest.actions.map((action) => [action.id, action]));
        const manifestBundles = new Map(manifest.bundles.map((bundle) => [bundle.id, bundle]));
        this.projects = Object.values(WATCH_BUILD_PROJECTS).map((definition) => {
            const action = manifestActions.get(definition.actionId);
            if (!action || action.script !== definition.script) {
                throw new Error(`WATCH BUILD: whitelisted action ${definition.actionId}/${definition.script} отсутствует в release manifest`);
            }
            const bundle = manifestBundles.get(definition.bundleId);
            if (!bundle || bundle.kind !== "project" || !action.bundleIds.includes(bundle.id)) {
                throw new Error(`WATCH BUILD: project bundle ${definition.bundleId} не связан с action ${definition.actionId}`);
            }
            return {
                ...definition,
                name: bundle.name || definition.name,
                output: bundle.output,
            };
        });
        this.buildHistory = new Map(this.projects.map((project) => [project.actionId, {
            lastBuildStartedAt: null,
            lastBuildFinishedAt: null,
            lastBuildStatus: null,
            buildCount: 0,
        }]));
        this.lastBuildActionId = null;

        let logs = [];
        if (logStore) {
            try {
                logs = logStore.load(WATCH_BUILD_LOG_TARGET).slice(-WATCH_BUILD_LOG_LIMIT);
            } catch (error) {
                process.stderr.write(`Soulmine Dev Control: не удалось прочитать журнал WATCH BUILD: ${error.message}\n`);
            }
        }

        this.runtime = {
            child: null,
            actionId: null,
            status: "stopped",
            startedAt: null,
            stoppedAt: null,
            lastBuildStartedAt: null,
            lastBuildFinishedAt: null,
            lastBuildStatus: null,
            buildCount: 0,
            exitCode: null,
            signal: null,
            logs,
        };
    }

    getProject(actionId) {
        return this.projects.find((project) => project.actionId === actionId) || null;
    }

    getBlockingJob() {
        if (!this.operationPromise && !this.runtime.child) return null;
        const project = this.getProject(this.runtime.actionId);
        return `Автосборка сцены${project ? ` ${project.name}` : " (переключение)"}`;
    }

    syncRuntimeBuildHistory(actionId) {
        const history = this.buildHistory.get(actionId) || {
            lastBuildStartedAt: null,
            lastBuildFinishedAt: null,
            lastBuildStatus: null,
            buildCount: 0,
        };
        this.runtime.lastBuildStartedAt = history.lastBuildStartedAt;
        this.runtime.lastBuildFinishedAt = history.lastBuildFinishedAt;
        this.runtime.lastBuildStatus = history.lastBuildStatus;
        this.runtime.buildCount = history.buildCount;
        return history;
    }

    appendLog(stream, line) {
        const cleanLine = String(line).replace(/\u001b\[[0-9;]*m/g, "").replace(/\r/g, "");
        if (!cleanLine) return;
        const entry = { at: Date.now(), sessionId: this.sessionId, stream, line: cleanLine };
        this.runtime.logs.push(entry);
        if (this.runtime.logs.length > WATCH_BUILD_LOG_LIMIT) {
            this.runtime.logs.splice(0, this.runtime.logs.length - WATCH_BUILD_LOG_LIMIT);
        }
        if (this.logStore) {
            try {
                this.logStore.append(WATCH_BUILD_LOG_TARGET, entry);
            } catch (error) {
                process.stderr.write(`Soulmine Dev Control: запись журнала WATCH BUILD отключена: ${error.message}\n`);
                this.logStore = null;
            }
        }
        this.broadcast({ type: "watch-build-log", entry });
    }

    createState() {
        const project = this.getProject(this.runtime.actionId);
        return {
            candidates: this.projects.map(({ actionId, bundleId, name, script, output }) => ({
                actionId,
                bundleId,
                name,
                script,
                output,
                command: `npm run ${script} -- --watch`,
                ...this.buildHistory.get(actionId),
            })),
            activeActionId: this.runtime.actionId,
            status: this.runtime.status,
            busy: Boolean(this.operationPromise),
            pid: this.runtime.child?.pid ?? null,
            command: project ? `npm run ${project.script} -- --watch` : null,
            debounceMs: this.debounceMs,
            startedAt: this.runtime.startedAt,
            stoppedAt: this.runtime.stoppedAt,
            lastBuildStartedAt: this.runtime.lastBuildStartedAt,
            lastBuildFinishedAt: this.runtime.lastBuildFinishedAt,
            lastBuildStatus: this.runtime.lastBuildStatus,
            buildCount: this.runtime.buildCount,
            lastBuildActionId: this.lastBuildActionId,
            exitCode: this.runtime.exitCode,
            signal: this.runtime.signal,
            logs: this.runtime.logs,
        };
    }

    handleWorkerEvent(rawEvent) {
        let event;
        try {
            event = JSON.parse(rawEvent);
        } catch {
            this.appendLog("stderr", `WATCH BUILD: повреждённое событие worker: ${rawEvent}`);
            return;
        }
        if (event.type === "ready") {
            this.runtime.status = "watching";
            this.appendLog("control", `Watcher готов; изменения объединяются ${this.debounceMs} ms.`);
        } else if (event.type === "invalid") {
            this.appendLog("control", `Изменение замечено${event.file ? `: ${event.file}` : ""}; ожидаю debounce.`);
        } else if (event.type === "build-start") {
            this.runtime.status = "building";
            const history = this.syncRuntimeBuildHistory(this.runtime.actionId);
            history.lastBuildStartedAt = event.at || Date.now();
            this.lastBuildActionId = this.runtime.actionId;
            this.syncRuntimeBuildHistory(this.runtime.actionId);
            this.appendLog("control", `Incremental build #${this.runtime.buildCount + 1} начат.`);
        } else if (event.type === "build-success" || event.type === "build-error") {
            const success = event.type === "build-success";
            const history = this.syncRuntimeBuildHistory(this.runtime.actionId);
            this.runtime.status = success ? "watching" : "error";
            history.lastBuildFinishedAt = event.at || Date.now();
            history.lastBuildStatus = success ? "success" : "error";
            history.buildCount++;
            this.lastBuildActionId = this.runtime.actionId;
            this.syncRuntimeBuildHistory(this.runtime.actionId);
            this.appendLog("control", success
                ? `Incremental build #${this.runtime.buildCount} завершён успешно.`
                : `Incremental build #${this.runtime.buildCount} завершён с ошибкой; watcher продолжает работать.`);
            if (success) this.onBuildFinished(this.runtime.actionId);
        } else if (event.type === "fatal") {
            const history = this.syncRuntimeBuildHistory(this.runtime.actionId);
            this.runtime.status = "error";
            history.lastBuildFinishedAt = event.at || Date.now();
            history.lastBuildStatus = "error";
            this.lastBuildActionId = this.runtime.actionId;
            this.syncRuntimeBuildHistory(this.runtime.actionId);
            this.appendLog("stderr", `Автосборка fatal: ${event.message || "неизвестная ошибка"}`);
        }
        this.broadcastState();
    }

    pipeLines(stream, readable) {
        let pending = "";
        readable.on("data", (chunk) => {
            pending += String(chunk).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
            const lines = pending.split("\n");
            pending = lines.pop() || "";
            for (const line of lines) this.handleWorkerLine(stream, line);
        });
        readable.on("end", () => {
            if (pending) this.handleWorkerLine(stream, pending);
            pending = "";
        });
    }

    handleWorkerLine(stream, line) {
        if (line.startsWith(WATCH_EVENT_PREFIX)) {
            this.handleWorkerEvent(line.slice(WATCH_EVENT_PREFIX.length));
            return;
        }
        this.appendLog(stream, line);
    }

    assertReleaseIdle() {
        const activeReleaseJob = this.getActiveReleaseJob();
        if (activeReleaseJob) {
            throw createHttpError(`Сначала дождитесь одноразовой release-сборки: ${activeReleaseJob}`, 409);
        }
    }

    spawnWatcher(project) {
        this.assertReleaseIdle();
        this.runtime.actionId = project.actionId;
        this.syncRuntimeBuildHistory(project.actionId);
        this.runtime.status = "starting";
        this.runtime.startedAt = Date.now();
        this.runtime.stoppedAt = null;
        this.runtime.exitCode = null;
        this.runtime.signal = null;
        this.intentionalStop = false;
        this.appendLog("control", `Ручной запуск автосборки ${project.output}: npm run ${project.script} -- --watch`);

        let child;
        try {
            child = this.spawnProcess(process.execPath, [WATCH_WORKER_PATH, project.actionId], {
                cwd: this.root,
                env: {
                    ...process.env,
                    FORCE_COLOR: "0",
                    RELEASE: "true",
                    SOULMINE_WATCH_BUILD: "true",
                    SOULMINE_WATCH_DEBOUNCE_MS: String(this.debounceMs),
                },
                detached: process.platform !== "win32",
                shell: false,
                stdio: ["ignore", "pipe", "pipe"],
            });
        } catch (error) {
            this.runtime.status = "error";
            this.runtime.actionId = null;
            this.appendLog("stderr", error.stack || error.message);
            this.broadcastState();
            throw error;
        }

        this.runtime.child = child;
        this.pipeLines("stdout", child.stdout);
        this.pipeLines("stderr", child.stderr);
        child.on("error", (error) => {
            if (this.runtime.child !== child) return;
            this.runtime.status = "error";
            this.appendLog("stderr", error.stack || error.message);
            this.broadcastState();
        });
        child.on("close", (code, signal) => this.finalizeChild(child, code, signal));
        this.broadcastState();
    }

    finalizeChild(child, code, signal) {
        if (this.runtime.child !== child) return;
        this.runtime.child = null;
        this.runtime.exitCode = code;
        this.runtime.signal = signal;
        this.runtime.stoppedAt = Date.now();
        this.runtime.status = this.intentionalStop ? "stopped" : "exited";
        this.appendLog("control", this.intentionalStop
            ? "Автосборка сцены остановлена."
            : `Автосборка сцены неожиданно завершилась: code=${code ?? "null"}, signal=${signal ?? "none"}`);
        this.intentionalStop = false;
        const resolve = this.stopResolve;
        this.stopResolve = null;
        resolve?.();
        this.broadcastState();
    }

    async stopCurrent() {
        const child = this.runtime.child;
        if (!child) {
            this.runtime.actionId = null;
            this.runtime.status = "stopped";
            return;
        }
        this.intentionalStop = true;
        this.runtime.status = "stopping";
        this.appendLog("control", "Останавливаю автосборку после текущей безопасной точки…");
        this.broadcastState();

        const closed = new Promise((resolve) => { this.stopResolve = resolve; });
        this.terminateProcess(child, "SIGTERM");
        let gracefulTimer = null;
        const graceful = await Promise.race([
            closed.then(() => true),
            new Promise((resolve) => { gracefulTimer = setTimeout(() => resolve(false), 4000); }),
        ]);
        if (gracefulTimer) clearTimeout(gracefulTimer);
        if (!graceful && this.runtime.child === child) {
            this.appendLog("control", "Автосборка не завершилась по SIGTERM; отправлен SIGKILL.");
            this.terminateProcess(child, "SIGKILL");
            let forceTimer = null;
            await Promise.race([
                closed,
                new Promise((resolve) => { forceTimer = setTimeout(resolve, 1500); }),
            ]);
            if (forceTimer) clearTimeout(forceTimer);
        }
        if (this.runtime.child === child) {
            this.runtime.status = "error";
            this.intentionalStop = false;
            this.stopResolve = null;
            throw createHttpError("Автосборка не подтвердила остановку", 500);
        }
        this.runtime.actionId = null;
    }

    runExclusive(operation) {
        if (this.operationPromise) throw createHttpError("Автосборка уже выполняет переключение или остановку", 409);
        const promise = Promise.resolve().then(operation);
        this.operationPromise = promise;
        return promise.finally(() => {
            if (this.operationPromise === promise) this.operationPromise = null;
            this.broadcastState();
        });
    }

    activate(actionId) {
        const project = this.getProject(actionId);
        if (!project) throw createHttpError(`Автосборка недоступна для action: ${actionId}`, 404);
        if (this.runtime.child && this.runtime.actionId === actionId && !this.operationPromise) {
            return Promise.resolve(this.createState());
        }
        return this.runExclusive(async () => {
            this.assertReleaseIdle();
            if (this.runtime.child) {
                const previous = this.getProject(this.runtime.actionId);
                this.appendLog("control", `Переключение watcher: ${previous?.name || this.runtime.actionId} → ${project.name}.`);
                await this.stopCurrent();
            }
            this.assertReleaseIdle();
            this.spawnWatcher(project);
            return this.createState();
        });
    }

    stop() {
        if (!this.runtime.child && !this.operationPromise) return Promise.resolve(this.createState());
        return this.runExclusive(async () => {
            await this.stopCurrent();
            return this.createState();
        });
    }

    async shutdown() {
        const activeOperation = this.operationPromise;
        if (activeOperation) {
            try { await activeOperation; } catch { /* Следом всё равно проверяем живой child. */ }
        }
        if (this.runtime.child) return this.stop();
        return this.createState();
    }
}

module.exports = {
    WATCH_BUILD_DEBOUNCE_MS,
    WATCH_BUILD_PROJECTS,
    WATCH_EVENT_PREFIX,
    WatchBuildController,
};
