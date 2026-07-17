const http = require("http");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const os = require("os");
const { spawn, execFile } = require("child_process");
const { promisify } = require("util");
const { ROOT, loadAndValidateTargets } = require("./manifest.js");
const { DevControlLogStore } = require("./log-store.js");
const { ReleaseBuildController, loadReleaseBuildManifest } = require("./release-builds.js");
const { WatchBuildController } = require("./watch-builds.js");

const execFileAsync = promisify(execFile);
const PUBLIC_ROOT = path.join(ROOT, "public/dev-control");
const CONTROL_BIND_HOST = process.env.SOULMINE_CONTROL_HOST || "0.0.0.0";
const CONTROL_PORT = Number(process.env.SOULMINE_CONTROL_PORT || 3399);
const CONTROL_URL = `http://127.0.0.1:${CONTROL_PORT}/`;
const LOG_LIMIT = 600;
const PERSISTED_LOG_LIMIT = 1200;
const LOG_DIRECTORY_RELATIVE = ".dev-control/logs";
const controlStartedAt = Date.now();
const controlSessionId = `${new Date(controlStartedAt).toISOString().replace(/[-:.]/g, "")}-${process.pid}`;
const csrfToken = crypto.randomBytes(24).toString("hex");
const sseClients = new Set();
const processes = new Map();
let shuttingDown = false;
let logPersistenceError = null;
let logStore = null;

const targets = loadAndValidateTargets({ controlPort: CONTROL_PORT });
const releaseBuildManifest = loadReleaseBuildManifest();

try {
    logStore = new DevControlLogStore(path.join(ROOT, LOG_DIRECTORY_RELATIVE), PERSISTED_LOG_LIMIT);
} catch (error) {
    logPersistenceError = error.message;
    process.stderr.write(`Soulmine Dev Control: файловый журнал недоступен: ${error.message}\n`);
}

function isPrivateIpv4(address) {
    const octets = String(address).split(".").map(Number);
    if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return false;
    return octets[0] === 10
        || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
        || (octets[0] === 192 && octets[1] === 168);
}

function readLanInterfaces() {
    const result = [];
    for (const [name, entries] of Object.entries(os.networkInterfaces())) {
        for (const entry of entries || []) {
            const isIpv4 = entry.family === "IPv4" || entry.family === 4;
            if (!isIpv4 || entry.internal || !isPrivateIpv4(entry.address)) continue;
            result.push({
                name,
                address: entry.address,
                url: `http://${entry.address}:${CONTROL_PORT}/`,
            });
        }
    }
    return result.sort((left, right) => left.name.localeCompare(right.name) || left.address.localeCompare(right.address));
}

const lanInterfaces = readLanInterfaces();
const allowedHostnames = new Set(["127.0.0.1", "localhost", ...lanInterfaces.map((entry) => entry.address)]);

function replaceUrlHostname(url, hostname) {
    const parsed = new URL(url);
    parsed.hostname = hostname;
    return parsed.toString();
}

function createRuntime(target) {
    let persistedLogs = [];
    if (logStore) {
        try {
            persistedLogs = logStore.load(target.id).slice(-LOG_LIMIT);
        } catch (error) {
            logPersistenceError = error.message;
            process.stderr.write(`Soulmine Dev Control: не удалось прочитать журнал ${target.id}: ${error.message}\n`);
        }
    }
    return {
        target,
        child: null,
        status: "stopped",
        startedAt: null,
        exitCode: null,
        signal: null,
        logs: persistedLogs,
        intentionalStop: false,
        readinessTimer: null,
    };
}

for (const target of targets) processes.set(target.id, createRuntime(target));

let watchBuildController = null;
const releaseBuildController = new ReleaseBuildController({
    manifest: releaseBuildManifest,
    logStore,
    sessionId: controlSessionId,
    broadcast,
    broadcastState,
    getBlockingJob: () => watchBuildController?.getBlockingJob() || null,
});
watchBuildController = new WatchBuildController({
    manifest: releaseBuildManifest,
    logStore,
    sessionId: controlSessionId,
    broadcast,
    broadcastState,
    getActiveReleaseJob: () => releaseBuildController.activeActionId,
    onBuildFinished: () => releaseBuildController.invalidateBundleStatusCache(),
});

