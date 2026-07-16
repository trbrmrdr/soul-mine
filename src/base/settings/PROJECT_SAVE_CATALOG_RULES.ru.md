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

## Текущий режим и будущее расширение

- Рабочий режим Load сейчас — полная перезагрузка страницы.
- Live apply, callbacks владельцев и плавные переходы конфигураций являются отдельной системой. Их нельзя добавлять скрыто в storage manager.
- Полный JSON нельзя интерполировать как единый объект: live/rebuild/discrete поля должны получить отдельный контракт прежде, чем появится режим без reload.

## Проверка

1. Target показывает только JSON своей папки и один default.
2. Пустая папка показывает `00 · Code defaults`.
3. Copy не содержит framework service keys и target-specific исключений.
4. Load заменяет active target, сохраняет Pane layout/release marker и после reload открывает выбранный вариант.
5. Искусственная ошибка записи выполняет rollback.
6. Production namespace не затрагивает child/legacy lab namespace.
7. Общий `↺` загружает default каталога, а не последний выбранный вариант.
