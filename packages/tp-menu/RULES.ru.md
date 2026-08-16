# Правила общего TP-меню

## 1. Назначение и терминология

`@soulmine/tp-menu` — общий модуль TP-меню Soulmine. Он владеет общей
реализацией инструментов панели, состоянием UI, clipboard/context menu/toast,
Project Settings, Project Save Catalog и Project JSON workflow.

- **TP-меню** означает этот модуль и построенный им интерфейс.
- **Tweakpane** означает только внешнюю библиотеку и её API (`Pane`, `FolderApi`,
  bindings и plugins).
- `TwinBake`, `TwinPeek`, `TwinPaint` являются legacy aliases. Они допустимы в
  исторических текстах и compatibility API, но не вводятся в новый код.

## 2. Единственный владелец реализации

- Общая реализация живёт только в `packages/tp-menu`.
- Versioned-код Soulmine импортирует публичные leaf entrypoints пакета напрямую:
  `@soulmine/tp-menu/tweakpane/*`, `@soulmine/tp-menu/settings/*` и
  `@soulmine/tp-menu/transitions/*`. Файловая сетка старых путей в
  `src/base/tweakpane` и `src/base/settings` не сохраняется.
- Внешние consumers используют те же публичные package leaf entrypoints.
  Compatibility re-export через host-дерево запрещён; host adapter допустим
  только когда он содержит самостоятельную host-логику, а не проксирует package.
- Проект и лаборатория не копируют context menu, clipboard fallback, toast,
  field-help, header actions, resize, numeric popup, state manager, runtime tools
  или Project Settings transaction.
- Расширение общего поведения делается через package API/capability, а не через
  обращение к внутреннему DOM Tweakpane из project-кода.

## 3. Что входит в common runtime

В библиотеку входят:

- полный `TweakpaneTools` и его dependency closure;
- `TweakpaneStateManager` и browser-local UI state;
- clipboard, Folder context menu, toast и общие styles;
- field help, section tools, header actions, resize, segmented inputs, numeric
  editor, debug master и editable-gizmo metadata contract;
- `ProjectRuntimeTools`, performance overlay и timeline UI;
- `ProjectSettingsManager`, `ProjectSaveCatalog` и storage interfaces;
- Copy, Save, Import и Export Project JSON;
- optional `ProjectPresetTransition` и связанные transition types;
- нейтральный slot для source/reload capability.

В common runtime не входят:

- конкретные storage keys/aliases/cookies проекта;
- Hero, Map, Chunks и другие scene owners;
- Three.js camera, `TransformControls` и renderer ownership;
- launcher manifest, bundle polling, relaunch и другая business logic;
- физические project folders и `require.context` конкретного target-а.

Это предоставляют host/project adapters через структурные interfaces. Neutral/no-op
capability обязана быть корректным режимом работы библиотеки.

## 4. Жизненный цикл Pane

- Корневой `Pane` создаёт host через единый framework path и один раз подключает
  `TweakpaneStateManager`.
- Package-owned resizable root по умолчанию закреплён справа сверху. Он имеет
  рабочие mouse/touch/pointer events, а вне его геометрии события получает canvas
  или другой host content. Полноэкранный прозрачный event-layer вокруг Pane запрещён.
- Для правого dock resize-handle находится слева, использует Pointer Events и
  pointer capture. Consumer может задавать ширину через package variables, но не
  переопределяет position, hit-testing или глобальный `.tp-dfwv`.
- Dock обязан учитывать `env(safe-area-inset-*)`: header/collapse не попадает
  под iPhone status area, нижний край — под home indicator. Consumer может
  дополнительно вычесть собственную нижнюю панель через `max-height`, но не
  возвращает hardcoded `top/right: 8px` поверх package safe-area variables.
- У dock ровно один вертикальный scroll-owner: wrapper задаёт safe-area frame и
  скрывает overflow, а непосредственный `.tp-rotv` скроллится внутри него.
  Вложенные `overflow-y:auto` на wrapper и root одновременно запрещены: iPad
  передаёт touch между ними и делает верх/низ Pane недоступными.
- Закрытие выполняется общим dispose-path, который снимает manager, resize,
  listeners, observers, menu, popup и capability UI.
