# SunFly World Wind

`WorldWind` — единственный canonical-владелец общего объёмного ветра SunFly. Он хранит
config, интегрированную фазу, аналитическое поле, adapters потребителей и выключаемую
визуализацию. Локальные ветры `CloudField`, `Grass`, `MorphMesh`, `HeroSpirit` и деревьев
остаются художественными входами веток, но не образуют второе общее поле.

## Владелец и пространство

- Canonical config сохраняется владельцем `WorldWind` под ключом
  `world_wind_config_v1`; Tweakpane, Quick Control и runtime меняют один и тот же объект
  через apply/commit владельца.
- `WorldWindSystem` вычисляет поле в logical world-space. В `WORLD_SCROLL` все
  потребители передают позиции через общий контракт `WorldField`, а не ведут свою
  прокрутку, фазу или карту мира.
- `Base Air` задаёт направление **куда** движется воздух и скорость в world units per
  second. Gust, Volume Noise и Density используют общую интегрированную advection-фазу,
  поэтому изменение скорости или направления не телепортирует рисунок поля.
- Миграция старого `MorphMesh environment.wind` допускается только как начальный seed
  нового config. После миграции старое значение остаётся Local-входом и не является
  runtime mirror нового владельца.
- Нельзя создавать второй `WorldWindManager`, общий wind-config внутри Cloud/Grass или
  синхронизацию, которая записывает resolved-вектор обратно в локальные configs.

## Ветки и режимы синхронизации

Canonical GUI показывает цветные tabs по смыслу, как LOD/sector-группы:

- `Sky` — `cloud`;
- `Ground` — `grass` и `surface`;
- `Character` — `spirit`;
- `Trees` — `trees`;
- `Particles` — визуализация поля.

Each consumer хранит только способ подключения и коэффициенты реакции. Для реально
подключённых веток режимы едины:

- `Off` — ветка получает нулевой wind-вектор;
- `Local` — ветка использует только собственный сохранённый ветер;
- `World` — ветка читает только World Wind;
- `Blend` — смешивает Local и World по `mix`.

`response`, `gust_response`, `noise_response`, `density_response` и
`vertical_response` меняют реакцию конкретной ветки, но не исходное поле. Направление,
сила и фаза общего ветра поэтому согласованы у облаков, травы, поверхности, персонажа
и частиц, а художественный изгиб/масштаб остаётся ответственностью consumer-а.

Вкладка `Trees` заранее сохраняет место ветки в общей схеме, но её controls выключены,
пока реальный tree-runtime не получит adapter. Это не должно маскироваться фиктивным
ветром в debug или легенде. Визуализация `Particles` не имеет собственного Local-поля:
для неё допустимы только `Off`, `World` и `Blend`, где `Blend` управляет долей общего
поля в отображении.

## Объём, шум и плотность

Итоговый sample состоит из `Base + Gust + Volume Noise`, после чего Density мягко
модулирует его величину. Это детерминированное аналитическое 3D FBM-поле, а не fluid
simulation, 3D texture или новая физика столкновений.

- Gust создаёт крупные согласованные зоны усиления и ослабления базового потока.
- Volume Noise добавляет боковое, продольное и вертикальное отклонение по XYZ.
- Density отдаёт `density01` визуализации/debug и меняет скорость между `floor` и полной
  силой. Она не является отдельным направлением ветра.
- Число octaves ограничивается config и профилем визуализации. Дорогой 3D gradient на
  каждую вершину травы или дерева запрещён; consumer получает уже resolved-сигнал либо
  использует дешёвую shader-аппроксимацию общей фазы.

У мира нет одной готовой физической density texture. Grass Density и Tree Density
являются картами размещения объектов и не должны автоматически становиться плотностью
воздуха. World Wind владеет собственной volume density, а связь с поверхностью получает
только через опубликованный `WorldField` contract.

## Контракт WorldField и Ground Height Mask

- CPU-путь переводит world position через `worldToFieldPosition(...)` и читает
  `sampleGroundHeightMaskAtField(...)` только когда Ground Height Mask реально включена.
- Полученное `surfaceDensity01` является optional входом `sampleWorld`; режимы
  `ignore`, `blend` и `multiply` определяют, как он соединяется с procedural density.
- Отсутствующая/выключенная Ground Height Mask не заменяется нулём: sampler продолжает
  использовать чистую procedural volume density.
