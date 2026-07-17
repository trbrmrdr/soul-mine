# Grass Root Distribution Rules

Этот контракт защищает рабочую Camera Tiles оптимизацию при изменении распределения травы.

## Режимы

- `organic roots = on` — основной путь. Root имеет canonical identity `(field chunk x, field chunk z, root index)` и движется общей фазой WorldField без локального tile-wrap.
- `organic roots = off` — визуальный и технический fallback к предыдущему R2 layout. Его нельзя удалять, пока Organic Roots не проверен во всех игровых камерах.
- `experimental N/M/F` выбирает количество LOD-зон, а `camera tiles` только включает frustum culling. Они не должны менять root identity.
- `ground mask = Off / Height / Height × Density` выбирает источник принятия canonical root. `Height` использует общий Morph/WorldField Ground Height Mask вместо Grass Density, а `Height × Density` перемножает оба поля.

## Grass Wind

- Canonical художественные параметры живут только в `tree.wind`: `enabled`, Local
  direction/physical speed, phase scale, bend gain, variation, wave scale и smoothing.
  `uTest_1/2/3`, `wind_wave_scale`, `noise_bias` и `flowMul` допускаются только как
  migration aliases старых save и не возвращаются в нормализованный config.
- `Local` сохраняет Grass/Surface Legacy вход, `World` читает resolved World Wind,
  `Blend` соединяет их по consumer mix, `Off` даёт нулевую скорость и изгиб.
- Physical speed интегрирует непрерывную фазу. Direction, speed, bend и wave scale
  сглаживаются экспоненциально и не входят в root/layout key.
- Процедурная wind-domain всегда использует тот же WorldField shift, что и canonical
  roots. Отдельный parallax/world-follow multiplier запрещён: он создаёт видимое
  скольжение волны по неподвижной траве.
- `bend_gain` ограничен 60 градусами, а `variation` меняет только локальную
  неравномерность фронта от общего изгиба к simplex-полю. Технический `noise_bias`
  не является художественной настройкой.
- `Ambient Pulse (Legacy)` имеет отдельное время. `Wind Glow` читает стабильную
  симметричную выборку wind phase и выключается вместе с `tree.wind.enabled`.
- `Interaction / Pressure Pulse` читает существующие `peak/age` из trail-map и меняет
  только цвет. Он не создаёт вторую карту, не деформирует геометрию и не связан с
  World Wind particles. Рост `peak` ведёт заливку от кончика вниз во время контакта,
  затем `age` завершает проход и затухание. По умолчанию эффект выключен.
- `Interaction / Island Influence` является отдельным событийным полем цвета. Один явный
  источник берётся из текущего production surface-contact, а связность — из effective Grass Density ×
  Ground Mask. Волна проходит только через соседние разрешённые клетки, не меняет
  roots/physics и не пересекает нулевой разрыв острова. Максимальную дальность задаёт
  меньшее из `radius` и `speed × life`, а каждая принявшая клетка повторяет общий tip-to-base travel.
- Island Influence использует не более `256²` клеток и обновляет событийный фронт до
  `30 Hz`. Он не зависит от visual-enable локального Pressure Pulse. При собственном
  `enabled = false` большая texture и рабочие arrays освобождаются, а shader получает
  только 1×1 fallback.
- Метрики `Pressure Pulse` находятся только в локальном `Info` этой группы. Графики
  и сбор расширенных значений активируются при раскрытии `Info` и не должны работать
  в фоне при закрытой диагностике.
- Метрики Island Influence также ленивые. `Pressure Pulse / D` включает карту Contact
  Trail, а sibling `Island Influence / D` — карту island mask/reachable/seed/frontier/output
  в общем Debug Map Dock. Отдельный canvas, render-loop или второй production solver
  создавать запрещено.
- Grass Wind не создаёт собственную density/height texture и не пересобирает roots.

## Grass on IslandField

- `tree.island_surface.enabled` включает отдельный Grass-owned adapter и не меняет
  обычный WorldField root layout.
- Источник поверхности — только `sampleIslandFieldSurface()` и production records
  IslandField. Зависимость от MorphMesh display/material/visibility запрещена.
- Root создаётся только на верхней shell и не ближе `edge_inset` к контуру. Shape-local
  polar-area sampling использует canonical boundary radius, `sqrt(area)` и обратный
  rotation острова: rejection sampling и недобор requested count запрещены. Near,
  Mid и Far используют 10/5/2 joints и соответствующий per-chunk budget обычной
  Grass, умноженный на площадь острова и `density_scale`.
- `max_instances` — отдельный hard cap canonical root population островной травы. Allocation стабилен при
  стриминге и распределяется `Near -> Mid -> Far`; внутри band фактически видимые
  camera-frustum records приоритетнее prepared offscreen. Новый Near может вытеснить
  только нижний band/offscreen allocation, но пропорционально пересчитывать все
  candidate records запрещено.