function persistLogEntry(targetId, entry) {
    if (!logStore) return;
    try {
        logStore.append(targetId, entry);
    } catch (error) {
        logPersistenceError = error.message;
        logStore = null;
        process.stderr.write(`Soulmine Dev Control: запись файлового журнала отключена: ${error.message}\n`);
    }
}

function appendLog(runtime, stream, text) {
    const cleanText = String(text).replace(/\u001b\[[0-9;]*m/g, "").replace(/\r/g, "");
    for (const line of cleanText.split("\n")) {
        if (!line) continue;
        const entry = { at: Date.now(), sessionId: controlSessionId, stream, line };
        runtime.logs.push(entry);
        if (runtime.logs.length > LOG_LIMIT) runtime.logs.splice(0, runtime.logs.length - LOG_LIMIT);
        persistLogEntry(runtime.target.id, entry);
        broadcast({ type: "log", targetId: runtime.target.id, entry });
        updateCompileStatus(runtime, line);
    }
}

for (const runtime of processes.values()) {
    appendLog(runtime, "control", `Сессия Dev Control ${controlSessionId} запущена.`);
}

function updateCompileStatus(runtime, line) {
    if (/compiled successfully|compiled with \d+ warnings?/i.test(line)) {
        runtime.status = "running";
        runtime.exitCode = null;
        broadcastState();
    } else if (/compiled with \d+ error|ERROR in /i.test(line)) {
        runtime.status = "error";
        broadcastState();
    }
}

function serializeRuntime(runtime) {
    return {
        id: runtime.target.id,
        name: runtime.target.name,
        kind: runtime.target.kind,
        projectId: runtime.target.projectId,
        port: runtime.target.port,
        openUrls: runtime.target.openUrls,
        healthUrl: runtime.target.healthUrl || null,
        lanUrls: lanInterfaces.map((entry) => ({
            name: entry.name,
            address: entry.address,
            urls: runtime.target.openUrls.map((url) => replaceUrlHostname(url, entry.address)),
        })),
        command: runtime.target.command.join(" "),
        status: runtime.status,
        pid: runtime.child?.pid ?? null,
        startedAt: runtime.startedAt,
        exitCode: runtime.exitCode,
        signal: runtime.signal,
        logs: runtime.logs,
    };
}

function createState() {
    return {
        csrfToken,
        control: {
            bindHost: CONTROL_BIND_HOST,
            port: CONTROL_PORT,
            pid: process.pid,
            startedAt: controlStartedAt,
            sessionId: controlSessionId,
            localUrl: CONTROL_URL,
            lanInterfaces,
            logPersistence: {
                enabled: Boolean(logStore),
                directory: LOG_DIRECTORY_RELATIVE,
                maxEntriesPerTarget: PERSISTED_LOG_LIMIT,
                error: logPersistenceError,
            },
        },
        targets: targets.map((target) => serializeRuntime(processes.get(target.id))),
        release: releaseBuildController.createState(),
        watchBuild: watchBuildController.createState(),
    };
}

function broadcast(payload) {
    const chunk = `data: ${JSON.stringify(payload)}\n\n`;
    for (const response of sseClients) response.write(chunk);
}

function broadcastState() {
    broadcast({ type: "state", state: createState() });
}

async function inspectPort(port) {
    let stdout = "";
    try {
        ({ stdout } = await execFileAsync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]));
    } catch (error) {
        if (error.code === 1) return [];
        throw error;
    }

    const pids = [...new Set(stdout.split(/\s+/).map(Number).filter((pid) => Number.isInteger(pid) && pid > 0))];
    const owners = [];
    for (const pid of pids) {
        try {
            const result = await execFileAsync("ps", ["-p", String(pid), "-o", "pid=,ppid=,user=,etime=,command="]);
            owners.push({ pid, description: result.stdout.trim() || `PID ${pid}` });
        } catch {
            owners.push({ pid, description: `PID ${pid}` });
        }
    }
    return owners;
}

function killProcessGroup(child, signal) {
    if (!child?.pid) return;
    try {
        if (process.platform !== "win32") process.kill(-child.pid, signal);
        else child.kill(signal);
    } catch (error) {
        if (error.code !== "ESRCH") throw error;
    }
}

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function clearReadinessTimer(runtime) {
    if (!runtime.readinessTimer) return;
    clearTimeout(runtime.readinessTimer);
    runtime.readinessTimer = null;
}

