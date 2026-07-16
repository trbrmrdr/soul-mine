# Color Energy Rules

## 1. Роль системы

`ColorEnergySystem` — изолированный opt-in gameplay slice SunFly:

`Grass contact -> one-shot extraction -> cloud cluster -> magnet/absorb -> CPU energy -> HUD/aura`.

Мир до и после `Begin Game` уже загружен. Система не владеет reload, сменой save, верхним миром, bloom или материалом птицы.

## 2. Session lifecycle

- fresh/reload state всегда `ambient`;
- `Begin Game` переводит только gameplay session в `running`, без reload/reset мира;
- `End Session` возвращает `ambient` и останавливает новые extraction events; уже выпущенные облака могут закончить путь;
- `transition` зарезервирован для будущего world-flow и сейчас не запускается;
- energy/session state не сохраняются; сохраняется только `color_energy_config_v1`.

## 3. Grass extraction contract

- Owner контакта и trail-data остаётся `GrassInteractionField`.
- Gameplay получает bounded frame-local `GrassExtractionEventBatch`, а не читает texture/GPU.
- Ячейка выдаёт событие только при переходе видимой силы снизу вверх через `extraction.threshold`.
- Непрерывное удержание контакта не повторяет событие. Повтор разрешён после decay ниже threshold и нового касания.
- Событие не зависит от `Pressure Pulse` и `Island Influence`.
- Amount хранится как `cellArea * activation`; `yield_per_area` принадлежит Color Energy. Это сохраняет близкий yield при смене interaction resolution.
- Буфер имеет жёсткий cap. Overflow объединяется в последний weighted record без потери amount.
- Цвет разрешается из канонических `Grass tree.color_b/color_t`; отдельной grass palette в Color Energy config нет.

## 4. CPU-authoritative resource

`ColorEnergyStore` — единственный gameplay-owner количества и смешанного цвета:

- `extracted = in_flight + energy + spent + overflow`;
- renderer/HUD не меняют amount;
- collect ограничивается capacity, excess учитывается как overflow;
- spend атомарный: недостаточный ресурс ничего не меняет;
- Reset Charge очищает ledger и active clusters вместе.

## 5. Cloud clusters и WorldField

- CPU pool ограничен 16 слотами; runtime `max_clusters` не превышает этот cap.
- События рядом объединяются по `cluster_merge_radius`; при полном pool новый amount сливается в существующий кластер.
- Фазы: `burst -> drift -> magnet -> absorb`.
- Источник хранится в logical field XZ. World-position каждый кадр восстанавливается через `WorldField.samplePointField`, поэтому WORLD_SCROLL не отрывает облако от травы.
- Wind читается только через `WorldWind.sampleWorld` и reusable `WorldWindSample` каждого слота.
- Collect anchor читается через дешёвый `Hero.getEnergyCollectionAnchor(out)`; skinned bounds и новые Box3 в frame loop запрещены.

## 6. Renderer и HUD

- Один заранее созданный `THREE.Points`, одна fixed geometry, один material, без FBO/render target/readback.
- При нулевых active clusters и нулевом charge объект скрыт: ambient не создаёт пустой draw call.
- Частицы вычисляют локальную форму на GPU из seed/slot; CPU обновляет только bounded cluster uniforms.
- `points_per_cluster` и `aura_points` меняют видимый бюджет внутри fixed buffer, не перестраивая geometry.
- Aura — отдельная visual projection CPU charge; она не модифицирует Bird material/bloom.
- HUD монтируется в общий `GameHudRoot` под ролью `energy-status`, создаёт DOM один раз и обновляет только изменившееся состояние; пустой ambient HUD скрыт до `Begin Game`.

## 7. Boost gate

- `boost_gate_enabled` по умолчанию `false`.
- При Off Hero boost работает как до Color Energy: resource gate всегда пропускает и не списывает энергию.
- При On explicit Boost и forward double-tap обязаны идти через один `HeroMotion._tryStartBoost()`.
- Gate сначала проверяет прежнюю motion readiness, затем атомарно списывает `boost_cost`, и только после этого запускает boost.
- Нельзя добавлять второй input-specific spend path.

## 8. Frame order и dispose

Порядок SunFly frame:

1. Hero/World/Spirit update как раньше.
2. `ColorEnergy.prepareGrassFrame()` включает или выключает source bookkeeping.
3. `Grass.update()` формирует batch.
4. `ColorEnergy.update()` потребляет batch, обновляет clusters/store/renderer/HUD.
5. Legacy Particle update и render pipeline продолжаются без перестановки.

Dispose order: detach Hero boost gate -> dispose Color Energy HUD/Points/source flag -> dispose Hero/Grass -> dispose общий `GameHudRoot`.

## 9. GUI и диагностика

- Канонический путь: `Gameplay -> Color Energy`.
- Config/limits находятся в `ColorEnergyConfig.ts`, labels/info/monitors — в `ColorEnergyGuiMeta.ts`.
- Runtime actions: `Begin Game`, `End Session`, `Reset Charge`, `Inject Test Cloud`.
- Подробный `update_ms` измеряется только когда открыт root Info.
- Система не добавляется в Quick Controls и Chunks.
