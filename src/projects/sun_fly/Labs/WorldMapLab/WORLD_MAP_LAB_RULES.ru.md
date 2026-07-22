# SunFly: World Map Lab

`WorldMapLab` — standalone-композиция production MorphMesh, Grass, Trees,
Hero и `WorldMapRuntime`. Она не является новым owner мира.

## Владение

- все SunFly owners получают один `WorldMapLabOptions` namespace через lab
  webpack replacement;
- `WorldLayerSnapshotRegistry` принадлежит App и регистрирует готовые production
  providers без копирования snapshots;
- `WorldMapRuntime` читает registry, `MorphMesh.mapProjectionProvider`, owner
  `schematicLayers`, canonical `SUN_FLY_WORLD_LANDMARKS` и
  `Hero.getMapActorSnapshot()`; fake chunks, плоскость y=0 и local records запрещены;
- GUI карты монтируется ровно одним вызовом общего `addWorldMapGuiFolder`:
  лаборатория не создаёт собственные Map Enable, D, legend, Reset или копии
  контролов документа;
- `Map Document / Page Chunks` остаётся обычной вложенной Folder общего Map GUI,
  не попадает в production `Chunks` и не получает отдельный Enable;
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
- `viewCamera=development|hero` и `inputOwner=inspect|hero|none` разрешаются одним
  coordinator; `development + hero` допустим, `hero + inspect` становится `none`;
- переход в Hero Camera идёт через `handoffDevelopmentCameraToGameplay`, возврат
  сохраняет текущую pose общей PerspectiveCamera.

## Стоимость

- `show_production_visuals=false` скрывает Morph/Grass/Trees scene geometry после
  их owner update, но не прерывает публикацию реальных snapshots;
- Map Off прекращает опрос map providers и не меняет owner enabled/config;
- Debug Gizmo Host один на scene; Hero/Grass providers опрашиваются только при
  включённом owner D;
- GLTF Hero загружается только для `full_model_static` или `simulated`.