- Island record владеет transition: grass mesh копирует `renderScale`, читает
  `renderFade` и не запускает свой таймер. Удаление record удаляет его instance
  buffer в тот же lifecycle. При смене tier blade detail может пересобраться, но
  roots обязаны сохранить общий canonical prefix и текущее appearance record без
  второго Grass-таймера. До конца короткого перехода допустим один retiring
  instance buffer на record: это сохраняет густоту без pop, временно увеличивает
  submitted instances максимум до `2 * max_instances`, отдельно показывается в
  `resident buffer instances` и сразу освобождается при `lodProgress=1`.
- Camera/frustum visibility приходит из IslandField. Закрытая shell пишет depth;
  дополнительный below-cull применяется только когда камера гарантированно ниже
  нижней границы, чтобы не срезать силуэт сбоку.
- Цвета, blade size, текстура и World Wind uniforms общие с наземной Grass.
- `use_density_map` читает тот же production Grass Density sampler в canonical
  `record.localX/Z + root.localX/Z`. Вторая texture и зависимость от MorphMesh
  visibility запрещены; выключенный consumer сохраняет прежнюю uniform раскладку.
- `interaction_enabled` использует только record-local direct contact верхней shell.
  Он переиспользует Hero Actor/Grass Interaction radius, softness, pressure и tilt,
  обновляет draw-uniforms без geometry rebuild и не хранит persistent trail.
  Общий Interaction/Pressure Pulse atlas остаётся выключен: у XZ-atlas нет Y и
  record identity, поэтому он смешивал бы вертикально сложенные острова.
- При `island_surface.enabled=false` renderer, material, blade templates и все
  island instance buffers освобождаются; отдельный update loop не остаётся.

## Обязательные инварианты

1. `candidate zone total = instances per chunk × zone chunks` до общего safety cap.
2. Без Density Map сумма Organic Roots по зоне обязана совпадать с candidate total. С картой фактический accepted total меньше либо равен candidate total и именно он выделяется в GPU buffers.
3. Tile является только render/frustum-контейнером. Его граница не должна wrap-ать logical root, участвовать в density или создавать высотную полосу.
4. Камера, время, wind и движение WorldField не входят в layout key и не вызывают rebuild.
5. Позиция root берётся из `(field chunk x/z, root index)` и стабильного hash-jitter. Density Map только принимает или отбрасывает эту identity и не создаёт второй layout.
6. Near/Mid/Far не выделяют скрытый Near-pool. GPU buffer каждого tile содержит только фактический budget его зоны.
7. На LOD-границе общий редкий набор остаётся на месте и полного размера. Только добавочные roots проявляются через alpha coverage по стабильному birth threshold; менять их высоту запрещено.
8. Нельзя снова смешивать всю полосу одинаковым height scale: это создаёт квадратную траншею.
9. `organic roots = off` должен собираться и отображаться после любых изменений Organic Roots.
10. Density Map компактизируется на CPU до создания geometry. Shader-only discard не считается оптимизацией instances.
11. Изменение density-параметров делает один отложенный rebuild. Движение карты не меняет `rebuilds`: на пересечении WorldField-клетки допускается только edge-stream update с reuse пересечения окна.
12. Preview Density Map живёт слоем общей `World / Morph / Grass` карты и включается существующим Grass `D`, без отдельного canvas/WebGL renderer.
13. Density Map периодична тем же `WorldField.getWorldPeriod()`, а preview использует точный `getHeightTextureCenterField()` той height texture, поверх которой рисуется.
14. Far identities являются prefix Mid, Mid — prefix Near. Density-фильтр не меняет root order; только дополнительные roots масштабируются `0 → 1`.
15. При edge-stream сначала освобождается уже вышедший из render window край, затем выделяется входящий. Fade применяется к входящему краю; старые ряды не имеют права накапливаться поверх safety cap.
16. Трёхоктавный Density noise не вычисляется для каждого candidate root. Raw noise хранится в `GrassDensityField` по canonical WorldField-чанкам, а root получает значение билинейной выборкой.
17. Кэш Density покрывает render window и автоматическую кромку в один чанк. При переходе границы переиспользуется пересечение и генерируется только новая внешняя полоса.
18. `coverage` и `softness` применяются после интерполяции raw noise. Их изменение не регенерирует samples карты, но может один раз пересобрать accepted root buffers.
19. Разрешение карты допускает только `2 / 4 / 8 / 16 samples per chunk`; нормальный runtime-дефолт — `4`. Качество меняет карту, но не root identity и не WorldField.
20. Внешний stream edge и внутренний LOD density transition — разные системы. Stream edge может масштабировать входящую геометрию по `Time / Depth / Hybrid` и общей MotionCurve. Внутренний N/M/F переход использует только spatial blend и свою MotionCurve, без таймера.
21. `Depth` stream-fade начинается с нуля для каждого нового внешнего tile и растёт по фактически пройденной им глубине внутрь окна. Значение монотонно и не должно откатываться при смене направления.
22. Per-chunk population вычисляется одинаковым floor для всей band. Остаток zone total не раздаётся по camera-relative ordinal, иначе сохранённый мировой chunk менял бы root count при сдвиге окна.
23. `Grass LOD Transition` в Debug Map Dock читает только production tile/curve/fade. При выключенной карте sampling и canvas update для неё отсутствуют; её флаг не включает Grass Density или 3D chunk trace.
24. Ground Height Mask не создаёт свою noise/texture-карту: CPU-компактизация читает `WorldField.sampleGroundHeightMaskAtField()`, а shader использует уже выбранную высоту поверхности без дополнительной texture lookup.
25. Главный Morph opacity не участвует в размещении растений. Источником является только Terrain Alpha с `source = Height`; при отключённом источнике Ground Height Mask возвращает единицу.
26. Изменение Ground Height Mask, режима или параметров самой height-data допускает один layout rebuild. Движение streaming-окна не меняет mask key и обслуживается обычным edge-stream update.
27. `Island Influence` не создаёт вторую density-noise систему. Его связная маска обязана читать тот же effective Density × Ground Height Mask sampler, а выключенный эффект не держит полноразмерное поле или отдельный update loop.
28. `Interaction Atlas` сохраняет два A/B-режима одного owner-config. `Full Atlas` является эталоном, `Dirty Chunks` обязан выдавать тот же RGBA и меняет только CPU-сборку занятых тайлов. Частичный GPU upload нельзя заявлять, пока renderer действительно не использует texture sub-image.
29. Island roots не читают `getPosInMesh()`, Ground Height Mask или WorldField tile-wrap. Их `offset.y` уже является sampled top height конкретного island record.
30. IslandField LOD/frustum/fade не входят во второй Grass residency solver. Один island record соответствует максимум одному island-grass mesh, пока отдельное batching-измерение не докажет пользу объединения.
31. Переключение `Grass on Islands` не имеет права пересобирать обычную наземную Grass; изменение density/edge/cap затрагивает только IslandGrassRenderer.
32. InstanceGeometry острова не владеет shared blade index/position/uv. Перед её dispose shared attributes отсоединяются; template освобождается только owner-renderer.

