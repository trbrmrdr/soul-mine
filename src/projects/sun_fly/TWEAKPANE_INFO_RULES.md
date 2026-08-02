# Tweakpane Info Rules

Этот файл фиксирует единый контракт для info/debug-блоков в tweakpane.
Цель: не возвращаться каждый раз к ручной договорённости, как подписывать переменные и как показывать их debug.

Главные принципы:
- info и debug не должны жить в одном длинном хвосте внизу папки;
- каждая группа параметров получает свой локальный `Info`;
- локальный `Info` открывается своей маленькой кнопкой в header Folder или прямо в подписанном Section Blade и не ломает обычный fold группы;
- live debug показывается рядом с группой, к которой относится;
- world preview и gizmo включаются только по явному debug-условию;
- релизная стоимость должна быть близка к нулю, когда debug закрыт.

## 0. Корневой Pane и ширина панели

Корневой Tweakpane является общей инфраструктурой приложения, а не локальной частью проекта:
- все проекты и лаборатории создают корневой `Pane` только через `BaseOptions.init()`;
- resize подключается автоматически общим `TweakpaneStateManager`; ручной вызов `attachTweakpanePaneResizer(...)` в проекте запрещён;
- уничтожать GUI нужно только через `BaseOptions.disposeGui()`, чтобы одновременно снять state manager, resize handle и глобальные listeners;
- прямой `gui.dispose()` в проекте или лаборатории запрещён;
- ширина хранится как project-level layout state и не зависит от выбранного персонажа;
- fold-state Folder, выбранные Tab и локальные диапазоны/шаги числовых редакторов хранятся только в browser-local project namespace, не зависят от выбранного персонажа и не входят в Project JSON;
- resize-стили принадлежат `TweakpanePaneResizer.scss` и применяются только к `.soulmine-tp-resizable`; глобально переопределять ширину всех `.tp-dfwv` запрещено;
- локальные проекты не задают собственные width/min-width для корневого Pane и не создают дополнительные resize handles;
- во время drag меняется только визуальная ширина; сохранение выполняется после завершения drag или дискретного keyboard resize.

Корневые быстрые действия также принадлежат общей инфраструктуре:
- общий action bar создаётся только `TweakpanePaneHeaderActions` и независимо резервирует ширину слева и справа от названия Pane;
- слева находятся физические Project Save shortcuts `01/02…` и Copy Project JSON; справа — source-state, `FPS` и `↺`. Standalone watcher показывает `AUTO/LOCKED`; multisite показывает `SITE LIVE` и отдельный `JS BUNDLE`, для которого доступны `APPLY/HOLD`. Все действия являются тонкими проекциями существующих owner actions, а не отдельными реализациями;
- в standalone `LOCKED` красный, `AUTO` активный; pending dev-build показывается индикатором на той же кнопке. В multisite `JS BUNDLE · NEW` означает новую одноразово собранную ревизию, `HOLD` удерживает текущую сцену, `APPLY` разрешает её контролируемый relaunch;
- standalone `LOCKED` скрывает webpack error-overlay только в текущей вкладке, но не фильтрует browser console и журнал Dev Control; возврат в `AUTO` восстанавливает штатный overlay. `HOLD` статического bundle не управляет webpack overlay и не останавливает `dev:site`;
- `FPS` включает и выключает существующий `ProjectPerformanceOverlay` через тот же `ProjectRuntimeTools`, что переключатель `Base → Tools → enabled`; второй overlay, performance-state или update-loop запрещён;
- быстрый Copy пишет текущий Project JSON в системный буфер обмена, использует сериализацию `ProjectRuntimeTools` и всегда показывает полный путь нового save-файла;
- save-shortcut показывает активный реально применённый вариант и вызывает тот же live-transition action, что `Base → Tools → Saves`; virtual default отдельную кнопку не получает. Выбор `01/02…` не перезагружает страницу: transition пишет delta в config in-place, вызывает runtime-only callback каждого owner и делает один общий storage commit после успеха. Runtime callback не вызывает GUI sync; `Pane.refresh()` выполняет контроллер внутри suppression-секции и не считается ручным изменением. Legacy save применяет только поля актуальной схемы, отсутствующие берёт из current/code defaults, а удалённые поля и неизвестные старые storage keys пропускает с warning. Новый сохраняемый runtime config всё равно обязан зарегистрировать owner; hard-ошибка схемы отказывает без partial apply и без reload;
- active-подсветка save-shortcut и наличие локальной рабочей копии не объединяются в одно состояние: active показывает применённый slot, маленький голубой ромб — сохранённые локальные изменения этого slot. Tooltip называет оба признака, а отказ live-применения дополнительно остаётся заметным в `Base → Tools → Saves → SAVE STATUS` без modal/reload;
- action bar подключается через `BaseApp`, а в специальной standalone-лаборатории — через тот же `ProjectRuntimeTools`; локально копировать DOM, storage, clipboard или reload-логику запрещено;
- действия обновляются по owner-событию или UI-действию, без per-frame DOM polling.

Копирование локальных настроек Folder также принадлежит framework:
- правый клик по тексту заголовка любой Folder блокирует browser context menu и всегда открывает общее компактное menu у курсора, даже если доступно только одно действие; немедленное выполнение запрещено;
- копирование работает одинаково для раскрытой и закрытой Folder и не меняет её fold-state;
- верхнее действие `Копировать для AI` доступно любой Folder: payload `soulmine.tweakpane-folder.v1` использует технические config keys, сохраняет иерархию GUI и содержит `project`, полный путь `folder` и `settings`;
- нижняя строка `Копировать для Project Save` показывается у каждой Folder, но активна только у exact canonical owner Folder, явно зарегистрированной через `registerTweakpaneProjectSaveOwner(...)`. У non-owner Folder строка остаётся disabled и коротко сообщает, что сохранение доступно у корневой группы владельца; children не наследуют регистрацию, marker или действие родителя;
- активная Project Save строка показывает storage key(s) вторичной подписью и копирует точный совместимый фрагмент `{ storageKey: rawJsonString }` из `ProjectSettingsManager.getCurrentProjectSaveSnapshot(...)`; она не сериализует GUI bindings повторно и не реконструирует Project Save из controls;
- exact owner Folder получает в правой части header отдельный от disclosure chevron пассивный компактный marker. Marker не является кнопкой, использует единый theme-aware мягко-синий token для light/dark и tooltip с зарегистрированными storage key(s);
- storage key берётся из общего owner/storage-key контракта. Строковый literal, отдельный mirror-key или попытка угадать owner по title запрещены;
- кнопки `D`, `ⓘ`, `↺`, `⏻`, ссылки и preset/actions не запускают копирование Folder;
- buttons, monitors, runtime-only debug output и оформление не входят в `settings`; регистрируются только редактируемые bindings;
- общий clipboard-helper обязан при отказе Async Clipboard использовать Safari-совместимый синхронный fallback; наличие `navigator.clipboard` не считается гарантией разрешённой записи;
- успешное копирование и ошибка показываются единым неблокирующим toast вверху экрана; project/lab не создаёт собственный context menu, clipboard, toast или обработчик правого клика.

Общий порядок GUI фиксирован framework и не переопределяется проектом:
- `Base` — единый framework-раздел: камера разработки, фон, Touch Controls, DebugDraw, world axes, render quality, preload, `Loader & transitions`, source/reload control и `Tools`;
- затем проект добавляет только собственные смысловые группы;
- если независимые owner-builder-ы монтируются в одну организационную Folder и порядок её прямых дочерних Folder является контрактом, host один раз после завершения всей сборки закрепляет его через `placeTweakpaneFoldersInOrder(...)`; helper работает только с direct siblings, сохраняет относительный порядок остальных children, а сортировка по тексту title и ручной перенос DOM запрещены;
- `Base → Tools` содержит FPS/frame time, Copy/Save JSON, fullscreen и site-wide cleanup; standalone `Base → Dev Reload` управляет применением успешной dev-сборки только в текущей вкладке, а multisite launcher projection управляет проверкой и применением статического project bundle;
- если standalone-лаборатория не передала `parent`, `ProjectRuntimeTools` автоматически создаёт и переиспользует единственный `Base`; отдельный корневой `Lab Runtime` запрещён;
- отдельные корневые `Tools`, `Dev Reload` и `Loader & transitions` запрещены;
- проектный `initGUI()` не вызывает общие дочерние группы `Base` вручную и не создаёт их копии;
- папка `Project Settings` запрещена: весь Pane уже принадлежит активному проекту.

`Base → Loader & transitions`, вложенные `Project transition` и `Wind dissolve`, а также source/reload control и `Tools` используют `BaseGuiMeta.ts`. В multisite loader/scene transition помечен `SITE`, имеет отдельный цветовой акцент и читает глобальный launcher config; `presetTransition` остаётся настройкой SunFly. У каждой сложной группы обязателен локальный `ⓘ`, у каждой неочевидной переменной — field help. Сохраняемые loader/transition-группы имеют локальный `↺`; session-only source control и action-only tools отдельного Reset не получают.

`Base → DebugDraw` использует общий Debug Contract:
- `D` является master для мировой разметки;
- `Grid` и `XYZ` являются независимыми channel-строками легенды;
- выключение `D` не меняет выбранные `Grid/XYZ`;
- `line_w`, `vec_scale`, `circle_s` и размер разметки остаются стилевыми параметрами и не изображаются как ложные render-каналы.
- `line_w` применяется к mesh/gizmo renderers (включая pooled Hero Camera debug),
  но не обещает толщину нативного WebGL `LineBasicMaterial`/Three Helper;
  такой helper мигрирует локально на mesh/`Line2`, а не через глобальный обход сцены.

Экранные debug-overlay Base используют тот же принцип. В Hand Tracking независимо переключаются только реальные слои renderer: video, landmarks, skeleton, vectors и diagnostics. Цвет состояния вроде candidate/output не становится channel, если он лишь меняется внутри одного render-слоя.

