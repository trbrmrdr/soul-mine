# Grass Trail Rules

Этот файл фиксирует текущий контракт trail-системы для травы.
Тот же контракт должен потом переноситься на снег, лёд и другие surface-trail эффекты.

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

## 5. Как считается применение к траве

На траве используется такой принцип:

1. Читается `interactionState` из atlas.
2. Из `B/A` считается временной коэффициент применения:
- `mixK = peak * fade(age / effectiveCloseDuration(close))`

3. Из `RG` берётся направление:
- основной вариант: направление из линейного sample
- fallback: если на границе вектор почти исчез, направление берётся из center-sample пикселя

4. Финальный bend считается как:
- обычное состояние травы
- trail state
- процент смешивания `mixK`

Практически это выражено через `bendAngle`, но смысл именно такой:
- trail texture хранит состояние
- `mixK` по времени жизни применяет это состояние к траве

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

## 10. Минимальный набор параметров

Для универсальной surface-trail системы нужны:
- `radius`
- `softness`
- `scatter`
- `open`
- `close`

Для потребителя травы дополнительно нужен:
- `tilt`

Где:
- `tilt` не часть trail-memory
- `tilt` только говорит, насколько consumer-трава может отклониться при `mixK = 1`

## 11. Что нельзя ломать

- Нельзя снова привязывать trail к экрану или к группе героя.
- Нельзя снова смешивать storage trail и application trail в одном и том же значении.
- Нельзя делать так, чтобы `RG` решал время жизни trail.
- Нельзя делать cleanup state в тот же момент, когда visual fade дошёл до нуля.
- Нельзя снова трактовать atlas как moving torus с wrap впереди.
- Нельзя использовать только текущую позицию героя без surface-space path memory.

## 12. Что ещё отсутствует

Сейчас ещё нет:
- отдельного `firstTouchTime`
- отдельного явного `endTime`
- отдельной полноценной 3D volume trail-memory

Но текущая система уже годится как базовый 2D surface-trail контракт:
- путь хранится в surface-space
- сила хранится как состояние
- применение идёт через временную функцию
- это можно затем переносить на 3D volume/chunk систему
