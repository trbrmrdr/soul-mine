# Grass Trail Rules

Этот файл фиксирует текущий контракт trail-системы для травы.
Тот же контракт должен потом переноситься на снег, лёд и другие surface-trail эффекты.

Граница ответственности:
- этот файл владеет contact producer, trail storage, timings, bend application и seed;
- `Components/Grass/GRASS_ROOT_DISTRIBUTION_RULES.md` владеет roots и масками размещения;
- `Components/Grass/GRASS_RENDER_EFFECTS_RULES.md` владеет Blade/Outline, Wind и смешиванием цветов.

Главные файлы:
- `src/projects/sun_fly/Components/Grass/Grass.ts`
- `src/projects/sun_fly/Components/Grass/GrassInteractionField.ts`
- `src/projects/sun_fly/Components/shaders/grass/vertex.glsl`
- `src/projects/sun_fly/Components/shaders/grass/iteraction_prev_frag.glsl`

## 1. Что такое trail

Trail не является “готовым изгибом травы”.
Trail это память следа на поверхности.

Система разделена на 2 уровня:
- `storage`: хранит состояние следа в surface-space
- `application`: считает, насколько это состояние сейчас должно влиять на траву

Правило:
- trail texture хранит память следа
- shader травы считает процент применения trail к траве
- debug `applied` должен показывать именно этот процент применения

## 2. В каком пространстве живёт trail

Trail живёт не в локальном окне под героем и не в screen-space.
Trail живёт в координатах поверхности через `WorldField`.

Используется схема:
- world contact point
- `worldToFieldPosition(...)`
- chunk-persistent trail cache
- atlas только для текущего окна чтения

Это нужно, чтобы:
- след оставался в мире после прохода героя
- движение мира и движение героя были одним и тем же trail-domain
- система потом переносилась на снег и другие surface trails

## 3. Что хранится в памяти следа

### Raw chunk state

В `GrassInteractionField` каждый пиксель raw-state хранит:
- `dirX`
- `dirY`
- `peak`
- `lastTouchTime`

Где:
- `dir` = направление, куда была уложена трава
- `peak` = накопленная сила следа в этом пикселе
- `lastTouchTime` = время последнего касания этого пикселя

Важно:
- `firstTouchTime` сейчас не хранится
- явный `endTime` тоже не хранится
- `endTime` вычисляется как `lastTouchTime + effectiveCloseDuration(close)`

## 4. Что лежит в atlas texture

Atlas texture, которую читает трава, имеет такой контракт:
- `RG` = мягкий вектор направления, уже взвешенный текущей живой силой
- `B` = stored peak
- `A` = age в секундах, то есть `elapsed - lastTouchTime`

Зачем `RG` взвешенный:
- чтобы bilinear filtering давал мягкую spatial-плавность на границе trail
- чтобы направление не рвалось при чтении между пикселями

Зачем `B/A` отдельно:
- чтобы timing не зависел от распада `RG`
- чтобы силу применения можно было считать как функцию времени жизни

Atlas имеет два совместимых режима сборки:
- `Full Atlas` — эталонный прежний путь: весь RGBA atlas очищается и собирается каждый кадр;
- `Dirty Chunks` — production default: при неподвижном окне очищаются и собираются только занятые trail-тайлы.

В UI это один выключатель: `dirty chunks = OFF` выбирает `Full Atlas`, `ON` выбирает `Dirty Chunks`. Оба режима обязаны выдавать одинаковый RGBA-массив на одной последовательности контактов, включая сдвиг окна. В Three r169 `DataTexture` всё ещё загружается на GPU целиком при любом изменении; поэтому Dirty Chunks пока оптимизирует CPU compose/clear, но не заявляет частичный GPU upload. `Full Atlas` нельзя удалять до A/B-приёмки.

## 5. Как считается применение к траве

На траве используется такой принцип:

1. Читается `interactionState` из atlas.
2. Из `B/A` считается временной коэффициент применения:
- `mixK = peak * fade(age / effectiveCloseDuration(close))`

3. Из `RG` берётся направление:
- основной вариант: направление из линейного sample
- fallback: если на границе вектор почти исчез, направление берётся из center-sample пикселя

Сила обязана оставаться линейно отфильтрованной до самого конца fade. Center-sample
разрешён для стабильного направления и дискретного pulse-state, но запрещён как замена
`mixK`: иначе целая atlas-ячейка восстанавливается одним квадратным скачком.

4. Consumer травы теперь обязан строить 3 позы:
- `restPose` = трава без ветра и без trail
- `windPose` = обычная живая анимация травы
- `trailPose` = примятая трава от trail state

