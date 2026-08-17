'use strict';

// Открытие панели в браузере. Отдельный файл, потому что это единственное место,
// где супервизор трогает окружение пользователя, и его должно быть легко выключить.

const { spawn } = require('node:child_process');

function openUrl(url) {
    const command = process.platform === 'darwin'
        ? { executable: 'open', args: [url] }
        : process.platform === 'win32'
            ? { executable: 'cmd', args: ['/c', 'start', '', url] }
            : { executable: 'xdg-open', args: [url] };
    try {
        const child = spawn(command.executable, command.args, {
            detached: true,
            stdio: 'ignore',
        });
        child.unref();
        // Невозможность открыть браузер не является ошибкой запуска:
        // headless-машина, отсутствующий xdg-open, запрет политики.
        child.on('error', () => {});
        return true;
    } catch (_error) {
        return false;
    }
}

module.exports = { openUrl };
