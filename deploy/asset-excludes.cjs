#!/usr/bin/env node
'use strict';

// Список исключений один на два деплоя. Он объявлен в `firebase.json`
// (`hosting.ignore`) и читается отсюда: две копии списка разошлись бы после
// первой же правки, и на один адрес уехало бы то, чего нет на другом.
//
// ВАЖНО про семантику. Firebase сопоставляет `ignore` с путями **относительно
// каталога `public`**, а не корня проекта. Поэтому запись вида
// `public/assets/sun_fly/bird` ничего не исключает: Firebase ищет
// `public/public/assets/...`. Такие записи здесь пропускаются и печатаются
// предупреждением — иначе rsync исключил бы то, что Firebase публикует, и
// адреса разъехались бы. Именно так со spi.ski пропал стартовый персонаж.
//
// Печатает готовые `--exclude` для rsync. По умолчанию пути отсчитываются от
// `public/`; с флагом `--assets` — от `public/assets/`.

const path = require('node:path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const { hosting } = require(path.join(PROJECT_ROOT, 'firebase.json'));
const relativeToAssets = process.argv.includes('--assets');

const entries = hosting?.ignore || [];
const broken = entries.filter((pattern) => pattern.startsWith('public/'));
if (broken.length) {
    process.stderr.write(
        `[asset-excludes] ${broken.length} записей firebase.json начинаются с "public/" и ` +
        'поэтому не исключают ничего — Firebase публикует эти файлы. Здесь они тоже ' +
        'пропущены, чтобы адреса совпадали. Чтобы правило заработало, путь пишется от ' +
        'каталога public: "assets/..." вместо "public/assets/...".\n',
    );
}

const patterns = entries
    // Служебные записи firebase (`firebase.json`, `**/node_modules/**`) и
    // нерабочие `public/...` к содержимому публикации отношения не имеют.
    .filter((pattern) => !pattern.startsWith('public/'))
    .filter((pattern) => (relativeToAssets ? pattern.startsWith('assets/') : true))
    .map((pattern) => (relativeToAssets ? pattern.slice('assets/'.length) : pattern))
    .filter(Boolean);

process.stdout.write(patterns.join('\n'));
if (patterns.length) process.stdout.write('\n');
