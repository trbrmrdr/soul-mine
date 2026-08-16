# Project Save и Project JSON

## 1. Владение и границы

- `ProjectSaveCatalog` описывает каталог вариантов, portable snapshots и
  детерминированное именование.
- `ProjectSettingsManager` владеет storage transaction, snapshot/import/export,
  active/local slot state и подтверждаемым global reset.
- `ProjectRuntimeTools` строит один UI для Copy, Save, Import, Export и выбора
  варианта. Project/lab-копии запрещены.
- Optional `ProjectPresetTransition` применяет физический save к уже работающим
  runtime owners. Он не является частью storage manager.
- Project Save содержит настройки проекта/редактора. Gameplay session, прогресс,
  ephemeral debug/UI state и business data в него не включаются.

Термины: TP-меню — модуль; Tweakpane — внешняя библиотека; TwinBake/TwinPeek/
TwinPaint — только legacy aliases.

## 2. Host contract каталога

- Common package не импортирует project folder и не содержит project-specific
  `require.context`.
- Каждый target adapter перечисляет JSON только из своей локальной папки `saves`
  и передаёт записи в `ProjectSaveCatalog`.
- Активны только top-level JSON; archive/nested folders не перечисляются.
- Entries сортируются natural-order и имеют один default: `00-default.json`,
  `default.json` либо явно объявленный legacy default.
- Пустой каталог получает virtual `00 · Code defaults`. Virtual entry не создаёт
  фиктивный header shortcut.
- Браузер не перечисляет и не записывает source directory. Save/Export скачивает
  файл или использует явно доступный File System Access API; появление файла в
  build-time catalog требует следующей пользовательской сборки.
- Для нового файла catalog предлагает append-safe имя и не обещает overwrite
  существующего source-файла.

## 3. Storage contracts

- Package работает через `StorageLike` для localStorage/sessionStorage и optional
  platform callbacks (`confirm`, `alert`, `reload`, cleanup capability).
- Host регистрирует canonical namespaces, project aliases и service keys. Конкретные
  project keys, cookies и migration policy не живут в package.
- Namespace определяется по самому длинному зарегистрированному совпадению.
  Короткий production prefix не очищает child/lab namespace.
- Character/owner namespaces могут быть частью Project Save, даже если сами не
  являются runnable targets.
- Package не очищает CacheStorage, Service Worker, cookies или unrelated origin
  data без явно переданной host capability.

## 4. Portable snapshot

- Формат snapshot: plain object `relative localStorage key → raw string value`.
- Keys сортируются детерминированно.
- Serialization читает raw strings: она не меняет внутреннюю JSON-форму owner-а и
  не реконструирует config из GUI bindings.
- UI state TP-меню, pane width/fold/tabs/numeric overrides, release marker,
  source/reload state, performance state, selected slot и local working-copy map
  не экспортируются и не импортируются.
- Дополнительные host exclusions перечисляются policy, а не hardcode-ятся в
  common package.
- Target `prepare` работает на клоне snapshot и одинаково применяется к catalog
  Load, Copy, Save, Import и Export.
- Prepare может мигрировать aliases, удалить deprecated keys и добавить current
  defaults отсутствующего first-class owner-а. Результат содержит не более одного
  canonical key на owner.

## 5. Copy, Save, Import и Export

Все четыре действия используют одну `serialize → prepare → validate → stable
stringify` цепочку.

- **Copy Project JSON** пишет полный portable JSON в clipboard и показывает
  неблокирующий status/toast. Clipboard fallback обязателен.
- **Save Project JSON** использует доступный browser save picker; при его
  отсутствии безопасно скачивает файл. Предлагаемое имя приходит из catalog/host.
- **Export Project JSON** всегда создаёт переносимый файл из текущего snapshot и
  не меняет выбранный slot или runtime.
- **Import Project JSON** выбирает/принимает файл или текст, полностью парсит,
  unwrap-ит, prepare-ит и валидирует до первой мутации.
- Invalid JSON, неподдерживаемая envelope/schema или отказ prepare не меняют
  localStorage, sessionStorage, active slot, config или GUI.
- Импорт не угадывает project namespace по имени файла. Target adapter явно
  подтверждает совместимость snapshot.
- Программный Import/Load не считается ручной правкой bindings; GUI refresh
  выполняется централизованно после успешного apply/commit.

## 6. Replace transaction и global reset

- До записи весь target snapshot загружен, unwrap-нут, подготовлен и валиден.
- Replace transaction сохраняет прежние raw values, применяет новый namespace и
  при ошибке восстанавливает прежнее состояние.