Development Camera также принадлежит Base:
- проект не создаёт собственный WASD/Orbit free-camera controller;
- проект передаёт только actor anchor, reset distance и callback захвата игрового input;
- `follow actor` переносит camera position и orbit target на одну world-space дельту после обновления персонажа;
- при выключенной Development Camera игровая камера работает без изменений;
- Sun Fly сохраняет свой существующий Hero debug-camera контракт, пока он явно помечен как external owner;
- pose сохраняется отложенно в project storage и не зависит от раскрытия Tweakpane.
- лаборатория на `BaseApp` использует уже созданные Base `Keyboard + ControlCamera + DevelopmentCameraController` и не создаёт локальный Orbit/input owner; pose сохраняется Base в namespace лаборатории.

## 1. Что должно быть у каждой группы параметров

Если есть подпапка вроде:
- `Space`
- `Shape`
- `Response`
- `Application`
- `Debug`

то у неё должно быть:
- локальное описание через `addConfigDescriptionList(...)` для самостоятельного Folder либо через `addConfigSectionBlade(...)` для смыслового блока внутри большого Folder;
- `Info` должен жить непосредственно под заголовком владельца: Folder header или Section Blade, а не наверху всей родительской группы;
- каждый самостоятельный Folder и каждый смысловой Section Blade получает собственный `Info`; организационный Folder описывает роль и устройство раздела, но не повторяет описания дочерних групп;
- конкретные поля получают отдельный Field Help по нажатию на подпись;
- world-preview принадлежит локальному `D`, а не содержимому `Info`.

Не допускается:
- складывать объяснение всех параметров в один общий `Info` в самом конце большого блока;
- превращать `Info` в повторный словарь всех полей;
- повторять в `Info` текст, уже доступный через Field Help;
- добавлять monitors, графики, текущие runtime-значения или debug-легенду только ради формальной полноты группы;
- держать явно запрошенную диагностику далеко от группы, которую она объясняет.

## 2. Контракт описаний: Field Help и Group Info

**Field Help конкретного поля**

Для каждой неочевидной переменной в `GuiMeta` нужно фиксировать:
- что это за величина;
- в какой функции она участвует;
- чем именно она управляет;
- от чего она зависит;
- как её читать в debug.
- зачем эта настройка нужна пользователю: какой игровой симптом она лечит или какой режим включает.

Минимальный шаблон:
- `name` — техническое имя поля из GUI;
- `label` — русское напоминание для длинного, сложного или неоднозначного поля; в интерфейсе оно показывается после English/technical `name` в скобках (очевидные стандартные термины из раздела 2.1 не дублируются);
- `desc` — одно предложение с функцией и эффектом;
- `bullets` — необязательный список вариантов или эффектов; в popup и `Info` он рендерится настоящим списком, а не слитной строкой.
- `fieldHelp: false` — item описывает только общую логику группы и не делает поле кликабельным;
- `showInInfo: false` — стандарт для описания конкретного поля: item используется только для локальной подсказки и не дублируется в общем `Info`.

**Group Info / Description**

Общий `Info` объясняет группу как единую систему:
- её назначение и пользовательский результат;
- откуда приходят данные и куда передаётся результат;
- связи, приоритеты и взаимное влияние ключевых настроек без построчного пересказа каждого control;
- режимы, ограничения и взаимодействие с другими системами;
- что вызывает пересоздание ресурсов или тяжёлый runtime apply;
- влияние на CPU, GPU и память. Если дополнительной стоимости нет, это фиксируется одной короткой фразой без выдуманных метрик.

В Group Info не входят по умолчанию:
- повторные переводы, единицы и диапазоны отдельных полей;
- текущие значения runtime-переменных;
- monitors, графики и диагностические формулы;
- строки debug-легенды, swatch-цвета и описание каждой debug-примитивы.

Формулу допустимо привести в Group Info только тогда, когда без неё нельзя объяснить связь частей системы. Диагностическая формула для чтения конкретного графика принадлежит самой явно запрошенной диагностике. Один и тот же текст нельзя показывать одновременно в Field Help и Group Info.

Хорошо:
- `spd_from / spd_to - Порог скорости, по которому считается speed_k = smoothstep(spd_from, spd_to, speed).`

Плохо:
- `spd_from / spd_to - Параметры скорости.`

Для `Character motion` описание должно дополнительно называть владельца смысла:
- `Start/Takeoff` — старт с места, ground jump/takeoff и стык соответствующего clip;
- `Glide` — зависящее от скорости ослабление падения без запоминания высоты и без подъёма, не surface hold;
- `Landing Assist` — prediction/vertical assist, не horizontal brake;
- `Camera control` — горизонтальная система координат во всех air-capability и управление высотой от pitch только в `POWERED_FLIGHT`; внешний HUD/Q меняет тот же mode;
- `Procedural pose` — визуальный overlay модели, не физика движения и не камера.

## 2.1 English primary и русский перевод

Поле в GUI всегда показывает English/technical имя первым. Русское напоминание маленьким в скобках добавляется, когда без него назначение длинное, сложное или неоднозначное: `glide (Планирование)`. Очевидное `brightness` или `count` может остаться без перевода.

Приоритет подписи:
1. основная подпись всегда берётся из `name`/config-key;
2. для сложного смысла русский текст берётся из явного `label` в `GuiMeta`;
3. затем из словаря устойчивых фраз (`FIELD_PHRASES_RU` в `TweakpaneFieldHelp.ts`);
4. затем из автоперевода, только если известны все слова имени;
5. иначе имя остаётся исходным без второй подписи.

Жёсткие правила:
- частичный пословный перевод запрещён: гибриды вроде `Current Скорость` не должны возникать;
- стандартные термины не переименовываются и по умолчанию не получают отдельного описания: `enabled`, `enable`, `disabled`, `type`, `layout`, `seed`, `count`, `volume`, `size`, `min`, `max`;
- не добавлять русский дубль только ради формального двуязычия: короткий технический control остаётся English-only, а сложное объяснение даётся по-русски через `ⓘ`/field-help;
- если значения стандартного поля нужно объяснить (например, варианты `type`), явный item в `GuiMeta` допустим, но label остаётся исходным;
- fallback-описания запрещены: поле без item из `GuiMeta` не попадает в popup и не становится кликабельным. Отсутствие описания видно сразу и закрывается метой, автогенерированный шум — нет;
- generic-popup для папок без меты удалён и не должен возвращаться.
- общий одноразовый label-pass добавляет русский текст только для полностью известных имён и не создаёт popup; polling и `MutationObserver` для автоперевода запрещены.

### 2.1.1 Названия Folder и Section Blade

- исходный English/technical title категории показывается первым; для сложной или неоднозначной категории русский перевод остаётся рядом маленьким текстом в скобках;
- перевод выполняет общий одноразовый `TweakpaneCategoryLocaleRu`, поэтому API-title, storage fold-state, reset и teleport-ссылки не переименовываются;
- уже русские названия, брендовые имена (`SkyBox`, `CloudField`, `MorphMesh`, `Bloom`) и стандартные короткие термины (`Enable`, `Allow`, `Type`, `Layout`, `Seed`, `Count`, `Size`) остаются без второй подписи;
- частичный перевод категории запрещён: используется точная фраза или перевод только полностью известного набора слов;
- новые устойчивые названия добавляются в `TweakpaneCategoryLocaleRu.ts`, а не копируются по runtime-классам;
- Folder и именованный Section Blade используют один контракт локализации; анонимные separator и кнопки не считаются категориями;
- локализация является только представлением DOM и не должна менять config, выполнять polling или участвовать в render/update loop.

## 2.2 Scope попапа описаний

Popup описаний принадлежит смысловой области, а не всей Folder:
- область Section Blade — поля после blade до следующего blade или вложенной Folder;
- поля до первого blade принадлежат popup самой Folder;
- в одной Folder живут несколько независимых popup; заголовок popup — `Описание: <имя секции>`;
- клик по подписи поля открывает только описания его области.

Стандарт внешнего вида popup:
- ширина до 380px, размещение слева от панели; внутри панели только когда слева нет места;
- текст 11px с полным контрастом темы;
- собственный вертикальный scroll с тонким scrollbar ~5px и `overscroll-behavior: contain`;
- внутренний scroll body не запускает перепозиционирование popup; пересчёт позиции нужен только при движении страницы, Pane или viewport;
- перечисления — через `bullets`, настоящим `<ul>`.
- на весь корневой Pane существует один переиспользуемый popup; отдельный overlay на каждую Folder или Section запрещён;
- header popup не прокручивается, собственный scroll принадлежит только body и не передаёт wheel корневой панели.
- popup закрывается по `×`, `Escape`, повторному нажатию активной подписи, любому pointer-нажатию вне popup/активной подписи и при потере фокуса окна; project/lab не добавляют собственные outside-click listeners.
- встроенный popup выбора цвета закрывается при pointer-нажатии вне своего color-control и при потере фокуса окна; это делает общий `TweakpaneStateManager`, локальные color outside-click handlers запрещены.

## 3. Когда добавляется live-диагностика

Monitor, runtime-переменная или диагностический блок не добавляются автоматически только потому, что параметр управляет blend, порогом, скоростью, высотой, временем, curve или interval.

Live-диагностика добавляется только когда:
- пользователь прямо просит измерять конкретные данные;
- профильный контракт конкретной системы явно требует эти измерения;
- без измерения нельзя проверить установленный инвариант или обнаруженную ошибку.

Явно запрошенная диагностика располагается рядом со своим смысловым владельцем, создаётся лениво и не входит в Project JSON. Наличие готового API для monitor, curve, interval или graph не является причиной автоматически показывать его в `Info`.

## 4. Когда нужен график

График не входит в обычный `Info` по умолчанию. Он допускается только как явно запрошенная диагностика через `includeGraphs: true`, отдельную debug-группу или профильный контракт конкретной системы.

Примеры:
- `speed -> speed_k`
- `height_above -> height_factor`
- `time -> fade`