5. Финальная трава считается как позовый mix:
- `finalPose = mix(windPose, trailPose, applyMix)`
- где `applyMix` по умолчанию равен `mixK`
- в debug `trail_only` используется `mix(restPose, trailPose, applyMix)`

Практическое правило:
- trail texture хранит состояние
- время жизни даёт процент применения
- потребитель не должен делать “второй поворот поверх уже анимированной травы”
- потребитель должен смешивать позы

Правило:
- время жизни управляет процентом применения
- направление не должно само по себе решать, жив trail или нет

## 6. Как работает open

`open` не управляет временем жизни trail.
`open` влияет только на то, как новый контакт входит в уже существующий пиксель.

При новом stamp:
- считается `prevStrength`
- считается `holdTarget`
- считается bounded additive через `revisitBlendFromAge(...)`
- затем `approachValue(..., open, delta)` плавно подводит пиксель к новому target

То есть:
- `open` = скорость входа новой силы
- `turn` = скорость разворота уже примятого следа к новому направлению
- `close` = скорость выхода уже записанного следа

## 7. Как работает повторный проход

Если герой повторно проходит по уже лежащей траве:
- старый след не должен резко теряться
- новый stamp не должен мгновенно перетирать старый
- новая сила добавляется bounded-логикой
- новое направление мягко домешивается к предыдущему

Текущая логика повторного прохода:
- `holdTarget = max(prevStrength, stamp)`
- `revisitBlend = revisitBlendFromAge(prevAge, open, close)`
- `additiveTarget = clamp(holdTarget + stamp * revisitBlend, 0..1)`
- `targetPeak = max(holdTarget, additiveTarget)`
- `nextPeak = approachValue(prevStrength, targetPeak, open, delta)`

Направление:
- берётся старый dir
- сравнивается с новым stamp dir
- поворот домешивается плавно, а не мгновенно
- при статическом контакте используется отдельный `turn`-тайминг и угловая интерполяция `easeInOut`, чтобы трава не мигала при вращении на месте

## 8. Как работает close

`close` это время визуального восстановления.
Но cleanup не должен быть жёстко привязан к моменту, когда visual fade дошёл до нуля.

Поэтому используется:
- `effectiveCloseDuration(close) = close + internalTail`

Где `internalTail`:
- внутренний мягкий хвост cleanup
- не выведен в UI
- нужен, чтобы state не исчезал в тот же кадр, когда bend почти дошёл до нуля

Правило:
- visual fade и cleanup state не должны быть одной и той же точкой

## 9. Что обязан показывать debug

`preview = applied` должен показывать:
- тот же `mixK`, который реально применяется к траве
- а не просто сырую texture без интерпретации

`preview = direction` должен показывать:
- направление trail state
- без ложного ощущения, что направление равно силе

`preview = stored` должен показывать:
- stored peak

`preview = age / time_left` должны показывать:
- фазу жизни trail-state
- отдельно от того, как сильно trail сейчас применён к траве

Кроме preview plane у consumer-травы есть application debug:
- `mix_dbg` = включить ручной override применения
- `mix` = вручную задать процент `0..1`
- `trail_only` = смотреть чистую trail-позу без ветра

Debug-контракт разделён:
- `Interaction / Debug / D` сохраняет существующий тяжёлый preview plane, chunk grid и height meter;
- `Contact Footprint / D` рисует лёгкие world-space границы radius/soft edge, actor radius,
  height reach, forward и pressure gauge;
- `Pressure Pulse / D` и `Island Influence / D` остаются каналами общего Debug Map Dock;
- ни один из этих переключателей не включает другой автоматически.

## 10. Минимальный набор параметров

Для универсальной surface-trail системы нужны:
- `radius`
- `softness`
- `scatter`
- `spread`
- `thinness`
- `pressure`
- `open`
- `turn`
- `close`
- `speed_range = { min, max }`

Для потребителя травы дополнительно нужен:
- `tilt`

Где:
- `spread` управляет силой второй вариации следа, где трава сильнее расходится влево и вправо
- `thinness` заужает центральный канал у расходящейся вариации
- `pressure` управляет силой записи следа в trail-memory
- `tilt` не часть trail-memory и задаёт только максимальный угол bend
- `speed_range` определяет, на какой скорости форма trail плавно переходит от текущей вариации к расходящейся; старые `speed_start/speed_end` являются только migration aliases

## 11. Что нельзя ломать

- Нельзя снова привязывать trail к экрану или к группе героя.
- Нельзя снова смешивать storage trail и application trail в одном и том же значении.
- Нельзя делать так, чтобы `RG` решал время жизни trail.
- Нельзя делать cleanup state в тот же момент, когда visual fade дошёл до нуля.
- Нельзя снова трактовать atlas как moving torus с wrap впереди.
- Нельзя использовать только текущую позицию героя без surface-space path memory.
- Нельзя заменять линейную силу trail center-of-texel выборкой на хвосте fade.

