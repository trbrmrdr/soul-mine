# IslandField: правила экспериментальных летающих островов

## Назначение

`IslandField` — отдельный opt-in runtime-owner летающих островов SunFly. Он не
заменяет `WorldField`, `MorphMesh` или `CloudField` и не меняет стабильный мир при
`enabled=false`.

Пространственный контракт гибридный:

- размещение и residency records являются настоящими `volume_3d` в глобальных
  `(cellX, cellY, cellZ)`;
- форма отдельного острова является компактной закрытой `surface_shell`:
  верх, низ и боковой contour;
- пустой воздух не хранится как плотный набор voxel/JS-object.

## Источник истины

- Общая адресация, `origin`, размер базового куба и `WORLD_SCROLL` принадлежат
  `WorldField` и `WorldVolumeGrid`.
- `IslandField` владеет только sparse records, их seed/shape, render geometry,
  материалами и runtime metrics.
- Identity record — целая anchor-cell `x:y:z`. Камера выбирает residency, но не
  пересеивает остров.
- Потенциальные anchors лежат на редкой решётке `spacing_cells`; только прошедшие
  deterministic density hash создают record. Пустые кандидаты не создают объекты.
- Config один: Tweakpane, `Chunks` и Quick Control обязаны вызывать
  `applyQuickPatch()` либо тот же `ChunkLayerControl`, а не хранить mirror-state.
- Storage key один: `island_field_config_v1`; App сохраняет config только по
  owner-событию с `commit=true`.

## Координаты и движение мира

- Корневая `IslandField.position` один раз за кадр получает layout-world позицию
  `(0, 0, WorldField.origin.y)`.
- Mesh records находятся в layout-local координатах. При `WORLD_SCROLL` двигается
  один корень, а не каждый остров отдельно.
- Focus берётся из `activeCamera.getWorldPosition(...)` и переводится в глобальную
  cell через `WorldVolumeGrid.worldToCell(...)`.
- Окна Near/Mid/Far/Preload являются полными нечётными XYZ-окнами. Tier равен самой
  дальней из осей X/Y/Z.

## Residency и render

- Near, Mid и Far сохраняют sparse records; закрытая geometry соответствующего
  XZ resolution создаётся только для frustum активной игровой камеры и малого
  preload-margin вокруг него.
- Preload хранит deterministic record без geometry/material allocation.
- При переходе focus через cell boundary переиспользуются records пересечения;
  создаётся и освобождается только изменившийся набор.
- Active camera выполняет manual frustum test: вне margin geometry освобождается,
  внутри margin подготавливается, а draw остаётся только внутри реального frustum.
  Это не удаляет sparse record и не меняет его identity.
- `max_records` жёстко ограничивает суммарные Near/Mid/Far/Preload records;
  deterministic сортировка сохраняет сначала Near, затем Mid/Far/Preload.
- `cast_shadows` по умолчанию выключен. Тени включаются только после отдельного
  измерения GPU budget; скрытая Near-only политика без config запрещена.
- Верх, бок и низ используют три общих `MeshStandardMaterial`, а не три материала
  на каждый остров.

## Shape contract

- Контур строится связной радиальной функцией с низкочастотной нерегулярностью.
  Генератор не создаёт случайные отдельные пиксельные островки внутри record.
- `top_relief_cells` управляет только верхней функцией высоты.
- `edge_depth_cells` гарантирует замкнутый край.
- `core_depth_cells` и `underside_power` формируют каменный низ.
- `balanced / plateau / spire` — три параметрических профиля одного генератора,
  а не три независимых runtime-path.
- Геометрия создаёт только занятые верхние/нижние quads и contour walls. Плотный
  `resolution³` voxel volume запрещён до отдельного требования пещер или разрушения.

## Lifecycle и стоимость выключения

- До первого `update(camera)` включённая система не создаёт geometry/materials.
- `enabled=false && debug=false` немедленно освобождает все records,
  BufferGeometry, materials и дочерние scene objects. Последующие `update()`
  завершаются до любых allocations.
- `dispose()` выполняет тот же полный release, снимает config listeners и удаляет
  owner из scene graph.
- `debug=false` не создаёт debug geometry. `debug=true` может работать при
  выключенном production и показывает вложенные Near/Mid/Far XYZ lattice одним
  общим `LineSegments` draw call.
- Runtime metrics различают resident records, meshes, frustum-visible meshes,
  triangles, geometry bytes и rebuild counters.

## Публичный API интеграции

- `update(activeCamera)` — residency, O(1) world-root transform и frustum.
- `applyConfig(config?)` — normalize/apply существующего config object.
- `applyQuickPatch(patch, commit)` — единый путь компактных действий.
- `subscribeConfig(listener)` — owner event для сохранения и внешних UI projection.
- `getChunkLayerControl()` / `addChunkLayoutGui(folder)` — canonical chunk builder с
  layer id `islands`.
- `addGui(folder)` — полная локальная проекция того же builder.
- `forEachRecord(visitor)` — allocation-free чтение production records для будущего
  debug/scatter adapter; внешний код не владеет record lifecycle.

## Что пока намеренно не входит

- Grass и object scatter adapters.
- PBR biome/height/density asset maps.
- Collision/physics и surface sampler птицы.
- WorldWind response, underside debris и cloud envelope.
- Worker generation, mesh batching, fade/hysteresis и authored IslandField Lab.
- SDF/voxel caves, destruction, water simulation и planets.

Эти системы подключаются потребителями поверх стабильных IslandField records. Они не
должны переносить владельца островов обратно в `MorphMesh`, `CloudField` или GUI.
