# Project Save Catalog

## Назначение и владелец

- `ProjectSaveCatalog.ts` описывает build-time каталог JSON, portable snapshot и чистую storage-транзакцию.
- `ProjectSettingsManager.ts` является единственным владельцем Load, глобального `↺`, confirmation, rollback и reload текущей страницы.
- `ProjectRuntimeTools` строит единственный UI `Base → Tools → Saves`; проектные и лабораторные копии запрещены.
- Project Save хранит варианты настроек редактора/мира. Игровая сессия, прогресс и энергия персонажа в него не входят.

## Локальный каталог target

- Каждый BaseOptions target имеет собственную папку `saves` и локальный `ProjectSaveCatalog.ts`.
- Локальный файл содержит буквальный `require.context("./", false, /\.json$/i)`. Динамический `require(path)` запрещён.
- Активны только JSON непосредственно в этой папке; вложенные archive-папки не перечисляются.
- Файлы сортируются natural-order. Физический каталог объявляет один default через `00-default.json`/`default.json` либо явный legacy `defaultFile`.
- Пустой каталог получает виртуальный `00 · Code defaults` и после Load восстанавливается из code defaults. Copy явно сообщает об отсутствии физических вариантов и показывает точный путь к `00-default.json`.
- Браузер не перечисляет и не записывает source directory. При ошибке каталога действия Copy/Save и показ пути остаются доступны; новый файл появляется после успешной webpack-пересборки.

## Быстрые сохранения в заголовке Pane

- Каждый физический вариант автоматически получает компактную кнопку в отдельной левой группе общего action bar: `01`, `02` и далее по итоговому default-first порядку каталога.
- После `99` либо при невозможности получить корректный ordinal используются максимум две первые буквы имени. Длинная подпись каталога и имя файла остаются в tooltip.
- Активное состояние сравнивается с реально применённым save id. Простое изменение `selected` внутри `Base → Tools → Saves` не переключает подсветку.
- Shortcut и `Load selected` вызывают один owner action `ProjectRuntimeTools`: при полном capability coverage он запускает live-переход, иначе следует настроенному безопасному reload/refuse пути.
- Виртуальный code default и ошибка каталога не создают фиктивную кнопку. Слева остаётся только общий Copy: он всегда показывает полный путь нового JSON; для первого файла предлагает `00-default.json`, затем append-safe имя `.vNN`, не меняющее порядок существующих shortcut.
- Правая группа остаётся служебной: `AUTO/LOCKED`, `FPS` и общий `↺`. Save-shortcuts и Copy там не дублируются.

## Portable snapshot

- Формат: plain object `relative localStorage key → raw string value`.
- Ключи сортируются детерминированно.
- Не экспортируются и не импортируются `__release_settings_revision__`, `__tweakpane_ui_state__`, `__tweakpane_pane_width__` и character-scoped варианты Tweakpane state.
- Target-specific prepare работает на клоне и одинаково применяется к Load/default и Copy/Save.
- SunFly через один prepare удаляет `hero_spirit_config_v5`: fresh/reset baseline этой системы принадлежит `HeroSpiritConfig`.

## Изоляция и транзакция

- Prefix `mainKey-` сам по себе не является границей: owner выбирается по самому длинному известному namespace.
- Зарегистрированный lab namespace не может быть очищен коротким production prefix. Character namespaces, не являющиеся targets, остаются частью проекта.
- Перед записью JSON полностью загружается, unwrap-ится, валидируется и проходит prepare.
- Load снимает полный snapshot активного owner, заменяет только его переносимые keys, возвращает текущие UI/release service records и делает reload страницы.
- Cookie `versionName` при Load не очищается: иначе `BaseOptions.init()` повторно засеет default поверх выбранного варианта.
- Ошибка записи до reload пытается восстановить прежние records. Ошибка транзакции различает `restored` и `failed`: при неудаче самого rollback интерфейс не обещает, что данные остались неизменными. Load не трогает CacheStorage, Service Worker, asset revision, другие projects/labs или dev-server.
- Выбранный save id хранится в `sessionStorage` текущей вкладки и не попадает в Project JSON. Любая reset-ветка отмечает default каталога текущим, а site-wide cleanup удаляет все ключи выбора.

## Режим загрузки и live-переход

- `ProjectSettingsManager` остаётся владельцем транзакционного reload-пути. UI не добавляет скрытый live apply в storage manager.
- Если runtime передал `ProjectPresetTransition`, общий owner сначала проверяет capability coverage и только затем выбирает live-переход, reload fallback или отказ по настройке `Base`.
- Полный JSON не интерполируется как единый объект: live/rebuild/discrete поля проходят отдельные owner-контракты из `transitions/PRESET_TRANSITION_RULES.ru.md`.

## Проверка

1. Target показывает только JSON своей папки и один default.
2. Пустая папка показывает `00 · Code defaults`.
3. Copy не содержит framework service keys и target-specific исключений.
4. Load заменяет active target, сохраняет Pane layout/release marker и после reload открывает выбранный вариант.
5. Искусственная ошибка записи выполняет rollback.
6. Production namespace не затрагивает child/legacy lab namespace.
7. Общий `↺` загружает default каталога, а не последний выбранный вариант.
8. SunFly показывает слева `01 = last`, `02 = variant`, `⧉`; справа остаются framework-actions. Active меняется только после применения, а пустой каталог не показывает save-shortcut.
9. Copy SunFly показывает новый путь `src/projects/sun_fly/saves/variant.v03.json`, не предлагая перезаписать `last.json` или `variant.json`.