## 12. Что ещё отсутствует

Сейчас ещё нет:
- отдельного `firstTouchTime`
- отдельного явного `endTime`
- отдельной полноценной 3D volume trail-memory

Для stationary contact используется отдельная hold-маска:
- при движении trail пишет segment stroke
- при стоянии на месте trail пишет point/hold stamp
- это нужно, чтобы при вращении на месте не было жёсткой directional-границы от короткого сегмента

Высотная реакция trail:
- выше `r_height` pressure не пишется
- на земле pressure применяется полностью
- между ними используется линейный переход `0..1`

Но текущая система уже годится как базовый 2D surface-trail контракт:
- путь хранится в surface-space
- сила хранится как состояние
- применение идёт через временную функцию
- это можно затем переносить на 3D volume/chunk систему

## 13. Producer и consumer контакта

- Hero владеет bounds модели, surface-contact и actor-profile. Эти значения настраиваются только в `Hero / Bounds & Contact`.
- Grass получает готовый `GrassInteractionState`. Когда producer публикует actor radius/height/pressure/softness, Grass всегда использует Actor-контракт. `Interaction / Contact Footprint` владеет минимально видимым consumer-отпечатком, а `Actor Auto` содержит только его множители и resolved-мониторы.
- В `Actor Auto` фактическая world-position всегда строится от actor contact offset, даже если offset равен нулю; высота до поверхности измеряется в этой конечной точке через `WorldField`.
- В `Actor Auto` множители сначала калибруют Hero Actor Profile, после чего итоговые radius/softness/react-height берут максимум с `Contact Footprint`. Поэтому actor scale не может нарушить заявленные min-границы. Это не меняет bounds героя и не создаёт обратного влияния Grass на физику.
- Для producer без actor-размеров автоматически используется базовый Contact Footprint. Это fallback контракта, а не выбираемый Legacy mode.
- `scatter`, `center_back`, `spread` и `thinness` являются общей формой consumer-следа. Полей `mode`, `auto_actor` и папки `Manual Legacy` в canonical config/UI быть не должно; старые ключи читаются только миграцией.
- Двусторонние ссылки TwinPeek соединяют source и consumer, но не создают mirror-config и не меняют владельца данных.
- Другой персонаж обязан подключаться через тот же контракт без специальных camera/grass-параметров внутри его физики.

## 14. Pressure Pulse и Island Influence

Цветовая реакция разделена на два независимых consumer-канала:
- `Pressure Pulse` — короткий локальный эффект, который красит только травинки, где production trail сохранил давление;
- `Island Influence` принимает один явный seed текущего production-контакта героя и распространяет цвет на соседние незатронутые травинки. Сканировать свежие пиксели исторического trail atlas как новые seed запрещено. Для этого локальный `Pressure Pulse` не обязан быть включён.

Island Influence обязан соблюдать следующие правила:
- source активируется интервалом `pressure_range = { min, max }`: ниже min seed отсутствует, на max достигается полная сила;
- seed принимается только в текущей разрешённой production-ячейке. Перенос seed из пустоты на ближайшую траву запрещён, потому что он включает новый остров до фактического контакта;
- связность берётся из того же effective Density × Ground Height Mask, который размещает production-траву;
- пустой разрыв density нельзя пересекать;
- фронт использует восемь соседей с диагональной стоимостью `sqrt(2)`; диагональ не имеет права перескакивать через угол, если обе прилегающие cardinal-клетки пусты;
- `radius` ограничивает цветовую область в world units, но никогда не ограничивает героя, trail или геометрию травы;
- `speed` задаёт скорость фронта, а `life` остаётся временным предохранителем; фактический путь ограничен меньшим из `radius` и `speed × life`;
- локальный и островной mix применяются отдельно и только затем объединяются в материале;
- соседние roots не ищут друг друга в shader: shader делает одну выборку готового production-поля;
- CPU-фронт работает событийно с ограниченной частотой только при включённом Island Influence; локальный Pressure Pulse не создаёт и не удерживает это поле;
- при выключении Island Influence его texture, frontier и рабочие typed arrays освобождаются, остаётся только `1×1` fallback;
- `Contact Trail D` читает production trail-memory, pressure, fresh-contact и фактический локальный output;
- `Island Influence D` читает production mask/frontier/output, а debug-only reachable-маска создаётся только при открытой диагностике и освобождается вместе с ней;
- Debug Map Dock не создаёт вторую симуляцию и не меняет shader output.
