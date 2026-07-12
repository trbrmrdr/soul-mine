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

Для описания отдельного input предпочтительно использовать `ConfigFieldHelpMeta`:
- понятное русское `label` является основной подписью;
- исходный config-key показывается рядом мелким техническим текстом;
- `desc` открывается по одному клику на подписи и не создаёт per-frame работу;
- если строка `Info` точно называется как input, общий helper автоматически переиспользует её `desc` для field-help;
- неоднозначные составные строки и отсутствующие описания helper не угадывает: для них нужен явный `ConfigFieldHelpMeta` в `GuiMeta`.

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

Mirror-папка не имеет собственного `GuiMeta`-набора полей. Canonical и mirror вызывают один builder владельца и используют одни labels, info, monitors, debug legend, limits и accent.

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
- пользовательские labels берутся из одного объекта `*_GUI` и переиспользуются исходной группой и её дубликатом в `Chunks`;
- debug renderer и легенда не содержат две независимые копии одного HEX-цвета;
- каждая самостоятельная сохраняемая группа с явными defaults подключает `addConfigResetButton`; текущий storage не считается defaults;
- world-space debug подключается через `addConfigDebugToggle` и общий `DebugLegendItem[]`;
- родительские `D` не получают отдельные config-поля: TwinPeek автоматически агрегирует debug-флаги вложенных Folder;
- feature-код не дублирует каскадное включение, `mixed`-состояние или сбор легенд: это ответственность общего TwinPeek debug-контракта;
- близкие блоки без собственных header-actions разделяются через `addLabeledSectionBlade`, а не анонимный `addSeparator()` или лишнюю folder;
- runtime только связывает их с моделью.

Если группа разрастается, допускается третий файл:
- `ObjectGui.ts`

Но только если это реально уменьшает шум в основном классе.

## 7. Про preview и debug

Если у группы есть preview/gizmo:
- логика preview живёт в runtime/debug helper;
- условие показа и описание живут в `GuiMeta`;
- общие правила живут в [TWEAKPANE_INFO_RULES.md](/Users/trbrmrdr/Documents/Project/3d_tree.js_canvas_drawing/Soulmine/src/projects/sun_fly/TWEAKPANE_INFO_RULES.md)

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

## 9. Минимальный стандарт для новых объектов

Новый объект считается оформленным правильно, если:
- у него есть `Config`;
- у него есть `GuiMeta`;
- runtime-класс использует оба;
- descriptions не размазаны по коду;
- debug не сидит в одном общем хвосте внизу;
- структура легко переносится на другие проекты.

## 10. Аудит интерфейса

Во время разработки страницу можно открыть с `?tweakpaneAudit=1`.
Общий `TweakpaneTools` один раз после построения Pane выводит в console таблицу групп, у которых возможны пробелы в:
- header Enable;
- локальном Reset;
- field-help описаниях.

Аудит не запускается без query-параметра, не входит в update/render loop и не меняет config. Его вывод является списком для ручной классификации, а не командой автоматически добавлять кнопки по имени поля.
