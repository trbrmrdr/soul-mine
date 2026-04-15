# Physics Field System Note

## Текущее решение

- Debug поля больше не должен опираться на глобальную chunk-схему мира.
- Для визуализации поля введён отдельный локальный volume вокруг героя.
- Этот volume:
  - глобально ориентирован по осям мира,
  - сдвигается только при переходе героя через границу локального chunk,
  - живёт своей отдельной быстрой spatial-схемой.
- Размер этого chunk теперь не настраивается произвольно:
  - он жёстко привязан к одному внутреннему сектору `1x1`,
  - размер сектора равен базовому `worldField.chunkConfig.chunkSize`.
- Перемещение этого volume теперь тоже идёт не целым chunk jump:
  - carrier-window остаётся тем же по размеру,
  - внутри него живут sub-chunks равного размера,
  - при выходе героя за границу окна достраивается только один входящий слой sub-chunks.

## Текущая структура

### Data layer

- `src/projects/sun_fly/Physics/FieldNodeVolume.ts`

Хранит и обновляет volumetric nodes локального field chunk.

Каждый node уже содержит:

- `position_local`
- `phi`
- `boundary_point_local`
- `normal`
- `gravity_v`
- `flow_v`
- `slope_v`
- `boundary_v`
- `total_v`
- `surface_w`
- `inside`
- `on_surface`

Это и есть базовый carrier для будущих particles / buffer data / non-debug rendering.

### Debug renderer

- `src/projects/sun_fly/Physics/FieldDebugSystem.ts`

Сейчас он только визуализирует nodes:

- box локального chunk,
- volumetric points,
- debug vectors.

То есть renderer больше не является источником данных.

## Минимальный контракт текущего volume

Оставлены только два spatial-параметра в архитектурном смысле:

- `local_chunk_size`
- `cube_resolution`

Смысл:

- `local_chunk_size` теперь не пользовательский параметр, а производная величина:
  - он всегда равен одному внутреннему сектору `1x1`;
- `cube_resolution` задаёт одинаковую плотность деления по `x / y / z` внутри этого chunk.

Практически это означает:

- один большой volume-контейнер;
- внутри него равномерная lattice из sub-chunks;
- переход carrier-а идёт на один `cell_size`, а не на весь `local_chunk_size`.

Отдельных осевых радиусов и отдельных плотностей по разным осям больше не нужно.

## Зачем это сделано

Чтобы одна и та же структура потом могла:

- рисовать debug поля;
- стать входом для `InstancedMesh`/`Points`;
- хранить промежуточные физические значения;
- выборочно рисовать только surface-band nodes;
- позже стать не-debug visual layer, а не только диагностикой.

## Следующий этап

Следующий этап после текущего минимального volume-debug:

1. Перевести отрисовку nodes с множества mesh-объектов на buffer/instanced path.
2. Ввести отдельный surface-band render:
   - рисуются только nodes около середины поля,
   - сама `MorphMesh` остаётся отдельной визуальной поверхностью.
3. Начать использовать node-buffer как carrier для future particles:
   - debug values,
   - field energy,
   - inertia transfer,
   - другие пространственные каналы.
4. Только после стабилизации этого carrier идти в более глубокую unified near-field physics.

## Новое разделение работы

Дальнейшая работа разделяется на два независимых потока:

1. Physics core
- `FieldSample / FieldProfile`
- `SurfaceFieldAdapter`
- `ContactSolver -> NearFieldResponse`
- `HeroMotion` field response

2. Field render/debug
- отдельные render objects для field debug;
- chunk-based surface layers;
- buffer vectors / axes / node bounds;
- later particles / instancing.

Подробный split-plan:

- `src/projects/sun_fly/PHYSICS_FIELD_WORK_SPLIT_PLAN.md`

## Что уже сделано в потоке B

- Добавлен `FieldDebugLayout`:
  - держит main chunk и внутренний `sub_chunk_size = 0.5 * main chunk`.
- Добавлен `FieldVectorBufferRenderer`:
  - chunk bounds,
  - sub-chunk bounds,
  - axes,
  - vectors через буферный path.
- Добавлен `FieldSurfaceLayerRenderer`:
  - локальный debug chunk вокруг героя,
  - chunk polygons,
  - временно CPU-local surface sampling как carrier поверхности,
  - layered offset вдоль нормали по `field_extent`.
