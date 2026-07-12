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
   - открыть `http://localhost:3378/?project=Sun-Flye`;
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
http://localhost:3378/?project=Sun-Flye
```

LAN:

```text
http://<windows-lan-ip>:3378/?project=Sun-Flye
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
- [ ] Windows + Meta Quest Link smoke
- [ ] Observer view design
- [ ] BaseApp-level XR hook
- [ ] Default camera adapter
- [ ] SteamVR task split

## Деплой 2026-05-20

- Production build: `npm run build` завершился успешно.
- Deploy only hosting: `npm run do` завершился успешно.
- Firebase project: `soul-mine`.
- Hosting URL: `https://soul-mine.web.app`.
- Sun-Flye URL: `https://soul-mine.web.app/?project=Sun-Flye`.
- Проверка deployed bundle: общий WebXR-код присутствует, временные `xrdebug`, `renderMinimalDebugFrame`, `[SunFlyXR]` отсутствуют.
