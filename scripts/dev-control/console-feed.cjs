'use strict';

// Консольная лента сборки: то, что человек видит в терминале, где запущен
// супервизор.
//
// Запрет контракта «журнал не льётся в консоль» остаётся в силе: журнал
// по-прежнему живёт в ndjson и отдаётся только по `/api/logs`. В терминал
// уходит не журнал, а события сборки — их на пересборку три-четыре, а не
// тысяча строк.
//
// Уровня два, и разделены они не по вкусу, а по смыслу:
//   * ошибка сборки, старт, перезапуск и падение target печатаются ВСЕГДА.
//     Это не шум, а сообщение о том, что работа встала. Галочкой это не
//     выключается: overlay сборщика выключен контрактом, страница под
//     `LOCKED` молчит намеренно, и без терминала сломанную сборку не видно
//     нигде, кроме как открыв панель;
//   * начало и успешное завершение пересборки — по галочке «Писать сборку в
//     консоль». Они появляются на каждое сохранение, и это уже дело вкуса.
//
// Галочка лежит в `tmp/dev-control/ui-state.json` и перечитывается на лету:
// лента — выходной фильтр, она не трогает ни журнал, ни `/api/status`, ни сам
// target, поэтому включается и выключается без перезапуска сборки.

// Как часто перечитывается галочка. Панель и так опрашивает статус раз в
// секунду; чаще читать файл смысла нет.
const ENABLED_TTL_MS = 500;
// Тишина, после которой блок ошибки считается собранным целиком: webpack
// печатает заголовок ошибки и её тело разными кусками.
const QUIET_MS = 250;
// Предохранитель режима `raw`: сборщик может вывалить сотни строк за один
// кадр, и терминал перестаёт быть читаемым.
const RAW_LIMIT_PER_SECOND = 60;

const COLORS = {
    reset: '\x1b[0m',
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    dim: '\x1b[2m',
};

function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return null;
    return ms >= 10000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
}

/**
 * @param {object} options
 * @param {string} options.projectId   префикс строки: `[projectId:targetId]`
 * @param {string} options.targetId    нужен, когда target-ов несколько: иначе
 *                                     два потока в одном терминале не различить
 * @param {'events'|'raw'} [options.mode]  что означает включённая галочка:
 *                                     события сборки (по умолчанию) или весь
 *                                     вывод сборщика. Объявляется проектом.
 * @param {() => boolean} options.readEnabled  состояние галочки
 */
