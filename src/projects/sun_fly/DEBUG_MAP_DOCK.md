# SunFly Debug Map Dock

Все runtime-карты в левом нижнем углу регистрируются в одном `DebugMapDock`.
Новый слой не имеет права самостоятельно задавать `left/bottom` и рисоваться
поверх уже существующей карты.

## Контракт

- UI/layout живёт в DOM: названия, Stack/Tabs, hide, active map и legend.
- Пиксели GPU-карт рисуются существующим Three/WebGL renderer в прямоугольник,
  который выдаёт dock. Второй WebGL context и GPU readback запрещены.
- CPU-карты могут использовать Canvas2D, если читают уже существующую CPU-копию
  данных. World/Morph map читает `WorldField` surface `DataTexture.image.data`.
- `Stack` показывает включённые карты снизу вверх. `Tabs` оставляет один общий
  viewport и торчащие вкладки с названиями доступных карт.
- `Overlay` использует один квадратный viewport. `World / Morph / Grass` является
  прозрачным CPU-overlay, а `Cloud state` или `Hero camera` выбирается как одна
  GPU-база. Две GPU-базы одновременно не смешиваются: это сохраняет один renderer,
  не требует дополнительного render target и не добавляет GPU readback.
- Каждая карта обязана иметь стабильный id, title, enable и optional legend.
- В будущем несколько providers объединяются слоями внутри одной карты, а не
  создают новый абсолютный overlay.

## World / Morph / Grass map

Показывает height texture, WorldField chunks, Morph Near/Mid/Far windows,
позицию/направление камеры, героя, движение, ветер и направление солнца. При
`Surface objects (LOD) > D` поверх карты добавляются центры и границы Near
(зелёный), Mid (жёлтый) и невидимого Preload-кольца (фиолетовый); тот же debug
можно одновременно видеть геометрией непосредственно в мире.

При `Grass > Surface / Render Layout > D` та же карта показывает зелёную
процедурную Density Map. Это тот же deterministic sampler, которым Grass до
создания geometry компактизирует candidate roots; отдельной grass-карты,
WebGL-контекста и debug-only texture нет. Height и Grass слои используют один
`getHeightTextureCenterField()`, поэтому overlay не дрейфует относительно
фактической Morph height texture.

Опциональный янтарный слой `Ground Height Mask` показывает опубликованную
Morph Terrain Alpha Height-маску. Он использует production CPU sampler
`WorldField`, обновляется только с частотой общей карты и не создаёт отдельную
texture, canvas или игровой update loop. Легенда обозначает значение как
`A ground alpha`.

## Cloud state map

Существующая GPU-only CloudField map остаётся без readback, но её origin/size
теперь задаются прямоугольником `DebugMapDock`.

## Hero camera

Существующий WebGL preview игровой камеры зарегистрирован как третья GPU-панель.
Его viewport/scissor берутся из dock, поэтому он больше не перекрывает World/Morph
или Cloud map и автоматически участвует в Stack/Tabs/Overlay.

## Пространственное совмещение

- Все body имеют одинаковый квадратный pixel size.
- При Cloud GPU-base CPU-карта центрируется на фактической render camera и читает
  `CloudField` runtime `state_world_size`, поэтому World/Grass/hero/chunk overlays
  используют тот же field-space span, что и Cloud state.
- При `World Visual Lab / Деревья / LOD map debug` World-карта показывает
  фактические Tree chunk records и identities: Near зелёным, Mid жёлтым, Far
  красным, Preload фиолетовым, а clear radius — голубой пунктирной границей.
  Яркость marker-а показывает реальный record/asset fade; серый candidate уже
  имеет постоянную identity и позицию, но ещё ждёт GLTF asset.
- Тот же переключатель показывает в 3D полную effective-сетку
  Near/Mid/Far/Preload по всем нужным WorldField chunks, а отдельные точки —
  фактические Tree candidates. Сетка не фильтруется budget, density, fade,
  frustum или готовностью GLTF и остаётся видимой при выключенном Tree Layer.
  Она двигается общей фазой WorldField и перестраивается только при изменении
  chunk/revision/LOD/height-offset state key. Preload виден в debug, но никогда
  не является видимой заглушкой в production-сцене.
- `Trees / Density Map > D` и `Quick Control / DBG / Tree density` добавляют на эту же CPU-карту итоговое production-поле деревьев. При `Height` это Ground Height Mask, при `Height × Density` — её произведение с TreeDensityField. Тёмное означает density `0`, зелёное — density `1`.
  Используется production `TreeDensityField`, отдельная texture/canvas-карта и
  новый update loop не создаются; sampler вызывается только с частотой карты.
- `Tree load zones` является отдельным debug-инструментом: он включает существующий `Chunk LOD > D` и показывает Near/Mid/Far/Preload, clear radius и candidate points поверх той же density-маски. Оба слоя можно включать одновременно.
