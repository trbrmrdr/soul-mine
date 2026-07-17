# World Flow Movement Lab — правила лаборатории

## Назначение и граница

- Лаборатория является владельцем следующей итерации логики непрерывного
  перемещения между поверхностью планеты, межпланетным маршрутом и открытым
  космосом.
- Цель — сначала получить понятный игровой и редакторский flow без финальной
  графики: один canonical state героя, редактируемый маршрут, управляемая камера,
  chunk/region-модель и детерминированный Timeline.
- `Labs/FlightCorridorLab` V3 заморожен как reference-only. Исправления и новые
  механики движения в него не добавляются; новая лаборатория не импортирует его
  runtime-классы. Переиспользуемая математика сначала выделяется в `src/base`.
- Лаборатория читает общий контракт `src/base/world-flow/WORLD_FLOW_RULES.ru.md`,
  правила ввода `src/base/input/INPUT_CONTROLS_RULES.ru.md` и правила GUI
  `src/projects/sun_fly/TWEAKPANE_INFO_RULES.md`.
- Общая сборка standalone-lab, версия Pane, Project Save Catalog, runtime tools,
  loader и render lifecycle подчиняются `src/projects/sun_fly/LAB_RUNTIME.md`.
- Первый игровой контракт, core loop и границы greybox-итерации зафиксированы в
  `Labs/WorldFlowMovementLab/DESIGN_BRIEF.ru.md`.

## Target и runtime owner

- Dev Control id: `corn-flight-world-flow-lab`.
- URL: `http://localhost:3338/labs/corn-flight-world-flow/`.
- Команда пользователя: `npm run dev:corn-flight-world-flow`.
- Production build: `npm run build:corn-flight-world-flow`.
- Entry: `src/projects/CornFlight/Labs/WorldFlowMovementLab/index.ts`.
- Bundle: `public/labs/corn-flight-world-flow/corn-flight-world-flow-lab.js`.
- HTML: `public/labs/corn-flight-world-flow/index.html`.
- Runtime и lifecycle принадлежат `WorldFlowMovementLabApp`; второй animation
  loop, renderer или input sampler запрещён.

## Storage и defaults

- Canonical `BaseOptions.mainKey`: `WorldFlow-Movement-Lab`.
- Production CornFlight, Corridor V3 и World Flow Movement Lab не делят storage.
- Project Save Catalog принадлежит `Labs/WorldFlowMovementLab/saves`; пока JSON
  отсутствуют, `00 · Code defaults` является штатным default.
- Runtime-only pause, playhead, выбранный inspect anchor и временные handles не
  сохраняются в Project JSON.
- `PLAY / EDITOR` является runtime-only session mode. `PLAY` скрывает служебные
  debug-слои, `EDITOR` ставит simulation на паузу; переключение не создаёт
  второй state и не выполняет reset.

## Архитектурный контракт

- `WorldFlowMotionState` — единственный публикуемый state героя и единственный
  источник position, velocity, acceleration, frame, domain и world address.
- Region graph, chunk provider, route planner, motion solver, camera director,
  editor bridge и render adapter остаются отдельными владельцами. App только
  задаёт порядок кадра и не содержит их внутреннюю математику.
- Порядок кадра: один input snapshot → editor delta → domain solver → публикация
  World Flow state → route/camera/debug → render.
- Маршрут хранит `committed / protected / editable` части. Preview и Timeline
  используют тот же sampler/evaluator, что gameplay, но отдельные output buffers.
- Переходы сохраняют как минимум position, velocity и acceleration; editor reset
  является единственным разрешённым явным snap.
- Surface использует один замкнутый C2 loop. Runtime wrap не пересобирает route.
- Hero route, actual motion и camera motion проверяются против отдельных sphere
  collider proxies. Render mesh планеты не является источником collision.
- Камера является производной от state и маршрута героя. Она не строит
  независимый путь, который может потерять героя, и имеет явные границы радиуса.
- World/chunk data обязаны быть детерминированными по seed и отделены от mesh.
  Debug grid не считается реализацией chunk streaming.

## Editor и управление

- Лаборатория подключает общие `AppInputRouter`, `TouchControls`,
  `DevelopmentCameraController`, `TimelinePlayerUI` и `BaseOptions` через
  composition; локальные копии pointer-router, dev-camera и Tweakpane framework
  запрещены.
- Редактор пути меняет canonical route data через один owner action. Видимые
  handles, Tweakpane и игровой aim не получают mirror-config.
- Дешёвые настройки применяются в текущем кадре; storage пишется только на
  commit. Structural chunk/seed/topology rebuild выполняется только на commit.
- World-debug использует общий `D + legend + channels`; при выключенном `D`
  buffers не обновляются. Дополнительные monitors добавляются только по запросу.
- В `PLAY` эффективная debug-маска скрывает chunks/world graph/active route/
  camera, не изменяя сохранённый debug config. Candidate route разрешён только
  во время Q-aim как часть gameplay feedback.

## Проверка и владение процессами

- До добавления контента проверяются один непрерывный цикл
  `surface → transfer → space → capture`, редактирование маршрута, scrub Timeline
  и camera handoff без teleport/snap.
- Автотесты проверяют одинаковые числовые fixtures route/camera/world-flow без
  DOM и renderer; browser-проверка отдельно покрывает реальный input и canvas.
- Dev-серверы и Git принадлежат пользователю. Регистрация target не разрешает
  Codex запускать или перезапускать его самостоятельно.
