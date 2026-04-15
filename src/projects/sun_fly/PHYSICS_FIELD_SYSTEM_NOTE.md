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
