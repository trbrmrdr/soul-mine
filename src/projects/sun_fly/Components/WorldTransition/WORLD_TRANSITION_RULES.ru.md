# World Transition / Upper World proof — правила

## 1. Назначение текущего slice

`WorldTransitionSystem` — мягко подключаемый proof для будущего перехода из surface-world в upper-world и вертикального 3D LOD. Текущий slice проверяет контракты состояния, координат, Tweakpane и lifecycle. Он **не является** вторым полноценным terrain.

Система по умолчанию выключена:

- `enabled = false`;
- `automatic_mode_enabled = false`;
- `debug.enabled = false`;
- при Off не вызывается `WorldField.sampleHeightWorld`, не создаются preview/debug geometry и нет draw calls;
- существующий `MorphMesh`, трава, частицы, Color Energy, Hero и камера не мутируются.

Нормализация config выполняется только при чтении и owner apply/save, а не в каждом
`update`. Активный кадр переиспользует scratch-векторы и фиксированные debug-буферы;
цвет preview и debug-геометрия обновляются только при изменении соответствующего config.

## 2. Единственный owner перехода

Только `WorldTransitionStateMachine` владеет режимами:

1. `surface` — активен исходный мир, `upper_weight = 0`;
2. `transition` — идёт переход в одну из сторон;
3. `upper` — достигнута верхняя страта, `upper_weight = 1`.

Переход меняет один непрерывный вес через `smootherstep`. Обратный запрос во время перехода не создаёт второй автомат и не даёт скачка веса. В приложении нельзя добавлять альтернативный owner этих трёх режимов.

Публичные команды будущей gameplay-связки:

- `requestUpper(source)`;
- `requestSurface(source)`.

Они не включают систему скрыто: при `enabled = false` запрос отклоняется.

## 3. Инварианты мира и координат

- Существует один `WebGLRenderer`, один render loop, один `WorldField` и один `MorphMesh`.
- Базовый размер 3D cell всегда равен `WorldField.chunkConfig.chunkSize` и не меняется из-за высоты.
- X/Z/Y cell адресуется существующим `WorldVolumeGrid`.
- XZ использует стабильное unwrapped layout-space, Y — center-index относительно `WorldField.origin.y`.
- Высота птицы считается над фактической поверхностью: `max(0, heroY - sampleHeightWorld(hero))`.
- Все пороги World Transition задаются в base cells, а не в экранных пикселях и не в новом параллельном масштабе.
- `WORLD_SCROLL` остаётся единственной цепочкой перемещения мира. World Transition её только читает через `WorldField`.

## 4. Vertical Surface LOD

Runtime-tier имеет четыре значения:

- `near`;
- `fit`;
- `far`;
- `off`.

Границы задаются `near_end_cells`, `fit_end_cells`, `far_end_cells`. `hysteresis_cells` образует Schmitt dead-band и предотвращает дрожание. Большой скачок высоты может пройти несколько tier за один update.

`lod_surface_weight` — непрерывный порт будущего surface-shell consumer: он равен 1 до границы Fit и плавно уходит к 0 на границе Far. В текущем proof этот вес **не записывается** в конфиг `MorphMesh` и не скрывает существующую поверхность. Подключение реального geometry/resolution adapter должно быть отдельной задачей владельца `MorphMesh`.

Для будущего perspective LOD чистая функция `computeProjectedSampleErrorPx` оценивает screen-space error одного height-sample. Это метрика выбора представления, а не новый размер базовой cell.

## 5. Upper preview и debug

`UpperWorldPreview` — одна прозрачная плоскость, лениво создаваемая только при ненулевом `upper_weight`. Она центрируется на текущей 3D focus-cell и показывает высоту/размер будущей upper-страты. Это визуальный proof, а не второй мир.

`WorldTransitionDebugView` — один `LineSegments` draw с фиксированным vertex budget. Он показывает локальный 3D volume и focus-axis. Debug создаётся только при `debug.enabled = true` и полностью dispose при выключении.

Нельзя создавать по объекту на каждую потенциальную volume-cell. Будущие владельцы чанков используют bounded pools и residency windows из `CHUNK_SYSTEM.md`.

## 6. Automatic mode и gameplay

Automatic mode опционален и по умолчанию Off:

- в `surface` запрос upper возникает при `altitude_cells >= enter_upper_cells`;
- в `upper` запрос surface возникает при `altitude_cells <= return_surface_cells`;
- разные пороги дают hysteresis режима мира.

Color Energy остаётся владельцем количества/цвета энергии. World Transition не читает GPU-частицы и не списывает ресурс. Будущая связка имеет вид:

1. gameplay проверяет CPU metrics/store Color Energy;
2. явно проверяет `world_transition_hook_enabled` и событие boost/teleport;
3. вызывает `requestUpper("color_energy_boost")`;
4. World Transition меняет только своё состояние/веса.

Этот контракт не даёт renderer частицам владеть игровым переходом.

## 7. Tweakpane и сохранение

- Канонический объект: `WorldTransitionConfig`.
- Storage key: `world_transition_config_v1`.
- UI редактирует сам config, без зеркальной копии.
- Корневая папка: `Gameplay -> World Transition`.
- В header обязательны Enable, `D`, Reset и Info.
- Manual Request Upper / Request Surface служат только для proof-проверки.
- Полная смена save должна применять тот же config через общий project-save lifecycle; World Transition не перезагружает страницу самостоятельно.

## 8. Lifecycle

`dispose()` обязан:

- сбросить автомат в `surface`;
- dispose preview geometry/material;
- dispose debug geometry/material;
- удалить group из parent;
- не трогать `WorldField`, `MorphMesh`, Hero, Color Energy и общий renderer.

Запрещено добавлять второй RAF, второй renderer, второй `GameHudRoot`, второй `WorldField` или второй owner перехода.