function probeHealth(url, timeoutMs = 1200) {
    return new Promise((resolve) => {
        let settled = false;
        const finish = (healthy) => {
            if (settled) return;
            settled = true;
            resolve(healthy);
        };
        const request = http.get(url, (response) => {
            response.resume();
            finish(response.statusCode >= 200 && response.statusCode < 400);
        });
        request.setTimeout(timeoutMs, () => request.destroy(new Error("Health timeout")));
        request.on("error", () => finish(false));
    });
}

function scheduleReadinessProbe(runtime, child, delayMs = 120) {
    if (!runtime.target.healthUrl || runtime.child !== child || runtime.intentionalStop) return;
    clearReadinessTimer(runtime);
    runtime.readinessTimer = setTimeout(async () => {
        runtime.readinessTimer = null;
        if (runtime.child !== child || runtime.intentionalStop || runtime.status === "stopping") return;
        const healthy = await probeHealth(runtime.target.healthUrl);
        if (runtime.child !== child || runtime.intentionalStop || runtime.status === "stopping") return;
        if (healthy) {
            if (runtime.status === "error") return;
            if (runtime.status !== "running") {
                runtime.status = "running";
                runtime.exitCode = null;
                appendLog(runtime, "control", `Health готов: ${runtime.target.healthUrl}`);
                broadcastState();
            }
            return;
        }
        scheduleReadinessProbe(runtime, child, 350);
    }, delayMs);
    runtime.readinessTimer.unref?.();
}

async function stopTarget(targetId) {
    const runtime = processes.get(targetId);
    if (!runtime) throw new Error(`Неизвестный target: ${targetId}`);
    if (!runtime.child) return;

    const child = runtime.child;
    clearReadinessTimer(runtime);
    runtime.intentionalStop = true;
    runtime.status = "stopping";
    appendLog(runtime, "control", "Остановка управляемого процесса…");
    broadcastState();
    killProcessGroup(child, "SIGTERM");

    for (let attempt = 0; attempt < 50 && runtime.child === child; attempt++) await wait(100);
    if (runtime.child === child) {
        appendLog(runtime, "control", "Процесс не завершился по SIGTERM; отправлен SIGKILL.");
        killProcessGroup(child, "SIGKILL");
        for (let attempt = 0; attempt < 20 && runtime.child === child; attempt++) await wait(100);
    }
    if (runtime.child === child) {
        runtime.status = "error";
        runtime.intentionalStop = false;
        appendLog(runtime, "stderr", "Не получено terminal-событие после SIGKILL; перезапуск отменён.");
        broadcastState();
        const error = new Error(`Target ${targetId} не подтвердил остановку`);
        error.statusCode = 500;
        throw error;
    }
}

async function startTarget(targetId) {
    const runtime = processes.get(targetId);
    if (!runtime) throw new Error(`Неизвестный target: ${targetId}`);
    if (runtime.child) return serializeRuntime(runtime);

    const owners = await inspectPort(runtime.target.port);
    if (owners.length) {
        runtime.status = "port-blocked";
        appendLog(runtime, "control", `Порт ${runtime.target.port} занят: ${owners.map((owner) => owner.description).join(" | ")}`);
        broadcastState();
        const error = new Error(`Порт ${runtime.target.port} уже занят`);
        error.statusCode = 409;
        error.details = owners;
        throw error;
    }

    const [command, ...args] = runtime.target.command;
    runtime.status = "starting";
    runtime.startedAt = Date.now();
    runtime.exitCode = null;
    runtime.signal = null;
    runtime.intentionalStop = false;
    appendLog(runtime, "control", `Запуск: ${runtime.target.command.join(" ")}`);

    const child = spawn(command, args, {
        cwd: runtime.target.cwd || ROOT,
        env: { ...process.env, FORCE_COLOR: "0", SOULMINE_CONTROLLED: "true" },
        detached: process.platform !== "win32",
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
    });
    runtime.child = child;
    broadcastState();
    scheduleReadinessProbe(runtime, child);

    child.stdout.on("data", (chunk) => appendLog(runtime, "stdout", chunk));
    child.stderr.on("data", (chunk) => appendLog(runtime, "stderr", chunk));
    child.on("error", (error) => {
        if (runtime.child !== child) return;
        clearReadinessTimer(runtime);
        appendLog(runtime, "stderr", error.stack || error.message);
        runtime.child = null;
        runtime.exitCode = null;
        runtime.signal = null;
        runtime.status = "error";
        runtime.intentionalStop = false;
        broadcastState();
    });
    const finalizeChild = (code, signal) => {
        if (runtime.child !== child) return;
        clearReadinessTimer(runtime);
        runtime.child = null;
        runtime.exitCode = code;
        runtime.signal = signal;
        runtime.status = runtime.intentionalStop ? "stopped" : "exited";
        runtime.intentionalStop = false;
        appendLog(runtime, "control", `Процесс завершён: code=${code ?? "null"}, signal=${signal ?? "none"}`);
        broadcastState();
    };
    child.on("exit", finalizeChild);
    child.on("close", finalizeChild);
    return serializeRuntime(runtime);
}

