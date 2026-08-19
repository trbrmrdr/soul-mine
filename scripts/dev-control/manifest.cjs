'use strict';

const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PROJECT_CONFIG = require(path.join(PROJECT_ROOT, 'dev-control.config.cjs'));

const primaryTarget = PROJECT_CONFIG.targets[0];

// Контракт v1: порты объявлены в dev-control.config.cjs и постоянны — от них
// зависит origin браузера, а с ним localStorage, IndexedDB и Cache Storage.
// Здесь они только читаются; фактические адреса публикуются в session.json.
const DEV_CONTROL_MANIFEST = Object.freeze({
    contract: PROJECT_CONFIG.contract,
    id: PROJECT_CONFIG.projectId,
    title: PROJECT_CONFIG.title,
    controller: Object.freeze({ host: '0.0.0.0', port: PROJECT_CONFIG.controllerPort }),
    target: Object.freeze({
        id: primaryTarget.id,
        kind: primaryTarget.kind,
        host: '0.0.0.0',
        port: primaryTarget.port,
        cwd: PROJECT_ROOT,
        autoStart: process.env.DEV_CONTROL_AUTOSTART !== '0' && primaryTarget.autoStart !== false,
        browserReload: primaryTarget.browserReload || 'auto',
        // Дефолт первого запуска консольной ленты; дальше решает галочка
        // панели. `'raw'` означает весь поток сборщика вместо событий.
        consoleLog: primaryTarget.consoleLog === undefined ? false : primaryTarget.consoleLog,
        command: Object.freeze({
            executable: process.platform === 'win32' ? 'npm.cmd' : 'npm',
            args: Object.freeze(primaryTarget.command.slice(1)),
        }),
        entry: primaryTarget.entry || '/',
    }),
});

// Состояние текущего запуска. Порты берутся из конфига и не меняются;
// instanceId уникален для каждого запуска и попадает в session.json.
const RUNTIME = {
    instanceId: null,
    controllerPort: DEV_CONTROL_MANIFEST.controller.port,
    targetPort: DEV_CONTROL_MANIFEST.target.port,
};

module.exports = { DEV_CONTROL_MANIFEST, PROJECT_ROOT, PROJECT_CONFIG, RUNTIME };
