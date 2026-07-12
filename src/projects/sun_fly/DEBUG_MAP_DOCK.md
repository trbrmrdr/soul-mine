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

## Cloud state map

Существующая GPU-only CloudField map остаётся без readback, но её origin/size
теперь задаются прямоугольником `DebugMapDock`.

## Hero camera

Существующий WebGL preview игровой камеры зарегистрирован как третья GPU-панель.
Его viewport/scissor берутся из dock, поэтому он больше не перекрывает World/Morph
или Cloud map и автоматически участвует в Stack/Tabs.