Если график действительно нужен, минимальный стандарт:
- график не заменяет числовой monitor;
- график показывает живое значение во времени;
- формула и единицы, по которым читается график, описываются в его диагностическом metadata/tooltip; в Group Info они повторяются только если объясняют общую связь системы.

### 4.1 Общий монитор производительности

- `ProjectRuntimeTools` добавляет в `Base → Tools` переключатель `Монитор производительности` для всех `BaseApp`-проектов;
- тот же переключатель автоматически проецируется кнопкой `FPS` в корневой action bar, чтобы HUD можно было включить или скрыть без раскрытия Pane;
- HUD находится в левом верхнем углу и показывает FPS, frame time, долю 60 FPS frame budget, доступный Chromium JS heap и renderer counters;
- это диагностический overlay, а не часть сцены: перед скриншотом он выключается тем же переключателем;
- при выключенном HUD нет canvas redraw, чтения heap и renderer counters; встроенный Tweakpane `fpsgraph` обновляется только когда раскрыты и `Base`, и `Tools`;
- настройка видимости хранится отдельно по `mainKey` и не загрязняет игровой config или штатный JSON.

## 5. Когда нужен world preview

World preview нужен, если параметр относится к:
- пространству мира;
- направлению;
- высоте;
- радиусу действия;
- зоне касания;
- реальному вектору применения.

Примеры:
- высота `r_height` до земли;
- направление trail;
- радиус и форма contact mask;
- split/classic-вариант следа.

Правило:
- world preview не должен быть постоянным;
- он включается только когда открыт relevant `Info` или включён специальный `show_preview`;
- при закрытом `Info` preview должен стоить почти ноль.

## 6. Show Preview

Если у группы есть world preview, у неё допускается отдельная галка:
- `show_preview`

Использовать её нужно, если:
- preview дорогой;
- preview нужен не всегда даже при открытом `Info`;
- пользователь хочет оставить `Info` открытым, но не видеть gizmo в мире.

Если preview очень дешёвый, допускается автопоказ:
- preview включается только пока `Info` раскрыт.

## 6.1 Header Debug Toggle

Для групп, у которых есть world-preview или сценовые debug-вектора, использовать header-кнопку debug:
- кнопка ставится в header группы левее кнопки `ⓘ`;
- стандартный короткий label - `D`;
- состояние кнопки должно храниться в config и сохраняться через обычный `options.Set(...)`;
- открытие/закрытие самой группы не должно быть условием показа debug-векторов;
- `Info` и debug preview - разные режимы: `ⓘ` объясняет параметры, `D` показывает их эффект в сцене.
- `D` не скрывает и не удаляет controls группы: он управляет только видимостью/стоимостью world-debug. Параметры, относящиеся только к выбранному mode, можно скрывать условной UI-видимостью; недоступность owner/source оформляется disabled-состоянием с причиной, а не молчаливым исчезновением.

Правило для runtime:
- live monitors внутри `Info` показывают численные значения;
- header `D` включает только world-preview/gizmo/vectors;
- если debug выключен, runtime не должен создавать или обновлять дорогой preview.

Общий helper:
- `addConfigDescriptionList(...)` - кнопка `ⓘ` и описание;
- `addConfigDebugToggle(...)` - кнопка `D`, сохранённое состояние debug preview и его цветовая легенда;
- `addConfigResetButton(...)` - кнопка `↺` и локальный reset группы к явным дефолтам.

### 6.1.1 Иерархия Debug

`D` всегда участвует в общей иерархии Tweakpane Folder:
- локальный debug-флаг, зарегистрированный через `addConfigDebugToggle(...)`, остаётся единственным источником runtime-состояния;
- каждый debug binding имеет событийную availability через
  `setAvailability(available, reason)`. Недоступность влияет только на effective
  visibility и disabled-состояние кнопки: выбранное пользователем значение в config
  не переписывается. После возвращения source ранее выбранный `D` снова действует
  автоматически;
- unavailable binding не входит в счётчик, состояние и каскад ближайших aggregate/root
  `D`; точная причина отображается в tooltip/disabled-состоянии. Изменение availability
  немедленно пересчитывает родителей без обхода Folder по кадрам;
- `D` группы управляет собственным debug-флагом и всеми debug-флагами во вложенных Folder любой глубины;
- если у Folder нет собственного debug-флага, но он есть ниже, общий helper автоматически добавляет ей агрегирующий `D`;
- для агрегирующего `D` запрещено добавлять отдельное поле в config или save: его состояние вычисляется из реальных дочерних флагов;
- изменение дочернего debug немедленно обновляет все родительские `D`, даже если родительские Folder свёрнуты;
- runtime feature-код не должен вручную синхронизировать родительские и дочерние debug-флаги.
- скрытие отдельной aggregate-кнопки в header не удаляет scope из дерева: вышестоящий
  World/root `D` продолжает обходить доступные debug descendants. Локальная и
  центральная GUI-проекции одного owner-а регистрируют один binding/config, а не два
  независимых debug-состояния.

Состояния агрегирующего `D`:
- `off` - в поддереве всё выключено;
- `mixed` - включена только часть debug-флагов;
- `on` - включены все debug-флаги поддерева.

Поведение клика:
- клик по `off` включает всё поддерево;
- клик по `mixed` или `on` выключает всё поддерево;
- поэтому debug всего свёрнутого раздела всегда можно гарантированно выключить одним кликом;
- каскад сначала изменяет все config-флаги и только после этого вызывает их `onChange` и refresh, чтобы runtime не видел промежуточных конфликтующих состояний.

Иерархия строится только при создании GUI и пересчитывается по UI-событию. Per-frame обход Folder и polling debug-флагов запрещены.

### 6.1.1a Корневой Debug Master

Общий `TweakpaneStateManager` автоматически добавляет в корневой action bar кнопку `D`:
- она управляет только runtime-флагами, зарегистрированными через `addConfigDebugToggle(...)` и `addConfigDebugScope(...)` внутри текущего Pane;
- первый клик при активном debug атомарно запоминает включённые master-флаги и выключает их все;
- повторный клик восстанавливает ровно сохранённое подмножество, а не включает весь debug проекта;
- временный снимок хранится в project-scoped `sessionStorage`, переживает dev-reload текущей вкладки и не входит в Project JSON;
- локальное включение `D` после общего выключения считается явным новым выбором и отменяет старый временный снимок;
- channel-маски цветовой легенды, `FPS`, `LOG`, `DebugMapDock`, fold-state и параметры renderer-а корневой `D` не меняет;
- если зарегистрированных debug-флагов нет, кнопка скрыта; отдельная реализация корневого debug-toggle в проекте или лаборатории запрещена.
- unavailable bindings не считаются зарегистрированными для текущего состояния root
  `D`, не включаются его каскадом и не попадают во временный снимок. Их собственное
  выбранное значение сохраняется и возвращается в effective runtime после
  `setAvailability(true)`.

Контракт событийный: реестр обновляет кнопку только при регистрации или изменении debug-флага. Дополнительный update-loop и per-frame polling запрещены.

### 6.1.2 Цветовая легенда Debug

Если debug рисует цветные линии, точки, области, объёмы или frustum, группа обязана передать в `addConfigDebugToggle(...)` декларативный список `DebugLegendItem`:
- `id` — стабильный смысловой ключ;
- `label` — короткая подпись для пользователя;
- `description` — что именно рисуется;
- `color` — общий цветовой токен renderer-а и GUI;
- `shape` — `line`, `point`, `area`, `volume` или `frustum`.

Правила показа:
- при выключенном `D` цветовые маркеры в header скрыты;
- при включённом `D` возле кнопки показывается отдельная кликабельная legend-кнопка: до десяти компактных маркеров и `+N` для остатка;
- для debug Folder header-порядок слева направо фиксирован как
  `[legend][D][↺][ⓘ]`: легенда всегда находится слева от `D`, без исключений для
  Map или полноэкранных владельцев. Enable, если он принадлежит корневому owner,
  остаётся в отдельной позиции. Полная таблица легенды всегда открывается в начале
  содержимого Folder;
- родительская legend-кнопка агрегирует только активные легенды своего поддерева и удаляет одинаковые `id + label + shape + color`;
- при `mixed` родитель показывает цвета только реально включённых дочерних debug-режимов;
- `D` управляет только world-debug и не раскрывает легенду автоматически;
- клик по legend-кнопке раскрывает/закрывает внутри группы компактную таблицу `цвет → label → description`;
- описание каждого цвета живёт в самой debug-легенде и не дублируется в Group Info; Description swatch добавляется только по прямому запросу пользователя;
- выключение `D` всегда скрывает header-маркеры и закрывает таблицу легенды;
- единственное исключение — Map-owned projection group (`Chunks · Map` или owner Folder
  внутри `Representation`): её legend-кнопка всегда
  остаётся слева от `D`. При `D Off` она видима, но приглушена; при unavailable
  она disabled/muted и показывает ту же точную причину. Это только Map-визуализация:
  обычные owner/chunk легенды вне Map по-прежнему скрываются при `D Off`;
- цвета нельзя дублировать отдельными HEX-литералами в renderer-е и `GuiMeta`: оба читают один общий color token;
- обычный legend-item без `channel` только объясняет runtime и остаётся некликабельным;
- независимо выключаемый render-канал передаёт необязательный `channel.isEnabled/setEnabled`; вся строка легенды становится кнопкой, а её состояние хранится в debug-config владельца;
- групповой `D` остаётся master-переключателем и при выключении не стирает маску каналов; повторное включение восстанавливает выбранные элементы;
- renderer обязан читать ту же маску каналов без зависимости от существования GUI; скрытое состояние внутри `TweakpaneTools` запрещено;
- legend table строится общим `addConfigDebugToggle(...)`; локальные popup/table реализации запрещены.

Стандартный вызов:
```ts
addConfigDebugToggle({
    folder,
    model: config.debug,
    key: "enabled",
    legend: DEBUG_LEGEND,
    onChange: saveConfig,
});
```

