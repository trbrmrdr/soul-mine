# SunFly — Surface Skim: полёт над кончиками травы

Статус: **КАНДИДАТ**.

Не является runtime-контрактом и не означает, что техническое решение принято.

Желание близкого полёта над травой входит в видение игры. Этот документ фиксирует один
возможный вариант механики и архитектуры. Перед реализацией вариант требует отдельного
решения пользователя и повторной сверки с актуальным кодом. После появления и проверки
механики устойчивые инварианты переносятся в `../MOVEMENT_RULES.md`.

## Зачем это игре

Игрок должен уметь сознательно нырнуть к рельефу, пронестись в узкой безопасной полосе
над верхушками травы, набрать энергию и превратить сохранённый импульс в подъём по
склону. Рельеф тогда становится игровым инструментом, а близость земли — понятным риском
и источником мастерства.

Ожидаемая причинная цепь:

`ручное пикирование → захват безопасной полосы → быстрый близкий пролёт → энергия → склон → инерционный отрыв`

Механика не является невидимым автопилотом. Игрок сам входит к поверхности и удерживает
Dive; помощь только не даёт телу провалиться в визуальную траву и мягко направляет
скорость вдоль доступного профиля.

## Подтверждённые факты текущего runtime

- `Terrain Approach` уже прогнозирует высоту `WorldField`, поворачивает self-velocity
  к касательной и сохраняет её модуль. Эта математика близка к нужной.
- `Terrain Approach` работает как помощь при ручном быстром Dive, а не как постоянное
  удержание высоты. В текущем `v01` он выключен.
- Его `clearance_h = 0.25` измеряется от физической поверхности.
- Grass по умолчанию имеет `h = 0.44`, а случайный stretch поднимает незагнутые кончики
  примерно до `2h = 0.88`. Поэтому линия `0.25` буквально проходит внутри видимой травы
  ещё до учёта нижней точки тела героя.
- `ArcadeFlowResponse` владеет контактом, boundary correction и captured surface flow.
  Его `ride_phi` не является высотой над травой и не должен становиться скрытым режимом
  Surface Skim.
- `HeroMotion.ts` уже находится в красной зоне по размеру. Новая ответственность должна
  получить отдельный controller/planner, а в `HeroMotion` остаться тонкая интеграция.

## Решение первой версии

### Активация

Surface Skim активен только когда одновременно выполняются условия:

- feature включён;
- игрок вручную удерживает Dive;
- герой в воздухе и имеет подходящую air capability;
- скорость выше `min_speed`;
- поверхность доступна;
- тело вошло во внешнюю capture-полосу.

Jump, Air Lift, flight impulse, Landing Assist, grounded/contact correction и release
Dive имеют приоритет. Отпускание Dive мягко освобождает героя за `release_t`.

### Безопасная высота

Цель задаётся для нижней точки физического тела, а не для origin модели:

`targetY = surfaceY + grassEnvelope + bodyBottomOffset + tipGap`

Этап A может использовать консервативный фиксированный `target_clearance_h`, вручную
согласованный с текущей травой. Этап B получает нейтральный read-only port, например
`SurfaceClearanceSource`, через который composition передаёт envelope поверхности и
растительности. Hero не импортирует concrete Grass или его config.

Нужны три полосы с hysteresis:

1. outer enter band — разрешает захват;
2. inner target band — зона мягкого ведения;
3. larger release band — предотвращает дрожание и частые переключения.

Если герой уже высоко, система не притягивает его вниз. Вход к земле остаётся результатом
ручного Dive. На выпуклом гребне controller не повторяет спуск рельефа, а отпускает героя
в обычный ballistic/glide flight с сохранённым импульсом.

### Физика

- Controller прогнозирует clearance-профиль впереди и ограниченно поворачивает
  self-velocity к его касательной.
- Guidance не пишет position, camera, grounded state и не создаёт второй contact solver.
- На каждом guidance-step модуль self-velocity сохраняется с относительной ошибкой
  не хуже `1e-5`.
- `normal_acc_max`, `curve_strength` и response smoothing ограничивают кривизну.
- Если безопасно повторить кривизну невозможно, состояние становится `unavoidable`,
  а последней защитой остаётся canonical boundary response.
- На подъёме часть горизонтального импульса естественно становится положительной
  вертикальной скоростью. Guidance не добавляет бесплатную скорость.

### Награда

Surface Skim публикует read-only snapshot:

`active, skim_k, reward_k, clearance, target_clearance, speed, tangent_alignment, normal_acc, unavoidable, block_reason`

Gameplay-owner энергии читает его через узкий port. В первой версии близкий пролёт даёт
энергию, но не additive speed. Ощущение ускорения сразу поддерживают частицы, FOV, звук и
след; накопленная энергия затем честно расходуется на Boost/подъём.

