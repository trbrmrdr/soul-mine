# Config + GuiMeta Rules

Этот файл фиксирует базовый шаблон для объектов, у которых конфигурация и tweakpane начинают разрастаться.

## 1. Обязательная пара файлов

Если у объекта появляется:
- много параметров;
- нормализация legacy-значений;
- отдельные info/debug-блоки;
- live monitors;
- world preview;

то рядом с runtime-классом должны появляться минимум два файла:

1. `ObjectConfig.ts`
2. `ObjectGuiMeta.ts`

Runtime-класс объекта не должен оставаться единственным местом, где:
- лежат defaults;
- нормализуются поля;
- прописываются лейблы;
- хранятся описания;
- описываются debug monitors.

## 2. Что хранит Config-файл

`ObjectConfig.ts` хранит:
- типы конфигурации;
- defaults;
- normalize;
- alias/legacy mapping;
- clamp и safe range;
- вложенные подструктуры для `Options` и `GUI`.

`Config` отвечает за:
- что мы сохраняем;
- что читаем;
- как восстанавливаем старые данные;
- какие структуры существуют у объекта.

`Config` не отвечает за:
- tweakpane labels;
- info descriptions;
- world debug gizmo;
- тексты UI.

## 3. Что хранит GuiMeta-файл

`ObjectGuiMeta.ts` хранит:
- labels;
- info descriptions;
- monitor definitions;
- разделение по подпапкам GUI;
- правила локального debug-preview для группы.
- `DebugLegendItem` и ссылки на общие color tokens renderer-а;
- accent-цвет владельца, используемый canonical-группой и её reference в `Chunks`;
- стабильные названия canonical-секций по ответственности (`Surface Layout`, `Chunk Layout`, `Vectors`).

`GuiMeta` отвечает за:
- как это называется в UI;
- как это объясняется;
- какие live-данные рядом показывать.

Folder и Section Blade показывают исходный English/technical `title` первым. Для длинной, сложной или неоднозначной категории общий `TweakpaneCategoryLocaleRu` добавляет русское напоминание рядом в скобках; очевидные стандартные категории не переводятся ради дублирования. Исходный `title` остаётся стабильным идентификатором для storage и связей; вручную писать `English name (Русское имя)` в runtime-классе не нужно.

Для описания отдельного input предпочтительно использовать `ConfigFieldHelpMeta`:
- исходный config-key/English name является основной подписью;
- понятное русское `label` показывается рядом мелким текстом в скобках, когда смысл поля длинный, сложный или неоднозначный;
- `desc` открывается по одному клику на подписи и не создаёт per-frame работу;
- если строка `Info` точно называется как input, общий helper автоматически переиспользует её `desc` для field-help;
- неоднозначные составные строки и отсутствующие описания helper не угадывает: для них нужен явный `ConfigFieldHelpMeta` в `GuiMeta`.
- item с `fieldHelp: false` является только групповой информацией;
- item с `showInInfo: false` является только подсказкой поля и не дублирует общий `Info`.

Общий Pane выполняет два одноразовых прохода field-help после создания GUI:
- первый оформляет синхронно созданные группы;
- второй подхватывает поздние лабораторные папки;
- группа без собственного Info получает понятную подпись и честный общий контекст, но специализированное описание всё равно должно постепенно переехать в `GuiMeta` владельца;
- проходы не наблюдают DOM постоянно, не читают config и не участвуют в update/render loop.

`GuiMeta` не отвечает за:
- физику;
- update/render logic;
- загрузку/сохранение options;
- shader math.

Если нужна вторая UI-проекция, она не имеет собственного `GuiMeta`-набора полей и config: обе проекции вызывают один builder владельца. Для chunk-aware объектов этот builder оформляется через `ChunkLayerControl` и монтируется локально в обычную вложенную Folder `Chunks · <Owner>` без Enable и центрально в `Chunks`; Quick `CHK` читает snapshot/actions того же объекта. Локальная Folder создаётся один раз, физически первой, изначально полностью скрыта и показывается только общим owner-header helper `▦` без scroll/focus/flash/navigation; автоматическая строка `↗ Чанк · <Owner>` и локальная реализация toggle запрещены. Header `↗` центральной проекции используется для возврата `Chunks → owner`. Единственные debug config/legend/defaults/callbacks принадлежат owner-у, а все navigation handles освобождаются вместе с его GUI.

Quick Control также не заводит параллельную metadata-копию. Его descriptor получает из owner `GuiMeta` или общего owner-builder:
- label и короткий `desc`/tooltip;
- `min/max/step`, options и formatter;
- accent/color token;
- stable target ID и условия доступности/видимости.

Quick renderer может сокращать подпись для компактной панели, но не меняет смысл, диапазон и owner action. Inline-строка допустима только для действительно runtime-only команды с записанным `runtimeOnlyReason`; копировать canonical metadata вручную запрещено.

## 4. Что остаётся в runtime-классе

В основном runtime-классе остаются:
- state;
- update/render;
- реальный create/init GUI;
- привязка GUI к config;
- подключение world preview и debug объектов.

То есть runtime-класс должен:
- использовать `Config`;
- использовать `GuiMeta`;
- но не дублировать их содержимое.

## 5. Как читать и сохранять

Правильный порядок:

