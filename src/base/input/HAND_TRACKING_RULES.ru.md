# Base Hand Tracking

`src/base/input/hand` — общий webcam hand-tracking слой Soulmine. Он принадлежит
`BaseApp`, поэтому панель и screen-space overlay доступны проектам и
лабораториям без копирования кода SunFly.

## Контракт владельцев

- `HandTrackingRuntime` единолично владеет `MediaStream`, скрытым video,
  MediaPipe `HandLandmarker`, inference scheduler и последним immutable frame.
- `HandTrackingOverlay` только читает runtime snapshot и рисует video,
  21 landmark, skeleton, finger/palm vectors и состояние joystick.
- `HandPoseCapture` записывает burst стабильных descriptors и возвращает
  versioned JSON-safe template. Raw webcam frame не сохраняется.
- `HandPoseGate` отвечает за dwell, enter/exit hysteresis и loss grace.
- `HandJoystickMapper` фиксирует neutral при arm и переводит положение/наклон
  ладони в stick-like movement и camera-look rates.
- `HandTrackingController` связывает runtime, overlay, pose и один source
  `AppInputRouter`. Он не вызывает `inputRouter.sample()`.

Прямо менять transform героя или камеры из tracker запрещено. Проектный
consumer остаётся владельцем физики и camera rig.

## GUI

Каноническая панель находится в отдельной папке `Base / Hand Tracking`. Это
input-фича; она не вкладывается в camera-группу и не получает camera ownership.

- `Tracking` явно запрашивает webcam permission и запускает inference.
- `Debug overlay` не включает input: landmarks можно настраивать при полностью
  выключенном joystick.
- `Joystick` разрешает только router source. При его включении Tracking может
  запуститься тем же пользовательским действием.
- `Require pose` переключает quick-test любой стабильной рукой и сохранённый
  pose template.

Tracking и Joystick являются session-scoped и сбрасываются при новой загрузке
страницы. Detector, overlay, capture, joystick mapping и pose template хранятся
в `BaseOptions.base.handTracking` и попадают в project JSON.

## Координаты и overlay

Runtime зеркалит image-landmarks вместе с отображаемым webcam video. Mapper
получает уже display-space X и не должен зеркалить его повторно. World landmarks
остаются в raw camera-space: mapper отдельно отражает только yaw при mirrored
display, не меняя vertical pitch. World landmarks не считаются абсолютной
позицией руки в комнате; они используются для формы и ориентации ладони.

MediaPipe классифицирует handedness в предположении mirrored detector input, а
browser video поступает в detector сырым. Runtime один раз меняет Left/Right
местами до публикации frame; дальнейшее display mirroring физическую руку не
переименовывает.

Overlay монтируется в один fixed host, чей rect синхронизирован с canvas.
Он имеет `pointer-events:none`, не создаёт gameplay exclusion и не блокирует
TouchControls. Режимы:

- `FULL` — landmarks и vectors поверх всего renderer;
- `PREVIEW` — компактная webcam-панель поверх renderer.

Открытие Hero debug-camera не меняет этот слой. В SunFly observer camera остаётся
свободной для осмотра, а router input продолжает управлять Hero и его game-camera
preview.

## Inference и lifecycle

MediaPipe package, WASM и `hand_landmarker.task` имеют фиксированную версию и
лежат локально. Источник, лицензия и hashes записаны в
`public/assets/mediapipe/SOURCES.md`. CDN и передача webcam frame на сервер
запрещены. Runtime сначала пробует GPU delegate и автоматически повторяет
инициализацию на CPU, если GPU недоступен.

Текущий `detectForVideo()` синхронен, но runtime ограничивает `inferenceHz`,
держит максимум один inference и не создаёт очередь кадров. Overlay рисуется по
готовому snapshot. При подтверждённой main-thread нагрузке следующая замена —
Worker за тем же API runtime; consumers, pose и router при этом не меняются.

Blur/hidden приостанавливают inference и обнуляют frame. Stop/pagehide/dispose
отменяют scheduler и останавливают все media tracks. При возврате страницы из
BFCache Controller возобновляет runtime, только если session Tracking всё ещё
включён. Ошибка permission или secure context показывается в Runtime
diagnostics и overlay.

## Pose и безопасность управления

Snapshot собирается из нескольких кадров, а не из одного изображения. Descriptor
нормализован по масштабу и использует попарные расстояния landmarks, поэтому
перенос и наклон ладони не должны разрушать форму пальцев.

При потере руки или match управляющие оси обнуляются немедленно, даже пока gate
находится в коротком `lost/grace`. Повторная активация проходит dwell и фиксирует
новый neutral. Hand source имеет priority ниже XR и не является exclusive.

## Проверки

- Pure math tests: `src/base/input/hand/__tests__/HandPoseAndJoystick.test.js`.
- Production builds должны включать SunFly и все BaseApp-лаборатории.
- Browser-проверка выполняется на уже запущенном localhost target: console,
  наличие панели/overlay host и доступность local model/WASM.
- Реальная webcam-проверка выполняется пользователем через `Tracking`, потому
  что browser permission никогда не запрашивается автоматически.

## WebXR hands

Webcam MediaPipe и `XRInputSource.hand` являются разными providers. WebXR hand
backend добавляется отдельно, запрашивает session feature `hand-tracking` и
хранит отдельную source calibration. Он может использовать общий semantic pose
matcher, но не webcam template напрямую.