async function restartTarget(targetId) {
    await stopTarget(targetId);
    return startTarget(targetId);
}

async function terminateOwners(owners) {
    const safeOwners = owners.filter((owner) => owner.pid !== process.pid);
    for (const owner of safeOwners) {
        try { process.kill(owner.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
    }
    await wait(800);
    for (const owner of safeOwners) {
        try { process.kill(owner.pid, 0); process.kill(owner.pid, "SIGKILL"); } catch (error) { if (error.code !== "ESRCH") throw error; }
    }
    return safeOwners;
}

async function freeTargetPort(targetId) {
    const runtime = processes.get(targetId);
    if (!runtime) throw new Error(`Неизвестный target: ${targetId}`);
    await stopTarget(targetId);
    const owners = await inspectPort(runtime.target.port);
    const terminated = await terminateOwners(owners);
    runtime.status = "stopped";
    appendLog(runtime, "control", terminated.length
        ? `Порт ${runtime.target.port} освобождён. Завершены PID: ${terminated.map((owner) => owner.pid).join(", ")}`
        : `Порт ${runtime.target.port} уже свободен.`);
    broadcastState();
    return terminated;
}

async function inspectAllPorts() {
    const result = [];
    for (const target of targets) result.push({ targetId: target.id, port: target.port, owners: await inspectPort(target.port) });
    return result;
}

async function stopAllManaged() {
    for (const target of targets) await stopTarget(target.id);
    await watchBuildController.shutdown();
}

async function freeAllSoulminePorts() {
    await stopAllManaged();
    const result = [];
    for (const target of targets) {
        const owners = await inspectPort(target.port);
        const terminated = await terminateOwners(owners);
        result.push({ targetId: target.id, port: target.port, terminated });
    }
    broadcastState();
    return result;
}

function isAllowedHost(request) {
    try {
        const parsed = new URL(`http://${String(request.headers.host || "")}`);
        return allowedHostnames.has(parsed.hostname) && Number(parsed.port || 80) === CONTROL_PORT;
    } catch {
        return false;
    }
}

function assertMutationAllowed(request) {
    if (!isAllowedHost(request)) throw Object.assign(new Error("Недопустимый Host"), { statusCode: 403 });
    const origin = request.headers.origin;
    if (origin) {
        try {
            const parsed = new URL(origin);
            if (parsed.protocol !== "http:" || !allowedHostnames.has(parsed.hostname) || Number(parsed.port || 80) !== CONTROL_PORT) {
                throw new Error("Недопустимый Origin");
            }
        } catch {
            throw Object.assign(new Error("Недопустимый Origin"), { statusCode: 403 });
        }
    }
    if (request.headers["x-soulmine-token"] !== csrfToken) {
        throw Object.assign(new Error("Неверный control token"), { statusCode: 403 });
    }
}

function writeJson(response, statusCode, value) {
    response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(JSON.stringify(value));
}

function serveStatic(requestPath, response) {
    const relative = requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, "");
    const resolved = path.resolve(PUBLIC_ROOT, relative);
    if (!resolved.startsWith(`${PUBLIC_ROOT}${path.sep}`) && resolved !== PUBLIC_ROOT) {
        response.writeHead(403).end("Forbidden");
        return;
    }
    fs.readFile(resolved, (error, data) => {
        if (error) {
            response.writeHead(error.code === "ENOENT" ? 404 : 500).end(error.code === "ENOENT" ? "Not found" : "Read error");
            return;
        }
        const ext = path.extname(resolved);
        const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml" };
        response.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": "no-store" });
        response.end(data);
    });
}

async function handleApi(request, response, url) {
    if (request.method === "GET" && url.pathname === "/api/state") return writeJson(response, 200, createState());
    if (request.method === "GET" && url.pathname === "/api/ports") return writeJson(response, 200, await inspectAllPorts());
    if (request.method === "GET" && url.pathname === "/api/events") {
        response.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
        });
        response.write(`data: ${JSON.stringify({ type: "state", state: createState() })}\n\n`);
        sseClients.add(response);
        request.on("close", () => sseClients.delete(response));
        return;
    }

    if (request.method !== "POST") return writeJson(response, 405, { error: "Method not allowed" });
    assertMutationAllowed(request);

    const targetMatch = url.pathname.match(/^\/api\/targets\/([^/]+)\/(start|stop|restart|free-port)$/);
    if (targetMatch) {
        const [, targetId, action] = targetMatch;
        if (action === "start") return writeJson(response, 200, await startTarget(targetId));
        if (action === "stop") { await stopTarget(targetId); return writeJson(response, 200, { ok: true }); }
        if (action === "restart") return writeJson(response, 200, await restartTarget(targetId));
        if (action === "free-port") return writeJson(response, 200, { terminated: await freeTargetPort(targetId) });
    }
    if (url.pathname === "/api/managed/stop-all") {
        await stopAllManaged();
        return writeJson(response, 200, { ok: true });
    }
    if (url.pathname === "/api/ports/free-all") {
        return writeJson(response, 200, { results: await freeAllSoulminePorts() });
    }
    const buildMatch = url.pathname.match(/^\/api\/builds\/([^/]+)\/run$/);
    if (buildMatch) {
        return writeJson(response, 202, { action: releaseBuildController.run(buildMatch[1]) });
    }
    const watchBuildMatch = url.pathname.match(/^\/api\/watch-build\/([^/]+)\/activate$/);
    if (watchBuildMatch) {
        return writeJson(response, 202, { watchBuild: await watchBuildController.activate(watchBuildMatch[1]) });
    }
    if (url.pathname === "/api/watch-build/stop") {
        return writeJson(response, 200, { watchBuild: await watchBuildController.stop() });
    }
    return writeJson(response, 404, { error: "Unknown API route" });
}