### 6.1.3 Header Reset Button

Для каждой самостоятельной группы с сохраняемыми редактируемыми параметрами и явной фабрикой defaults обязательна header-кнопка reset:
- стандартный короткий label - `↺`;
- кнопка ставится в header той группы, которую она сбрасывает;
- reset должен быть локальным: `Environment` сбрасывает только `environment`, `Shape` - только shape-поля, а не весь родительский config;
- дефолты передаются явно через `getDefaults`, helper не должен угадывать их из storage;
- reset меняет существующий config object in-place, потому что `addInput(...)` уже привязан к текущей ссылке объекта;
- после reset обязательно вызвать локальный `onReset`, который нормализует config, сохраняет его через обычный `options.Set(...)` и обновляет runtime/GUI.

Стандартный вызов:
```ts
addConfigResetButton({
    folder,
    target: config.group,
    getDefaults: () => createConfigDefaults().group,
    onReset: () => {
        normalizeConfigInPlace();
        options.Set(storageKey, config);
        folder.refresh();
    },
});
```

Правило:
- reset должен быть у корневой сохраняемой группы и у её самостоятельных подпапок, если подпапка является отдельным блоком настройки;
- родительский reset не заменяет локальный reset дочернего блока, который пользователь настраивает отдельно;
- не делать общий reset родительской группы, если пользователь ожидает сброс только текущей подпапки;
- для `preset/custom`-логики reset считается ручным изменением и должен переводить preset в `custom`, если так уже работает обычный `onChange`;
- для renderer/runtime-групп reset должен сбрасывать state keys или пересоздавать ресурсы там же, где это делается при обычном изменении input.
- monitor-only, action-only и runtime-footer группы без сохраняемого config reset не получают;
- если чистых defaults нет, сначала выделить явную фабрику defaults; запрещено считать текущий localStorage или загруженный config дефолтом.

### 6.1.3a Редактируемые world-helper-ы

Если локальный `D` не только объясняет точку, но и позволяет двигать её в сцене:
- lifecycle единственного `TransformControls` принадлежит общему `EditableTransformHost`; editor создаётся отдельным owner-adapter-ом. Read-only `DebugGizmoStage` остаётся только renderer-ом snapshot и никогда не пишет config;
- numeric/Point2D/Point3D binding получает `⌖` только через явную `registerTweakpaneEditableGizmo(...)`. Кнопка располагается рядом с общим числовым `▾`, не создаёт второй input и управляет тем же owner-adapter;
- metadata регистрации обязательна: `operation: move | rotate | scale`, поддерживаемый `valueKind: world-position | framed-local-offset | local-euler | uniform-radius | xyz-extents`, `space`, оси, фактические frame/anchor, `live: true`, `commit: drag-end`, локальный D-gate и color token из GuiMeta/debug colors. Поиск eligible-полей по имени, типу объекта или label запрещён;
- правило применяется автором owner GUI автоматически при создании нового подходящего параметра: каноническая точка, offset, rotation, radius/extents или редактируемый конец отрезка обязаны получить adapter и `⌖`. Вычисленные direction/velocity/force/normal, runtime snapshot и стрелка только для наблюдения остаются read-only; attach `TransformControls` к самой debug-геометрии запрещён;
- для обычного config-helper source bone, skin, mesh и simulation transform не изменяются: helper двигает proxy, а owner переводит его world-позицию обратно в канонический local offset. SunFly `Move Hero in World` — отдельное документированное placement-исключение: proxy задаёт absolute canonical runtime target Hero, а physics только samples/contact и pin-ит тот же target;
- для bone socket канонический offset измеряется от origin в локальных осях фактического bone world-frame; helper показывает world-позицию `boneFrame * localOffset`, а commit применяет обратный quaternion, поэтому global/local значения не смешиваются;
- обычно numeric/vector binding Tweakpane и helper читают один config object; drag обновляет binding локальным `refresh()`, полный `Pane.refresh()` на каждом тике запрещён. У SunFly `Current Hero` live source of truth — canonical runtime target Hero и его drag никогда не пишет recipe/storage. Отдельный `Hero Start` adapter того же host-а читает `world_recipe.hero_start`, меняет recipe live и сохраняет его одним drag-end commit; оба adapter-а mutually exclusive и не являются mirror-ами друг друга;
- если выбор source выполняется custom picker-ом без list/input binding, единственный persistent id регистрируется у Folder Clipboard через `registerTweakpaneSerializableValue(...)`; второй mirror-input запрещён, но Folder JSON обязан переносить source id вместе с offset;
- live-фаза применяет значение в памяти без storage, commit-фаза нормализует и сохраняет ровно один раз на `pointerup`/завершении drag;
- `pointerup` обязан немедленно снять drag/gameplay/camera gate даже при потере pointer capture. Requested visibility меняется только явными проекциями одного owner-state: обычно это повторный Tweakpane `⌖`, локальный `D Off` владельца или dispose. Production-команда SunFly `Move Hero in World`: World Recipe `⌖ HERO`, Quick `⌖ HERO` и основная Hero-команда Debug Map переключают тот же `HeroPlacementEditor.requested`. World Recipe `⌖ START` переключает отдельный `WorldRecipeHeroStartEditor` через тот же host; включение одного всегда выключает другой. Клик по свободному canvas НЕ выключает editor и НЕ снимает attach; `Escape`, `pointercancel`, `lostpointercapture` и потеря фокуса окна идемпотентно завершают только активный drag (один commit только у config-owning Start adapter-а) и освобождают visual pose, не меняя requested visibility; зависший `dragging/axis` до следующего двойного клика запрещён;
- используется фактическая frame-camera текущего render-pass; отдельная editor-camera и новый input-owner запрещены;
- активные `dragging` или hover `axis` блокируют gameplay/development camera input, camera follow и double-click reset. Мир, physics и simulation продолжают работать. Render-camera и, для bone socket, полная визуальная pose фиксируются только на время drag, после чего штатные пружины продолжают движение из прежнего runtime-state без snap;
- `D` сам по себе не ставит мир или анимацию на паузу. Camera guard начинается только при фактическом hover оси или drag, а фиксация visual pose — только при drag; при `D Off` нет создания, sampling и per-frame update helper-а;
- Обычная editable Folder обязана иметь `D`, общие color tokens/легенду, локальный `↺` и `ⓘ`; состояние editor-а не хранится отдельным mirror-config. SunFly Current Hero является command-level owner без второго debug renderer: его canonical binding живёт в root `World Recipe`, а Quick/Debug Map только проецируют тот же requested-state. Hero Start остаётся отдельной authored XYZ-точкой в этой же Folder и использует второй adapter, но не второй host.

### 6.1.4 Header Enable Contract

Runtime-система с основным `enable/enabled` регистрирует его через `addConfigEnableToggle(...)`:
- helper не ищет поле автоматически: одинаковое имя может означать весь объект, render pass, debug или внутренний эксперимент;
- `getEnabled` читает реальное состояние системы, `setEnabled` обязан пройти обычный apply/save/release путь владельца;
- отдельный master-флаг для header в config запрещён;
- кнопка `⏻` всегда находится слева от названия Folder; `ⓘ`, `D`, legend, Reset и ссылки остаются справа;
- канонический master `enable/enabled` показывается только кнопкой `⏻` в header и не дублируется checkbox-полем внутри Folder;
- если InputBinding уже создан для API-target, field-help или Quick-навигации, его обязательно передать в `sourceBinding`: helper скрывает только его представление, но сохраняет binding, config/JSON и внешнюю навигацию;
- если внешнего target нет, отдельную строку `addInput(..., "enable")` создавать не нужно: header работает прямо с каноническим config-полем;
- `tooltip` обязан коротко объяснять, какую runtime-систему создаёт, применяет или освобождает этот master, а не повторять слово `Enable`;
- выключенная Folder остаётся редактируемой: header меняет runtime, но не блокирует доступ к параметрам;
- `on` подсвечивается зелёным акцентом, `mixed` — янтарным, `off` остаётся нейтральным;
- Info, Debug, legend, Reset и Enable размещаются общим header-layout и не перекрывают заголовок.

Классификация переключателей:
- самостоятельный активный runtime-блок с собственным Folder обязан зарегистрировать header Enable;
- для простой связи `model + key` использовать `addConfigEnableBinding(...)`, чтобы не дублировать `get/set`;
- внутренние режимы (`jump_enabled`, `left_enabled`, `debug_map_enabled`, `surface_enabled`, `play`) остаются обычными полями, если у них нет собственной Folder и собственного жизненного цикла;
- имя `enabled` у UI-модели не делает поле master автоматически: переключатель режима вроде `Dirty Chunks / Full` обязан остаться обычным полем;
- Legacy-группа по умолчанию не регистрируется и не участвует в состоянии родителя;
- исключение — реально используемый legacy bridge, который всё ещё создаёт/удаляет runtime-ресурсы. Он регистрируется явно, а `Legacy` сохраняется в названии и Info;
- имя поля не является достаточным основанием: `enable`, `enabled`, `active` и `visible` всегда классифицируются по фактическому владельцу runtime.

Иерархия Enable:
- Folder с собственным master-контрактом показывает именно его состояние; optional children не делают master постоянно `mixed`;
- в header одной Folder допускается не более одной кнопки `⏻`;
- effective master — ближайший master по каждой ветви; обход этой ветви прекращается на первой Folder с собственным master;
- организационная Folder без master и без effective masters не показывает кнопку и не получает enable-подсветку;
- организационная Folder с одним effective master не показывает дублирующий `⏻`, но пассивно отражает его `on/mixed` цветом header;
- организационная Folder без master показывает управляющий агрегат только при двух и более effective masters;
- собственный master изменяет только runtime-gate владельца и не переписывает optional child-флаги: их выбранная конфигурация сохраняется при выключении владельца;
- родительский `off` запоминает реально включённых детей и выключает их;
- повторное включение восстанавливает только запомнённый набор;
- собственный master визуально использует обычную кнопку, агрегат — контурную; `mixed` остаётся янтарным, а tooltip агрегата сообщает число включённых masters;
- расчёт событийный, per-frame polling Folder/config запрещён.

