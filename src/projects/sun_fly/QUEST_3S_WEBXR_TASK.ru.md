# Quest 3S WebXR task

## Цель

Подключить Meta Quest 3S к `Sun-Flye` так, чтобы:

- обычный браузерный режим продолжал работать как сейчас;
- при входе в VR игрок попадал в тот же 3D-мир;
- текущая камера за персонажем сохранялась как игровой якорь;
- шлем мог свободно поворачиваться головой внутри этой позиции;
- левый стик управлял движением персонажа;
- правый стик управлял орбитой HeroCamera вокруг персонажа;
- были доступны прыжок и движение вниз/пике.

## Архитектура

Правильная схема для VR:

```text
HeroCamera anchor behind character
-> XR rig/origin
-> HMD local head pose
-> WebXR render camera
```

HeroCamera не должна напрямую становиться HMD-камерой. Она остаётся оператором игровой позиции за персонажем. WebXR-камера живёт внутри XR rig и добавляет поворот/смещение головы.

## Не ломать

- Не переписывать `HeroCamera`.
- Не подменять клавиатуру Quest-контроллерами.
- Не писать HMD-поворот в `yaw/pitch`.
- Не сохранять временную VR-позу в обычный camera config.
- Не включать postprocessing в XR на первом шаге.

## План реализации

1. Перевести render-loop на `renderer.setAnimationLoop` с fallback на `requestAnimationFrame`.
2. Добавить `SunFlyXRBridge`:
   - включает `renderer.xr.enabled`;
   - создаёт `VRButton`;
   - создаёт `xrRig`;
   - держит отдельную `anchorCamera` для HeroCamera/HeroMotion;
   - читает WebXR `inputSources`.
3. Подключить `SunFlyXRBridge` в `Sun-FlayApp`.
4. При активной XR-сессии:
   - HeroCamera временно включается как игровой якорь;
   - расчёты героя используют `anchorCamera`;
   - реальная render camera остаётся свободной HMD-камерой внутри `xrRig`;
   - `EffectComposer` временно отключается, рендер идёт напрямую.
5. Добавить внешний ввод в Hero/BaseHero:
   - `moveX/moveZ`;
   - `downHeld`;
   - `jumpPressed`.
6. Добавить публичный метод HeroCamera для правого стика:
   - менять `yaw/pitch` через существующий orbit anchor;
   - применять clamp pitch;
   - не трогать HMD pose.
7. Проверить:
   - TypeScript build;
   - обычный desktop browser;
   - Quest через HTTPS.

## Контроллеры

Базовый маппинг:

```text
left stick x -> inputDir.x
left stick y -> inputDir.z
right stick x -> camera yaw
right stick y -> camera pitch
A/X or trigger fallback -> jump
B/Y or squeeze fallback -> down/dive
```

Индексы кнопок у Quest-контроллеров могут отличаться между browser/profile версиями, поэтому bridge выбирает активную пару осей и использует несколько безопасных fallback-кнопок.

## Локальный запуск для Quest

WebXR immersive VR требует secure context.

Варианты:

```bash
npm run dev
ngrok http 3379
```

Или деплой на Firebase Hosting.

## Статус

- [x] Task document
- [x] XR-compatible render loop
- [x] XR bridge
- [x] External hero input
- [x] HeroCamera stick orbit API
- [x] Sun-Fly integration
- [x] XR render target fix: не сбрасывать VR framebuffer в `null`
- [x] XR animation timing: использовать timestamp из `renderer.setAnimationLoop`
- [x] Temporary XR debug scenes removed after Quest smoke
- [x] Build verification
- [x] Local dev server HTTP smoke
- [x] Browser smoke test
- [x] Quest smoke test
- [x] Quest camera head-origin config: отдельный recenter/offset для очков без записи временной HMD-позы в `confCamera`

## Настройка камеры в очках

Для VR добавлена отдельная группа Tweakpane `Quest / XR`.

Схема теперь такая:

```text
HeroCamera safe anchor
-> XR rig
-> Quest / XR Head origin
-> HMD local pose
```

`HeroCamera` остаётся игровой камерой с collision/follow-логикой и не получает временную локальную позу шлема. Слой `Head origin` вычитает стартовую local-floor позу OpenXR, чтобы высота головы и физический сдвиг в комнате не смещали игровую камеру относительно anchor.

Сохраняемые параметры лежат в `sun_fly_xr_config` и сбрасываются обычным механизмом версии проекта вместе с остальным localStorage.

Основные поля:

- `recenter_on_session_start` - при входе в VR текущая поза шлема становится нулём относительно HeroCamera.
- `recenter_position` - убирает стартовый физический сдвиг и высоту local-floor.
- `recenter_yaw` - делает текущий взгляд при входе forward-направлением игровой камеры.
- `position_offset` / `yaw_offset` - ручная подстройка только для очков.
- `stick_look_speed` / `stick_deadzone` - скорость и deadzone Quest-контроллеров.

Кнопка `recenter now` перекалибровывает текущую позу шлема без изменения обычного `confCamera`.

## Диагностика 2026-05-11

Симптом: при входе в VR в браузерном mirror-canvas видно два глаза и есть рендер, но в шлеме чёрный экран.

Причина: в основном кадре после offscreen-рендеров проект всегда делал `renderer.setRenderTarget(null)`. В WebXR кадре Three.js уже установил специальный XR render target, и сброс в `null` перенаправлял финальную картинку в обычный canvas, а не в framebuffer шлема.

Исправление: в начале XR-кадра сохранять текущий `renderer.getRenderTarget()` и перед финальным `render()` возвращать именно его. В обычном браузере поведение остаётся прежним: render target равен `null`.

Временные режимы `xrdebug=beacon` и `xrdebug=minimal` были нужны только для диагностики framebuffer/timing. После Quest smoke они удалены из runtime-кода.

Для запуска нужного проекта на деплое можно использовать:

```text
https://soul-mine.web.app/?project=Sun-Flye
```

Параметр `project=Sun-Flye` принудительно открывает нужный проект и не зависит от последнего сохранённого проекта в браузере.

## Деплой 2026-05-20

- `npm run build` прошёл успешно.
- `npm run do` выполнил deploy only для Firebase Hosting.
- Актуальная ссылка: `https://soul-mine.web.app/?project=Sun-Flye`.
- В deployed bundle есть WebXR-интеграция и нет временных debug-сцен.
