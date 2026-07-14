# Grass Root Distribution Rules

Этот контракт защищает рабочую Camera Tiles оптимизацию при изменении распределения травы.

## Режимы

- `organic roots = on` — основной путь. Root имеет canonical identity `(field chunk x, field chunk z, root index)` и движется общей фазой WorldField без локального tile-wrap.
- `organic roots = off` — визуальный и технический fallback к предыдущему R2 layout. Его нельзя удалять, пока Organic Roots не проверен во всех игровых камерах.
- `experimental N/M/F` выбирает количество LOD-зон, а `camera tiles` только включает frustum culling. Они не должны менять root identity.
- `ground mask = Off / Height / Height × Density` выбирает источник принятия canonical root. `Height` использует общий Morph/WorldField Ground Height Mask вместо Grass Density, а `Height × Density` перемножает оба поля.

## Grass Wind

- Canonical художественные параметры живут только в `tree.wind`: `enabled`, Local
  direction/physical speed, phase scale, bend gain, noise bias, wave scale и smoothing.
  `uTest_1/2/3` и `wind_wave_scale` допускаются только как migration aliases старых save.
- `Local` сохраняет Grass/Surface Legacy вход, `World` читает resolved World Wind,
  `Blend` соединяет их по consumer mix, `Off` даёт нулевую скорость и изгиб.
- Physical speed интегрирует непрерывную фазу. Direction, speed, bend и wave scale
  сглаживаются экспоненциально и не входят в root/layout key.
- `Ambient Pulse (Legacy)` имеет отдельное время. `Wind Glow` читает стабильную
  симметричную выборку wind phase и выключается вместе с `tree.wind.enabled`.
- Grass Wind не создаёт собственную density/height texture и не пересобирает roots.

## Обязательные инварианты

1. `candidate zone total = instances per chunk × zone chunks` до общего safety cap.
2. Без Density Map сумма Organic Roots по зоне обязана совпадать с candidate total. С картой фактический accepted total меньше либо равен candidate total и именно он выделяется в GPU buffers.
3. Tile является только render/frustum-контейнером. Его граница не должна wrap-ать logical root, участвовать в density или создавать высотную полосу.
4. Камера, время, wind и движение WorldField не входят в layout key и не вызывают rebuild.
5. Позиция root берётся из `(field chunk x/z, root index)` и стабильного hash-jitter. Density Map только принимает или отбрасывает эту identity и не создаёт второй layout.
6. Near/Mid/Far не выделяют скрытый Near-pool. GPU buffer каждого tile содержит только фактический budget его зоны.
7. На LOD-границе общий редкий набор остаётся полного размера. Только добавочные roots плавно масштабируются `0 → 1` по стабильному birth threshold.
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
20. Ground Height Mask не создаёт свою noise/texture-карту: CPU-компактизация читает `WorldField.sampleGroundHeightMaskAtField()`, а shader использует уже выбранную высоту поверхности без дополнительной texture lookup.
21. Главный Morph opacity не участвует в размещении растений. Источником является только Terrain Alpha с `source = Height`; при отключённом источнике Ground Height Mask возвращает единицу.
22. Изменение Ground Height Mask, режима или параметров самой height-data допускает один layout rebuild. Движение streaming-окна не меняет mask key и обслуживается обычным edge-stream update.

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
- Сравнить `Off / Height / Height × Density`: `Height` совпадает с видимыми островами Morph Terrain Alpha, а Multiply сохраняет внутри них рисунок Grass Density.