- `FieldDebugSystem` теперь только координирует эти объекты и GUI.
- `FieldDebugLayout` дополнительно перестроен под blockfield-привязку:
  - центр layout двигается относительно героя,
  - шаг привязки теперь равен `sub_chunk_size = 0.5 * main chunk`,
  - blockfield-layout отделён от внутреннего sample-resolution.
- Debug field больше не использует один `cube_resolution` для всех ролей:
  - `sample_resolution` управляет только volumetric nodes и vector-sampling;
  - `surface_resolution` управляет только полигональностью layered surface;
  - `stream_batch_layers` управляет количеством slab-updates за кадр;
  - `vector_band` ограничивает векторный debug зоной около boundary.
- `FieldSurfaceLayerRenderer` больше не пересобирает carrier-полигоны на каждый сдвиг центра:
  - rebuild идёт только при смене chunk size / surface resolution / layer count / extent;
  - движение героя обновляет только carrier-position и vertex data.
- Layered surface debug перестроен ближе к физическому near-field:
  - offsets вдоль normal больше не линейные;
  - слои уплотняются ближе к boundary и читаются плотнее около середины поля.
- `FieldNodeVolume` стримится пакетами:
  - target-center приходит от `FieldDebugLayout`,
  - update может сдвигать volume сразу по нескольким осям,
  - за кадр можно достраивать несколько входящих sample-layers вместо одного.
- `FieldDebug` оформлен по схеме `Config + GuiMeta`:
  - `src/projects/sun_fly/Physics/FieldDebugConfig.ts`
  - `src/projects/sun_fly/Physics/FieldDebugGuiMeta.ts`
- GUI больше не является одним длинным flat-блоком:
  - `Chunk` группа хранит chunk-oriented настройки и monitors,
  - `Surface` группа хранит layered surface carrier,
  - `Vectors` группа хранит временный sample-volume debug.
- В `Chunk` группе field debug теперь опирается на четыре основных параметра:
  - `mesh_size` как read-only размер одного world/render chunk-а,
  - `render_chunk_resolution` как полигональность render chunk-а,
  - `render_chunk_window` как количество chunk-ов, которые постоянно занимает объект field debug,
  - `render_chunk_padding` как preload/max shift при переходе через центр.
- `FieldSurfaceLayerRenderer` больше не строит один local patch:
  - он держит reusable chunk-slot pool,
  - источник chunk-координат — `WorldField.activeChunks`,
  - видимое окно выбирается вокруг `render center chunk`,
  - размер окна задаётся `render_chunk_window`,
  - preload ограничивается радиусом этого окна и доступным world window.
- Для layered surface carrier введён `surface_wireframe`:
  - можно читать саму сетку полигона поверх field layers,
  - это приближает debug carrier к чтению `MorphMesh` как chunk-based surface.
- Толщина layered field debug теперь связана с физикой:
  - `near_h` остаётся физическим размером near-field зоны,
  - `extend` — только визуальный множитель debug carrier-а,
  - итоговый debug extent считается как `near_h * extend`.
- Для текущего debug surface carrier уточнена semantics mesh:
  - `extend` не должен менять footprint самой surface mesh-формы;
  - layered mesh сохраняет форму surface carrier-а;
  - `extend` меняет только вертикальный разлёт слоёв по `y`.
- Специальный случай:
  - при `extend = 0` debug carrier всё равно использует базовый физический размер `near_h`,
  - то есть `0` читается как “без дополнительного debug-растяжения”, а не как нулевая толщина поля.
- Surface carrier больше не читает шумный глобальный CPU/path через `sampleHeightWorld()`:
  - chunk mesh заполняется напрямую из `WorldFieldChunk.heights`,
  - это делает reusable chunk-slot surface стабильнее при смене assigned chunk key.
- `axes / nodes / total` временно убраны из активного GUI:
  - они не считаются текущими основными каналами чтения near-field surface,
  - но внутренняя поддержка пока не удалена окончательно.

## Что ещё остаётся в потоке B

- vector/node debug всё ещё сидит на временном `FieldNodeVolume`;
- убрать временную зависимость vector/node debug от `FieldNodeVolume`;
- перевести spatial/vector sampling на прямое чтение существующих field carriers;
- добавить `FieldParticleDebugRenderer`;
- расширить layered surface debug до более полного объёмного field view.
- вернуть `FieldSurfaceLayerRenderer` с временного CPU-local path на texture/buffer-driven carrier после стабилизации видимого debug.
