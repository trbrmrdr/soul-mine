# SunFly: World Map

`WorldMapRuntime` — read-only представление уже существующего мира. Он не является
production owner, не создаёт mirror config и не управляет residency.

## Источники

- `WorldLayerSnapshotRegistry` — единственный каталог Morph/Grass/Trees и будущих owners;
- `MorphMesh.mapProjectionProvider` — low-resolution height + Ground Height Mask без PBR;
- `HeroMapActorSnapshot` — bounds, orientation, heading и velocity без обязательной модели.

Запрещено подменять отсутствующий provider fake chunks, нулевой землёй или локальной
физикой. Недоступный слой остаётся скрытым и показывает причину через snapshot.

## Стоимость

- поверхность ограничена `surface_resolution <= 65` и обновляется по lab interval;
- retained records рисуются четырьмя pooled `InstancedMesh` Near/Mid/Far/Preload;
- ground Tree record-proxy поднимается тем же дешёвым Morph height-sampler, что и
  map surface; это только позиция box-proxy карты и не меняет production Trees;
- `record_limit` ограничивает общую сумму map proxy во всех Near/Mid/Far/Preload,
  а не каждый tier отдельно; production records не удаляются;
- Hero-вектора и контуры зон обновляют постоянные typed buffers без кадрового
  создания geometry, attributes и colors;
- PBR, GLTF, animation mixer, owner density texture и второй lifecycle карта не создаёт;
- при Map Off update немедленно завершается и не опрашивает providers.

## Camera и input лаборатории

Лаборатория наследует единственную BaseApp Development Camera. Локальные
`OrbitControls`, keyboard listeners и второй `DevelopmentCameraController` запрещены.

Состояния независимы:

- `viewCamera = development | hero` — какой ракурс рендерит кадр;
- `inputOwner = inspect | hero | none` — кто получает gameplay/navigation input.

`development + hero` допустим: свободная камера наблюдает движущегося Hero.
`hero + inspect` нормализуется в `none`. При возврате из Hero Camera восстанавливается
Development Camera. Map runtime не пишет transform Hero; simulated Hero получает input
через production router и обычный Hero lifecycle.
