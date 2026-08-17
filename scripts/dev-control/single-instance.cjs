'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DEV_CONTROL_MANIFEST, PROJECT_ROOT } = require('./manifest.cjs');

const WATCH_SCRIPT = path.resolve(__dirname, 'watch.cjs');
// Контракт v1: запись о владельце лежит рядом с session-файлом, в проекте.
// Системный tmp не годится — запись не переезжает вместе с папкой проекта и
// после переименования остаётся сиротой, которая только путает диагностику.
const INSTANCE_FILE = path.join(PROJECT_ROOT, 'tmp', 'dev-control', 'owner.json');

function readInstanceRecord() {
    try {
        const record = JSON.parse(fs.readFileSync(INSTANCE_FILE, 'utf8'));
        return record && typeof record === 'object' ? record : null;
    } catch (error) {
        if (error?.code !== 'ENOENT') {
            console.warn(`[Dev Control watcher] cannot read ${INSTANCE_FILE}: ${error.message || error}`);
        }
        return null;
    }
}

function processExists(pid) {
    if (!Number.isInteger(pid) || pid <= 1) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error?.code === 'EPERM';
    }
}

function readProcessCwd(pid) {
    const result = spawnSync('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'], {
        encoding: 'utf8',
        timeout: 2500,
    });
    if (result.status !== 0) return null;
    const line = String(result.stdout || '').split(/\r?\n/).find((value) => value.startsWith('n'));
    return line ? path.resolve(line.slice(1)) : null;
}

function readProcessCommand(pid) {
    const result = spawnSync('ps', ['-p', String(pid), '-o', 'command='], {
        encoding: 'utf8',
        timeout: 2500,
    });
    return result.status === 0 ? String(result.stdout || '').trim() : '';
}

function verifyRecordedWatcher(record) {
    const pid = Number(record?.pid);
    if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) return null;
    if (record.id !== DEV_CONTROL_MANIFEST.id) return null;
    if (path.resolve(String(record.root || '')) !== PROJECT_ROOT) return null;
    if (path.resolve(String(record.watchScript || '')) !== WATCH_SCRIPT) return null;
    if (!processExists(pid)) return { pid, stale: true };

    const cwd = readProcessCwd(pid);
    const command = readProcessCommand(pid);
    const scriptMatches = command.includes(WATCH_SCRIPT)
        || command.includes(path.join('scripts', 'dev-control', 'watch.cjs'));
    if (cwd !== PROJECT_ROOT || !scriptMatches) return null;
    return { pid, stale: false };
}

function waitForExit(pid, timeoutMs) {
    return new Promise((resolve) => {
        const deadline = Date.now() + timeoutMs;
        const poll = () => {
            if (!processExists(pid)) return resolve(true);
            if (Date.now() >= deadline) return resolve(false);
            setTimeout(poll, 100);
        };
        poll();
    });
}

function removeRecordIfOwned(pid) {
    const current = readInstanceRecord();
    if (Number(current?.pid) !== Number(pid)) return false;
    try {
        fs.unlinkSync(INSTANCE_FILE);
        return true;
    } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
        return false;
    }
}

async function stopRecordedInstance(reason = 'requested') {
    const record = readInstanceRecord();
    if (!record) return { stopped: false, reason: 'not-recorded' };

    const verified = verifyRecordedWatcher(record);
    if (verified?.stale) {
        removeRecordIfOwned(verified.pid);
        return { stopped: false, reason: 'stale-record' };
    }
    if (!verified) {
        throw new Error(
            `Refusing to stop PID ${record.pid || '?'}: it is not the recorded ${DEV_CONTROL_MANIFEST.id} watcher in ${PROJECT_ROOT}`,
        );
    }

    console.log(`[Dev Control watcher] ${reason}: stopping previous project watcher PID ${verified.pid}.`);
    process.kill(verified.pid, 'SIGTERM');
    let exited = await waitForExit(verified.pid, 7500);
    if (!exited) {
        const reverified = verifyRecordedWatcher(readInstanceRecord());
        if (!reverified || reverified.pid !== verified.pid || reverified.stale) {
            throw new Error(`PID ${verified.pid} changed identity while stopping; SIGKILL was not sent.`);
        }
        console.warn(`[Dev Control watcher] PID ${verified.pid} did not stop gracefully; stopping that verified watcher now.`);
        process.kill(verified.pid, 'SIGKILL');
        exited = await waitForExit(verified.pid, 2500);
    }
    if (!exited) throw new Error(`Verified watcher PID ${verified.pid} did not stop.`);
    removeRecordIfOwned(verified.pid);
    return { stopped: true, reason: 'stopped', pid: verified.pid };
}

function claimInstance() {
    const record = {
        schemaVersion: 1,
        id: DEV_CONTROL_MANIFEST.id,
        root: PROJECT_ROOT,
        watchScript: WATCH_SCRIPT,
        pid: process.pid,
        startedAt: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(INSTANCE_FILE), { recursive: true });
    const temporary = `${INSTANCE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, INSTANCE_FILE);
    try { fs.chmodSync(INSTANCE_FILE, 0o600); } catch (_error) { /* Best effort on non-POSIX filesystems. */ }
    return record;
}

function releaseInstance() {
    return removeRecordIfOwned(process.pid);
}

module.exports = {
    INSTANCE_FILE,
    claimInstance,
    readInstanceRecord,
    releaseInstance,
    stopRecordedInstance,
};
