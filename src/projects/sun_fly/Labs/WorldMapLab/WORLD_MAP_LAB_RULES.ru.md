# SunFly: World Map Lab

`WorldMapLab` — standalone-композиция production MorphMesh, Grass, Trees,
Hero и `WorldMapRuntime`. Она не является новым owner мира.

## Владение

- все SunFly owners получают один `WorldMapLabOptions` namespace через lab
  webpack replacement;
- `WorldLayerSnapshotRegistry` принадлежит App и регистрирует готовые production
  providers без копирования snapshots; Map не сканирует registry ради zones/records;
- `WorldMapRuntime` читает `MorphMesh.mapProjectionProvider`, owner
  `schematicLayers` с Representation evidence, canonical
  `SUN_FLY_WORLD_LANDMARKS` и `Hero.getMapActorSnapshot()`; fake chunks,
  Map-owned live residency/records, плоскость y=0 и local records запрещены;
- GUI карты монтируется ровно одним вызовом общего `addWorldMapGuiFolder`:
  лаборатория не создаёт собственные Map Enable, D, legend, Reset или копии
  контролов документа;
- общий Map GUI заранее создаёт `Chunks · Map` как первую normal Folder: при старте
  она полностью скрыта, корневая `▦` показывает её раскрытой и повторным кликом
  полностью скрывает без navigation/focus/scroll. Folder содержит document/page
  topology и header `[legend][D][↺][ⓘ]`, не попадает в production `Chunks` и не
  получает отдельный Enable;
- после скрытой `Chunks · Map` остаются только открытые direct sections `Editor Mode`
  и `Map Display`, затем collapsed `Representation`; Map-owned `Runtime Diagnostics`
  и её live scanning/geometry отсутствуют. Owner Folder внутри `Representation`
  строятся из descriptor registry, а не из отдельного Lab whitelist;
- central `Chunks` и local Morph/Grass/Trees folders монтируют один и тот же
  `ChunkLayerControl`; это GUI-проекции, а не mirror config.

## Представления Hero

- `proxy` сохраняет логический actor snapshot и не загружает модель;
- `full_model_static` загружает production asset, но не выполняет simulation tick;
- `simulated` выполняет production `prepareFrame/finishFrame`;
- `morph` использует `MorphMeshHeroWorldAdapter`, `neutral` — общий
  `HERO_STATIC_WORLD_CONTEXT` с `surface.available=false`.

## Camera и input

- единственная inspect-камера — BaseApp Development Camera;
- локальные OrbitControls, keyboard listeners и второй camera controller запрещены;
- `viewCamera=development|hero` и сохраняемый `inputOwner=inspect|hero` разрешаются
  одним coordinator и читаются только из `map.editor`; `none` допустим только как внутренний непоказываемый fallback
  недоступной capability. Старое сохранённое `none` нормализуется в `inspect` для
  Development и в `hero` для Hero view;
- legacy `hero.view_camera` / `hero.input_owner` при загрузке один раз мигрируют в
  `map.editor`, после чего не участвуют в runtime, save и GUI. Дублирующие controls
  запрещены;
- `map.editor.simulation = live | paused` является единственным состоянием симуляции:
  `paused` реально останавливает production prepare/update/finish Lab, сохраняя render
  и управление картой; второй флаг паузы запрещён;
- переход в Hero Camera идёт через `handoffDevelopmentCameraToGameplay`, возврат
  сохраняет текущую pose общей PerspectiveCamera.

## Identity config

- normalize/reset/load/save используют общий identity-preserving apply-in-place path;
- ссылки `map.editor`, `map.document`, `map.document_trace`, `map.schematic_layers` и
  `map.schematic_channels` не заменяются после создания bindings; старое
  `runtime_overlay` и связанные поля отбрасываются normalizer-ом;
- reset соответствующего блока меняет только его поля и не создаёт stale GUI binding.

## Стоимость

- `show_production_visuals=false` скрывает Morph/Grass/Trees scene geometry после
  их owner update, но не прерывает публикацию реальных snapshots;
- Map Off прекращает опрос map providers и не меняет owner enabled/config;
- Debug Gizmo Host один на scene; Hero/Grass providers опрашиваются только при
  включённом owner D;
- GLTF Hero загружается только для `full_model_static` или `simulated`.