Стандартный вызов:
```ts
addConfigEnableToggle({
    folder,
    getEnabled: () => config.enabled === true,
    setEnabled: (enabled) => component.setEnabled(enabled),
    tooltip: "Создаёт или освобождает основной runtime CloudField",
});

// Короткая форма для обычного config-флага:
addConfigEnableBinding({
    folder,
    model: config,
    key: "enabled",
    onChange: applyAndSave,
    tooltip: "Создаёт или освобождает основной runtime CloudField",
    sourceBinding: legacyEnabledBinding, // только если binding ещё нужен внешней навигации
});
```

### 6.1.5 Глобальный reset проекта и штатный JSON

Каждый проект и каждая лаборатория получают общий глобальный reset из framework:
- кнопка `↺` обязательна в header всего `Pane`, рядом с названием проекта;
- дублировать эту кнопку внутри папок запрещено;
- кнопка вызывает `BaseOptions.restoreProjectDefaults()` и не содержит отдельной project-specific логики;
- перед изменением данных обязательно показывается диалог `Сбросить настройки проекта к дефолту?` с выбором `Да/Нет`;
- `Нет` закрывает диалог без изменения runtime, localStorage и cookies;
- глобальный reset не заменяет локальные reset-кнопки из раздела 6.1.3.

Штатный default и варианты выбираются общим `Base → Tools → Saves`. Каждый target объявляет локальный build-time каталог:
```ts
const context = require.context("./", false, /\.json$/i);
static projectSaveCatalogLoader = () => createProjectSaveCatalog({
    context,
    directoryPath: "src/projects/example/saves",
    defaultFile: "v01.json",
});
```

Правила источника defaults:
- пустой каталог использует виртуальный code default;
- один catalog/default используется при первом seed, глобальном reset и Load;
- каталог является единственным источником defaults; legacy-мост `projectDefaultsLoader/projectSettingsFilePath` удалён (2026-07-24);
- JSON сначала загружается и проверяется, и только затем разрешается очищать текущий storage;
- отсутствующий или некорректный JSON является ошибкой: текущие сохранённые настройки должны остаться нетронутыми;
- динамический `require(jsonPath)` запрещён; локальный `require.context` должен содержать буквальную папку, видимую webpack;
- после успешного reset перезапускается только активная страница/приложение; dev-server и другие project bundles не перезапускаются.
- подробный контракт portable keys, namespace isolation и rollback находится в `../../base/settings/PROJECT_SAVE_CATALOG_RULES.ru.md`.

Удаление данных находится только в общей группе `Base → Tools`:
- отдельная команда `Удалить данные проекта` запрещена: её пользовательский сценарий покрывает верхний `↺` с восстановлением штатных defaults;
- `Удалить все данные Soulmine` удаляет зарегистрированные framework namespace и известные legacy namespace проектов/лабораторий;
- операция требует отдельного подтверждения `Да/Нет`;
- namespace лаборатории не должен начинаться с production namespace, иначе prefix-cleanup может затронуть соседнее приложение;
- прямой `localStorage.clear()` для project action запрещён.

### 6.1.6 Что считается Debug Contract

`D + DebugLegendItem[]` обязателен для world-space линий, точек, областей, объёмов и frustum.

Не подменять этим контрактом:
- shader/material debug mode, который заменяет итоговый render-channel;
- monitor/graph без world-space геометрии;
- обычный visual preview, являющийся частью настраиваемого результата.

Такие режимы остаются обычным input и получают `Info`, но не ложную цветовую legend world-debug.

### 6.1.7 Компактный выбор одного режима

Общий `TweakpaneStateManager` автоматически заменяет короткий статический
`addInput(..., { options })` на однострочный segmented-control:

- автоматически подходят 2–4 коротких варианта со значениями `string`, `number`
  или `boolean`, если текущее значение присутствует в списке;
- model, config key, `on("change")`, refresh, disabled/hidden и сохранение остаются
  у исходного `addInput`; меняется только view;
- длинные подписи, динамические списки, пять и более вариантов и custom `view`
  остаются обычным dropdown;
- `segmented: false` явно запрещает автозамену для конкретного input;
- `segmented: true` принудительно разрешает ряд из 2–6 вариантов, когда владелец
  осознанно проверил его читаемость;
- project/lab не создаёт локальный radio/segment-компонент и не переписывает
  обработчики каждого поля; общая реализация живёт в
  `TweakpaneSegmentedInput.ts`, а стили — в общем `styles/style.scss`.

## 6.2 Interval и MotionCurve

Проект сейчас использует `tweakpane ^3.1.2`, поэтому для input bindings применяется API `addInput(...)`.
Официальные примеры Tweakpane v4 могут показывать `addBinding(...)`; в текущей версии проекта это не основной API.

Interval-значение должно быть объектом:
```ts
{ min: number; max: number }
```

Стандартный вызов:
```ts
folder.addInput(config, "range", {
    min: 0,
    max: 1,
    step: 0.01,
});
```

Для interval-плагина обязательно должны быть подключены стили:
```scss
@import './../libs-extend/plugin-essentials-main/src/sass/_interval.scss';
```

Для функций плавности использовать общий `MotionCurve`:
- `addCustomBezierControl(...)` в GUI;
- `evalCurve(...)` только для нормализованного значения `0..1`;
- не применять одну и ту же curve повторно к микрошагу каждого кадра, если это создаёт двойной ease-in и визуальное залипание.

### 6.2.1 Общий редактор значений, диапазона и шага числа

Все редактируемые scalar number bindings, canonical interval `{ min, max }` и стандартные Point2D/Point3D bindings, созданные через `addInput(...)`, автоматически получают маленькую угловую кнопку `▾` через общий `TweakpaneStateManager`.

Контракт:
- проектные GUI не добавляют собственные редакторы диапазона/шага и не дублируют эту логику;
- `▾` остаётся маленьким элементом в правом углу числового input и не занимает отдельную колонку шириной с поле;
- у scalar popup содержит три независимые секции: реальные `Жёсткие границы Min/Max`, рабочий диапазон slider `От/До` и точный шаг `Δ`;
- у interval тот же popup дополнительно показывает точные значения `Min/Max` с кнопками `−/+`; обе границы используют один общий шаг и не получают два отдельных popup;
- у Point2D/Point3D один popup показывает точные координаты `X/Y[/Z]` с `−/+` и единый быстрый override шага; исходные axis-specific шаги и ограничения сохраняются, а локальный `↺` восстанавливает их для каждой оси;
- пользовательский диапазон меняет только масштаб полосы slider; `Жёсткие границы` отдельно меняют настоящие `min/max` binding, включая clamp прямого ввода и runtime-значения;
- быстрые `÷10`, `÷2`, `×2`, `×10` у диапазона меняют его верхнюю границу, а одноимённые кнопки в секции шага меняют только шаг;
- popup позволяет менять scalar, каждую границу interval либо каждую координату point на текущий шаг и независимо возвращать исходные hard min/max, диапазон либо шаг поля;
- `Применить` и Enter валидируют обе секции, сохраняют изменения и закрывают popup; `×` и Escape закрывают его без дополнительного изменения полей;
- исходный `step`, formatter и drag scale не меняются, пока пользователь не выбрал собственный шаг; constraint меняется только явным редактированием секции `Жёсткие границы`;
- пользовательские hard min/max, диапазон и шаг хранятся как project UI-state в `__tweakpane_ui_state__.numberInputs`, отдельно для стабильного пути поля; config/save персонажа от этого не разрастается;
- старое состояние `numberSteps` мигрирует в `numberInputs` при чтении без потери пользовательского шага;
- локальные `↺` удаляют только соответствующий hard-range/range/step override и не сбрасывают остальные секции;
- integer input с исходным целым `step >= 1` не получает дробный пользовательский шаг;
- секция диапазона доступна только для number/interval с реальным slider и конечными исходными `min/max`; у text-only scalar остаётся только редактор шага;
- у interval точные границы валидируются атомарно (`min <= max`) и применяются через его канонический binding, поэтому обычные `input/change`, normalization и save callbacks сохраняются;
- автоматический редактор применяется только к редактируемому scalar number, canonical interval или стандартному Point2D/Point3D; monitor, options/list, color, Vector4 и custom view не перехватываются;
- на одну Pane создаётся один общий popup без polling, timers и per-frame работы;
- адаптер к внутренним controller API Tweakpane 3 изолирован в `TweakpaneNumberIncrementEditor`; обращаться к этим internals из component GUI запрещено.

### 6.2.2 Live input и финальный commit

Для slider, interval и color во всех проектах действует общий контракт:
- событие `input` немедленно обновляет число/output и дешёвое runtime-представление значения;
- непрерывный runtime apply коалесцируется до одного вызова на animation frame;
- событие `change` применяет точное последнее значение, нормализует config и сохраняет его;
- `input` не пишет storage, не вызывает полную пересборку ресурсов и не перерисовывает весь внешний HUD;
- component API для такого контрола принимает явный `commit`: `applyPatch(patch, false)` для live preview и `applyPatch(patch, true)` для финального сохранения;
- если дешёвого preview нет, output всё равно обновляется непрерывно, а тяжёлая операция выполняется только на commit; скрывать задержку без объяснения запрещено.

Quick Control, project HUD и Tweakpane обязаны использовать один component apply/commit path. Нельзя делать live только в одном из интерфейсов, если оба редактируют одно поле.

## 6.3 Подписанный Section Blade внутри групп

Если одна Tweakpane-группа содержит несколько близких смысловых блоков, выбирать Section Blade или Folder по размеру блока:
```ts
addLabeledSectionBlade({
    folder,
    title: "Spatial budget",
    accent: GUI_META.accent,
});
```

