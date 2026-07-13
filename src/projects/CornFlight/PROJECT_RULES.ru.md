# «Полёт туда»: правила проекта

## Назначение

- «Полёт туда» — самостоятельное приложение Soulmine, основанное на макете The Aviator.
- Исходная сцена и gameplay переписаны на TypeScript и актуальный Three.js; старые `three.min.js`, `TweenMax.min.js` и глобальный animation loop не подключаются.
- Production и lab используют один `CornFlightApp` и одни классы объектов.

## Точки запуска

- Главное приложение: `/?project=Полёт%20туда`.
- Изолированная разработка: `http://localhost:3336/labs/corn-flight/`, команда `npm run dev:corn-flight`.
- Третья версия Corridor Lab: `http://localhost:3337/labs/corn-flight-corridor/`, команда пользователя `npm run dev:corn-flight-corridor`.
- Main bundle проекта: `public/projects/corn-flight/corn-flight.js`.
- Lab bundle: `public/projects/corn-flight/corn-flight-lab.js`.
- Corridor V3 bundle: `public/labs/corn-flight-corridor/corn-flight-corridor-lab.js`.

## Архитектура

- `CornFlightApp.ts` — lifecycle, сцена, свет, input, GUI и сборка систем.
- `CornFlightConfig.ts` — типы, defaults и in-place normalization.
- `CornFlightGuiMeta.ts` — локальные Info и runtime monitors.
- `Objects` — самолёт, пилот, море и небо.
- `Gameplay` — состояние игры, монеты, препятствия, столкновения и частицы.
- `Objects/Planet.ts` — детерминированная генерация планет и lifecycle текущей/следующей планеты.
- `Gameplay/CornFlightInputController.ts` — mouse/touch, WASD/стрелки, Space/двойной тап и Z.
- `Gameplay/CornFlightTransferController.ts` — cubic Bezier перелёт между планетами.
- `CornFlightHud.ts` — DOM HUD, принадлежащий lifecycle приложения.
- `Labs/FlightCorridorLab` — изолированная третья версия с собственными target, bundle и storage.
- Канонический игровой, маршрутный и камерный контракт третьей версии: `Labs/FlightCorridorLab/FLIGHT_CORRIDOR_GAME_RULES.ru.md`.
- Текущий ход реализации и ручные проверки третьей версии: `Labs/FlightCorridorLab/WORK_LOG.ru.md`.

## Инварианты

- Не создавать второй runtime специально для лаборатории.
- Все listeners, DOM-элементы, geometry/material и animation loop должны освобождаться через `dispose()`.
- Production storage: `Corn-Flight`; lab storage: `Corn-Flight-Lab`.
- Новые GUI-группы оформлять по `src/projects/sun_fly/TWEAKPANE_INFO_RULES.md`.
- Palette содержит готовые `Default / Neon / Night / Vintage`; ручное изменение цвета переводит палитру в `Custom`.
- Общие renderer/camera/effects инструменты остаются в `src/base`; локальная игровая логика остаётся в CornFlight.
- Новый код не должен импортировать исходники из `Resources/TheAviator-master` во время runtime.

## Источник и attribution

- Макет: The Aviator, Karim Maaloul / Codrops.
- Локальная копия источника: `Resources/TheAviator-master`.
- Код разрешено интегрировать и изменять, но нельзя распространять исходный проект как есть; CornFlight должен оставаться самостоятельной переработкой.