- GPU-визуализация использует существующие `WorldField.bindMaterialUniforms(...)`,
  height texture, её size/offset и опубликованные uniform-параметры Ground Height Mask.
  Отдельная height/density texture для ветра запрещена.
- Height texture нужна частицам для surface band и согласования с рельефом; сама высота
  не объявляется универсальной плотностью воздуха.

## Визуализация и бюджеты GPU

Wind particles — наблюдаемое представление настоящего поля, а не источник его физики.
Renderer держит фиксированный instanced pool и рисует экранные quads/streaks одним draw
call без CPU-симуляции каждой частицы. Профили качества фиксированы:

- `Low` — 256 instances и одна octave в visualization shader;
- `Balanced` — 512 instances и не более двух octaves;
- `High` — 2048 instances и настроенное число octaves;
- `Custom` — ручной `count` от 1 до 4096; тяжёлую перестройку
  применять только на commit, а не на каждый storage-write во время drag.

Окно визуализации ограничено нечётным `window_chunks` вокруг anchor. Плотность управляет
видимостью, сила — длиной/яркостью, а `size`, `opacity`, `streak_length` и цвета остаются
художественными параметрами. Частицы не создают отдельный bloom pass и не должны
включать второй post-processing pipeline.

Видимые fragments штрихов записывают scene depth после собственного alpha-discard.
Благодаря этому существующий `CloudScreenPass` марширует только облако перед частицей:
частицы над облаками не теряются, а отдельный color+depth RT для World Wind не нужен.

## World debug и Debug Map

- 3D debug использует переиспользуемый `LineSegments` buffer и тот же `sampleWorld`, что
  consumers. Grid пересчитывается только при активном `D` или режиме `Vectors`.
- Источники `base`, `volume`, `resolved`, `difference` используют общие цвета из
  `WorldWindGuiMeta`; renderer и легенда не дублируют HEX-значения.
- Срезы `Ground`, `Hero`, `Cloud`, `Custom` показывают реальные высоты sampling-а.
- 2D-карта регистрируется provider-ом `world-wind` в существующей World-карте
  `DebugMapDock`. Она является редким Canvas2D CPU-overlay, а не новой абсолютной
  панелью, WebGL context, render target или GPU readback.
- Provider рисует density и векторы поверх общей карты и публикует режимы веток в её
  legend. При выключенном `debug.map_enabled` sampler карты не вызывается.

## Lifecycle

1. Создать `WorldWind` после `WorldField`, передав legacy wind только для миграции.
2. Вызвать `beginFrame(delta, elapsed)` ровно один раз до обновления consumers.
3. Consumers вызывают `sampleWorld(...)`, `resolveConsumer(...)` или directional adapter
   с собственной logical world position. Для удерживаемого результата передавать свой
   output bag/vector; shared output читается сразу и не сохраняется между вызовами.
   Низкозатратные adapters Cloud/Grass/Surface берут общий сигнал в опорной точке своей
   системы и сохраняют уже существующую локальную shader-волну. Они не запускают полный
   3D FBM отдельно для каждой вершины травы, облака или surface-instance.
4. После обновления героя передать актуальный anchor/camera в `update(...)` для particle
   и debug renderers.
5. Normalize/reset меняют вложенный config in-place, чтобы Tweakpane bindings не теряли
   ссылки. Storage обновляется только на commit.
6. При dispose снять GUI/navigation и Debug Map registration на стороне владельца сцены,
   освободить geometry/material и удалить Group.

## Выключение и стоимость

- `World Wind.enabled = false` останавливает интеграцию общего поля; world-samples
  возвращают нулевой вектор, particle/debug renderers скрыты. Ветка `Local` при этом
  может продолжить собственный legacy/local ветер.
- `consumer.mode = Off` выключает только конкретную ветку и не меняет другие consumers.
- `visualization.enabled = false` или режим без particles убирает particle draw call и
  не обновляет его layout/uniforms.
- `debug.enabled = false` и `debug.map_enabled = false` исключают CPU grid/map sampling.
- Выключенный runtime не должен создавать массивы, пересобирать geometry, обходить
  чанки или выполнять noise sampling; допустима только постоянная дешёвая проверка
  lifecycle.
- Runtime sampling использует стабильные `Vector3`/sample bags. Новые allocations в
  per-frame/per-vertex consumer loop запрещены.

Новый объект подключается как consumer существующего владельца. Если ему нужен другой
ветер, это Local-вход или отдельный коэффициент реакции ветки, а не новый canonical owner.