const server = http.createServer(async (request, response) => {
    try {
        if (!isAllowedHost(request)) return writeJson(response, 403, { error: "Dev Control доступен только через разрешённый локальный адрес" });
        const url = new URL(request.url, CONTROL_URL);
        if (url.pathname.startsWith("/api/")) await handleApi(request, response, url);
        else serveStatic(url.pathname, response);
    } catch (error) {
        writeJson(response, error.statusCode || 500, { error: error.message, details: error.details || null });
    }
});

function openDashboard() {
    if (process.argv.includes("--no-open") || process.env.SOULMINE_NO_OPEN === "true") return;
    if (process.platform === "darwin") spawn("open", [CONTROL_URL], { detached: true, stdio: "ignore" }).unref();
    else if (process.platform === "win32") spawn("cmd", ["/c", "start", "", CONTROL_URL], { detached: true, stdio: "ignore" }).unref();
    else spawn("xdg-open", [CONTROL_URL], { detached: true, stdio: "ignore" }).unref();
}

async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stdout.write(`\nSoulmine Dev Control: ${signal}, останавливаю управляемые процессы…\n`);
    try { await stopAllManaged(); } catch (error) { process.stderr.write(`${error.stack || error}\n`); }
    try { await releaseBuildController.stopAll(); } catch (error) { process.stderr.write(`${error.stack || error}\n`); }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
        process.stderr.write(`Soulmine Dev Control: порт ${CONTROL_PORT} уже занят.\n`);
        process.exitCode = 1;
        return;
    }
    throw error;
});

server.listen(CONTROL_PORT, CONTROL_BIND_HOST, () => {
    process.stdout.write(`Soulmine Dev Control local: ${CONTROL_URL}\n`);
    if (lanInterfaces.length) {
        process.stdout.write("Soulmine Dev Control LAN:\n");
        for (const entry of lanInterfaces) process.stdout.write(`- ${entry.name}: ${entry.url}\n`);
    } else {
        process.stdout.write("Soulmine Dev Control LAN: приватный IPv4-адрес не найден.\n");
    }
    process.stdout.write(`Manifest: ${targets.length} target(s), ${releaseBuildManifest.actions.length} release action(s), ${watchBuildController.projects.length} scene autobuild candidate(s), PID ${process.pid}\n`);
    openDashboard();
});
