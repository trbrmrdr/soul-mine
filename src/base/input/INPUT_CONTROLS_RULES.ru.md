# Общий Input / Touch Controls

Этот каталог содержит переиспользуемый ввод Soulmine. Он подключается к
приложению через composition и не наследует физику, героя или камеру конкретной
игры.

Webcam tracking кистей, pose snapshot и виртуальный joystick описаны отдельно в
`HAND_TRACKING_RULES.ru.md`; этот профиль обязателен при изменении файлов
`src/base/input/hand/*` или панели `Base / Hand Tracking`.

## Владельцы

- `AppInputRouter` объединяет зарегистрированные source-adapter в один
  стабильный frame snapshot и сам не читает конкретное устройство.
- `TouchControls` владеет только DOM, pointer-жестами и touch-source роутера.
- Проектный adapter определяет смысл actions, их доступность и связь с физикой.
- `GameHudRoot` является единственным fixed-root игрового HUD приложения.
- `VisualViewportState` является общим событийным источником размеров iOS
  `visualViewport` и CSS variables.
- `InputExclusionRegistry` хранит интерактивные DOM-корни, ввод по которым не
  должен одновременно управлять сценой или камерой.

Физические правила нельзя вычислять в Touch UI. Например, готовность Boost,
возможность Double Jump или состояние Grounded возвращает владелец движения, а
HUD только применяет `enabled / active / progress / label`.

## Базовое подключение

```ts
const input = new AppInputRouter();
const hud = new GameHudRoot();
const touch = new TouchControls({
    hud,
    router: input,
    interactionTarget: canvas,
    settings: app.touchControlsSettings,
    displayMode: "AUTO",
    actions: [
        {
            id: "primary",
            slot: "PRIMARY",
            label: "Takeoff (Взлёт)",
            pressAction: "jump",
            holdAction: "ascend",
        },
        {
            id: "dive",
            slot: "SECONDARY",
            label: "Dive (Пике)",
            holdAction: "descend",
        },
        {
            id: "boost",
            slot: "TERTIARY",
            label: "Boost (Ускорение)",
            pressAction: "boost",
        },
    ],
});
```

`interactionTarget` — gameplay surface, обычно canvas. Когда контекстный
TouchControls видим, он является единственным владельцем touch на этой поверхности:
legacy touch-drag и pinch камеры выключаются, mouse drag и wheel сохраняются.
Canonical `BaseOptions.base.touchControls.mode` задаёт порядок ролей, а не
физику проекта: в `FLIGHT` первый свободный pointer принадлежит движению, второй
камере; в `CAMERA` порядок обратный. Pinch в dual-stick режиме не существует.

Один раз за игровой кадр приложение вызывает `input.sample()`. Возвращаемый
объект стабилен и не аллоцируется заново. `lookYawDelta`, `lookPitchDelta` и
`zoomDelta`, `compositionPanXDelta` и `compositionPanYDelta` после `sample()`
считаются потреблёнными. Composition pan имеет независимого owner source и не
смешивается с look или movement. Actions используют
монотонные `pressId / releaseId`, поэтому короткий tap между двумя кадрами не
теряется.

XR регистрируется как `exclusiveWhenActive: true`. Пока XR source активен,
другие зарегистрированные source не подмешиваются. Для неэксклюзивных
источников движением и look владеет source с большим priority, затем более
свежий input; оси разных устройств не складываются.

В текущем SunFly через router проходят Touch и XR. Keyboard остаётся отдельным
каналом (поэтому exclusive XR его пока не блокирует), но DOM-события принадлежат
единственному framework `Keyboard`, созданному `BaseApp`. `BaseHero`
подписывается на него и не создаёт второй `keydown/keyup` listener. При поздней
инициализации Hero framework передаёт удерживаемые клавиши и один недавний edge,
поэтому первый `Space` во время loader не теряется. Выключение development
camera останавливает только её движение и не очищает физическое состояние
клавиш проекта.