- Проект не вызывает частичный `gui.dispose()` в обход framework lifecycle.
- Ширина Pane, fold-state Folder, выбранные tabs и пользовательские параметры
  numeric editor являются browser-local UI state. Они не зависят от выбранного
  персонажа и не входят в Project JSON.
- Схема, stable `stateKey`, миграции и публичный numeric UI state API описаны в
  [UI_STATE_RULES.ru.md](./docs/UI_STATE_RULES.ru.md). Это один store
  `TweakpaneStateManager`, а не отдельное состояние внешних проекций.
- Resize применяется только к package-owned class, не глобальным `.tp-dfwv`.
  Во время drag меняется visual width; storage commit выполняется по завершении.
- DOM обход допускается только в изолированных package adapters к Tweakpane 3 и
  никогда не выполняется per-frame.

## 5. Общие действия и source/reload capability

- Корневой action bar создаёт один `TweakpanePaneHeaderActions` с независимыми
  левой и правой группами.
- Слева располагаются физические Project Save shortcuts и Copy Project JSON;
  справа — переданные host actions, performance toggle и общий reset.
- `FPS` управляет единственным `ProjectPerformanceOverlay` и тем же state, что
  соответствующий control внутри Tools.
- `AUTO/LOCKED` и `SITE LIVE` — общие представления source-state, подключаемые
  через host capability. Package не знает watcher, endpoint, launcher или bundle.
- Capability передаёт snapshot/state, действия и subscription/dispose. UI
  обновляется по событию, не polling-ом.
- Standalone host может предоставить `AUTO/LOCKED` и pending build; multisite host
  может предоставить `SITE LIVE` и дополнительные launcher actions. Семантика
  сборки остаётся в host rules.
- Release не передаёт source capability. Package в этом случае не создаёт Folder,
  action, listener, placeholder или скрытый DOM для dev-reload UI.
- Project/lab не создаёт параллельный reload state, performance overlay,
  clipboard action или reset action.

## 6. Folder clipboard и context menu

- Правый клик по тексту header любой Folder блокирует browser context menu и
  открывает одно общее компактное menu у курсора. Команда не выполняется сразу.
- `Копировать для AI` доступно любой Folder. Payload сохраняет стабильный формат
  `soulmine.tweakpane-folder.v1`, technical keys, project namespace, полный путь
  Folder, nested Folder/tab pages и только редактируемые settings.
- Buttons, monitors, runtime-only output и оформление в payload не входят.
- `Копировать для Project Save` показывается у всех Folder, но включается только
  для exact canonical owner, зарегистрированного через
  `registerTweakpaneProjectSaveOwner(...)`.
- Child Folder не наследует owner marker или разрешение. Owner marker пассивен,
  отделён от disclosure chevron и показывает storage keys в tooltip.
- Project Save fragment берётся из текущего snapshot
  `ProjectSettingsManager`, а не реконструируется по GUI bindings.
- Clipboard helper при отказе Async Clipboard использует синхронный fallback.
  Успех и ошибка показываются одним неблокирующим package toast.
- Menu, toast и global listeners существуют по одному на Pane/document scope и
  полностью освобождаются.

## 7. Folder, Info и Field Help

- Каждая самостоятельная смысловая Folder получает локальный `ⓘ`, если назначение
  не очевидно. Большой Folder делится подписанными Section Blade.
- Group Info объясняет цель, входы, выходы и взаимодействие группы, но не повторяет
  словарь всех полей.
- Неочевидное поле получает Field Help: назначение, влияние, зависимости и способ
  чтения результата.
- English/technical name или config-key остаётся primary. Если primary написан
  по-английски либо является латинским technical key, рядом в скобках обязателен
  короткий русский label. Вторая англоязычная подпись в скобках является
  дефектом; primary, уже написанный по-русски, повторно не дублируется.
- Правило русского label действует и для стандартных `enabled`, `type`, `seed`,
  `count`, `speed`, `color`, `min`, `max`. Technical acronyms и имена API могут
  оставаться внутри русского напоминания, но оно должно содержать понятный
  русский смысл. Project-specific перевод объявляет GuiMeta владельца; общий
  словарь является только fallback, а не разрешением оставить перевод пустым.
