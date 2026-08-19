# Water bench — замер до регистрации в Sun-FlayApp

Позволяет смонтировать воду в **уже запущенную** пользователем сцену SunFly из
browser console и измерить цену кадра, не трогая `Sun-FlayApp.ts` и общие
реестры. После регистрации интегратором bench не нужен: тот же профилировщик
доступен в TP-меню (`Water → Culling & Budget → Profiler`, кнопка `Measure A/B`).

1. Собрать bench-бандл (одноразово, не target и не production; пишет в ignored
   `tmp/agent-profiles/`, откуда dev-server раздаёт файлы по `/agent-profiles/`):

   ```bash
   npx webpack --config src/projects/sun_fly/Components/Water/bench/webpack.bench.cjs
   ```

2. Открыть target из `tmp/dev-control/session.json` в своём browser-контексте
   (агент — с `?agent_profile=<имя>&forceRaf=1`; пользователь — свою вкладку).
3. Вставить в console содержимое `console-mount.js` (или скопировать его в
   `tmp/agent-profiles/` и загрузить `<script>`). Скрипт собирает классы `three`
   из живой сцены (`__WATER_BENCH_THREE__`), грузит бандл, создаёт `Water` с теми
   же production-адаптерами, что получит интегратор, и вешает hook на
   `beforeMainSceneRender`. В storage ничего не пишет.
4. Команды:
   - `__waterBench.stats()` — runtimeState, profiler.state, calls/triangles кадра;
   - `__waterBench.autoRun(["calm_lake","perf_min","storm"], 4)` — серия: baseline
     (вода скрыта) → пресеты; результаты строками `[WaterBench:result] {...}` в
     console и в `__waterBench.results`;
   - `__waterBench.record(5, "label")` — p50/p95 JS-кадра за 5 с;
   - `__waterBench.frameGpuStart()` / `frameGpuStop()` — GPU-время всего кадра
     (timer query вокруг `composer.render`; работает, когда query воды выключены);
   - `__waterBench.ab(3)` — встроенный A/B профилировщика воды;
   - `__waterBench.setPreset("storm")`, `__waterBench.set("debug.enabled", true)`,
     `__waterBench.setEnabled(false)`;
   - `__waterBench.shot()` → `__waterBench.lastShot` (JPEG data-URL кадра через
     собственный FBO; для headless-проверки, когда pane не компонует);
   - `__waterBench.unmount()`.
5. Heartbeat `[WaterBench:beat] …` раз в 10 с в console: жив ли loop, тайлы,
   GPU/CPU ms, источник высоты, контакт.

Замечания: `?forceRaf=1` ведёт loop Worker-тикером ~16 ms, поэтому p50 JS-кадра
скрытой вкладки упирается в тик; прямой показатель — GPU-время (кадра и draw'ов
воды). Скрытый pane даёт viewport 0×0 → canvas 1×1: сначала задать viewport
(инструмент браузера/окно), затем `__waterBench.resize()` и убедиться, что строка
`[WaterBench] mounted … canvas W×H` показывает реальный размер. Скрипт ставит
Dev Reload LOCKED в sessionStorage своей вкладки. Пока идёт чужая пересборка с
ошибкой, свежая вкладка не стартует (`SUNFLY STARTUP ERROR`) — ждать
`build: ok` в `/api/status`. Опции до инъекции:
`window.__WATER_BENCH_CONFIG__` (патч конфига), `__WATER_BENCH_AUTO__`
(список пресетов для autoRun), `__WATER_BENCH_SHOT_AT__` (секунды до снимка в
console). Полный список ловушек — `../NOTES.ru.md` §2.2.
