# Общий Input / Touch Controls

Этот каталог содержит переиспользуемый ввод Soulmine. Он подключается к
приложению через composition и не наследует физику, героя или камеру конкретной
игры.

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
    lookTarget: canvas,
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

`lookTarget` передаётся только если этот TouchControls является единственным
владельцем screen-look и pinch. В SunFly параметр намеренно не передаётся:
однопальцевая orbit принадлежит `BaseHero`, а pinch — `HeroCameraSpringArm`.

Один раз за игровой кадр приложение вызывает `input.sample()`. Возвращаемый
объект стабилен и не аллоцируется заново. `lookYawDelta`, `lookPitchDelta` и
`zoomDelta` после `sample()` считаются потреблёнными. Actions используют
монотонные `pressId / releaseId`, поэтому короткий tap между двумя кадрами не
теряется.

XR регистрируется как `exclusiveWhenActive: true`. Пока XR source активен,
другие зарегистрированные source не подмешиваются. Для неэксклюзивных
источников движением и look владеет source с большим priority, затем более
свежий input; оси разных устройств не складываются.

В текущем SunFly через router проходят Touch и XR. Keyboard пока остаётся
прямым legacy-вводом `BaseHero` до отдельной безопасной миграции; поэтому
exclusive XR сейчас не блокирует legacy Keyboard. `Hero` является единственным
владельцем `sample()` в кадре SunFly. Добавлять второго sampler, который раньше
времени потребит look/zoom delta, запрещено.

## Touch layout

- `AUTO` показывает HUD при coarse pointer, `navigator.maxTouchPoints > 0` или
  ширине visual viewport до `1100 px`. Последнее условие позволяет проверять
  телефон/iPad обычным resize браузера.
- `ON` принудительно показывает HUD, `OFF` выключает и нейтрализует source.
- `LEFT / RIGHT` задаёт сторону joystick; actions автоматически переходят на
  противоположную сторону. Выбор сохраняется глобально в
  `soulmine.touch-controls.handedness.v1`.
- Доступны четыре стабильных action-slot:
  `PRIMARY / SECONDARY / TERTIARY / UTILITY`.
- Project-adapter передаёт пользовательские подписи в формате
  `English primary (Русское напоминание)`. Общий компонент не переводит и не
  переименовывает действия сам.

Каждый pointer закрепляется за одним владельцем: `joystick`, конкретной action
кнопкой или `look`. Используются Pointer Events и `setPointerCapture`; отпускание
одного пальца не сбрасывает остальные. Только два свободных look-pointer
образуют pinch. Пальцы joystick и actions в camera pinch не участвуют.

## DOM и производительность

- `GameHudRoot`, joystick и action-кнопки создаются один раз.
- Если внешний редактор перекрывает нижнюю часть игрового viewport,
  `GameHudRoot.trackRightObstacle()` читает его реальный DOM-rect через
  `ResizeObserver` и задаёт общий right inset. Per-frame измерения и списки
  device presets для этого запрещены.
- Игровой цикл не вызывает render/innerHTML и не перестраивает DOM.
- `setActionState()` меняет только отличающиеся class/ARIA/CSS values; progress
  квантуется до одного процента.
- `VisualViewportState` коалесцирует resize/scroll через один
  `requestAnimationFrame` и не выполняет per-frame polling.
- Несколько lease/subscriber общего `VisualViewportState` допустимы, но
  fixed/CSS viewport-root приложения остаётся один — `GameHudRoot`.
- Root использует `pointer-events: none`; только реальные controls принимают
  pointer input.
- Blur, pagehide, hidden document, `OFF` и `dispose()` обязаны освобождать
  pointer capture и обнулять held/axes.

## Exclusion roots

`GameHudRoot` регистрируется через `inputExclusionRegistry.register(root)` один
раз; его дочерние role отдельно не регистрируются. Другие внешние HUD-root также
регистрируются целиком. Tweakpane уже распознаётся через
`BaseOptions.isGuiTarget`. Camera wheel, pinch, canvas-look и gameplay pointer
перед захватом проверяют exclusion. Одного `stopPropagation()` недостаточно:
capture-listener может выполниться раньше HUD.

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