- Popup Field Help открывается кликом по label, работает локально и не создаёт
  timers/observers. Открывающий field сразу получает явное выделение в popup и
  прокручивается в видимую область. Пока popup открыт, hover/focus другого field
  той же смысловой области переносит выделение и автоскролл на соответствующую
  строку без закрытия/повторного открытия popup. Один popup не закрывает
  unrelated Folder и не меняет fold-state.
- Monitor/graph создаётся только когда он реально объясняет runtime; скрытый Info
  не держит monitor timer.
- Если один semantic color имеет варианты Dark/Light, общий package-control
  показывает оба picker в одной строке (`D` слева, `L` справа). Consumer
  передаёт только get/input/change/disabled; DOM, lifecycle и clipboard
  serialization принадлежат package. `input` даёт preview, `change` — один
  canonical commit. Назначение пары описывается Field Help, а не короткой
  подписью или дополнительной Folder над переключателем.

Подробная граница Config/GuiMeta определена в
[GUI_META_RULES.ru.md](./docs/GUI_META_RULES.ru.md).

## 8. Header contracts

- `⏻` означает production enable реальной runtime-системы. У одного Folder не
  бывает более одного enable action; checkbox-дубль внутри содержимого запрещён.
- Организационный Folder не получает fictitious enable. Агрегат допустим только
  для двух и более ближайших effective masters и восстанавливает прежнее активное
  подмножество.
- `D` управляет только world/debug visibility и стоимостью debug. Он не включает
  редактирование и следует обычной storage-политике debug-config владельца.
- Прямое редактирование canonical point/offset/rotation/radius/extents включается
  отдельным явно зарегистрированным `⌖` у конкретного binding. `⌖` выбирает один
  owner-adapter общего editable host-а, не создаёт второй config и сохраняет
  изменённое значение обычным owner apply/save path. Одновременно активен один
  геометрический adapter данного host-а; независимые read-only `D` могут быть
  включены параллельно. Недоступный editable host оставляет `⌖` disabled с
  причиной.
- Выключение debug master не стирает channel masks. Parent debug state
  агрегируется package manager-ом без второго config field.
- Легенда использует те же color tokens и channel state, что renderer. Элемент
  легенды кликабелен только при реальных `isEnabled/setEnabled`.
- `↺` сбрасывает только owner-boundary по code defaults и меняет существующий
  config in-place. Current storage не является defaults.
- Опциональный `×` добавляется только самостоятельному canonical owner-у, который
  явно объявил возможность удаления. Доступность задаётся `canDelete`,
  protected/read-only причина остаётся в tooltip, destructive action требует
  явно переданного confirm. Callback выполняется после текущего header event,
  поэтому удаление owner-а и dispose его Folder не меняют disclosure и не роняют
  Tweakpane lifecycle. Без owner capability кнопка не создаётся.
- Опциональные `↑`/`↓` добавляются только owner-коллекции, где порядок имеет
  реальную семантику (например, composition Z-order). Это не навигация и не
  косметическая сортировка: boundary читается через `canMoveUp/canMoveDown`, а
  canonical callback выполняется после текущего header event. Без reorder
  capability кнопки не создаются.
- `ⓘ`, `D`, `↺`, `⏻`, navigation и owner marker независимы от disclosure chevron.
  Action не должен случайно менять fold-state.
- World editable helper регистрируется через структурный metadata/host contract.
  Владение Three.js camera/control и scene object остаётся у host-а.

## 9. Section Blade и controls

- Блок из 1–3 тесно связанных параметров обычно оформляется Section Blade; блок
  из 4 и более — Folder. Folder всё равно обязателен при собственном fold-state,
  действиях, режимной изоляции или вложенной структуре.
- Section Blade не заменяет цепочку Folder ради косметической компактности.
  Анонимный separator используется только как малая визуальная пауза.
- Actions/presets остаются в Folder, если пользователь явно не запросил
  `explicitActions` в именованном blade.
- Read-only evidence является monitor/status, не disabled selector.
- Короткий статический choice из 2–4 primitive options автоматически получает
  segmented control; длинный/динамический список остаётся dropdown. Явные
  `segmented: false/true` сохраняют приоритет.
- Scalar number, canonical interval и Point2D/Point3D получают один общий numeric
  popup. Он редактирует точное значение, допустимые hard bounds, slider range и
  step только в поддержанном scope.
