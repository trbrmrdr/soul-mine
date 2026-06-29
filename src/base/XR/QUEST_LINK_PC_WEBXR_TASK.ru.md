# Quest Link PC WebXR task

## Цель

Сделать PCVR-ветку без Steam:

```text
Windows Chrome / Edge
-> WebXR immersive-vr
-> Meta Quest Link как активный OpenXR runtime
-> Quest 3S через Link / Air Link
```

Рендер должен выполняться на Windows GPU. В шлем уходит XR-картинка через Meta Quest Link. На мониторе Windows остаётся browser mirror / observer view, чтобы разработчик видел, как пользователь находится в игре.

## Что это не делает

- Это не native Meta SDK-приложение.
- Это не ручная передача кадров из JS в Quest.
- Это не SteamVR/Steam Link ветка.
- Это не standalone Quest Browser режим, где рендер идёт на Quest.

## Runtime-ветки

1. `Quest Browser WebXR`
   - URL открывается внутри Quest Browser.
   - Рендер идёт на Quest.
   - Нужен HTTPS для домена.

2. `PC WebXR + Meta Quest Link`
   - URL открывается в Chrome/Edge на Windows.
   - Рендер идёт на Windows GPU.
   - Meta Quest Link выбран как OpenXR runtime.
   - Quest получает видеопоток через Link/Air Link.

3. `PC WebXR + SteamVR/Steam Link`
   - Отдельная будущая ветка.
   - OpenXR runtime переключается на SteamVR.
   - Не смешивать с Meta Quest Link в одном task.

## Источники

- Chrome WebXR/OpenXR support: https://immersiveweb.dev/chrome-support.html
- Meta OpenXR SDK: https://github.com/meta-quest/Meta-OpenXR-SDK
- Unity Meta Quest Link/OpenXR docs: https://docs.unity.cn/Packages/com.unity.xr.meta-openxr%402.1/manual/get-started/link.html

## Правила реализации

- Общий WebXR-код держать в `src/base/XR`.
- Проектные адаптеры держать рядом с проектами.
- `Sun-Flye` использует HeroCamera как игровой anchor.
- Остальные проекты позже должны получить default camera adapter:
  - левый стик: движение камеры;
  - правый стик: yaw/pitch;
  - триггеры/кнопки: вверх/вниз или ускорение.
- Не добавлять временные debug-сцены в runtime без отдельного URL/task.
- Не включать SteamVR-зависимости в Meta Quest Link ветку.
- Не сохранять HMD pose в обычный camera config.

## Текущая интеграция

- [x] `BaseApp` использует `renderer.setAnimationLoop`.
- [x] `BaseApp` берёт timestamp из WebXR animation loop.
- [x] `?project=Sun-Flye` принудительно открывает нужный проект на деплое.
- [x] `Sun-Flye` умеет входить в WebXR через `VRButton`.
- [x] Quest controller input подключён к Hero movement / HeroCamera.
- [x] Временные `xrdebug`-режимы удалены после Quest smoke.
- [x] Общий `WebXRBridge` вынесен в `src/base/XR/WebXRBridge.ts`.
- [x] `src/projects/sun_fly/XR/SunFlyXRBridge.ts` оставлен как совместимый re-export.

## Следующие задачи

1. Windows smoke:
   - установить/открыть Meta Quest Link;
   - выбрать Meta Quest Link как OpenXR runtime;
   - открыть Chrome/Edge;
   - открыть `http://localhost:3379/?project=Sun-Flye`;
   - нажать `ENTER VR`;
   - проверить, что рендер идёт на PC и управление работает в Quest.

2. Observer view:
   - оставить browser mirror как первый вариант;
   - позже добавить отдельную observer camera на мониторе;
   - не рендерить observer view на full FPS/size без необходимости.

3. Common XR for all projects:
   - подключить `WebXRBridge` в `BaseApp`;
   - дать проектам optional adapter hook;
   - `Sun-Flye` оставить на HeroCamera adapter;
   - проекты без героя перевести на default debug camera adapter.

4. Steam branch:
   - отдельный task log;
   - SteamVR как OpenXR runtime;
   - не менять Meta Quest Link код ради Steam.

## Проверочные URL

Local Windows:

```text
http://localhost:3379/?project=Sun-Flye
```

LAN:

```text
http://<windows-lan-ip>:3379/?project=Sun-Flye
```

Deployed:

```text
https://soul-mine.web.app/?project=Sun-Flye
```

## Статус

- [x] Task log created
- [x] Common WebXR bridge extracted
- [x] Production build verified on 2026-05-20
- [x] Firebase Hosting deploy completed on 2026-05-20
- [x] Windows startup/build smoke on 2026-05-24
- [x] Safe custom WebXR button and active session end on dispose/pagehide
- [ ] Windows + Meta Quest Link smoke
- [ ] Observer view design
- [ ] BaseApp-level XR hook
- [ ] Default camera adapter
- [ ] SteamVR task split

## Диагностика 2026-05-24

