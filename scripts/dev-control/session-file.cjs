'use strict';

// Session-файл контракта v1: атомарная запись адресов, LAN-детект, журнал.
// Нового кода в трёх существующих форках для этого нет — это добавка маски.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SESSION_DIR = path.join('tmp', 'dev-control');
const SESSION_FILE = 'session.json';
const TEXT_LOG = 'devcontrol.log';

// Первый не-внутренний IPv4 — то, что видно с телефона в той же сети.
function detectLanHost() {
    const interfaces = os.networkInterfaces();
    for (const entries of Object.values(interfaces)) {
        for (const entry of entries || []) {
            if (entry.family === 'IPv4' && !entry.internal) return entry.address;
        }
    }
    return null;
}

function createSessionFile(options) {
    const root = path.resolve(options.projectRoot);
    const dir = path.join(root, SESSION_DIR);
    const file = path.join(dir, SESSION_FILE);
    const textLog = path.join(dir, TEXT_LOG);
    const lanHost = detectLanHost();

    function urls(port) {
        if (!port) return { local: null, lan: null };
        return {
            local: `http://127.0.0.1:${port}`,
            lan: lanHost ? `http://${lanHost}:${port}` : null,
        };
    }

    function writeAtomic(payload) {
        fs.mkdirSync(dir, { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`);
        fs.renameSync(tmp, file);
    }

    function appendText(line) {
        fs.mkdirSync(dir, { recursive: true });
        fs.appendFileSync(textLog, `${new Date().toISOString()} ${line}\n`);
    }

    /**
     * @param {object} state
     * @param {string} state.projectId
     * @param {string} state.instanceId
     * @param {number} state.controllerPort
     * @param {Array}  state.targets  [{ id, kind, state, port, build, logFile }]
     */
    function publish(state) {
        const controller = urls(state.controllerPort);
        const payload = {
            contract: 'v1',
            projectId: state.projectId,
            instanceId: state.instanceId,
            pid: process.pid,
            root,
            startedAt: state.startedAt || new Date().toISOString(),
            controller,
            targets: (state.targets || []).map((target) => {
                const targetUrls = urls(target.port);
                return {
                    id: target.id,
                    kind: target.kind,
                    state: target.state,
                    local: targetUrls.local,
                    lan: targetUrls.lan,
                    build: target.build || { status: 'ok', at: null, errorText: null, firstErrorFile: null },
                    log: target.logFile ? path.relative(root, target.logFile) : null,
                };
            }),
        };
        writeAtomic(payload);
        return payload;
    }

    // Адреса печатаются в текстовый лог, чтобы их было видно в терминале.
    function announce(payload) {
        appendText(`Dev Control ${payload.projectId} → ${payload.controller.local}`);
        if (payload.controller.lan) appendText(`LAN → ${payload.controller.lan}`);
        for (const target of payload.targets) {
            if (target.local) appendText(`target ${target.id} → ${target.local}`);
        }
    }

    function remove() {
        try {
            fs.unlinkSync(file);
            return true;
        } catch (error) {
            if (error?.code !== 'ENOENT') throw error;
            return false;
        }
    }

    return { file, textLog, dir, lanHost, publish, announce, appendText, remove };
}

module.exports = { createSessionFile, detectLanHost, SESSION_DIR };