Использовать подписанный Section Blade нужно, когда в одной группе смешиваются:
- базовые enable/threshold параметры;
- диапазоны и curve;
- реакция/тайминг;
- явно запрошенные runtime monitors/debug.

Правило:
- главный `enabled` компонента всегда принадлежит header-кнопке `⏻`; видимый checkbox внутри содержимого не создаётся и не переносится в `Appearance`, `Budget`, `Advanced` или другую Folder;
- второй принципиальный переключатель render-path (`screen pass`, `experimental`, `reference/optimized`) также должен быть виден на корневом уровне, если без него пользователь не может понять, почему эффект не рисуется;
- Section Blade разделяет только близкие блоки внутри одной группы и не создаёт лишний fold-state;
- блок из 1-3 тесно связанных параметров оформлять подписанным Section Blade, а не отдельным Folder;
- блок из 4 и более параметров оформлять обычным сворачиваемым `addFolder(...)`;
- независимо от количества параметров использовать Folder, если блоку нужен собственный fold-state, вложенные смысловые блоки, режимная изоляция или кнопки действий;
- по умолчанию активный `addConfigSectionBlade(...)` содержит только локальные `ⓘ`, `D`, цветовую легенду и `↺`; preset-кнопки, Apply/Generate/Load/Save и другие команды по умолчанию остаются внутри обычного Folder;
- исключение: если пользователь в текущем запросе прямо просит разместить кнопки, presets или другие команды в конкретном именованном blade, выполнить это через `explicitActions` у `addConfigSectionBlade(...)`;
- исключение `explicitActions` нельзя выводить из существующей разметки или распространять на соседние секции: без прямого запроса пользователя действует стандартное размещение команд в Folder;
- Folder нельзя заменять несколькими последовательными Section Blade ради визуальной компактности: это создаёт длинное нескладываемое полотно;
- обратное тоже запрещено: не создавать отдельную Folder для каждого соседнего блока; связанные `Shape`, `Motion`, `Morph` или `Memory` нужно собирать в одну большую Folder и разделять внутри подписанными Section Blade;
- для обычного component GUI поддерживать не более одного уровня вложенных Folder; второй уровень допускается только для самостоятельного subsystem с режимной изоляцией, а не ради визуального заголовка;
- `Map` — явное структурное исключение: после первой скрытой normal Folder
  `Chunks · Map` она содержит открытые direct sections `Editor Mode` и
  `Map Display`, затем одну collapsed Folder `Representation`. Map-owned
  Runtime Diagnostics и её live residency controls запрещены. Внутри
  `Representation` разрешён ровно один
  уровень collapsed owner Folder, динамически построенных из descriptor registry;
  дробить соседние controls на произвольные локальные Folder по-прежнему запрещено;
- `Presets` из нескольких обычных кнопок не требует отдельной Folder, если пользователь должен видеть эти действия сразу: использовать подписанный Section Blade и кнопки непосредственно под ним;
- явно запрошенный graph/monitor размещать в локальном `ⓘ` через `addConfigDescriptionList({ model, monitors })`, если пользователь не указал отдельный debug-блок;
- read-only status/evidence в основном содержимом оформлять monitor-строкой с явной
  подписью `read-only`, а не навсегда disabled `select`: внешний вид выбора обещает
  действие, которого нет. `select` допустим только при двух или более реально
  поддержанных вариантах и рабочем owner callback;
- режимный compatibility/legacy-блок, который реально используется только при
  выключенном новом режиме, скрывается вместе с пустой оболочкой `Advanced`, пока
  новый режим включён. Его config/runtime не удаляются до отдельной миграции saves
  и всех fallback-consumers;
- в основной вид группы оставлять параметры управления, которые пользователь реально крутит часто.
- скрытый Section Info не должен держать активные monitor timers: `addConfigSectionBlade(...)` создаёт их только пока локальный `ⓘ` открыт;
- Section Debug регистрируется в общей debug-иерархии: родительский `D` показывает mixed/on и управляет всем поддеревом, но полная легенда и Description остаются у локального разделителя;
- при выключенном локальном `D` его swatch-маркеры и таблица легенды скрыты; при включённом показывается до 10 цветов и `+N`;
- Reset разделителя сбрасывает только параметры этого смыслового блока; общий Reset большой папки не должен заменять локальные reset-границы;
- не рисовать разные варианты разделителя вручную: использовать `addLabeledSectionBlade(...)` для пассивного или `addConfigSectionBlade(...)` для активного разделителя;
- анонимный `addSeparator()` допускается только как совсем маленькая визуальная пауза, где подпись действительно ничего не добавляет.

Стандартный активный разделитель:
```ts
import { addConfigSectionBlade } from ".../base/tweakpane/TweakpaneSectionTools";

addConfigSectionBlade({
    folder,
    title: "Response",
    accent: GUI_META.accent,
    info: { items: RESPONSE_INFO },
    debug: { model: config.debug, key: "response", legend: RESPONSE_LEGEND, onChange },
    reset: { target: config.response, getDefaults: () => createDefaults().response, onReset },
});
```

Поля `model`, `monitors` и `includeGraphs` добавляются к `info` только для явно запрошенной диагностики; стандартный Section Blade не создаёт их автоматически.

Явно запрошенные действия в именованном blade:
```ts
addConfigSectionBlade({
    folder,
    title: "Presets",
    accent: GUI_META.accent,
    explicitActions: [
        {
            title: "Ref",
            tooltip: "Apply reference preset",
            onClick: applyReferencePreset,
        },
    ],
});
```

Этот вариант допустим только при прямом запросе пользователя на такое размещение.

## 6.4 Связанные canonical-проекции пространственных владельцев

Связанная секция принадлежит одному component owner и строится его публичным
builder-методом. Chunk-aware owner использует один `ChunkLayerControl`, один config,
один debug-state и один apply/save path для локальной Folder объекта и центральной
проекции `Chunks`. Это две проекции одного владельца, а не два runtime-а и не
mirror-config.

Обязательный контракт:

- Production Enable `⏻` находится только в корневой runtime Folder владельца.
  Обычная вложенная Folder `Chunks · <Owner>` не имеет собственного и не получает
  агрегирующий Enable. Центральная проекция `Chunks → <Owner>` также не дублирует
  Enable и показывает production-state только read-only строкой `Layer Status`;
- корневой header chunk-aware владельца следует порядку `[⏻][▦][ⓘ][↺]`.
  `▦` — visibility-toggle одной заранее созданной локальной canonical Folder. Он
  не является ссылкой, не прокручивает Pane, не вызывает focus, flash или navigation
  и не меняет fold-state родителей. Target физически является первым child owner-а,
  при старте полностью скрыт и не занимает место; первый клик делает его видимым и
  раскрытым, повторный полностью скрывает. Folder не уничтожается и не перестраивается,
  а `▦` остаётся active, пока она видима. Старый
  `addTweakpaneInlineFolderDrawer(...)`, service Folder, новый builder, config,
  debug-state или вторая GUI-проекция запрещены; используется общий
  `addTweakpaneCanonicalFolderToggle(...)` и обычный `folder.addFolder(...)`;
- в header каждой chunk Folder инструменты идут строго как
  `[legend][D][↺][ⓘ]`. Они строятся из единственных owner-owned debug
  config, legend, defaults и callbacks. Строка `D · trace` и отдельные checkbox-копии
  каналов внутри содержимого запрещены;
- локальная Folder не получает автоматически добавленную строку
  `↗ Чанк · <Owner>` и вторую кнопку `▦`. Переходы центральной проекции остаются
  отдельной навигационной возможностью coordinator-а и не входят в содержимое
  скрываемой canonical Folder;
- центральная проекция строится тем же builder-ом. Её header-ссылка `↗` возвращает
  к корневой Folder владельца; coordinator создаёт только Folder/tab/navigation и
  не повторяет labels, ranges, callbacks или `addInput(...)`;
- canonical порядок секций един:
  `Layer Status → Debug Display → Window Bands → Vertical LOD →
  Distribution / Generation → Quality → Edge Transition → Representation → Advanced`.
  Пустая секция не создаётся; уникальная owner-секция занимает ближайшее по смыслу
  место и не переименовывает общий канон;
- spatial capability задаётся самим owner-ом и не выводится из текущего output.
  `surface_shell` публикует canonical `Surface XZ Grid` и, при наличии, отдельную
  `Surface Vertical LOD Policy`; `volume_3d` публикует настоящую XYZ-grid со
  стабильными `(cellX, cellY, cellZ)`. `Owner Off`, нулевое число records/instances
  или ещё не созданный production buffer не означают `capability unavailable` и
  не выключают deterministic planned debug;
- `Window Bands` показывает полные нечётные окна. Всегда выполняется
  `near ≤ mid ≤ far ≤ preload`; внутренняя граница каждой зоны равна внешней
  границе предыдущей, поэтому зоны не пересекаются и не оставляют промежутков.
  Radius-based config продолжает хранить radius, но GUI показывает полный размер
  окна (`radius 6 → 13×13`);
- `Vertical LOD (Вертикаль)` у `surface_shell` создаётся только общим
  `createSurfaceVerticalLodSection(...)` как normal collapsed Folder. Header строго
  `[⏻][legend][D][↺][ⓘ]`: `⏻` использует `headerEnableFieldId` и напрямую меняет
  единственный owner-owned `SurfaceVerticalLodConfig.enabled`; локальный `D`
  привязан к отдельному owner-owned vertical debug field и является дочерним
  каналом. Корневой `Chunks D` остаётся parent master всего debug-поддерева.
  Пороги, hysteresis и smoothing читают тот же config и тот же apply/save path;
  mirror-config запрещён. Если owner не применяет `smoothing_s`, поле скрывается
  либо честно disabled с точной причиной;
- residency/quality labels, легенды и trace используют только
  `ChunkTierColors`: `Near=green`, `Mid/Fit=yellow`, `Far=red`,
  `Preload=purple`. Локальная HEX-палитра этих semantic tiers запрещена;