1. `createDefaults()`
2. `options.Read(...)`
3. `normalize(...)`
4. runtime использует уже нормализованный объект
5. перед `options.Set(...)` снова идёт `normalize(...)`

Правило:
- `Options` никогда не должны сохранять “сырое” состояние без нормализации.

## 6. Как строить GUI

GUI должен использовать metadata, а не строковые литералы, размазанные по классу.

Минимум:
- descriptions берутся из `GuiMeta`;
- graph/monitor definitions берутся из `GuiMeta`;
- пользовательские labels берутся из одного объекта `*_GUI` или общего `ChunkLayerControl` и переиспользуются всеми проекциями владельца; локальная и центральная UI-группы не создают дублирующий config;
- debug renderer и легенда не содержат две независимые копии одного HEX-цвета;
- каждая самостоятельная сохраняемая группа с явными defaults подключает `addConfigResetButton`; текущий storage не считается defaults;
- world-space debug подключается через `addConfigDebugToggle` и общий `DebugLegendItem[]`;
- metadata обязана различать редактируемый `select` и read-only monitor/status.
  Нельзя изображать evidence или availability как disabled selector с пустым
  callback; selector объявляется только для реально применяемой owner capability;
- родительские `D` не получают отдельные config-поля: TwinPeek автоматически агрегирует debug-флаги вложенных Folder;
- feature-код не дублирует каскадное включение, `mixed`-состояние или сбор легенд: это ответственность общего TwinPeek debug-контракта;
- близкие блоки без собственных header-actions разделяются через `addLabeledSectionBlade`, а не анонимный `addSeparator()` или лишнюю folder;
- runtime только связывает их с моделью.

Если группа разрастается, допускается третий файл:
- `ObjectGui.ts`

Но только если это реально уменьшает шум в основном классе.

### 6.1 TwinBake-проекция и переносимая граница owner-а

- TwinBake/Tweakpane является тонкой проекцией owner-а: читает его единые
  config/defaults/`GuiMeta` и меняет их только через owner
  `apply/commit/normalize/save` path;
- reset меняет существующий config in-place; навигация и Quick ссылаются на
  стабильный canonical target. Все registrations/listeners/navigation handles
  освобождаются при recreate/dispose GUI;
- отдельные storage key, mirror-config, metadata и callbacks для второй UI-проекции
  запрещены;
- переносимый owner экспортирует Config/defaults/normalize, `GuiMeta`, builders/actions
  и узкие ports с neutral/no-op fallback. Он не импортирует concrete App/Lab,
  Quick registry или Chunk coordinator;
- проект или лаборатория предоставляет namespace/save adapter и optional
  Chunks/Map/Debug hosts, компонует builders и освобождает регистрации,
  не копируя state владельца.

## 7. Про preview и debug

Если у группы есть preview/gizmo:
- логика preview живёт в runtime/debug helper;
- условие показа и описание живут в `GuiMeta`;
- общие правила живут в [TWEAKPANE_INFO_RULES.md](./TWEAKPANE_INFO_RULES.md)

## 8. Именование

Предпочтительное именование:
- `GrassConfig.ts`
- `GrassGuiMeta.ts`

Не рекомендуется:
- безымянные `Meta.ts`
- `Test.ts`
- `Tmp.ts`
- длинные runtime-классы, где одновременно живут config, info и update logic

Если нужен короткий внутренний жаргон `G + Meta`, он допускается только как разговорное правило.
В коде предпочтительны явные имена:
- `Config`
- `GuiMeta`

`name`/config-key и устойчивые названия параметров пишутся по-английски; русский `label` служит напоминанием для сложного смысла, а не обязательным дублем каждого слова. Стандартные термины (`enabled`, `type`, `seed`, `count`, ...) не переводятся без необходимости. Правила перевода, scope попапов и формат `bullets` описаны в `TWEAKPANE_INFO_RULES.md`, разделы 2.1–2.2. Эталонный пример — `SkyBoxGuiMeta.ts`.

## 9. Минимальный стандарт для новых объектов

Новый объект считается оформленным правильно, если:
- у него есть `Config`;
- у него есть `GuiMeta`;
- runtime-класс использует оба;
- descriptions не размазаны по коду;
- debug не сидит в одном общем хвосте внизу;
- структура легко переносится на другие проекты;
- canonical Folder имеет стабильный title/path и accent владельца;
- каждая самостоятельная сохраняемая граница имеет явные defaults и локальный `↺`;
- header Enable и `D` добавлены по фактической ответственности, а не по совпадению имени поля;
- world-debug и UI-легенда читают один color token;
- дополнительная Quick/HUD-проекция использует owner metadata и тот же apply/commit path;
- config-backed Quick control имеет точный target ID, а runtime-only исключение — `runtimeOnlyReason`;
- недоступный control остаётся disabled с причиной, а условно нерелевантный выбранному режиму может быть скрыт без изменения config;
- для сложной внутренней архитектуры есть профильный rules-документ и ссылка из project rules.

## 10. Аудит интерфейса

Во время разработки страницу можно открыть с `?tweakpaneAudit=1`.
Общий `TweakpaneTools` один раз после построения Pane выводит в console таблицу групп, у которых возможны пробелы в:
- header Enable;
- локальном Reset;
- field-help описаниях.

Аудит не запускается без query-параметра, не входит в update/render loop и не меняет config. Его вывод является списком для ручной классификации, а не командой автоматически добавлять кнопки по имени поля.
