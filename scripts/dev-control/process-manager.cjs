'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createBuildStatus } = require('./build-status.cjs');
const { createConsoleFeed } = require('./console-feed.cjs');
const { DEV_CONTROL_MANIFEST, RUNTIME } = require('./manifest.cjs');
const { describePortOwner, isPortListening } = require('./network.cjs');
const { shouldLogToConsole } = require('./ui-state.cjs');

// Хвост журнала, который печатается вместе с ненулевым выходом процесса:
// причина падения почти всегда в последних строках.
const EXIT_TAIL_LINES = 20;

class FixedPortInUseError extends Error {
    constructor(port, owner) {
        super(`Fixed port ${port} is already in use: ${owner}`);
        this.name = 'FixedPortInUseError';
        this.port = port;
        this.owner = owner;
    }
}

class TargetStateError extends Error {
    constructor(message) {
        super(message);
        this.name = 'TargetStateError';
    }
}

function waitForExit(child, timeoutMs) {
    if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
    return new Promise((resolve) => {
        let done = false;
        const finish = (value) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            child.removeListener('exit', onExit);
            resolve(value);
        };
        const onExit = () => finish(true);
        const timer = setTimeout(() => finish(false), timeoutMs);
        child.once('exit', onExit);
    });
}

function signalProcessGroup(child, signal) {
    if (!child?.pid) return false;
    if (process.platform === 'win32') return child.kill(signal);
    try {
        process.kill(-child.pid, signal);
        return true;
    } catch (error) {
        if (error?.code === 'ESRCH') return false;
        throw error;
    }
}

class ManagedTarget {
    constructor(manifest = DEV_CONTROL_MANIFEST, options = {}) {
        this.manifest = manifest;
        this.child = null;
        this.state = 'idle';
        this.startedAt = null;
        this.lastExit = null;
        this.logs = [];
        this.pending = new Map();
        this.restartPromise = null;
        // Консольная лента: то, что человек видит в терминале супервизора.
        // Галочка читается на лету из ui-state, дефолт первого запуска —
        // из конфига проекта. Корень проекта берём из cwd target-а, чтобы
        // модуль не зависел от имени константы в manifest конкретного форка.
        const consoleDefault = this.manifest.target.consoleLog;
        this.feed = options.feed || createConsoleFeed({
            projectId: this.manifest.id,
            targetId: this.manifest.target.id,
            mode: consoleDefault === 'raw' ? 'raw' : 'events',
            readEnabled: () => shouldLogToConsole(
                this.manifest.target.cwd,
                this.manifest.target.id,
                consoleDefault === true || consoleDefault === 'raw',
            ),
        });
        // Контракт v1: статус сборки — первоклассный объект, а не строка в логе.
        this.build = this.createBuild();
        this.feed.setSnapshotReader(() => this.build.snapshot());
        if (this.manifest.target.kind === 'static') this.build.markStatic();
        // Журнал переживает перезапуск панели: ring в памяти для быстрой отдачи,
        // ndjson на диске — чтобы после падения было что читать.
        this.logRelPath = path.join('tmp', 'dev-control', 'logs', `${this.manifest.target.id}.ndjson`);
        this.logFile = path.join(this.manifest.target.cwd, this.logRelPath);
        fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
    }

    // Лента слушает только переходы статуса: разбор вывода остаётся чистой
    // функцией, а решение «печатать или нет» живёт в ленте.
    createBuild() {
        return createBuildStatus({
            onChange: (status) => this.feed.buildChanged(status, () => this.build.snapshot()),
        });
    }

    // Системная строка идёт и в журнал, и в терминал: перезапуск сцены
    // пользователь обязан видеть независимо от галочки.
    system(text) {
        const entry = { at: new Date().toISOString(), stream: 'system', text };
        this.logs.push(entry);
        this.persist(entry);
        this.feed.system(text);
    }

    persist(entry) {
        try {
            fs.appendFileSync(this.logFile, `${JSON.stringify(entry)}\n`);
        } catch (error) {
            // Журнал не должен ронять супервизор.
            if (!this._logWriteFailed) {
                this._logWriteFailed = true;
                console.warn(`[dev-control] журнал не пишется: ${error.message || error}`);
            }
        }
    }

