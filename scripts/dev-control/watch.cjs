#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
    claimInstance,
    releaseInstance,
    stopRecordedInstance,
} = require('./single-instance.cjs');

const root = __dirname;
const watchedFiles = fs.readdirSync(root)
    .filter((name) => name.endsWith('.cjs') && !['watch.cjs', 'single-instance.cjs', 'stop.cjs'].includes(name))
    .map((name) => path.resolve(root, name));
const mtimes = new Map(watchedFiles.map((file) => [file, fs.statSync(file).mtimeMs]));
let child = null;
let restarting = false;
let stopping = false;

// userInitiated отличает запуск руками от самоперезапуска при правке кода
// Dev Control: панель открывается только в первом случае, иначе каждая правка
// плодила бы вкладки.
function start(userInitiated = false) {
    child = spawn(process.execPath, [path.resolve(root, 'index.cjs')], {
        cwd: path.resolve(root, '..', '..'),
        env: { ...process.env, DEV_CONTROL_OPEN_ON_START: userInitiated ? '1' : '0' },
        stdio: 'inherit',
    });
    child.once('exit', (code, signal) => {
        child = null;
        if (stopping || restarting || code === 0) return;
        console.error(`[Dev Control watcher] controller exited: code=${code}, signal=${signal || 'none'}`);
        // Провал первого запуска (занятый порт, ошибка конфига) — это провал
        // всей команды. Watcher не должен висеть и делать вид, что всё хорошо:
        // пользователь и агент обязаны увидеть ненулевой код возврата.
        if (userInitiated) {
            stopping = true;
            releaseInstance();
            process.exitCode = code ?? 1;
        }
    });
}

function restart(changedFile) {
    if (restarting || stopping) return;
    restarting = true;
    const previous = child;
    console.log(`[Dev Control watcher] ${path.basename(changedFile)} changed; restarting controller and its managed target.`);
    if (!previous) {
        restarting = false;
        start();
        return;
    }
    previous.once('exit', () => {
        restarting = false;
        if (!stopping) start();
    });
    previous.kill('SIGTERM');
}

const timer = setInterval(() => {
    if (stopping || restarting) return;
    for (const file of watchedFiles) {
        let mtime = 0;
        try { mtime = fs.statSync(file).mtimeMs; } catch (_error) { /* Keep previous signature. */ }
        if (mtime !== mtimes.get(file)) {
            mtimes.set(file, mtime);
            restart(file);
            break;
        }
    }
}, 500);
timer.unref?.();

async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    if (child) {
        const active = child;
        await new Promise((resolve) => {
            let settled = false;
            let forceTimer = null;
            const finish = () => {
                if (settled) return;
                settled = true;
                if (forceTimer) clearTimeout(forceTimer);
                resolve();
            };
            active.once('exit', finish);
            active.kill('SIGTERM');
            forceTimer = setTimeout(() => {
                if (active.exitCode === null && active.signalCode === null) active.kill('SIGKILL');
                finish();
            }, 6500);
        });
    }
    releaseInstance();
    console.log(`[Dev Control watcher] stopped by ${signal}.`);
}

process.once('SIGINT', () => { void shutdown('SIGINT'); });
process.once('SIGTERM', () => { void shutdown('SIGTERM'); });

async function boot() {
    await stopRecordedInstance('new start');
    claimInstance();
    start(true);
}

boot().catch((error) => {
    releaseInstance();
    console.error(`[Dev Control watcher] start failed: ${error.message || error}`);
    process.exitCode = 1;
});
