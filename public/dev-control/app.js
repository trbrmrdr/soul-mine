const state = {
    csrfToken: "",
    control: null,
    selectedTargetId: null,
    targets: [],
    release: { bundles: [], actions: [], activeActionId: null },
    showHistory: true,
    hiddenLogBefore: new Map(),
    portOwners: new Map(),
};

const targetRoot = document.getElementById("targets");
const template = document.getElementById("target-template");
const summary = document.getElementById("summary");
const consoleTitle = document.getElementById("console-title");
const consoleSession = document.getElementById("console-session");
const consoleOutput = document.getElementById("console-output");
const consolePanel = document.querySelector(".console-panel");
const historyToggle = document.getElementById("toggle-history");
const portReport = document.getElementById("port-report");
const networkNote = document.getElementById("network-note");
const controlLinks = document.getElementById("control-links");
const releaseSummary = document.getElementById("release-summary");
const releaseBundles = document.getElementById("release-bundles");
const buildActions = document.getElementById("build-actions");

const STATUS_NAMES = {
    stopped: "остановлен",
    starting: "запускается",
    running: "работает",
    error: "ошибка сборки",
    exited: "завершился",
    stopping: "останавливается",
    "port-blocked": "порт занят",
    external: "внешний процесс",
};

const FRESHNESS_NAMES = {
    fresh: "актуален",
    stale: "устарел",
    missing: "отсутствует",
};

const BUILD_STATUS_NAMES = {
    idle: "не запускалась",
    running: "собирается",
    success: "успешно",
    error: "ошибка",
};

async function request(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            "X-Soulmine-Token": state.csrfToken,
            ...(options.headers || {}),
        },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
    return payload;
}

function formatTime(timestamp) {
    if (!timestamp) return "";
    return new Date(timestamp).toLocaleString("ru-RU", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    });
}

function replaceHostname(url, hostname) {
    const parsed = new URL(url);
    parsed.hostname = hostname;
    return parsed.toString();
}

function appendExternalLink(container, url, label, className = "") {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = label;
    if (className) link.className = className;
    container.appendChild(link);
}

function renderNetworkAccess() {
    controlLinks.textContent = "";
    if (!state.control) {
        networkNote.textContent = "Определяю адреса локальной сети…";
        return;
    }

    if (["localhost", "127.0.0.1"].includes(window.location.hostname)) {
        appendExternalLink(controlLinks, state.control.localUrl, "Loopback · только этот Mac", "network-link local-link");
    }
    for (const entry of state.control.lanInterfaces) {
        appendExternalLink(controlLinks, entry.url, `${entry.address} · ${entry.name}`, "network-link");
    }

    networkNote.textContent = state.control.lanInterfaces.length
        ? "Откройте один из LAN-адресов на телефоне или другом компьютере в той же доверенной сети."
        : "Приватный IPv4-адрес не найден. Проверьте подключение компьютера к локальной сети.";
}