`Hero` является единственным владельцем `AppInputRouter.sample()` в кадре
SunFly. Добавлять второго sampler, который раньше времени потребит look/zoom
delta, запрещено. `BaseApp` единым reset очищает framework Keyboard, все
router-source и Hero state при blur, pagehide и hidden document. Проектные
дубли этих lifecycle-listener запрещены. `keydown` по текстовому полю
игнорируется, но `keyup` всегда освобождает уже зажатую клавишу, даже если фокус
успел перейти в input. Принятый gameplay `Space` отменяет browser default, чтобы
старт не прокручивал страницу и не активировал оставшуюся в фокусе GUI-кнопку.

Глобальные runtime-hotkey регистрируются через приоритетный consumable command
того же framework `Keyboard`; второй `document/window keydown` запрещён. Команда
actor input камеры использует aliases `` ` / ~ / [ / ] / ' ``, потребляет
keydown/keyup только когда capability доступна, игнорирует repeat и текстовые
поля. Если capability отсутствует, Hero view зафиксирован либо Map simulation
на паузе, событие не перехватывается.

## Touch layout

- Canonical `base.touchControls.deviceMode` имеет значения `auto | desktop |
  touch` (default `auto`): auto использует только `matchMedia('(pointer:
  coarse)')` или `navigator.maxTouchPoints > 0`, desktop всегда скрывает HUD,
  touch всегда показывает. Размер viewport и resize окна на выбор не влияют.
- Component-level `displayMode: OFF` выключает и нейтрализует source; `ON`
  форсирует HUD только при пользовательском `deviceMode: auto`.
- Action-кнопки постоянно видимы в верхней части HUD, пока TouchControls включён.
  Недоступное действие остаётся на месте в disabled-состоянии, чтобы раскладка
  не прыгала между Takeoff, Jump, Dive и Boost.
- Правая закладка переключает `FLIGHT / CAMERA`, сохраняет выбор в canonical
  BaseOptions и перед сменой нейтрализует активные pointer. Она не занимает
  action-slot и не переключает игровые режимы камеры проекта.
- В `FLIGHT` первый свободный pointer создаёт movement joystick точно под
  пальцем, второй — camera joystick. В `CAMERA` первый создаёт camera joystick,
  второй — movement joystick.
- Camera joystick является rate-stick: нормализованное отклонение задаёт
  угловую скорость камеры каждый кадр, а не drag/trackpad.
- Доступны четыре стабильных action-slot:
  `PRIMARY / SECONDARY / TERTIARY / UTILITY`.
- Project-adapter передаёт пользовательские подписи в формате
  `English primary (Русское напоминание)`. Общий компонент не переводит и не
  переименовывает действия сам.

Каждый pointer закрепляется за одним владельцем: `movement`, `camera`,
`composition` или конкретной action-кнопкой. `composition` захватывается только
вторым быстрым tap-and-hold рядом с первым tap и до release отправляет
нормализованный screen-delta через `AppInputRouter`. Используются Pointer Events и `setPointerCapture`;
отпускание одного пальца не сбрасывает остальные и никогда не меняет роль
оставшегося. Pointer по видимой action-кнопке имеет приоритет над camera-stick;
disabled action тоже поглощает свой touch, но не отправляет команду. Третий и
последующие свободные pointer пока игнорируются.

Movement и camera rings заранее созданы в DOM, но показываются только на время
собственного pointer. Actions и mode-закладка создаются один раз и живут всё
время видимости TouchControls. Blur, pagehide, hidden document, смена режима,
`OFF` и dispose обнуляют всех владельцев.

## Общие размеры

Единственный canonical config находится в `BaseOptions.base.touchControls`:

- `deviceMode` — выбор устройства: `auto`, `desktop` или `touch`;
- `mode` — роль первого касания: `FLIGHT` или `CAMERA`;
- `joystickSize` — общий диаметр movement/camera joystick;
- `actionButtonSize` — диаметр главной action-кнопки, остальные slots получают
  пропорциональный размер.

Редактор находится в `Base / Touch Controls (Сенсорное управление)`. Per-app
`TouchControlsSettings` хранит ссылку на тот же config и событийно обновляет CSS
variables; копии project/character config и per-frame polling запрещены.

## DOM и производительность

