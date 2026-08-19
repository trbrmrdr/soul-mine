'use strict';

// Предпочтения панели хранятся в проекте, а не в localStorage браузера:
// супервизору нужно знать автостарт до того, как страницу вообще откроют,
// а сама настройка относится к проекту, а не к конкретному браузеру.

const fs = require('node:fs');
const path = require('node:path');

const STATE_DIR = path.join('tmp', 'dev-control');
const STATE_FILE = 'ui-state.json';

function statePath(projectRoot) {
    return path.join(projectRoot, STATE_DIR, STATE_FILE);
}

function readUiState(projectRoot) {
    try {
        return JSON.parse(fs.readFileSync(statePath(projectRoot), 'utf8'));
    } catch (error) {
        if (error?.code !== 'ENOENT') {
            console.warn(`[dev-control] ui-state не читается: ${error.message || error}`);
        }
        return {};
    }
}

function writeUiState(projectRoot, patch) {
    const file = statePath(projectRoot);
    const current = readUiState(projectRoot);
    const next = {
        ...current,
        ...patch,
        autoStart: { ...(current.autoStart || {}), ...(patch?.autoStart || {}) },
        // Вложенные словари сливаются по target: панель шлёт патч на один
        // target, и он не должен затирать остальные.
        consoleLog: { ...(current.consoleLog || {}), ...(patch?.consoleLog || {}) },
    };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
    fs.renameSync(tmp, file);
    return next;
}

// Дефолт первого запуска берётся из конфига проекта; дальше решает галочка.
function shouldAutoStart(projectRoot, targetId, configDefault) {
    const state = readUiState(projectRoot);
    const stored = state?.autoStart?.[targetId];
    return typeof stored === 'boolean' ? stored : Boolean(configDefault);
}

// Вторая, независимая галочка: поднять target и открыть браузер — разные
// решения. Открытие вкладки трогает окружение пользователя, поэтому
// выключается одним щелчком и без правки конфига.
function shouldOpenBrowser(projectRoot, configDefault) {
    const stored = readUiState(projectRoot)?.openBrowser;
    return typeof stored === 'boolean' ? stored : Boolean(configDefault);
}

// Третья галочка, независимая от двух первых: писать ли события сборки в
// терминал супервизора. Она применяется на лету, без перезапуска target —
// это выходной фильтр, а не режим работы. Ошибки печатаются всегда и от неё
// не зависят: overlay сборщика выключен контрактом, страница под удержанием
// молчит, и выключенная лента спрятала бы сломанную сборку целиком.
function shouldLogToConsole(projectRoot, targetId, configDefault) {
    const stored = readUiState(projectRoot)?.consoleLog?.[targetId];
    return typeof stored === 'boolean' ? stored : Boolean(configDefault);
}

module.exports = { readUiState, writeUiState, shouldAutoStart, shouldOpenBrowser, shouldLogToConsole };
