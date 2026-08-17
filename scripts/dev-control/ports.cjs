'use strict';

// Порты постоянные и объявлены в dev-control.config.cjs. Задача этого модуля —
// дождаться освобождения порта своим прежним экземпляром и внятно объяснить,
// если порт держит кто-то чужой.

const net = require('node:net');
const { describePortOwner } = require('./network.cjs');

class PortBusyError extends Error {
    constructor(port, owner) {
        super(`Порт ${port} занят другим процессом:\n${owner}`);
        this.name = 'PortBusyError';
        this.port = port;
        this.owner = owner;
    }
}

function isFree(port, host) {
    return new Promise((resolve) => {
        const probe = net.createServer();
        probe.unref();
        probe.once('error', () => resolve(false));
        probe.listen({ host, port }, () => probe.close(() => resolve(true)));
    });
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ждёт освобождения порта. Прежний экземпляр уже получил SIGTERM, но сокет
 * освобождается не мгновенно, поэтому короткое ожидание — норма, а не ошибка.
 */
async function waitForPort(port, host = '0.0.0.0', { attempts = 20, intervalMs = 250 } = {}) {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
        if (await isFree(port, host)) return port;
        await delay(intervalMs);
    }
    throw new PortBusyError(port, describePortOwner(port));
}

module.exports = { PortBusyError, isFree, waitForPort };