- Global `↺` является отдельным подтверждаемым действием. Он может заменить
  project namespace code defaults и попросить host перезапустить приложение.
- Выбор catalog slot не вызывает replace+reload: physical save применяется только
  через live controller, если host его предоставил.
- Операция не затрагивает unrelated projects/labs или dev-server.
- Результат различает success, восстановленный rollback и неопределённое состояние
  после двойной ошибки storage; последний случай нельзя маскировать success toast.

## 7. Physical slots и working copies

- Каждый physical entry получает header shortcut по итоговому default-first
  порядку с нулевого индекса: `00`, `01`, ... `99`; за пределами двузначного
  диапазона используется краткая fallback label.
- Tooltip всегда показывает полное имя entry/file.
- Active slot означает реально успешно применённый save, не выбор в dropdown.
- Local working copy является независимым признаком и показывается отдельным
  marker. Она не меняет основную active highlight.
- Перед уходом текущий runtime snapshot атомарно сохраняется в working copy slot.
  При возврате используется весь этот snapshot как единое целое: он не merge-ится
  с file baseline, другим slot или code default. Удалённые owner/key не должны
  воскресать. Обновление старой схемы выполняется только явной host migration до
  валидации; миграция не добавляет содержимое другого Project Save.
- Dirty state публикуется owner-событием после обычного commit, без polling.
- Во время programmatic apply/rollback/transition capture ставится на паузу и
  обязательно балансируется при success, refusal, retarget, cancel и dispose.
- Selected/active state кэшируется в session storage и при необходимости в
  служебном local storage host namespace. Эти keys не входят в Project JSON.
- Active slot записывается только после успешного runtime и storage commit.
- Host `loadProjectSave` может завершаться асинхронно (например, после ACK
  удалённого authority). `ProjectRuntimeTools` держит slot в `pending`, блокирует
  повторный Load и меняет active highlight только после fulfilled `true`;
  reject/`false` оставляет прежний active slot и показывает отказ.
- После принятой внешней замены working slots/active save host вызывает
  `ProjectSettingsManager.refreshProjectSaveSlotStates(...)`, затем
  `ProjectRuntimeTools.resyncProjectSaveProjection()`. Этот read-only путь
  перечитывает option getters, обновляет active/pending/local markers, status и
  tooltip без dirty-сигнала, повторной записи project config/working slots,
  rebuild Pane или `change`.

## 8. Live apply

- `auto` и `live` сначала требуют полного capability coverage. Hard `unsupported`
  отказывает до мутации и не включает reload fallback.
- Полный Project Save/Project JSON заменяет canonical snapshot целиком. Code
  defaults используются только при создании проекта и явном global reset;
  defaults конкретного owner-а живут у owner-а, а не подмешиваются из `00`.
- Sparse legacy snapshot накладывает только присутствующие поддержанные поля на
  актуальную owner schema. Новые отсутствующие поля сохраняют current/code
  defaults; удалённые legacy fields/keys отбрасываются с warning.
- Live apply меняет owner config in-place, вызывает обычные runtime callbacks и
  выполняет один общий snapshot commit после успешных owners.
- Ошибка откатывает configs/callbacks в обратном порядке. Active slot и working
  copy source не меняются при отказе.
- Отказ остаётся видимым в Saves status и header shortcut; modal, silent partial
  success и page reload запрещены.

Подробная последовательность находится в
[PRESET_TRANSITION_RULES.ru.md](./PRESET_TRANSITION_RULES.ru.md).

## 9. Folder fragment

- Exact canonical owner Folder регистрирует один или несколько storage keys.
- Context menu копирует `{ storageKey: rawJsonString }` из текущего snapshot.
- Non-owner Folder показывает disabled action с объяснением; child не наследует
  право родителя.
- Owner marker и fragment используют тот же canonical registry, что catalog и
  manager. Угадывание owner-а по title запрещено.

## 10. Проверки

1. Каждый target показывает только entries своего adapter-а и ровно один default;
   пустой catalog — virtual code defaults без shortcut.
2. Copy/Save/Export детерминированы и не содержат package/host service keys.
3. Invalid Import не меняет ни одного storage key/config/slot.
4. Valid Import/Load вызывает prepare один раз, применяет owners без reload и
   отмечает slot только после commit.
5. Искусственная ошибка storage выполняет rollback и даёт честный status.
6. Production namespace не очищает зарегистрированный child/lab namespace.
7. Working copy сохраняется между slot switches, не попадает в JSON и не
   загрязняется промежуточными transition frames.
8. Global reset требует подтверждения и использует host cleanup/reload capability;
   обычный slot shortcut этот путь не вызывает.