    append(stream, chunk) {
        const combined = `${this.pending.get(stream) || ''}${String(chunk)}`;
        const lines = combined.split(/\r?\n/);
        this.pending.set(stream, lines.pop() || '');
        for (const line of lines) {
            const text = line.replace(/\x1b\[[0-9;]*m/g, '').trimEnd();
            if (!text) continue;
            const entry = { at: new Date().toISOString(), stream, text: text.slice(0, 16000) };
            this.logs.push(entry);
            this.persist(entry);
            if (stream === 'stdout' || stream === 'stderr') {
                this.build.feed(text);
                this.feed.line(stream, text);
            } else {
                this.feed.system(text);
            }
        }
        if (this.logs.length > 200) this.logs.splice(0, this.logs.length - 200);
    }

    // Журнал отдаётся только по запросу: контракт запрещает транслировать его
    // вместе со статусом, иначе агент тянет его каждым опросом.
    tail(limit = 50) {
        const count = Math.max(1, Math.min(200, Number(limit) || 50));
        return this.logs.slice(-count);
    }

    status() {
        // Пульс галочки: `/api/status` опрашивают панель и публикация
        // session-файла раз в секунду, поэтому её щелчок виден и тогда,
        // когда target молчит и строк сборки нет.
        this.feed.isEnabled();
        return {
            id: this.manifest.target.id,
            kind: this.manifest.target.kind,
            state: this.state,
            pid: this.child?.pid || null,
            port: RUNTIME.targetPort,
            startedAt: this.startedAt,
            lastExit: this.lastExit,
            build: this.build.snapshot(),
        };
    }

    async statusWithPort() {
        return {
            ...this.status(),
            portListening: RUNTIME.targetPort
                ? await isPortListening('127.0.0.1', RUNTIME.targetPort)
                : false,
        };
    }

    async start() {
        if (this.child || ['starting', 'running', 'stopping'].includes(this.state)) {
            throw new TargetStateError(`Target cannot start from state ${this.state}`);
        }
        const port = RUNTIME.targetPort;
        // Порт выдан ОС непосредственно перед стартом; проверка остаётся страховкой
        // на случай, если кто-то успел занять его в короткое окно между выдачей и запуском.
        if (await isPortListening('127.0.0.1', port)) {
            throw new FixedPortInUseError(port, describePortOwner(port));
        }
        this.state = 'starting';
        this.startedAt = new Date().toISOString();
        this.build = this.createBuild();
        const command = this.manifest.target.command;
        const args = command.args.map((arg) => String(arg).replace('{port}', String(port)));
        this.system(`Запуск: ${command.executable} ${args.join(' ')}`);
        const child = spawn(command.executable, args, {
            cwd: this.manifest.target.cwd,
            // Managed target не должен самостоятельно открывать браузер:
            // открытием панели управляет отдельная галочка Dev Control.
            env: { ...process.env, SOULMINE_CONTROLLED: 'true' },
            shell: false,
            detached: process.platform !== 'win32',
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        this.child = child;
        child.stdout?.on('data', (chunk) => this.append('stdout', chunk));
        child.stderr?.on('data', (chunk) => this.append('stderr', chunk));
        child.once('spawn', () => { if (this.child === child) this.state = 'running'; });
        child.once('error', (error) => {
            if (this.child !== child) return;
            this.state = 'failed';
            this.append('system', `${error.message}\n`);
        });
        child.once('exit', (code, signal) => {
            if (this.child !== child) return;
            // Штатная остановка хвоста журнала не печатает: её причина —
            // команда пользователя, а не содержимое лога.
            const graceful = this.state === 'stopping';
            this.lastExit = { code, signal };
            this.state = code === 0 || graceful ? 'idle' : 'failed';
            this.child = null;
            this.feed.exited({
                code,
                signal,
                graceful,
                tail: graceful ? [] : this.tail(EXIT_TAIL_LINES).map((entry) => entry.text),
            });
        });
        return this.status();
    }

    async stop() {
        const child = this.child;
        if (!child) {
            if (this.state !== 'failed') this.state = 'idle';
            return this.status();
        }
        this.state = 'stopping';
        signalProcessGroup(child, 'SIGTERM');
        if (!(await waitForExit(child, 3500)) && this.child === child) {
            signalProcessGroup(child, 'SIGKILL');
            await waitForExit(child, 3500);
        }
        return this.status();
    }

    async restart(reason = 'startup configuration changed') {
        if (this.restartPromise) return this.restartPromise;
        if (!this.child) return { restarted: false, reason: 'target-not-managed', target: this.status() };
        this.restartPromise = (async () => {
            this.system(`Перезапуск: ${reason}`);
            await this.stop();
            await this.start();
            return { restarted: true, reason: 'restarted', target: this.status() };
        })();
        try { return await this.restartPromise; } finally { this.restartPromise = null; }
    }
}

module.exports = { FixedPortInUseError, ManagedTarget, TargetStateError };
