'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { PROJECT_CONFIG, PROJECT_ROOT } = require('./manifest.cjs');

/**
 * Список наблюдаемых путей объявлен в dev-control.config.cjs и берётся оттуда:
 * супервизор своего списка не держит. Поддерживаются точный файл и `dir/**`.
 */
const STARTUP_FILES = (PROJECT_CONFIG.targets[0].watch || [])
    .filter((rule) => rule.action === 'restart-target')
    .flatMap((rule) => rule.paths || []);

/**
 * Отпечаток пути: mtime файла либо самая свежая mtime внутри папки. Папка
 * нужна для `webpack/**` — там правится любой из конфигов.
 */
function fileMtime(relativePath) {
    const directory = /^(.*?)\/\*\*?$/.exec(relativePath);
    const absolute = path.resolve(PROJECT_ROOT, directory ? directory[1] : relativePath);
    try {
        if (!directory) return fs.statSync(absolute).mtimeMs;
        let newest = 0;
        for (const entry of fs.readdirSync(absolute, { withFileTypes: true, recursive: true })) {
            if (entry.isDirectory()) continue;
            const stat = fs.statSync(path.join(entry.parentPath || entry.path || absolute, entry.name));
            if (stat.mtimeMs > newest) newest = stat.mtimeMs;
        }
        return newest;
    } catch (_error) { return 0; }
}

function createTargetRestartWatcher(manager, intervalMs = 700) {
    const mtimes = new Map(STARTUP_FILES.map((file) => [file, fileMtime(file)]));
    let closed = false;
    let restarting = false;
    let state = 'watching';
    let restartCount = 0;
    let lastChangedFiles = [];
    let lastError = null;

    const timer = setInterval(async () => {
        if (closed || restarting) return;
        const changed = STARTUP_FILES.filter((file) => {
            const next = fileMtime(file);
            if (next === mtimes.get(file)) return false;
            mtimes.set(file, next);
            return true;
        });
        if (!changed.length) return;
        restarting = true;
        state = 'restarting';
        lastChangedFiles = changed;
        try {
            const result = await manager.restart(`startup files changed: ${changed.join(', ')}`);
            state = result.restarted ? 'watching' : 'blocked';
            if (result.restarted) restartCount += 1;
        } catch (error) {
            state = 'error';
            lastError = error instanceof Error ? error.message : String(error);
        } finally {
            restarting = false;
        }
    }, intervalMs);
    timer.unref?.();

    return {
        getStatus: () => ({ enabled: !closed, state, watchedFiles: STARTUP_FILES, restartCount, lastChangedFiles, lastError }),
        close: () => { closed = true; state = 'closed'; clearInterval(timer); },
    };
}

module.exports = { STARTUP_FILES, createTargetRestartWatcher };