function renderRelease() {
    const bundles = state.release?.bundles || [];
    const actions = state.release?.actions || [];
    const freshCount = bundles.filter((bundle) => bundle.status === "fresh").length;
    const staleCount = bundles.filter((bundle) => bundle.status === "stale").length;
    const missingCount = bundles.filter((bundle) => bundle.status === "missing").length;
    releaseSummary.textContent = bundles.length
        ? `${freshCount} актуальных · ${staleCount} устаревших · ${missingCount} отсутствуют`
        : "Release manifest не загружен.";

    releaseBundles.textContent = "";
    for (const bundle of bundles) {
        const card = document.createElement("article");
        card.className = `release-bundle status-${bundle.status}`;

        const head = document.createElement("div");
        head.className = "release-bundle-head";
        const name = document.createElement("strong");
        name.className = "release-bundle-name";
        name.textContent = bundle.name;
        const badge = document.createElement("span");
        badge.className = "release-badge";
        badge.textContent = FRESHNESS_NAMES[bundle.status] || bundle.status;
        head.append(name, badge);

        const output = document.createElement("span");
        output.className = "release-path";
        output.textContent = bundle.modifiedAt
            ? `${bundle.output} · ${formatTime(bundle.modifiedAt)}`
            : bundle.output;
        const reason = document.createElement("span");
        reason.className = "release-reason";
        reason.textContent = bundle.reason;
        card.append(head, output, reason);
        releaseBundles.appendChild(card);
    }

    buildActions.textContent = "";
    const hasActiveJob = Boolean(state.release?.activeActionId);
    for (const action of actions) {
        const row = document.createElement("article");
        row.className = `build-action job-${action.status}`;

        const copy = document.createElement("div");
        copy.className = "build-action-copy";
        const name = document.createElement("strong");
        name.className = "build-action-name";
        name.textContent = action.name;
        const meta = document.createElement("small");
        meta.className = "build-action-meta";
        meta.textContent = `${action.command} · ${FRESHNESS_NAMES[action.freshness] || action.freshness} · ${BUILD_STATUS_NAMES[action.status] || action.status}`;
        copy.append(name, meta);

        const logs = document.createElement("button");
        logs.className = "button secondary small";
        logs.type = "button";
        logs.textContent = `Логи${action.logs.length ? ` · ${action.logs.length}` : ""}`;
        logs.addEventListener("click", () => {
            state.selectedTargetId = `build:${action.id}`;
            render();
            requestAnimationFrame(() => consolePanel.scrollIntoView({ behavior: "smooth", block: "start" }));
        });

        const run = document.createElement("button");
        run.className = action.freshness === "fresh" ? "button secondary small" : "button small";
        run.type = "button";
        run.textContent = action.status === "running" ? "Собирается…" : "Собрать";
        run.disabled = hasActiveJob;
        run.addEventListener("click", () => runBuild(action));
        row.append(copy, logs, run);
        buildActions.appendChild(row);
    }
}

function findSelectedLogSource() {
    if (state.selectedTargetId?.startsWith("build:")) {
        const actionId = state.selectedTargetId.slice("build:".length);
        const action = state.release?.actions.find((item) => item.id === actionId);
        if (action) return { source: action, logKey: `build:${action.id}` };
    }
    const target = state.targets.find((item) => item.id === state.selectedTargetId);
    return target ? { source: target, logKey: target.id } : null;
}

function renderConsole() {
    const selected = findSelectedLogSource();
    const currentSessionId = state.control?.sessionId || null;
    const persistence = state.control?.logPersistence;
    historyToggle.disabled = !currentSessionId;
    historyToggle.textContent = state.showHistory ? "Только текущая сессия" : "Показать историю";
    if (!selected) {
        consoleTitle.textContent = "Выберите target";
        consoleSession.textContent = "Журнал выбранного процесса появится здесь.";
        consoleOutput.textContent = "Логи выбранного процесса появятся здесь.";
        return;
    }
    const { source, logKey } = selected;
    consoleTitle.textContent = `${source.name} · ${source.command}`;
    if (persistence?.enabled) {
        consoleSession.textContent = `Сессия ${currentSessionId} · история: ${persistence.directory}`;
    } else if (persistence?.error) {
        consoleSession.textContent = `Файловый журнал недоступен: ${persistence.error}`;
    } else {
        consoleSession.textContent = "Журнал текущей сессии; после перезапуска контроллера включится файловая история.";
    }
    const hiddenBefore = state.hiddenLogBefore.get(logKey) || 0;
    const visibleLogs = source.logs.filter((item) => {
        if (item.at < hiddenBefore) return false;
        return state.showHistory || !currentSessionId || item.sessionId === currentSessionId;
    });
    consoleOutput.textContent = "";
    if (!visibleLogs.length) {
        consoleOutput.textContent = state.showHistory
            ? "В сохранённом журнале пока нет записей."
            : "В текущей сессии пока нет записей.";
        return;
    }
    for (const entry of visibleLogs) {
        const isArchive = Boolean(currentSessionId && entry.sessionId !== currentSessionId);
        const line = document.createElement("span");
        line.className = `log-${entry.stream}${isArchive ? " log-archive" : ""}`;
        line.textContent = `[${formatTime(entry.at)}]${isArchive ? " [архив]" : ""} [${entry.stream}] ${entry.line}\n`;
        consoleOutput.appendChild(line);
    }
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
}

