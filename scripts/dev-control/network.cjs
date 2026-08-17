'use strict';

const net = require('node:net');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

function getLanAddresses() {
    const addresses = new Set();
    for (const records of Object.values(os.networkInterfaces())) {
        for (const record of records || []) {
            if (!record || record.internal) continue;
            if (record.family === 'IPv4' || record.family === 4) addresses.add(record.address);
        }
    }
    return [...addresses].sort((left, right) => left.localeCompare(right));
}

function buildUrl(hostname, port, pathname = '/') {
    const safeHost = hostname.includes(':') ? `[${hostname}]` : hostname;
    return `http://${safeHost}:${port}${pathname}`;
}

function isLoopbackHost(hostname) {
    return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
}

function buildUrlCatalog(controllerPort, targetPort, entry, lanAddresses = getLanAddresses()) {
    const make = (host) => ({
        controller: buildUrl(host, controllerPort),
        app: buildUrl(host, targetPort, entry),
    });
    return { local: make('127.0.0.1'), lan: lanAddresses.map(make) };
}

function isPortListening(host, port, timeoutMs = 300) {
    return new Promise((resolve) => {
        const socket = net.createConnection({ host, port });
        let settled = false;
        const finish = (value) => {
            if (settled) return;
            settled = true;
            socket.destroy();
            resolve(value);
        };
        socket.setTimeout(timeoutMs);
        socket.once('connect', () => finish(true));
        socket.once('timeout', () => finish(false));
        socket.once('error', () => finish(false));
    });
}

function describePortOwner(port) {
    try {
        const output = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        const lines = output.split(/\r?\n/).filter(Boolean);
        return lines.length > 1 ? lines.slice(1).join(' | ') : lines[0] || 'unknown owner';
    } catch (_error) {
        return 'unknown owner';
    }
}

module.exports = { buildUrlCatalog, describePortOwner, getLanAddresses, isLoopbackHost, isPortListening };
