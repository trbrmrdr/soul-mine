# SunFly Debug Map Dock

Все runtime-карты в левом нижнем углу принадлежат одному `DebugMapDock`. Новый
источник регистрируется в реестре dock/provider API и не создаёт собственный
absolute-overlay, второй WebGL context или отдельный цикл обновления.

## Реестр карт

Dock содержит девять самостоятельных карт со стабильными id:

- `World / Morph`;
- `Ground Height`;
- `Grass Density`;
- `Tree Density`;
- `Tree LOD`;
- `Wind Density`;
- `Wind Vectors`;
- `Cloud State`;
- `Hero Camera`.

Флаг карты хранится у фактического владельца. Dock не создаёт зеркальные debug-флаги:
World/Ground/Grass/Camera используют существующий dock/component config, Tree карты —
`WorldVisualLab.trees`, Wind карты — два локальных `D` в `WorldWind.debug`, Cloud —
`CloudField.state_field.debug_map_enabled`.

Если owner-флаг включён, но production-источник выключен или недоступен, карта не
исчезает молча: tab блокируется с причиной, а Stack показывает placeholder. Выключенный
owner-флаг означает выключенную карту, а не ошибку источника.

## Layout

- `Tabs` показывает одну включённую доступную карту. Клик по DOM-tab меняет `active` и
  сохраняет выбор.
- `Stack` показывает отдельную панель для каждой включённой карты. Недоступная включённая
  карта остаётся отдельной панелью с пояснением.
- `Overlay` использует один квадратный viewport: все доступные CPU-карты накладываются,
  а максимум одна GPU-карта (`Cloud State` или `Hero Camera`) становится базой.
- Tabs всегда перечисляют весь реестр. Выключенные/недоступные элементы disabled и
  содержат причину в tooltip; скрывать их запрещено.
- `legend` больше не рисуется поверх карты. Названия карт и owner Info являются
  контрактом объяснения каналов.

## CPU и GPU

- CPU-карты используют Canvas2D и уже существующие CPU samplers/data. Частота ограничена
  общим `update_hz`; закрытые или невидимые карты не перерисовываются.
- `World / Morph` читает CPU-копию height texture и показывает chunk/LOD, hero/camera,
  legacy surface wind и sun markers.
- `Ground Height`, `Grass Density` и `Tree Density` читают production samplers. Они не
  создают debug-only texture или вторую density map.
- `Tree LOD` показывает фактические Near/Mid/Far/Preload records и candidates; его D
  может работать даже при выключенных tree models, если chunk owner доступен.
- `Cloud State` и `Hero Camera` остаются GPU-only без readback. Их viewport/scissor
  выдаёт dock; одновременно в Overlay активна не более чем одна GPU-база.

## Wind maps

`world-wind` — backward-compatible provider с optional channel contract:

- `Wind Density` вызывает provider с `channel = density` и рисует детерминированные
  точки, вероятность которых равна реальному `density01` выбранного slice;
- `Wind Vectors` вызывает provider с `channel = vectors` и рисует выбранный
  Base/Volume/Resolved/Difference вектор;
- оба канала включаются независимо и не зависят от сценовых `Scene Vectors`;
- points/size/opacity/jitter и map vector scale принадлежат `WorldWind.debug`;
- выключенный World Wind возвращает availability reason, поэтому включённая карта видна
  как недоступная и не запускает sampling.

## Пространство и стоимость

- Все CPU-карты используют единый field-space center/span и `fieldToMap`; при Cloud GPU
  base центр/размер выравниваются с фактическим cloud state field.
- Размер canvas меняется только при изменении `size`; ImageData переиспользуется.
- Один provider draw выполняется только для видимого channel и не вызывается при
  выключенном owner-флаге или недоступном источнике.
- Debug Map не участвует в production physics и не имеет per-frame polling Tweakpane.
