# Physics Field Work Split Plan

## Цель

Разделить дальнейшую работу на два независимых направления:

- physics core
- field render/debug

Так можно параллельно развивать unified field physics и визуализацию поля без смешивания задач и без постоянного перетягивания архитектуры между runtime и debug.

## Общий принцип

- Поле одно.
- Источник данных один.
- Runtime и render должны читать один и тот же field contract.
- Debug не должен создавать свою отдельную физику.
- Render не должен заставлять physics менять форму данных только ради картинки.

## Поток A: Physics Core

### Зона ответственности

- `FieldSample`
- `FieldProfile`
- `SurfaceFieldAdapter`
- `ContactSolver -> NearFieldResponse`
- `HeroMotion` и force-stage

### Что делается здесь

- unified near-field response вместо отдельной contact-схемы;
- `boundary_w` и active field band от `phi`;
- slope / stick / slide / impact через единый response;
- подготовка signed / two-sided field;
- перенос той же модели на `air / space / anomalies`.

### Что physics не должен делать

- не рисует debug mesh;
- не знает про буферную отрисовку;
- не создаёт специальные debug-only spatial структуры.

## Поток B: Field Render / Debug

### Зона ответственности

- отдельный render object для field debug;
- chunk-based field visual layers;
- буферные векторы, узлы, оси;
- surface layers вдоль нормали;
- будущие particles / instanced carriers.

### Что делается здесь

1. Внутренний debug sub-chunk:
- размер `0.5 * world chunk size`;
- используется как render layout, а не как отдельный физический chunk.

2. Отдельные render objects:
- `FieldDebugLayout`
- `FieldVectorBufferRenderer`
- `FieldSurfaceLayerRenderer`
- позже `FieldParticleDebugRenderer`

3. Источник данных:
- существующие world chunks;
- существующие текстуры/буферы поля;
- surface carrier из `MorphMesh`.

4. Первый visual mode:
- граница поля как surface layer;
- chunk-based polygons с текстурами;
- без per-node mesh rebuild.

5. Второй visual mode:
- несколько surface layers, смещённых по нормали;
- видна толщина/extent поля вверх и вниз от boundary.

6. Третий visual mode:
- буферные vectors / axes / node bounds.

7. Четвёртый visual mode:
- внутренние particles / textured points.

### Что render/debug не должен делать

- не пересчитывает отдельную field physics;
- не держит собственную "альтернативную" геометрию мира;
- не делает тяжёлый rebuild из отдельных `Mesh` на каждую ноду.

## Общий контракт между потоками

Physics обязан отдавать:

- `phi`
- `normal`
- `boundary point`
- `gravity_v`
- `flow_v`
- later: `boundary_w`, `field_extent`, energy-like channels

Render обязан читать:

- те же значения без изменения физической семантики;
- существующие world-space carriers;
- существующие textures / buffers / uniforms.

## Ближайший порядок работ

### Physics

1. Перевести `ContactSolver` в `NearFieldResponse`.
2. Ввести active boundary band от `phi`.
3. Свести slope / stick / slide / impact в одну модель.

### Render

1. Зафиксировать `sub_chunk_size = 0.5 * main chunk`.
2. Убрать heavy mesh-debug как основной путь.
3. Вынести field debug в отдельные render objects.
4. Сделать surface texture mode по chunk-данным.
5. Добавить stacked surface layers по нормали.
6. Затем уже vectors и particles.

## Критерий, что разделение удалось

- physics можно менять без переписывания debug renderer;
- render можно улучшать без правки `HeroMotion` и field response;
- оба потока используют один и тот же field contract;
- debug показывает реальное поле, а не отдельную debug-физику.
