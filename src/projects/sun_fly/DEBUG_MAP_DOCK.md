# SunFly Debug Map Dock

Все runtime-карты в левом нижнем углу принадлежат одному `DebugMapDock`. Новый
источник регистрируется в реестре dock/provider API и не создаёт собственный
absolute-overlay, второй WebGL context или отдельный цикл обновления.

## Реестр карт

Dock содержит четырнадцать самостоятельных карт со стабильными id и owner metadata:

- `World / Morph`;
- `Ground Height`;
- `Surface Object Records`;
- `Grass Density`;
- `Tree Density`;
- `Tree LOD Records`;
- `World Wind Density`;
- `World Wind Vectors`;
- `Surface Resolved Wind`;
- `Grass Resolved Wind`;
- `Cloud Resolved Wind`;
- `Trees Resolved Wind`;
- `Cloud State`;
- `Hero Camera`.

Флаг карты хранится у фактического владельца. Dock не создаёт зеркальные debug-флаги:
World/Ground/Grass/Camera используют существующий dock/component config, Surface Object
Records — `MorphMesh.environment.scatter.map_debug_enabled`, Tree карты — отдельные
`density_debug` и `lod_map_debug` в `WorldVisualLab.trees`, все Wind карты — локальные
флаги `WorldWind.debug`, Cloud — `CloudField.state_field.debug_map_enabled`.

2D map-флаг и 3D world-debug одного владельца независимы. В частности, Grass Density
не включает Grass chunk trace, Tree LOD Records не включает Tree chunk trace, а
Surface Object Records не включает Surface Object chunk trace. Обратной связи тоже
нет: 3D trace не меняет содержимое соседней 2D-карты владельца.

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
- Tabs расположены компактной вертикальной owner-группой слева от viewport и всегда
  перечисляют весь реестр. Выключенные/недоступные элементы disabled и
  содержат причину в tooltip; скрывать их запрещено.
- В Overlay каждая CPU-карта имеет собственную прозрачность. GPU viewport является
  единственной непрозрачной базой; его opacity-slider намеренно disabled, пока shader
  владельца не поддерживает корректное alpha-composite.
- `legend` больше не рисуется поверх карты. Названия карт и owner Info являются
  контрактом объяснения каналов.

## CPU и GPU

- CPU-карты используют Canvas2D и уже существующие CPU samplers/data. Частота ограничена
  общим `update_hz`; закрытые или невидимые карты не перерисовываются.
- `World / Morph` читает CPU-копию height texture и показывает chunk/LOD и hero/camera.
- `Ground Height`, `Grass Density` и `Tree Density` читают production samplers. Они не
  создают debug-only texture или вторую density map.
- `Surface Object Records` обходит существующие retained chunk records и их реальные
  generation points без второго sampler или второй карты материала.
- `Tree LOD Records` показывает фактические Near/Mid/Far/Preload records и candidates
  только работающего Tree layer; 3D chunk trace имеет другой флаг.
- `Cloud State` и `Hero Camera` остаются GPU-only без readback. Их viewport/scissor
  выдаёт dock; одновременно в Overlay активна не более чем одна GPU-база.
- Прозрачный decoration canvas добавляет на выбранную карту `N/S/E/W` и направление
  активного Sun. Он не выполняет sampling и обновляется с общим `update_hz`.

## Wind maps

`world-wind` — backward-compatible provider с optional channel contract:

- `Wind Density` вызывает provider с `channel = density` и рисует детерминированные
  точки, вероятность которых равна реальному `density01` выбранного slice;
- `Wind Vectors` вызывает provider с `channel = vectors` и рисует выбранный
  Base/Volume/Resolved/Difference вектор;
- оба канала включаются независимо и не зависят от сценовых `Scene Vectors`;
- `Surface / Grass / Cloud Resolved Wind` вызывают тот же consumer resolver с реальным
  local-входом владельца и выбранным `Off / Local / World / Blend`; Surface/Grass
  используют высоту поверхности, Cloud — фактическую высоту облачного слоя;
- `Trees Resolved Wind` присутствует в реестре, но возвращает unavailable reason, пока
  Tree renderer фактически не подключит consumer `trees`; рисовать фиктивный ветер
  деревьев запрещено;
- points/size/opacity/jitter и map vector scale принадлежат `WorldWind.debug`;
- выключенный World Wind возвращает availability reason, поэтому включённая карта видна
  как недоступная и не запускает sampling.

## Пространство и стоимость

- Все CPU-карты используют единый field-space center/span и `fieldToMap`; при Cloud GPU
  base центр/размер выравниваются с фактическим cloud state field.
- Размер canvas меняется только при изменении `size`; ImageData переиспользуется.
- Availability каналов и отрисовка ограничены одним `update_hz`; при выключенном dock
  update сразу завершается и не опрашивает владельцев.
- Один provider draw выполняется только для видимого channel и не вызывается при
  выключенном owner-флаге или недоступном источнике.
- Debug Map не участвует в production physics и не имеет per-frame polling Tweakpane.
