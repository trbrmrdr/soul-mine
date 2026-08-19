#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { openUrl } = require('./browser.cjs');
const { PROJECT_ROOT, DEV_CONTROL_MANIFEST, PROJECT_CONFIG, RUNTIME } = require('./manifest.cjs');
const { getLanAddresses } = require('./network.cjs');
const { waitForPort } = require('./ports.cjs');
const { FixedPortInUseError } = require('./process-manager.cjs');
const { createTargetRestartWatcher } = require('./restart-watcher.cjs');
const { createSessionFile } = require('./session-file.cjs');
const { createDevControlServer } = require('./server.cjs');
const { shouldAutoStart, shouldOpenBrowser } = require('./ui-state.cjs');

async function main() {
    RUNTIME.instanceId = crypto.randomUUID();

    // Порты постоянные. Свой прежний экземпляр уже остановлен в watch.cjs, но
    // сокет освобождается не мгновенно — короткое ожидание это норма.
    // Чужой владелец приводит к внятной ошибке, а не к молчаливому переезду.
    await waitForPort(RUNTIME.controllerPort);
    await waitForPort(RUNTIME.targetPort);

    const lanAddresses = getLanAddresses();
    const app = createDevControlServer({ lanAddresses });
    await app.start();

    const session = createSessionFile({ projectRoot: PROJECT_ROOT });
    const publish = () => {
        const payload = session.publish({
            projectId: DEV_CONTROL_MANIFEST.id,
            instanceId: RUNTIME.instanceId,
            controllerPort: RUNTIME.controllerPort,
            targets: [{
                id: DEV_CONTROL_MANIFEST.target.id,
                kind: DEV_CONTROL_MANIFEST.target.kind,
                state: app.manager.state,
                port: RUNTIME.targetPort,
                build: app.manager.build.snapshot(),
                logFile: app.manager.logFile,
            }],
        });
        return payload;
    };
    session.announce(publish());

    console.log(`${DEV_CONTROL_MANIFEST.title} Dev Control: http://127.0.0.1:${RUNTIME.controllerPort}/`);
    console.log(`${DEV_CONTROL_MANIFEST.title}: http://127.0.0.1:${RUNTIME.targetPort}${DEV_CONTROL_MANIFEST.target.entry}`);
    if (lanAddresses.length) {
        console.log(`LAN: http://${lanAddresses[0]}:${RUNTIME.controllerPort}/`);
    }
    console.log(`Адреса записаны в ${session.file}`);

    // Адрес постоянный, поэтому вкладку открываем только на запуск руками:
    // пользователь мог её закрыть. Самоперезапуск при правке кода Dev Control
    // вкладок не плодит — прежняя продолжает работать на том же порту.
    // `DEV_CONTROL_OPEN=0` выключает поведение целиком.
    // Галочка панели решает; конфиг — дефолт первого запуска. Сборка и вкладка
    // управляются раздельно: открытие вкладки трогает окружение пользователя.
    const openEnabled = shouldOpenBrowser(PROJECT_ROOT, PROJECT_CONFIG.openBrowser !== false)
        && process.env.DEV_CONTROL_OPEN !== '0';
    const userInitiated = process.env.DEV_CONTROL_OPEN_ON_START !== '0';
    if (openEnabled && userInitiated) {
        openUrl(`http://127.0.0.1:${RUNTIME.controllerPort}/`);
        console.log('Панель открыта в браузере.');
    }

    // Молчащая лента не должна выглядеть поломкой: её состояние объявляется
    // строкой при каждом старте.
    app.manager.feed.announce();

    // Дефолт конфига действует только пока нет пользовательской галочки.
    if (shouldAutoStart(PROJECT_ROOT, DEV_CONTROL_MANIFEST.target.id, DEV_CONTROL_MANIFEST.target.autoStart)) {
        try {
            await app.manager.start();
            console.log('Managed webpack target started.');
        } catch (error) {
            if (error instanceof FixedPortInUseError) {
                console.log(`Port ${error.port} is already occupied; existing process is reused but never managed or killed.`);
                console.log(error.owner);
            } else {
                console.error(`Target autostart failed: ${error.message || error}`);
            }
        }
    }
    publish();

    // Session-файл обновляется на каждое изменение состояния, а не по таймеру:
    // агент читает его как источник истины об адресах и статусе сборки.
    const republish = setInterval(publish, 1000);
    republish.unref();

    const watcher = createTargetRestartWatcher(app.manager);
    app.setWatcherStatus(() => watcher.getStatus());

    let closing = false;
    const shutdown = async (signal) => {
        if (closing) return;
        closing = true;
        console.log(`${signal}: stopping only the target owned by this Dev Control.`);
        clearInterval(republish);
        watcher.close();
        await app.close();
        session.remove();
    };
    app.setStopAll(() => shutdown('Stop all'));
    process.once('SIGINT', () => { void shutdown('SIGINT'); });
    process.once('SIGTERM', () => { void shutdown('SIGTERM'); });
}

if (require.main === module) {
    main().catch((error) => {
        console.error(`${DEV_CONTROL_MANIFEST.title} Dev Control failed: ${error.message || error}`);
        process.exitCode = 1;
    });
}

module.exports = { main };
