# Config + GuiMeta и устройство TP-меню

## 1. Ответственность документа

Этот файл фиксирует общий контракт Config/GuiMeta и построения TP-меню. Он не
задаёт структуру Hero/Map/Chunks, camera ownership или другие project-specific
Folder. Такие дополнения остаются в правилах project owner-а.

Термины: TP-меню — модуль `@soulmine/tp-menu`; Tweakpane — внешняя библиотека.
`TwinBake`, `TwinPeek`, `TwinPaint` — только legacy aliases.

## 2. Один owner и один config path

- У сложной настройки есть один runtime-owner, один config, один normalize path,
  один apply/commit path и один storage key.
- Дополнительная UI-проекция не получает mirror-config, metadata-копию, callback
  или storage. Все проекции вызывают builder/actions владельца.
- Quick/HUD/editor projection может сокращать label, но сохраняет смысл, range,
  options, formatter, availability и owner action.
- Runtime-only control допустим только с явным `runtimeOnlyReason`; его нельзя
  выдавать за сохраняемую canonical настройку.

## 3. Когда нужны Config и GuiMeta

Если у объекта растёт число параметров, появляются legacy normalization,
info/debug-блоки, monitors или world preview, рядом с owner создаются:

1. `ObjectConfig.ts`;
2. `ObjectGuiMeta.ts`.

При необходимости builder выносится в `ObjectGui.ts`, но только если это реально
уменьшает шум runtime-класса.

`ObjectConfig.ts` хранит:

- типы и schema version;
- code defaults;
- normalize/clamp/safe ranges;
- legacy aliases/migrations;
- вложенные структуры, которые реально сохраняются.

Config не хранит GUI labels, descriptions, DOM и debug geometry.

`ObjectGuiMeta.ts` хранит:

- technical/English names и обязательные русские labels для видимых
  англоязычных/латинских names;
- descriptions и bullets;
- Folder/Section composition;
- monitor definitions;
- debug legend metadata и общие color tokens;
- accent owner-а, stable target IDs и control ranges/options/formatter.

GuiMeta не выполняет физику, update/render, storage I/O или shader math.

Runtime-класс хранит state, update/render, связывает bindings с config и подключает
host-owned preview/debug implementation. Defaults, normalize и тексты в нём не
дублируются.

## 4. Чтение, мутация и сохранение

Обычный порядок:

1. создать code defaults;
2. прочитать сохранённое значение через project storage adapter;
3. нормализовать in-place либо сохранить identity вложенных config objects;
4. применить owner callback;
5. перед финальным save снова нормализовать.

- Сырое ненормализованное состояние не записывается.
- GUI не заменяет вложенный config object целиком, если на него держат ссылки
  runtime, другие bindings или transition adapter.
- Live preview использует `applyPatch(patch, false)` или эквивалентный owner path;
  финальный commit — тот же path с `true`.
- Reset восстанавливает code defaults in-place и проходит обычный apply/save path.

## 5. Названия и локализация

- Folder, Section и input показывают English/technical name первым. Если primary
  написан по-английски либо является латинским technical key, сразу после него в
  скобках показывается короткий русский label.
- Англоязычный label в скобках запрещён: это не перевод. Стандартные `enabled`,
  `type`, `mode`, `seed`, `count`, `speed`, `color`, `min`, `max` подчиняются тому
  же правилу. Если primary уже написан по-русски, дублировать его в скобках не
  нужно.
- Русский label может сохранять technical acronym или имя API, но обязан
  содержать русский смысл. Project-specific vocabulary задаёт GuiMeta владельца;
  автоматический словарь используется только как fallback.
- Stable technical title/path используется для UI state, navigation и links. Не
  строить identity из локализованного отображаемого текста.
- `TweakpaneCategoryLocaleRu` централизованно применяет зарегистрированные
  категории. Project-specific vocabulary регистрирует host adapter, а не common
  dictionary.

## 6. Field Help

Для каждого неочевидного editable field metadata отвечает:

- что это за величина;
- какой owner path её применяет;
- чем она управляет;
- от чего зависит;
- какой видимый симптом меняется;
- как проверить результат в debug/runtime.

Рекомендуемая форма:

- `name` — technical config key;
- `label` — краткое русское напоминание, обязательное для English/technical
  `name`;
- `desc` — одно ясное предложение о функции и эффекте;
- `bullets` — настоящий список режимов/следствий;
- `fieldHelp: false` — только group-level информация;
- `showInInfo: false` — только field popup без повторения в Group Info.

Field Help открывается кликом по label и не должен менять значение, fold-state или
создавать per-frame работу. Открывающий field сразу выделяется внутри popup и
автоматически прокручивается в видимую область. Пока popup открыт, hover/focus
другого field той же смысловой области переносит выделение и автоскролл на его
строку; переключение не закрывает и не пересоздаёт popup. В TP-списке active-state
получает только текущий field, а не все поля области. Автоматический проход после
сборки Pane является одноразовым; постоянный MutationObserver/DOM polling
запрещён.

## 7. Group Info