function createConsoleFeed(options = {}) {
    const projectId = options.projectId || 'project';
    const targetId = options.targetId || 'app';
    const mode = options.mode === 'raw' ? 'raw' : 'events';
    const readEnabled = typeof options.readEnabled === 'function' ? options.readEnabled : () => false;
    const now = typeof options.now === 'function' ? options.now : () => Date.now();
    const write = typeof options.write === 'function'
        ? options.write
        : (text) => { process.stdout.write(`${text}\n`); };
    const useColor = typeof options.color === 'boolean'
        ? options.color
        : Boolean(process.stdout && process.stdout.isTTY);

    const prefix = `[${projectId}:${targetId}]`;

    // Первое чтение — без события включения: при старте галочка не «включилась»,
    // она просто такая, какой её оставили в прошлый раз.
    let enabled = Boolean(readEnabled());
    let enabledReadAt = now();
    let buildStartedAtMs = null;
    let pending = null;
    let timer = null;
    let rawWindowAt = 0;
    let rawCount = 0;
    let readSnapshot = null;

    const paint = (color, text) => (useColor && color ? `${color}${text}${COLORS.reset}` : text);
    const say = (color, text) => write(`${paint(COLORS.dim, prefix)} ${paint(color, text)}`);

    // Галочка меняется в панели на ходу, поэтому состояние не кэшируется
    // навсегда, но и не читается на каждую строку сборщика.
    function isEnabled() {
        const at = now();
        if (at - enabledReadAt >= ENABLED_TTL_MS) {
            enabledReadAt = at;
            const next = Boolean(readEnabled());
            if (next !== enabled) {
                enabled = next;
                announceSwitch();
            }
        }
        return enabled;
    }

    // Щелчок галочки виден сразу, а не со следующей пересборки: иначе непонятно,
    // сработала она или нет.
    function announceSwitch() {
        if (!enabled) {
            say(COLORS.dim, 'лента сборки выключена; ошибки печатаются всегда');
            return;
        }
        const snapshot = typeof readSnapshot === 'function' ? readSnapshot() : null;
        const status = snapshot && snapshot.status ? snapshot.status : 'неизвестно';
        say(COLORS.dim, `лента сборки включена; текущая сборка: ${status}`);
    }

    function schedule() {
        if (timer) clearTimeout(timer);
        timer = setTimeout(flush, QUIET_MS);
        timer.unref?.();
    }

    function flush() {
        timer = null;
        const item = pending;
        pending = null;
        if (!item) return;
        const snapshot = typeof item.getSnapshot === 'function' ? item.getSnapshot() : {};
        if (item.status === 'failed') {
            printFailure(snapshot);
            return;
        }
        if (!isEnabled()) return;
        if (item.status === 'building') {
            say(COLORS.dim, 'сборка…');
            return;
        }
        if (item.status === 'ok') {
            const took = buildStartedAtMs === null ? null : formatDuration(now() - buildStartedAtMs);
            say(COLORS.green, took ? `собрано за ${took}` : 'собрано');
        }
    }

    function printFailure(snapshot) {
        const file = snapshot.firstErrorFile ? ` — ${snapshot.firstErrorFile}` : '';
        say(COLORS.red, `сборка не собралась${file}`);
        if (snapshot.errorText) write(snapshot.errorText);
    }

    function allowRaw() {
        const at = now();
        if (at - rawWindowAt >= 1000) {
            rawWindowAt = at;
            rawCount = 0;
        }
        rawCount += 1;
        if (rawCount <= RAW_LIMIT_PER_SECOND) return true;
        if (rawCount === RAW_LIMIT_PER_SECOND + 1) say(COLORS.dim, '…поток обрезан, остальное в журнале');
        return false;
    }

    return {
        // Откуда взять текущий статус, когда галочку включили посреди работы.
        setSnapshotReader(reader) { readSnapshot = reader; },

        // Смена статуса сборки. Печать откладывается на QUIET_MS: у провала
        // текст ошибки приезжает следующими строками.
        buildChanged(status, getSnapshot) {
            if (status === 'building') buildStartedAtMs = now();
            pending = { status, getSnapshot };
            schedule();
        },

        // Каждая строка target-а. В режиме `events` она только продлевает окно
        // сбора ошибки; печатается лишь в `raw`.
        line(stream, text) {
            if (pending && pending.status === 'failed') schedule();
            // Галочка перечитывается и в режиме `events`, где строки не
            // печатаются: иначе её щелчок остался бы незамеченным до
            // следующей пересборки.
            const on = isEnabled();
            if (mode !== 'raw' || !on) return;
            if (!allowRaw()) return;
            write(`${paint(COLORS.dim, prefix)} ${stream === 'stderr' ? paint(COLORS.yellow, text) : text}`);
        },

        // Жизненный цикл target: запуск, перезапуск с причиной, остановка.
        // Печатается всегда — пользователь должен знать, что сцена перезапущена.
        system(text) {
            say(null, text);
        },

        // Ненулевой выход показывается с хвостом журнала: причина падения обычно
        // в последних строках, а идти за ними в ndjson — лишний шаг. Штатная
        // остановка (`graceful`) хвоста не печатает: её причина — команда
        // пользователя, и искать её в журнале не нужно.
        exited({ code, signal, graceful = false, tail = [] } = {}) {
            const clean = graceful || code === 0;
            say(clean ? COLORS.dim : COLORS.red, `процесс завершился: code=${code}, signal=${signal || 'none'}`);
            if (clean) return;
            for (const entry of tail) write(`  ${entry}`);
        },

        // Одна строка при старте супервизора: молчание должно быть объявленным,
        // а не случайным. Иначе на свежем клоне (ui-state.json лежит в tmp/ и не
        // коммитится) выключенная лента выглядит как поломка.
        announce() {
            if (enabled) {
                say(COLORS.dim, `лента сборки в консоли: включена (режим ${mode})`);
                return;
            }
            say(COLORS.dim, 'лента сборки в консоли: выключена — галочка «Писать сборку в консоль» в панели; ошибки печатаются всегда');
        },

        // Пульс для случая, когда target молчит: супервизор зовёт это из
        // `status()`, а его опрашивают панель и публикация session-файла раз
        // в секунду. Так щелчок галочки виден и на простаивающей сборке.
        isEnabled,
    };
}

module.exports = { createConsoleFeed };