- canonical reference grid независима от active residency. Runtime grid нельзя
  замораживать, останавливать или переводить на debug-координаты ради картинки —
  этот запрет про runtime-решётку (residency, records, seeds), а не про
  презентационный слой trace. Для `surface_shell` continuous `WORLD_SCROLL`
  применяется transform-ом общего
  `ChunkLayerTraceView`; active bands обновляются только при смене focus cell
  либо config/topology revision. При неподвижной cell запрещены per-frame
  geometry recreation и GPU upload, а `D Off` не выполняет sampling/rebuild/update;
- `Hero Probe` — общее additive-поле секции Debug Display каждого настоящего
  chunk-aware владельца (Grass, Trees, Morph terrain, Surface Objects,
  IslandField, Wind Region Grid; CloudField и Map поле не получают). Поле
  создаётся только `createChunkTraceHeroProbeField(...)`; описание в ⓘ
  добавляет общий `CHUNK_TRACE_HERO_PROBE_INFO`. Owner не копирует текст и не
  создаёт локальный select;
- основной trace всегда остаётся на canonical world/content topology владельца.
  `Hero Probe = On` добавляет бледную копию ТОЙ ЖЕ topology около canonical
  Hero и не заменяет основной trace. Probe меняет только transform/opacity,
  переиспользует BufferGeometry владельца и не читает residency, retained
  records, seeds, lifecycle, Camera или frustum. Включение и движение Probe не
  входят в geometry state key и не вызывают GPU upload;
- boolean хранится в обычном debug-config владельца:
  `island_field_config → debug.hero_probe`,
  `world_wind_config → visualization.chunk_debug_hero_probe`,
  `morphMesh_config → lod.debug.hero_probe` и
  `environment.scatter.debug_hero_probe`,
  `gras_config → tree.camera_tiles.debug.hero_probe`,
  `world_visual_lab_config → trees.lod_debug_hero_probe`; default `false`.
  При migration старое значение
  `grid_anchor/debug_grid_anchor/lod_debug_grid_anchor/
  chunk_debug_grid_anchor === "hero"` становится `true`, но явно сохранённый
  новый boolean всегда имеет приоритет; legacy key после normalize/apply/save
  удаляется;
- поле входит в scope локального chunk `↺`, но НЕ является D-флагом и не входит
  в D-иерархию. Owner `D Off` скрывает и основной trace, и Probe. Оси:
  surface-owner копирует XZ-grid на Hero XYZ, но vertical policy/Focus Cell
  остаются на world trace; IslandField копирует полный XYZ trace; Wind
  сохраняет неподвижные authored Ground/Mid/Sky regions и добавляет отдельный
  low-alpha residency-window Probe около Hero;
- «Focus Cell» — общее поле Debug Display (подсветка клетки героя,
  `createChunkTraceFocusCellField(...)` + общий `CHUNK_TRACE_FOCUS_CELL_INFO`),
  default on, работает внутри owner `D` и не является D-флагом. Хранится в
  debug-config владельца (`show_focus_cell` / `debug_show_focus_cell` /
  `lod_debug_show_focus_cell`), входит в scope chunk `↺`. Цвет — только общий
  токен `CHUNK_TRACE_FOCUS_COLOR`; Wind сохраняет своё существующее поле
  `region_grid.debug.show_focus_cell` (оно помечает латченную residency-клетку);
- единые 4 зоны: D-trace каждого владельца показывает Near/Mid/Far/Preload.
  Отсутствующая в runtime зона рисуется inert (внешнее реальное окно + 2,
  альфа `CHUNK_TRACE_INERT_BAND_ALPHA`), а её строка в Window Bands —
  disabled с причиной `CHUNK_WINDOW_INERT_BAND_REASON`. Runtime-тиры и
  production-конфиги при этом не создаются; полоса и строка — только
  debug-презентация;
- «Effective» — общее поле Debug Display контракта «Зонирование от героя»
  (`createChunkTraceEffectiveField(...)` + общий `CHUNK_TRACE_EFFECTIVE_INFO`),
  default off, НЕ D-флаг. Красит полосы итоговой зоной от canonical Hero
  (max горизонтали по окнам и вертикали по порогам vertical-LOD; Out =
  Far-цвет с `CHUNK_TRACE_OUT_ALPHA`); перекраска — по state key. Хранится в
  debug-config владельца (`effective_zones` / `debug_effective_zones` /
  `lod_debug_effective_zones` / `chunk_debug_effective_zones`), входит в
  chunk `↺`. Независим от Hero Probe. У volume-владельцев (Island/Wind)
  поле disabled с причиной «окна уже объёмные — зонирование в residency»;
- канонический порядок полей Debug Display:
  `Trace Height Offset → Hero Probe → Focus Cell → Effective`, затем
  уникальные owner-поля;
- Focus Cell у surface-владельцев дополнительно рисует вертикальную колонну
  до canonical-высоты героя и полупрозрачный дубль бокса на этой высоте
  (transform-only, включается вместе с полем);
- read-only строки `Vertical LOD` / `Altitude, cells` живут в Layer Status
  каждого surface-владельца (`definition.statusRows`); DOM обновляется только
  при смене текста значения;
- локальный `↺` секции `Vertical LOD` возвращает пороги/hysteresis/smoothing
  к дефолтам, но СОХРАНЯЕТ текущий `enabled`: сброс master-гейта выглядел бы
  как «LOD не работает» и не является ожиданием локального Reset (общая
  реализация в `createSurfaceVerticalLodSection`);
- уникальные owner-поля Debug Display (например, Island
  `inner_lattice: off | near | all` — клеточная разлиновка ГРАНЕЙ окон)
  объявляются через `debug.extraFields`
  того же `ChunkLayerControl` и рендерятся после общих полей; локальные копии
  секции запрещены;
- глобальная owner-less `Hero Lattice`, отдельный `hero_lattice_config` и
  standalone chunk-grid Folder запрещены. Hero не владеет topology: Probe
  доступен только внутри `Chunks · <Owner>` и наследует реальные окна,
  размеры, оси, цвета и reset этого владельца;
- Vertical D рисует XY/ZY cross-section реальных near/fit/far thresholds и
  `Policy Bounds`: отдельную 12-рёберную призму каждого tier с его собственным
  XZ footprint. Грани, диагональная паутина и fake XYZ cells запрещены;
- `Edge Transition` перечисляет точные реально обслуживаемые границы
  (`External Enter/Leave`, конкретные LOD Handoff, `Outer Edge Fade` и т. п.).
  Обобщённый `Blend`, скрывающий разные переходы, и control несуществующего
  перехода запрещены;
- `Representation` единообразно показывает `ownerId/layerId`, `spatialType`,
  `maximumSupportedLodCount/index`, активный LOD, `Production`, `Simplified`,
  `Schematic`, availability/unavailable reason и runtime evidence. Selector
  допустим только если owner публикует настоящую apply/commit/save capability;
  фиктивные force/preview режимы из одного лишь LOD count запрещены. `Owner Off`
  или zero output не скрывают capability: unavailable допустим только по
  owner-authored причине отсутствия самой capability/source;
- config object и его вложенные объекты не заменяются после создания bindings:
  normalize/reset работают in-place. Локальный chunk Reset сбрасывает только
  spatial/chunk параметры владельца, а не весь runtime-owner;
- canonical и объектная Folder используют один accent из `*GuiMeta.ts`; все
  navigation handles освобождаются вместе с GUI owner-а;
- новая owner-кнопка `CHK` в QuickPanel ради навигации запрещена. Существующий
  общий Quick `CHK` остаётся короткой проекцией того же snapshot/actions;
- `Map` является исключением по владению runtime: её корневой header получает
  `▦` того же общего helper-а, который показывает единственную заранее созданную,
  первую и изначально скрытую normal Folder `Chunks · Map`. В ней находятся
  document/page topology, trace и связанные monitors; production Enable, переход
  в центральные `Chunks`, второй config/runtime/lifecycle запрещены. Header
  `Chunks · Map` следует `[legend][D][↺][ⓘ]`, а `D` управляет только authored
  document/page trace;
- runtime `Surface XZ Grid` принадлежит owner `Chunks D`; authored schematic
  принадлежит `Map → Representation D`. Эти каналы могут переиспользовать
  owner-authored canonical source и semantic colors, но не один debug binding,
  renderer или lifecycle;
- `CloudField` остаётся `fullscreen_field`: локальная Folder `Cloud Intervals`
  показывает demand/visibility/quality/Representation без выдуманных
  Near/Mid/Far и без центральной production chunk-вкладки. Корневой `▦`
  показывает/полностью скрывает эту уже существующую normal Folder, а её header имеет обязательный порядок
  `[legend][D][↺][ⓘ]`: легенда описывает существующий `screen_bounds_debug` и
  находится слева от `D`, отдельная fake residency/LOD palette не создаётся;
- две ручные версии controls, перенос DOM/`FolderApi` между родителями и отдельный
  coordinator-config запрещены.