- Самостоятельная смысловая Folder получает локальный `ⓘ`, если назначение не
  очевидно.
- Group Info объясняет назначение группы, входные/выходные данные, важные связи и
  ограничения. Он не повторяет все Field Help.
- Организационный Folder объясняет структуру раздела, не копируя descriptions
  детей.
- Info живёт непосредственно у Folder/Section owner-а, а не общим хвостом внизу.
- Runtime monitors/graphs добавляются только когда помогают прочитать настройку.
  Скрытый Info не поддерживает timers и не обновляет monitor.
- `bullets` рендерятся списком, не склеенной строкой.

## 8. Folder и Section Blade

- 1–3 тесно связанных control без собственного lifecycle обычно образуют
  подписанный Section Blade.
- 4+ control, собственный fold-state, actions, режимная изоляция или вложенные
  блоки требуют Folder.
- Folder нельзя заменить длинной последовательностью blade ради компактности;
  нельзя и создавать Folder для каждого соседнего параметра.
- По умолчанию `addConfigSectionBlade(...)` содержит локальные `ⓘ`, `D`, legend и
  `↺`. Presets/Apply/Generate/Load/Save остаются в Folder.
- Action внутри blade допускается только по прямому product request через
  `explicitActions`; это исключение не распространяется на соседние sections.
- Read-only status/evidence показывается monitor-строкой с явной подписью, не
  permanently disabled select.
- Select существует только при двух и более реально поддержанных вариантах и
  рабочем owner callback.
- Режимно нерелевантный блок может быть hidden вместе с пустой оболочкой, не
  удаляя config до отдельной migration.

## 9. Header Enable

- Единственный production master системы показывается как `⏻` в header; checkbox
  `enabled` внутри содержимого не дублируется.
- Tooltip называет конкретную включаемую runtime-систему.
- В одном Folder не более одного `⏻`. Собственный master всегда важнее child
  aggregation и не переписывает optional child flags.
- Организационный родитель с одним effective master показывает только passive
  on/mixed state без дублирующей кнопки.
- Родитель с двумя и более ближайшими masters может получить общий aggregate.
  Выключение запоминает активное подмножество, включение восстанавливает его.
- Название поля `enabled` само по себе не доказывает необходимость header action;
  UI audit только сообщает кандидата для ручной классификации.

## 10. Debug Contract

- Локальный `D` управляет фактической видимостью world/debug слоя и не стирает
  выбранные channel flags.
- `D` не является переключателем редактора. Eligible canonical
  point/offset/rotation/radius/extents получает отдельный явно зарегистрированный
  `⌖`, который выбирает конкретный owner-adapter общего editable host-а.
- Requested-state `⌖` остаётся owner/UI-state и не создаёт mirror-config;
  изменённые canonical поля проходят обычные apply/save/sync владельца. При
  выключенном локальном `D` helper не создаётся и не обновляется. Одновременно
  активен один геометрический adapter данного host-а; независимые read-only `D`
  могут быть включены параллельно.
- Если host не предоставляет interaction capability в текущей проекции, `⌖`
  остаётся disabled с Field Help, объясняющим причину; скрытие контрола или
  неявный выбор поля по имени запрещены.
- Debug renderer и legend читают одну model и одни color tokens.
- `DebugLegendItem.channel` содержит реальные `isEnabled/setEnabled`; декоративный
  цвет без отдельного render layer не становится channel.
- Parent `D` агрегирует зарегистрированные child debug flags средствами
  `TweakpaneStateManager`. Feature-код не создаёт parent config field и не
  дублирует mixed/cascade logic.
- Root master snapshot хранит только активное подмножество в session storage
  project namespace и не входит в Project JSON.
- Выключенный debug не обновляет gizmo/monitor и не создаёт heavy render pass.
- Editable world helper регистрирует semantic metadata и узкий host adapter.
  Scene object, Three.js camera, controls и transform application остаются у
  runtime-owner проекта.

## 11. Reset Contract

- Каждая самостоятельная сохраняемая owner-boundary с явными defaults получает
  локальный `↺`.
- Reset Section сбрасывает только поля Section. Reset Folder не подменяет
  локальные границы соседних sections.
- Reset использует новые code defaults, но записывает их в существующий config
  in-place; current storage и выбранный preset не считаются defaults.
- После reset выполняются те же normalize, runtime callback, GUI refresh и save,
  что после обычного commit.
- Global reset/cleanup является отдельным подтверждаемым Project Settings action,
  не набором кликов по локальным resets.

Самостоятельный удаляемый instance-owner может получить опциональный header `×`
через package API, только если host явно объявил эту capability. `canDelete`,
tooltip недоступности, обязательный confirm и canonical `onDelete` являются
явным contract; protected owner остаётся видимым с недоступным действием. Delete
не является disclosure, не строится project DOM-хаком и выполняет callback только
после завершения текущего header event. Без delete capability кнопка не создаётся.

