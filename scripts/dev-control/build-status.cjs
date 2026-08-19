'use strict';

// Распознаватель статуса сборки по выводу процесса.
// Источник: рабочая реализация Sun-Fly (`scripts/dev-control/server.js`),
// расширенная сбором текста ошибки и первого файла — их требует контракт v1.
//
// Использование: на каждую строку stdout/stderr процесса вызвать `feed(line)`,
// а в `/api/status` и session-файл класть `snapshot()`.
//
// `onChange` необязателен и вызывается только на смене статуса: его слушает
// консольная лента (`console-feed.cjs`). Сам распознаватель ничего не печатает
// и о терминале не знает — иначе он перестал бы быть чистой функцией разбора.

const MAX_ERROR_TEXT = 4000;
const MAX_ERROR_LINES = 40;

// webpack / vite / tsc — общие маркеры завершения сборки.
const OK_PATTERNS = [
    /compiled successfully/i,
    /compiled with \d+ warnings?/i,
    /built in \d/i,
    /Found 0 errors/i,
];

const FAIL_PATTERNS = [
    /compiled with \d+ errors?/i,
    /ERROR in /,
    /Module build failed/i,
    /Found \d+ errors?\./i,
    /\[vite\].*error/i,
];

const START_PATTERNS = [
    /compiling/i,
    /building\.\.\./i,
    /build started/i,
    /File change detected/i,
];

// Путь из первой строки ошибки: "src/foo.ts:12:3", "ERROR in ./src/foo.ts", "./styles/a.scss".
const FILE_PATTERNS = [
    /ERROR in (\S+)/,
    /^\s*(\.{0,2}[\w./@-]+\.(?:ts|tsx|js|jsx|scss|css|json))[:(]\d+/,
    /Module build failed \(from (\S+)\)/,
];

function createBuildStatus(options = {}) {
    const onChange = typeof options.onChange === 'function' ? options.onChange : null;
    let status = 'building';
    let at = null;
    let errorLines = [];
    let firstErrorFile = null;
    let collecting = false;

    function nowIso() {
        return new Date().toISOString();
    }

    // Статус меняется в пяти местах; подписчика зовём из одного и только на
    // фактическом переходе: повторный `failed` на каждой строке ошибки —
    // не событие.
    function setStatus(next) {
        if (status === next) return;
        status = next;
        if (onChange) onChange(next);
    }

    // Начало сборки — событие само по себе, даже если предыдущая ещё шла:
    // сохранение во время компиляции запускает новую, и в терминале это две
    // строки, а не одна. Поэтому здесь не setStatus, который молчит на
    // совпадающем значении.
    function startBuild() {
        status = 'building';
        errorLines = [];
        firstErrorFile = null;
        collecting = false;
        if (onChange) onChange('building');
    }

    function matchFile(line) {
        for (const pattern of FILE_PATTERNS) {
            const found = line.match(pattern);
            if (found && found[1]) return found[1];
        }
        return null;
    }

    function feed(rawLine) {
        const line = String(rawLine || '');
        if (!line.trim()) return;

        if (START_PATTERNS.some((p) => p.test(line))) {
            startBuild();
            return;
        }

        if (FAIL_PATTERNS.some((p) => p.test(line))) {
            setStatus('failed');
            at = nowIso();
            collecting = true;
            if (!firstErrorFile) firstErrorFile = matchFile(line);
        }

        if (collecting && errorLines.length < MAX_ERROR_LINES) {
            errorLines.push(line);
            if (!firstErrorFile) firstErrorFile = matchFile(line);
        }

        if (OK_PATTERNS.some((p) => p.test(line))) {
            // "compiled with N errors" уже перехвачен выше и сюда не доходит.
            setStatus('ok');
            at = nowIso();
            errorLines = [];
            firstErrorFile = null;
            collecting = false;
        }
    }

    function snapshot() {
        const errorText = errorLines.join('\n').slice(0, MAX_ERROR_TEXT);
        return {
            status,
            at,
            errorText: status === 'failed' && errorText ? errorText : null,
            firstErrorFile: status === 'failed' ? firstErrorFile : null,
        };
    }

    // Новый запуск target-а начинает сборку заново: прежняя ошибка не должна
    // висеть в статусе после перезапуска.
    function reset() {
        at = null;
        startBuild();
    }

    function markStatic() {
        setStatus('ok');
        at = nowIso();
        errorLines = [];
        firstErrorFile = null;
        collecting = false;
    }

    return { feed, snapshot, reset, markStatic };
}

module.exports = { createBuildStatus };
