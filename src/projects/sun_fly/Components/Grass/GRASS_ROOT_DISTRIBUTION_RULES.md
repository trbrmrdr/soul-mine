# Grass Root Distribution Rules

Этот контракт защищает рабочую Camera Tiles оптимизацию при изменении распределения травы.

## Режимы

- `organic roots = on` — основной путь. Root имеет canonical identity `(field chunk x, field chunk z, root index)` и движется общей фазой WorldField без локального tile-wrap.
- `organic roots = off` — визуальный и технический fallback к предыдущему R2 layout. Его нельзя удалять, пока Organic Roots не проверен во всех игровых камерах.
- `experimental N/M/F` выбирает количество LOD-зон, а `camera tiles` только включает frustum culling. Они не должны менять root identity.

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

## Проверка перед приёмкой

- Сравнить Organic On/Off при одинаковых Near/Mid/Far budgets.
- Проверить Near `3×3` сверху и под низким контрастным светом: внутренние tile-границы не должны читаться.
- Проверить `Experimental N/M/F off + Camera Tiles on`: Center/Outer использует Organic Roots без высотной траншеи.
- Проверить оба переключателя Off: legacy renderer продолжает загружаться.
- Во время полёта `rebuilds` не растёт; на границе клетки может расти только `field edge updates`.
- При Camera Tiles On количество visible instances меньше либо равно total instances.
- При Density Map On `instances` показывает accepted total и не превышает candidate budget/safety cap.
- Изменение density/window выполняет один отложенный rebuild и не превышает общий safety cap.