Упорядоченный canonical owner (например, composition Z-layer) может получить
опциональные `↑`/`↓` через `addConfigMoveButtons`. Consumer передаёт динамические
`canMoveUp/canMoveDown` и один canonical `onMove`; package владеет DOM,
disabled tooltip, изоляцией header event, pending-state и lifecycle. Без reorder
capability кнопки не создаются.

## 12. Segmented, number, interval и point

- Статические 2–4 primitive options автоматически оформляются segmented control.
  Dynamic/long options остаются dropdown; `segmented: false` и `segmented: true`
  дают явное управление (forced compact — максимум шесть вариантов).
- Общий угловой numeric popup применяется только к editable scalar number,
  canonical interval и стандартным Point2D/Point3D.
- Popup не перехватывает monitor, options/list, color, Vector4 или custom view.
- Scalar редактирует точное значение, hard bounds, slider range и step; interval —
  обе границы атомарно; point — X/Y[/Z] и общий step.
- User overrides хранятся в `__tweakpane_ui_state__.numberInputs` по stable path.
  Они не входят в owner config/Project JSON. Старое `numberSteps` мигрируется при
  чтении.
- Local reset удаляет только соответствующий override section.
- Рабочие min/max/step numeric-поля публикуются другим UI-проекциям только через
  публичный numeric UI state API `TweakpaneStateManager#numericUiState`: host
  регистрирует поле `registerCanonicalPath(inputApi, canonicalPath)`, проекции
  используют `read`/`list`/`subscribe`/`reset` по canonicalPath. Внутренний TP
  path остаётся implementation detail; чтение `__tweakpane_ui_state__` напрямую
  из storage, скрейпинг DOM numeric popup и собственный кеш overrides в проекции
  запрещены.
- Snapshot API всегда clamped: working hard range лежит внутри supported hard
  bounds владельца (исходные min/max binding), working slider range — внутри
  working hard range, шаг нормализован правилом integer-полей. Проекция не
  предлагает и не применяет значения за пределами supported hard bounds, даже
  если границы расширены в popup.
- Canonical-регистрация живёт вместе с input: dispose input снимает её и
  уведомляет подписчиков; повторная регистрация занятого canonicalPath — явная
  ошибка, а не молчаливая замена. Незарегистрированные поля остаются локальными:
  API не публикует их и не выдаёт неклампованные stored overrides (`read` →
  null). Второй store или mirror-state для canonical-связей не создаётся.
- `reset` через API идентичен локальному ↺ popup: восстанавливает live-контрол,
  удаляет только соответствующий override section из UI state и уведомляет
  подписчиков. Уведомления событийные и коалесцированные; подписка не создаёт
  polling, timers или per-frame работу.
- Полная schema store, stable `stateKey` и миграции описаны в
  [UI_STATE_RULES.ru.md](./UI_STATE_RULES.ru.md).
- Integer с исходным целым `step >= 1` не получает дробный custom step.
- Один Pane создаёт один popup без polling/timers.
- Adapter к внутренним controller API Tweakpane 3 изолирован внутри package.

## 13. События и commit

- `input` немедленно обновляет output и дешёвое runtime preview; apply
  коалесцируется до одного вызова на animation frame.
- `change` применяет точное последнее значение, нормализует и сохраняет.
- `input` не пишет storage, не перестраивает тяжёлые ресурсы и не обновляет весь
  внешний HUD.
- Если дешёвого preview нет, число/output меняется live, а heavy owner action
  выполняется только на commit с понятным описанием.
- Все UI-проекции одного поля используют одинаковый apply/commit path.

## 14. Связанные поля

- Связь двух самостоятельных чисел хранится явно в config и попадает в save.
- Изменение source обновляет target только при активной связи; ручное изменение
  target отключает связь; reset может восстановить её и текущее source value.
- Navigation `↗` раскрывает canonical ancestors и подсвечивает source binding.
- Связь событийная: monitor, interval observer и per-frame sync запрещены.
- Две границы одного физического окна хранятся canonical interval `{min,max}`, а
  не двумя scalar copies.
- Ссылка на endpoint редактирует тот же interval object и помечается `min↗` или
  `max↗`. Reset принадлежит владельцу interval.
- Если значения относятся к разным физическим смыслам, их нельзя объединять
  только потому, что иногда они совпадают.

## 15. Переносимый owner и project adapters

Переносимый owner экспортирует Config/defaults/normalize, GuiMeta, builder/actions
и узкие ports с neutral/no-op fallback. Он не импортирует concrete App/Lab,
project registry, scene coordinator или launcher.

Host:

- предоставляет storage namespace/save adapter;
- регистрирует project vocabulary и optional debug/editable hosts;
- компонует дополнительные проекции тем же builder-ом;
- хранит scene/business rules в project docs;
- освобождает registrations/navigation handles вместе с GUI.

## 16. Аудит

`?tweakpaneAudit=1` запускает одноразовый package audit после построения Pane и
показывает кандидатов на missing header Enable, local Reset и Field Help. Аудит:

- не работает без query flag;
- не меняет config;
- не участвует в update/render loop;
- не добавляет кнопки автоматически по имени поля;
- остаётся списком для ручной классификации owner-а.