function render() {
    const running = state.targets.filter((target) => ["starting", "running", "error"].includes(target.status)).length;
    const blocked = state.targets.filter((target) => target.status === "port-blocked").length;
    const external = state.targets.filter((target) => !target.pid && (state.portOwners.get(target.id) || []).length).length;
    summary.textContent = `${running} управляемых · ${external} внешних · ${state.targets.length} зарегистрировано${blocked ? ` · ${blocked} конфликтов портов` : ""}`;
    renderNetworkAccess();
    renderRelease();
    targetRoot.textContent = "";

    for (const target of state.targets) {
        const owners = state.portOwners.get(target.id) || [];
        const effectiveStatus = !target.pid && owners.length && target.status === "stopped" ? "external" : target.status;
        const card = template.content.firstElementChild.cloneNode(true);
        card.dataset.targetId = target.id;
        card.classList.add(`status-${effectiveStatus}`);
        if (target.id === state.selectedTargetId) card.classList.add("selected");
        card.querySelector(".target-name").textContent = target.name;
        card.querySelector(".target-meta").textContent = `${target.kind} · порт ${target.port}${target.pid ? ` · PID ${target.pid}` : ""} · логов ${target.logs.length}`;
        card.querySelector(".status-label").textContent = STATUS_NAMES[effectiveStatus] || effectiveStatus;
        card.querySelector(".card-select").addEventListener("click", () => {
            state.selectedTargetId = target.id;
            render();
            renderConsole();
        });

        const links = card.querySelector(".target-links");
        const currentHostname = window.location.hostname;
        target.openUrls.forEach((url, index) => {
            const label = target.openUrls.length > 1 ? `Открыть здесь ${index + 1}` : "Открыть здесь";
            appendExternalLink(links, replaceHostname(url, currentHostname), label, "current-device-link");
        });
        for (const network of target.lanUrls || []) {
            if (network.address === currentHostname) continue;
            network.urls.forEach((url, index) => {
                const suffix = network.urls.length > 1 ? ` · ${index + 1}` : "";
                appendExternalLink(links, url, `${network.address}${suffix}`);
            });
        }

        const busy = ["starting", "stopping"].includes(target.status);
        card.querySelector(".start").disabled = busy || Boolean(target.pid) || owners.length > 0;
        card.querySelector(".stop").disabled = busy || !target.pid;
        card.querySelector(".restart").disabled = busy;
        card.querySelector(".view-log").addEventListener("click", () => {
            state.selectedTargetId = target.id;
            render();
            requestAnimationFrame(() => consolePanel.scrollIntoView({ behavior: "smooth", block: "start" }));
        });
        card.querySelector(".start").addEventListener("click", () => mutateTarget(target.id, "start"));
        card.querySelector(".stop").addEventListener("click", () => mutateTarget(target.id, "stop"));
        card.querySelector(".restart").addEventListener("click", () => mutateTarget(target.id, "restart"));
        card.querySelector(".free-port").addEventListener("click", () => freePort(target));

        card.querySelector(".owner-info").textContent = owners.length
            ? `Порт занят: ${owners.map((owner) => owner.description).join(" | ")}`
            : "";
        targetRoot.appendChild(card);
    }
    renderConsole();
}

async function mutateTarget(targetId, action) {
    state.selectedTargetId = targetId;
    try {
        await request(`/api/targets/${encodeURIComponent(targetId)}/${action}`, { method: "POST", body: "{}" });
        await loadState();
    } catch (error) {
        window.alert(error.message);
        await refreshPorts();
    }
}