- `GameHudRoot`, оба joystick, mode-закладка и action-кнопки создаются один раз.
- Если внешний редактор перекрывает нижнюю часть игрового viewport,
  `GameHudRoot.trackRightObstacle()` читает его реальный DOM-rect через
  `ResizeObserver` и задаёт общий right inset. Per-frame измерения и списки
  device presets для этого запрещены.
- Debug Map, Quick Controls, TP-меню и другие панели регистрируют свои реальные
  прямоугольники через `GameHudRoot.trackTouchObstacle()`. Первый touch внутри
  blocking-области не создаёт joystick; постоянные actions и mode-закладка ищут
  ближайшее свободное место и не исчезают после окончания touch-сессии.
- Игровой цикл не вызывает render/innerHTML и не перестраивает DOM.
- `setActionState()` меняет только отличающиеся class/ARIA/CSS values; progress
  квантуется до одного процента.
- `VisualViewportState` коалесцирует resize/scroll через один
  `requestAnimationFrame` и не выполняет per-frame polling.
- Несколько lease/subscriber общего `VisualViewportState` допустимы, но
  fixed/CSS viewport-root приложения остаётся один — `GameHudRoot`.
- Root использует `pointer-events: none`; свободные касания принимает gameplay
  `interactionTarget`, а реальные action-кнопки принимают собственные pointer.
- Blur, pagehide, hidden document, `OFF` и `dispose()` обязаны освобождать
  pointer capture и обнулять held/axes.

## Exclusion roots

`GameHudRoot` регистрируется через `inputExclusionRegistry.register(root)` один
раз; его дочерние role отдельно не регистрируются. Другие внешние HUD-root также
регистрируются целиком. Tweakpane уже распознаётся через
`BaseOptions.isGuiTarget`. Camera wheel, legacy pointer и gameplay pointer перед
захватом проверяют exclusion. Для областей, которые визуально заняты, но имеют
`pointer-events:none`, дополнительно используется `trackTouchObstacle()`.
Одного `stopPropagation()` недостаточно: capture-listener может выполниться
раньше HUD.

## Lifecycle

Освобождение выполняется в обратном порядке:

```ts
quickControls.dispose();
touch.dispose();
motionHud.dispose();
hud.dispose();
input.dispose();
```

Каждый source, viewport acquisition, exclusion registration и HUD mount имеет
идемпотентный release/dispose. Долгоживущие listeners после dispose запрещены.

## Подключение новых игр и лабораторий

- Интерактивный проект на `BaseApp` использует общие `AppInputRouter`,
  `GameHudRoot`, `TouchControlsSettings` и `TouchControls`; копировать DOM,
  pointer-router или CSS сенсорного управления в проект запрещено.
- Project-adapter передаёт только список action-descriptor и обновляет их
  `visible / enabled / active / progress`. Физическую доступность действия
  вычисляет владелец персонажа или инструмента.
- Если проекту не нужна камера или движение, соответствующую роль можно
  выключить через публичный API, но базовые два режима и lifecycle остаются
  общими.
- Конкретная камера потребляет `lookYawDelta / lookPitchDelta`, а движение —
  `moveX / moveZ`; временная композиция может отдельно потреблять
  `compositionPanXDelta / compositionPanYDelta`. TouchControls не знает focus,
  spring arm, коллизии, массу, скорость или правила персонажа.
- Временная блокировка gameplay, например захват `Development Camera`, выполняется
  через `TouchControls.setInputEnabled(false)`: active pointer нейтрализуются,
  source исключается из router, а выбранный `FLIGHT / CAMERA` не сбрасывается.
- Режим разработки follow-camera не возвращает управление transform в debug
  renderer. Внешней scene-camera владеет один development-controller: он читает
  actor anchor и переносит camera position вместе с OrbitControls target на один
  world-delta. Так observer сохраняет ручные orbit/radius, но едет за персонажем.
  Полностью свободный `Off` этот follow отключает. `AppInputRouter` переносит
  только composition delta и не знает actor anchor либо режим камеры.
- При camera input общий `shift boost` применяется как к WASD-перемещению, так
  и к wheel zoom `ControlCamera`. При actor input внешний observer этот boost не
  применяет: Shift остаётся временным remote-control игрового camera rig.