## Проверка перед приёмкой

- Сравнить Organic On/Off при одинаковых Near/Mid/Far budgets.
- Проверить Near `3×3` сверху и под низким контрастным светом: внутренние tile-границы не должны читаться.
- Проверить `Experimental N/M/F off + Camera Tiles on`: Center/Outer использует Organic Roots без высотной траншеи.
- Проверить оба переключателя Off: legacy renderer продолжает загружаться.
- Во время полёта `rebuilds` не растёт; на границе клетки может расти только `field edge updates`.
- При Camera Tiles On количество visible instances меньше либо равно total instances.
- При Density Map On `instances` показывает accepted total и не превышает candidate budget/safety cap.
- Изменение density/window выполняет один отложенный rebuild и не превышает общий safety cap.
- На повторном проходе через уже покрытую кромкой границу Density noise не пересчитывается для всех candidate roots.
- Проверить `Low / Balanced / High / Ultra`: границы чанков не видны, а переключение качества создаёт ровно одну новую карту.
- На внутренней Near↔Mid/Far границе существующие травинки не меняют высоту и позицию; только новые roots постепенно набирают alpha coverage.
- На внешнем краю отдельно проверить `Time`, `Depth` и `Hybrid`: входящий ряд начинает с `edge k = 0`, а `Depth` завершается после прохождения настроенного числа чанков.
- Включить только `Grass LOD Transition`: карта показывает N/M/F и streamed edge, но не включает Grass Density и 3D chunk trace.
- Сравнить `Off / Height / Height × Density`: `Height` совпадает с видимыми островами Morph Terrain Alpha, а Multiply сохраняет внутри них рисунок Grass Density.
- Включить `Grass on Islands`: корни появляются только сверху, синхронно с fade
  shell; снизу и через боковую стенку depth не показывает внутренние roots.
- Выключить `Grass on Islands`: island instance/material resources становятся
  нулевыми, а наземная Grass не меняет `rebuilds` и число инстансов.
- Проверить Near/Mid/Far острова: положение общего prefix не меняется, joints и
  фактический instance budget уменьшаются к Far, общий cap не превышается.
- При заполненном cap ввести новый visible Near/Mid: allocations видимых siblings
  того же приоритета остаются стабильны, а вытесняются только offscreen/нижние bands.