- Numeric UI overrides хранятся в UI state по стабильному field path и не
  расширяют project config.
- `input` даёт дешёвый live preview, коалесцированный до одного apply на animation
  frame; `change` выполняет точный normalize/commit/save. Storage и тяжёлая
  пересборка на каждом `input` запрещены.
- Связанные controls используют событийные package helpers и явный persisted
  link-state; monitor, timer и per-frame synchronization запрещены.

## 10. Debug и стоимость

- Debug показывает данные реального owner-а, а не отдельную удобную модель.
- World preview создаётся/показывается только по явному debug condition.
- При выключенном debug нет дополнительных render targets, heavy passes, больших
  textures или per-frame вычислений.
- Debug object можно создать один раз и переключать `visible`; обновлять его нужно
  только пока канал активен.
- Root debug snapshot хранится в session storage host namespace, не входит в
  Project JSON и восстанавливает выбранное подмножество без изменения channel mask.
- Конкретная геометрия, renderer и cost policy остаются в профильных rules owner-а.

## 11. Project Settings и Project JSON

- Storage доступен только через `StorageLike`/platform contract, чтобы package не
  владел concrete browser globals или project namespaces.
- Host перечисляет canonical namespaces, aliases и service-key policy. Самый
  длинный известный namespace определяет owner; короткий prefix не очищает child.
- Copy, Save, Import и Export используют одну portable serialization и один
  prepare/validate path.
- Import полностью парсится, unwrap-ится, валидируется и нормализуется до первой
  мутации. Ошибка не оставляет частичный storage/config state.
- Catalog Load и Project JSON применяют один полный snapshot заменой. Они не
  merge-ятся с default slot, текущим slot или bundled baseline; локальная working
  copy также является полным snapshot. Только явная host schema migration может
  добавить отсутствующее поле формата, но не owner/content из другого preset.
- Project JSON не содержит package UI state, release markers, source/reload mode,
  performance state, active-slot service state или project-specific exclusions,
  объявленных host policy.
- Site-wide cleanup и global reset доступны только через явный host capability и
  подтверждение. Package не угадывает cookies, CacheStorage или Service Worker.

Полный контракт находится в
[PROJECT_SAVE_RULES.ru.md](./docs/PROJECT_SAVE_RULES.ru.md).

## 12. Optional preset transition

- `ProjectPresetTransition` экспортируется как optional capability: проект без
  live owners может использовать catalog/JSON workflow без transition runtime.
- Transition работает только через зарегистрированные runtime adapters, не знает
  конкретные scene systems и не вызывает page reload.
- Coverage всех изменений проверяется до первой мутации. Commit storage выполняется
  один раз после успешных owner commits; ошибка откатывает owners in-place.

Подробности: [PRESET_TRANSITION_RULES.ru.md](./docs/PRESET_TRANSITION_RULES.ru.md).

## 13. Проверка изменений библиотеки

Минимальная проверка на уже запущенном подходящем target-е:

1. Открывается один Pane, ширина/fold/tab/numeric UI state переживают refresh и не
   попадают в Copy Project JSON.
2. Folder context menu, AI payload, owner-only Project Save fragment, clipboard
   fallback и единый toast работают без изменения fold-state.
3. `ⓘ`, `D`, `↺`, `⏻`, segmented и numeric popup сохраняют прежнее поведение.
4. Copy/Save/Import/Export используют один snapshot path; invalid Import не меняет
   runtime или storage.
5. Standalone dev host показывает `AUTO/LOCKED`, multisite host — `SITE LIVE` по
   своей capability; release не содержит source/reload UI.
6. Все consumers используют leaf imports `@soulmine/tp-menu` без compatibility
   re-export через host-дерево и без duplicated listeners/styles/state.
7. Dispose/recreate не оставляет menu, popup, observers, capability subscriptions
   или второй performance overlay.
8. Pane расположен справа сверху; input получает focus/input/change, popup и
   кнопки кликабельны, resize работает мышью и touch, а canvas кликабелен вне Pane.

Запуск dev-server/webpack не является частью package-проверки агента: агент
подключается только к target-у, уже запущенному пользователем, по корневому
`AGENTS.md`.