Симптом на Windows + Meta Quest Link: при входе/выходе из VR или закрытии вкладки Chrome ловил:

```text
Cannot read properties of null (reading 'removeEventListener')
Cannot read properties of null (reading 'cancelAnimationFrame')
THREE.WebGLRenderer: Context Lost.
```

Основная причина: стандартный `VRButton` из Three хранит `currentSession` внутри замыкания и при раннем `end` во время асинхронного старта может вызвать `currentSession.removeEventListener(...)`, когда `currentSession` ещё не установлен или уже сброшен. Вторая часть симптома связана с тем же ранним завершением XR-сессии во время `renderer.xr.setSession(...)`.

Решение: `WebXRBridge` больше не использует стандартный `VRButton`. Он создаёт локальную кнопку, явно хранит текущую `XRSession`, не использует `navigator.xr.offerSession`, завершает активную сессию через `session.end()` при `dispose`, `pagehide` и `beforeunload`, а обработчики `sessionend` делает повторяемыми.

Дополнительно для Windows:

- `npm run build` больше не использует shell-команду `export`, несовместимую с Windows cmd.
- Webpack/ts-loader не компилирует неиспользуемые legacy-файлы `Editor.ts` и `Spline.ts`, которые требуют отсутствующую локальную копию `libs/three.js`.

## Диагностика 2026-05-25

Симптом после первого исправления: кнопка переходила в `STARTING VR`, в шлеме оставался чёрный экран, в консоли появлялись:

```text
THREE.WebGLRenderer: Context Lost.
THREE.WebGLRenderer: Context Restored.
```

`Unchecked runtime.lastError: The message port closed before a response was received` остаётся Chrome extension warning и не является WebXR-ошибкой приложения.

Текущая гипотеза: Chrome/Meta Quest Link теряет WebGL context во время `gl.makeXRCompatible()` внутри `renderer.xr.setSession(session)`. Это допустимое поведение WebXR, но для тяжёлой Three.js-сцены может оставить старт XR в подвешенном состоянии.

Изменения:

- основной `WebGLRenderer` создаётся на заранее полученном `webgl2` context с `xrCompatible: true`, чтобы не делать пересоздание context на входе в XR;
- `WebXRBridge` переключён на `local-floor`;
- из `optionalFeatures` временно убран `layers`, чтобы Chrome/Meta Link использовали классический `XRWebGLLayer`, а не projection-layer путь;
- добавлены фазовые логи `[WebXRBridge] requestSession:start`, `requestSession:ok`, `setSession:start`, `setSession:ok`, `webglcontextlost`, `webglcontextrestored`;
- те же фазы пишутся в `window.__soulMineXrDiagnostics` и скрытый DOM-узел `#soulmine-xr-diagnostics`, чтобы после сбоя можно было выполнить `copy(window.__soulMineXrDiagnostics)` или скопировать `document.getElementById("soulmine-xr-diagnostics").textContent`;
- на `requestSession` и `renderer.xr.setSession` поставлен timeout 20 секунд, чтобы чёрный экран не оставался бесконечно без диагноза.
- добавлен browser observer mirror: после основного XR-render кадр дополнительно рисуется в обычный canvas с временно выключенным `renderer.xr.enabled`;
- browser observer mirror больше не растягивает квадратный XR-буфер на монитор: он переключает canvas в `object-fit: fill`, рисует отдельной observer-камерой с aspect текущего окна браузера и ограничивает второй проход до 30 FPS.
- Важно: observer mirror не должен вызывать `renderer.setSize(...)`, `renderer.setPixelRatio(...)` или `renderer.setDrawingBufferSize(...)` во время активной XR-сессии. Three.js сам переключает renderer на XR framebuffer при `setSession`, и ручное изменение размера между XR-кадрами может ломать поведение камеры/управления в шлеме.
- Для spectator view выбран режим в стиле Half-Life: Alyx: браузер видит моно-камеру от первого лица из центра HMD-позы, а не левый/правый eye buffer. Поза берётся из пользовательской XR-камеры после `renderer.xr.updateCamera(...)`, projection пересчитывается под aspect окна браузера.

Что смотреть в следующем Windows smoke:

1. Если есть `requestSession:ok`, но нет `setSession:ok`, проблема в `renderer.xr.setSession` / OpenXR runtime / context compatibility.
2. Если рядом появляется `webglcontextlost`, значит `xrCompatible` не принят браузером или runtime всё равно пересоздаёт context.
3. Если есть `setSession:ok`, но в шлеме чёрный экран, проблема уже не в старте сессии, а в XR framebuffer/render path.

## Деплой 2026-05-20

- Production build: `npm run build` завершился успешно.
- Deploy only hosting: `npm run do` завершился успешно.
- Firebase project: `soul-mine`.
- Hosting URL: `https://soul-mine.web.app`.
- Sun-Flye URL: `https://soul-mine.web.app/?project=Sun-Flye`.
- Проверка deployed bundle: общий WebXR-код присутствует, временные `xrdebug`, `renderMinimalDebugFrame`, `[SunFlyXR]` отсутствуют.