Reward появляется только при достаточной скорости, хорошем выравнивании и нахождении
в мягкой полосе. Стояние, физический контакт, emergency correction и debug travel ничего
не начисляют. Dwell, hysteresis и cooldown исключают дрожание и простой фарм.

Воздушная реакция травы не выдаётся за contact trail. Если она нужна, создаётся отдельный
`GrassAirWakeState`/adapter с projected XZ, height, forward, speed и `skimK`.

## Архитектурный шов

Рекомендуемый владелец — отдельный `SurfaceSkimController` рядом с Hero/Physics:

- читает input facts, body envelope и surface sampler;
- переиспользует подходящую математику `SurfaceApproachPlanner` без второго sampler-а;
- возвращает direction-only correction и runtime snapshot;
- не владеет энергией, камерой, контактом или Grass;
- не создаёт allocations в substep loop.

Постоянную навигационную помощь нельзя незаметно добавлять внутрь `Terrain Approach`,
Glide, Landing Assist или `ArcadeFlow ride_phi`: у неё собственный Enable и наблюдаемое
состояние.

Первая версия работает с ground height-field. Закрытые острова, их sides/bottom и общий
маршрут требуют будущего `FlightPathQuery`; их нельзя заявлять готовыми через выборку
только `height(x,z)`.

## Config, GUI и debug

Предлагаемая группа:

`Character Motion → Air movement phases → Glide → Surface Skim`

Минимальные параметры:

- `enable`;
- `target_clearance_h`;
- `enter_band_h`, `release_band_h`;
- `min_speed`;
- `curve_strength`, `normal_acc_max`;
- `response_t`, `release_t`;
- `reward_height_range`.

Не дублировать Cruise, Boost, gravity и drag. Defaults/normalize принадлежат config,
подписи и monitors — GuiMeta, runtime-владелец остаётся узким.

Debug должен показывать реальные:

- surface line, conservative grass envelope и body-bottom target band;
- free path и planned path;
- normal, tangent, velocity и correction;
- capture/release/unavoidable markers;
- input source, active/latched, `block_reason`, clearance/error, scalar speed,
  `skimK`, `rewardK`, normal acceleration и speed error.

При выключенном D нет debug sampling, обновления geometry и draw calls. При выключенных
feature и D стоимость должна быть нулевой.

## Этапы

1. **A — Feel:** отдельный controller, fixed clearance, hysteresis, crest release и
   debug; без награды и без Grass port.
2. **B — Game loop:** read-only reward port в EnergyFlow/RunSession, частицы, звук и FOV.
3. **C — World response:** общий clearance source и отдельный Grass Air Wake.
4. **D — Vertical world:** только после ground acceptance — `FlightPathQuery` для
   островов и иных ориентированных поверхностей.

Этапы B–D не смешиваются с первым patch.

## Приёмка этапа A

- На плоскости удержание Dive вводит птицу в полосу выше максимальных кончиков; тело
  не касается травы, не телепортируется и не дрожит.
- На длинном подъёме скорость плавно превращается в подъём без изменения scalar speed
  самим guidance.
- На спуске помощь не засасывает птицу вниз; на гребне происходит естественный отрыв.
- Release Dive, Jump/Air Lift и Landing Assist немедленно получают приоритет без
  остаточного altitude hold.
- Слишком поздний вход даёт `unavoidable`, после чего работает canonical boundary.
- `WORLD_SCROLL` и `HERO_MOVE` дают эквивалентный путь; adaptive x1/x10 substeps не
  туннелят полосу.
- Есть regression-тесты activation, hysteresis, speed preservation, crest release и
  отсутствия reward при contact/debug travel.

## Черновой prompt для будущей задачи

Этот prompt не является командой на реализацию. Его можно использовать только после
отдельного поручения пользователя.

> Исследуй и, только если пользователь подтвердил реализацию, создай opt-in
> `Surface Skim` по этому документу. Перед работой полностью прочитай
> `RULES.txt`, `PROJECT_RULES.ru.md`, `GAME_VISION.ru.md`, `MOVEMENT_RULES.md`,
> `HERO_TERRAIN_APPROACH_RULES.ru.md`, `PHYSICS_FIELD_ARCHITECTURE.md`, правила Grass
> roots/render и EnergyFlow. Не запускай и не перезапускай общий dev server/build;
> используй уникальный agent profile и уже запущенный target. Сначала подтверди runtime-
> факты: текущий `clearance_h`, Grass tip envelope, active save и владельцев correction.
> В первом patch сделай только этап A: отдельный `SurfaceSkimController`, ручную Dive-
> активацию, fixed clearance, hysteresis, direction-only correction, crest release,
> truthful debug и тесты. Не добавляй энергию, Grass import, islands support, speed boost,
> position write или второй contact solver. Проверь сохранение scalar speed,
> WORLD_SCROLL/HERO_MOVE, x1/x10 substeps и D-off/feature-off cost. После проверки опиши
> измерения, ограничения и точный следующий шов для этапа B.
