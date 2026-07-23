# Fireflies — authored foundation F0A

## 1. Текущий статус

`FireflyMeadowLayout` — это детерминированный authored-каталог лугов и
логических кластеров, а `FirefliesAuthoredSchematicSource` — read-only Map
capability. F0A не является production runtime светлячков: здесь нет симуляции,
GPU-частиц, proximity/contact/collection, gameplay-состояний и update loop.

## 2. Identity и плотность

- Базовая identity принадлежит canonical surface shell:
  `(cellX, cellZ)` для meadow cell и `(cellX, cellZ, clusterSlot)` для кластера.
- Y не является chunk identity. Высота берётся из нейтрального authored habitat
  sample и используется только как положение проекции.
- Кластер — логическая authored-группа. Нельзя создавать JS-объект на каждого
  визуального светлячка. Будущий GPU renderer может раскрыть один кластер в
  множество визуальных частиц без изменения catalog identity.
- Итоговая authored-плотность определяется формулой
  `meadowNoise × habitat`. Второй Grass/noise runtime для этого не создаётся.
- Каталог не зависит от Camera, Hero, времени, focus, residency и
  `WORLD_SCROLL`; смена query bounds не меняет identity общей области.

## 3. Владение и consumers

- Fireflies владеет authored layout, seed, cluster slots и Fireflies palette.
- Map — только read-only consumer нейтрального
  `WorldAuthoredSchematicSource`. Map не меняет Fireflies config и не владеет
  генерацией.
- Будущая production residency обязана использовать тот же
  `FireflyMeadowLayout`, а не строить параллельный каталог по Camera/chunks.
- Будущий редактор пишет только в canonical Fireflies config через owner API.
  Map config, saves других систем и локальные mirror-config для Fireflies
  запрещены.
- `EnergyFlow`, Grass paint/анимация травинок, Hero charge и GPU rendering
  остаются отдельными владельцами. Их runtime-состояние нельзя переносить в
  authored meadow catalog.

## 4. Bounded contract

- Полная density-проекция перечисляется только в переданных document bounds.
- Cluster points перечисляются только в detail bounds выбранной page и её
  разрешённого Map page ring.
- Каждый обход обязан соблюдать caller budget и внутренний hard cap, иметь
  стабильный порядок и переиспользовать datum/sample scratch.
- Disabled channel не запускает sampling. Недоступный habitat публикуется как
  честный `available: false` с причиной и не заменяется placeholder-данными.

## 5. Что не входит в F0A

В этой фазе не создаются Content GUI, `Chunks · Fireflies`, Map descriptor
registration, storage key, production `Enable`, GPU buffers/materials,
proximity/contact/collection, связь с Hero или второй Grass/noise runtime.