async function runBuild(action) {
    if (!window.confirm(`Запустить одноразовую команду ${action.command}?\n\nDev-серверы не будут перезапущены.`)) return;
    state.selectedTargetId = `build:${action.id}`;
    try {
        await request(`/api/builds/${encodeURIComponent(action.id)}/run`, { method: "POST", body: "{}" });
        await loadState();
        requestAnimationFrame(() => consolePanel.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch (error) {
        window.alert(error.message);
        await loadState();
    }
}

async function loadState() {
    const payload = await request("/api/state");
    state.csrfToken = payload.csrfToken;
    state.control = payload.control;
    state.targets = payload.targets;
    state.release = payload.release || { bundles: [], actions: [], activeActionId: null };
    if (!state.selectedTargetId && state.targets.length) state.selectedTargetId = state.targets[0].id;
    render();
}

async function refreshPorts() {
    try {
        const rows = await request("/api/ports");
        state.portOwners = new Map(rows.map((row) => [row.targetId, row.owners]));
        const occupied = rows.filter((row) => row.owners.length);
        portReport.hidden = false;
        portReport.textContent = occupied.length
            ? occupied.map((row) => `${row.targetId}:${row.port}\n${row.owners.map((owner) => `  ${owner.description}`).join("\n")}`).join("\n\n")
            : "Все зарегистрированные порты Soulmine свободны.";
        render();
        return rows;
    } catch (error) {
        portReport.hidden = false;
        portReport.textContent = `Ошибка проверки портов: ${error.message}`;
        return [];
    }
}

async function freePort(target) {
    const rows = await refreshPorts();
    const row = rows.find((item) => item.targetId === target.id);
    const owners = row?.owners || [];
    const description = owners.length ? `\n\nБудут завершены:\n${owners.map((owner) => owner.description).join("\n")}` : "\n\nПорт сейчас свободен.";
    if (!window.confirm(`Освободить порт ${target.port} для ${target.name}?${description}`)) return;
    await mutateTarget(target.id, "free-port");
    await refreshPorts();
}

document.getElementById("refresh-ports").addEventListener("click", refreshPorts);
document.getElementById("stop-all").addEventListener("click", async () => {
    if (!window.confirm("Остановить все процессы, запущенные Soulmine Dev Control?")) return;
    await request("/api/managed/stop-all", { method: "POST", body: "{}" });
    await loadState();
    await refreshPorts();
});
document.getElementById("free-all").addEventListener("click", async () => {
    const rows = await refreshPorts();
    const occupied = rows.filter((row) => row.owners.length);
    const details = occupied.length
        ? `\n\nБудут завершены listeners:\n${occupied.flatMap((row) => row.owners.map((owner) => `${row.targetId}:${row.port} — ${owner.description}`)).join("\n")}`
        : "\n\nЗарегистрированные порты уже свободны.";
    if (!window.confirm(`Остановить управляемые процессы и освободить все порты Soulmine?${details}`)) return;
    await request("/api/ports/free-all", { method: "POST", body: "{}" });
    await loadState();
    await refreshPorts();
});
document.getElementById("clear-view").addEventListener("click", () => {
    if (!state.selectedTargetId) return;
    state.hiddenLogBefore.set(state.selectedTargetId, Date.now());
    renderConsole();
});
historyToggle.addEventListener("click", () => {
    state.showHistory = !state.showHistory;
    renderConsole();
});

const events = new EventSource("/api/events");
events.onmessage = (event) => {
    const payload = JSON.parse(event.data);
    if (payload.type === "state") {
        state.csrfToken = payload.state.csrfToken;
        state.control = payload.state.control;
        state.targets = payload.state.targets;
        state.release = payload.state.release || { bundles: [], actions: [], activeActionId: null };
        if (!state.selectedTargetId && state.targets.length) state.selectedTargetId = state.targets[0].id;
        render();
    } else if (payload.type === "log") {
        const target = state.targets.find((item) => item.id === payload.targetId);
        if (target && !target.logs.some((entry) => entry.at === payload.entry.at && entry.sessionId === payload.entry.sessionId && entry.line === payload.entry.line)) {
            target.logs.push(payload.entry);
        }
        if (payload.targetId === state.selectedTargetId) renderConsole();
    } else if (payload.type === "build-log") {
        const action = state.release?.actions.find((item) => item.id === payload.actionId);
        if (action && !action.logs.some((entry) => entry.at === payload.entry.at && entry.sessionId === payload.entry.sessionId && entry.line === payload.entry.line)) {
            action.logs.push(payload.entry);
        }
        if (`build:${payload.actionId}` === state.selectedTargetId) renderConsole();
    }
};
events.onerror = () => { summary.textContent = "Связь с Dev Control потеряна; выполняется переподключение…"; };

loadState().then(refreshPorts).catch((error) => { summary.textContent = `Dev Control недоступен: ${error.message}`; });
setInterval(loadState, 5000);