После скрытой `Chunks · Map` World Map имеет компактный фиксированный каркас:
открытые direct sections `Editor Mode` и `Map Display`, collapsed Folder
`Representation`. Map-owned Runtime Diagnostics, live residency scan и zones/records
geometry отсутствуют; production evidence остаётся у владельцев и в read-only строках
`Representation`. `Representation` создаёт collapsed owner Folder для каждого
зарегистрированного descriptor-а, включая будущих owners, без ручного whitelist.
Owner Folder использует `[legend][D][↺][ⓘ]`; title/header owner-а выполняет штатный переход к canonical owner,
а channels и Representation/evidence находятся только внутри раскрытой Folder.
Родительская Folder `Representation` использует
`[aggregate legend][aggregate D][↺][ⓘ]`. Она регистрирует обычный debug scope поверх
дочерних Map bindings и не получает собственного persisted master-флага. Aggregate
`D` показывает `Off / Mixed / On`, управляет только доступными дочерними Map `D`,
немедленно обновляется от дочернего binding и исключает unavailable bindings из
счётчика и каскада без изменения их requested state. Локальный
`propagateToAncestors: false` у owner Folder Map запрещён. Aggregate legend дедуплицирует
metadata каналов существующих authored sources и не заводит вторую палитру; при Off
она остаётся видимой muted по Map-исключению. Scoped Reset `Representation` применяет
изменения in-place и сбрасывает только descriptor Map `D`, masks каналов к source
`defaultEnabled`, Morph Map presentation и Wind Map vector scale/thickness. Он не
меняет Editor Mode, Map Display/stack/lift/spacing, `Chunks · Map`, production Enable
или runtime owner `D`.
Для Map это намеренное исключение поведения легенды: она остаётся видимой слева от
`D`, при `D Off` приглушается, а при unavailable становится disabled/muted с точной
причиной. Map `D` является только master отображения authored map-слоя этой группы и
не читает/не меняет production Enable или owner `D`. Названия каналов, цвета и
описания переиспользуются из owner metadata, но master-state Map хранится независимо.
Availability никогда не записывает `false` в этот master-state: она меняет только
effective visibility и disabled-состояние.

Каждая owner Folder Map получает legend channels из нейтрального authored-source,
а не из второй Map-таблицы цветов/описаний. Map хранит плоскую маску по стабильному
`ownerId/layerId/channelId`; строка legend и renderer читают один binding. Section
`D` является master и не стирает маску при Off/unavailable. Недоступный channel
показывает точную русскую причину, но English/technical label остаётся первичным.

`Map Display` хранит identity-preserving `layer_stack_enabled`,
`layer_lift_cells`, `layer_spacing_cells`. Значения выражены в canonical base cells
и меняют только presentation Y. Fold Map/Pane останавливает только GUI DOM refresh:
он не выключает уже выбранную Map geometry. Map/Production view, Section D Off и
channel Off обязаны прекращать source enumeration/sampling независимо от fold-state.

Строки `Representation` карты располагаются только внутри соответствующей collapsed
owner Folder в `Map → Representation`, читают provider snapshot live и не создают
production Enable. Названия Folder/Section/полей следуют `English primary` из
раздела 2.1; русский используется для пояснения сложного смысла и точной причины
недоступности, но не заменяет технические labels. Обновление выполняется по owner/map
событию либо через лёгкие monitor bindings; пересобирать `ChunkLayerControl`, Folder
или вызывать полный `Pane.refresh()` каждый кадр запрещено. DOM-строки и swatches
обновляются только при смене revision/evidence либо не чаще `map.refresh_interval_s`;
при выключенной Map или закрытой Folder DOM не обновляется. При `Show disabled layers`
Off authored-слой выключенного production-owner скрыт; при On он показывается muted
только если deterministic source реально доступен. Отсутствующий source остаётся
disabled с точной причиной и не заменяется fake geometry.

Стандартный вызов:

```ts
const localChunks = visualFolder.addFolder({
    title: "Chunks · Morph",
    expanded: true,
});
owner.addChunkLayoutGui(localChunks);

addTweakpaneCanonicalFolderToggle({
    folder: visualFolder,
    target: localChunks,
});

const centralChunks = morphPage.addFolder({
    title: "Chunks · Morph",
    expanded: true,
});
owner.addChunkLayoutGui(centralChunks);

addTweakpaneFolderLink({
    folder: centralChunks,
    target: visualFolder,
    targetAncestors: visualAncestors,
    title: "↗",
    tooltip: "Open MorphMesh settings",
});
```

### 6.4.1 Каноническая камера лаборатории

Любая лаборатория на `BaseApp` получает единственную каноническую группу
`Base → Development Camera`. Она владеет camera enable, Orbit, keyboard capture,
speed, boost, follow/focus/reset, vertical axis и сохранением camera state.

- локальные Folder `Camera Drive`, `Flight Camera`, `Lab Orbit` и копии
  `enabled/speed/boost` запрещены;
- лаборатория не создаёт второй `OrbitControls`, window key listeners, FPS/Tools
  owner или отдельный camera save;
- production-specific GUI содержит только capability-настройки: например,
  `Probe integration → fixed_world/follow_probe`, но не повторяет параметры Base;
- probe/actor adapter публикует anchor/up/reset/handoff или camera velocity и не
  становится владельцем camera/input/config Base;
- при `captureInput=true` gameplay input владельца отключается через общий hook;
  при play-режиме Development Camera выключается либо освобождает keyboard capture;
- выключенная capability показывает штатный disabled/availability reason или
  zero/no-op state без локального polling и скрытой кадровой работы;
- ссылки из object/probe Folder ведут к канонической Base-группе через общий
  target/navigation API; её bindings, labels и callbacks вручную не копируются.

Специализированная игровая камера (например, HeroCamera) остаётся production-owner
конкретного актора. В Hero Lab она является вторым режимом только при наличии Hero:
Studio/Inspect принадлежит Development Camera, Motion/Play — HeroCamera. Переключение
выполняется одним handoff, и только активный режим захватывает camera/gameplay input.
HeroCamera не переносится в лаборатории без Hero и не подменяет общую Development Camera.

Hero Lab не создаёт локальную `Camera Ownership` Folder. Стабильная проекция
`Quick CAM` остаётся смонтированной и в Studio, и в Motion: без production Hero
она disabled с точной причиной, а при появлении Hero переключает тот же
`CameraCoordinator`. Скорость, boost, Orbit и pose остаются только в Base.

## 6.5 Связанные числовые поля

Если локальное число по умолчанию должно повторять canonical-число из другой группы, скрытая ссылка в runtime запрещена. Используется `linkTweakpaneNumberBindings(...)`:
- оба числа остаются обычными numeric inputs в группах своих владельцев;
- состояние связи хранится явно в config и попадает в save;
- изменение source обновляет target только при включённой связи;
- ручная правка target отключает связь и сохраняет локальное значение;
- `↺` у target восстанавливает связь и копирует текущее source-значение;
- `↗` раскрывает цепочку Folder, прокручивает и подсвечивает source input;
- физика читает собственный target/config своего owner, а не обращается скрыто к чужой группе;
- helper работает только по событиям bindings и не создаёт monitor, interval, observer или per-frame update.

Linked number применяется для координации длительностей, порогов или масштабов, но не подменяет контракт между runtime-системами. Если значения принадлежат разной физике и не должны совпадать, они остаются независимыми без link-state.

## 6.6 Canonical interval и ссылки на его границы

Если два числа описывают левую и правую границы одного физического окна, они хранятся одним canonical interval `{ min, max }`. Два отдельных scalar-поля для такого окна запрещены: иначе одно из них неизбежно превращается в скрытый ограничитель другого.

Обязательный контракт:
- interval имеет одного component owner, одно место сохранения и один основной range input;
- основной range input автоматически получает общий угловой `▾`: в нём редактируются точные `min/max`, масштаб slider и общий шаг; локальные endpoint-popup и дублирующие min/max controls запрещены;
- runtime читает `min` и `max` только из этого interval, без второго clamp на значение из другой группы;
- `min <= max` обеспечивается самим interval и нормализацией config;
- если другой группе нужна одна граница, она показывает numeric reference на тот же объект через `linkTweakpaneIntervalEndpointReference(...)`, а не создаёт копию;
- ссылка визуально помечается `min↗` или `max↗`, раскрывает canonical Folder, прокручивает к interval и подсвечивает его;
- изменение reference редактирует ту же границу и обновляет canonical range по событию; monitor, timer, observer и per-frame sync запрещены;
- reset принадлежит владельцу interval. Reset зависимой группы не должен незаметно сбрасывать canonical границу;
- старые раздельные ключи допускаются только как входы миграции save и не записываются обратно в актуальный config.

Пример:
```ts
const heightRangeBinding = landingFolder.addInput(config.landing, "height_range", {
    min: 0,
    max: 5,
    step: 0.001,
});
const minReference = animationFolder.addInput(config.landing.height_range, "min", {
    label: "land_h",
    min: 0,
    max: 5,
    step: 0.001,
});
linkTweakpaneIntervalEndpointReference({
    referenceBinding: minReference,
    sourceBinding: heightRangeBinding,
    rangeModel: config.landing.height_range,
    endpoint: "min",
    sourceAncestors: [motionFolder, landingFolder],
});
```

Если числа относятся к разной физике и лишь иногда должны совпадать, объединять их в interval нельзя. Для них остаются независимые owners и явный persisted link-state из раздела 6.5.

## 7. Что значит “дешёвый debug”

Debug считается дешёвым, если:
- не требует дополнительных render target;
- не добавляет постоянный per-frame heavy pass;
- не создаёт новые большие текстуры;
- создаёт только маленький gizmo или пару monitor-полей;
- отключается простым условием.

Для релизной сборки предпочтительно:
- хранить debug-объекты один раз;
- только переключать их `visible`;
- обновлять их только при активном debug.

## 8. Что делать с техническими параметрами

Технические параметры нельзя оставлять как:
- `uTest_1`
- `uTest_2`
- `uTest_3`

Даже если uniform не переименован в shader, в GUI они должны иметь:
- человекочитаемый label;
- отдельную группу;
- Field Help, который объясняет роль конкретного поля;
- локальный `Info`, который объясняет общую связь технической группы без повторения каждого uniform.

Пример:
- `time_scale`
- `noise_bias`
- `wind_amp`

## 9. Где хранить metadata

Описание GUI не должно раздувать один большой класс.

Правильно:
- выносить descriptions и debug-metadata в отдельный `*GuiMeta.ts`;
- хранить runtime-логику preview отдельно от метаданных;
- docs по правилам хранить в отдельном `*_RULES.md`.
- структуру `Config + GuiMeta` фиксировать в [CONFIG_META_RULES.md](./CONFIG_META_RULES.md).

Неправильно:
- держать десятки строк описаний прямо внутри основного runtime-класса;
- смешивать GUI-тексты, физику trail и debug-preview в одном большом файле.
