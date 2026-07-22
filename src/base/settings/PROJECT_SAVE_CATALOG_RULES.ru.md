# Project Save Catalog

## Назначение и владелец

- `ProjectSaveCatalog.ts` описывает build-time каталог JSON, portable snapshot и чистую storage-транзакцию.
- `ProjectSettingsManager.ts` владеет storage-транзакцией, live commit и отдельным глобальным `↺`; `ProjectPresetTransition` владеет применением выбранного физического save внутри работающей сцены.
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
- Активный вариант и локальная рабочая копия — независимые признаки. Активный вариант сохраняет основную подсветку, а физический slot с локальными изменениями получает маленький голубой ромб; tooltip явно сообщает, что при следующем выборе будет использована локальная копия из browser storage.
- Ошибка или отказ live-применения остаётся на красной кнопке slot и одновременно показывается отдельной заметной строкой `SAVE STATUS` внутри `Saves`. Отказ не открывает модальное окно, не запускает reload и не маскируется успешной подсветкой предыдущего варианта.
- Shortcut и `Load selected` вызывают один owner action `ProjectRuntimeTools` и никогда не перезагружают страницу. `auto` и `live` отказывают до первой мутации только при hard `unsupported`; удалённые legacy-поля пропускаются с warning и актуальным default.
- Framework не экспортирует отдельный `loadProjectSave` с replace+reload: физический вариант можно применить только через runtime controller и `commitLiveProjectSave`. Перезагрузка остаётся допустима только у подтверждённого глобального `↺` и общей очистки сайта.
- Виртуальный code default и ошибка каталога не создают фиктивную кнопку. Слева остаётся только общий Copy: он всегда показывает полный путь нового JSON; для первого файла предлагает `00-default.json`, затем append-safe имя `.vNN`, не меняющее порядок существующих shortcut.
- Правая группа остаётся служебной: `AUTO/LOCKED`, `FPS` и общий `↺`. Save-shortcuts и Copy там не дублируются.

## Portable snapshot

- Формат: plain object `relative localStorage key → raw string value`.
- Ключи сортируются детерминированно.
- Не экспортируются и не импортируются `__release_settings_revision__`, `__tweakpane_ui_state__`, `__tweakpane_pane_width__` и character-scoped варианты Tweakpane state.
- Target-specific prepare работает на клоне и одинаково применяется к Load/default и Copy/Save.
- SunFly через один prepare переводит прежние version-suffixed aliases на стабильные ключи, удаляет устаревшие gameplay-ключи и служебные метаданные Pane/release. Активный Project Save содержит не более одного ключа на owner. Если в старом варианте отсутствуют first-class owners `hero_spirit_config`, `island_field_config` или `world_map_config`, prepare добавляет их актуальные code defaults.

## Изоляция и транзакция

- Prefix `mainKey-` сам по себе не является границей: owner выбирается по самому длинному известному namespace.
- Зарегистрированный lab namespace не может быть очищен коротким production prefix. Character namespaces, не являющиеся targets, остаются частью проекта.
- Перед записью JSON полностью загружается, unwrap-ится, валидируется и проходит prepare.
- Live apply изменяет config владельцев in-place, вызывает их обычные runtime callbacks и выполняет один patch commit только после успешного завершения всех owners.
- Отдельный глобальный `↺` остаётся подтверждаемой replace-транзакцией и может перезапустить активное приложение для восстановления code defaults; shortcut сохранений этот путь не вызывает.
- Ошибка live apply откатывает owner-config и callbacks в обратном порядке; ошибка storage commit различает восстановленное и неопределённое состояние. Операция не трогает CacheStorage, Service Worker, asset revision, другие projects/labs или dev-server.
- Выбранный save id записывается только после успешного live commit: `sessionStorage` остаётся быстрым кэшем вкладки, а служебный localStorage-state восстанавливает active slot после refresh, новой вкладки и повторного запуска. Оба ключа исключены из Project JSON; reset-ветка отмечает default каталога текущим, а site-wide cleanup удаляет persistent state вместе с namespace.
- Каждый физический save имеет независимую локальную рабочую копию в служебном ключе namespace. Перед уходом активный runtime snapshot атомарно фиксируется в его slot; при возврате рабочая копия накладывается поверх актуального file baseline, поэтому новые отсутствующие поля продолжают приходить из файла/default runtime.
- После live commit и обычного `BaseOptions.Set` владелец публикует событийное dirty-состояние slot без polling. На всё programmatic apply/commit/rollback live-перехода автозахват ставится на паузу, чтобы промежуточные кадры не загрязняли исходный slot; guard обязан балансироваться при success, refusal, retarget, cancel и dispose. Служебная карта рабочих копий исключается из Copy/Save Project JSON, сохраняется при переключении и удаляется общей очисткой namespace.

## Режим загрузки и live-переход

- `ProjectPresetTransition` сначала строит полный capability coverage и только затем начинает live-переход. Отсутствующий runtime controller или неполный coverage дают видимый отказ без fallback на reload.
- Неполный legacy snapshot накладывает только поддерживаемые присутствующие значения поверх актуальной runtime-схемы owner. Пропущенные новые поля сохраняют current/code default, удалённые старые поля не копируются обратно в runtime, а неизвестный старый storage key удаляется из normalized working snapshot и показывается как warning. Эти случаи не блокируют весь slot; актуальная система с новым storage key обязана зарегистрировать owner.
- Legacy `loadMode = reload` при чтении нормализуется в `auto`; UI предлагает только `auto` и `live`.
- Полный JSON не интерполируется как единый объект: live/rebuild/discrete поля проходят отдельные owner-контракты из `transitions/PRESET_TRANSITION_RULES.ru.md`.

## Проверка

1. Target показывает только JSON своей папки и один default.
2. Пустая папка показывает `00 · Code defaults`.
3. Copy не содержит framework service keys и target-specific исключений.
4. Load применяет изменённые owner-config без reload, сохраняет Pane layout/release marker и отмечает выбранный вариант только после commit.
5. Искусственная ошибка записи выполняет rollback.
6. Production namespace не затрагивает child/legacy lab namespace.
7. Общий `↺` загружает default каталога, а не последний выбранный вариант.
8. SunFly показывает слева по одному shortcut на каждый физический save в вычисленном default-first порядке, затем `⧉`; справа остаются framework-actions. Active меняется только после успешного live-применения, а пустой каталог не показывает save-shortcut.
9. Copy SunFly предлагает вычисленное из текущего каталога append-safe имя в `src/projects/sun_fly/saves/` и не перезаписывает существующие файлы.
