# Physics Field Log

## 2026-04-13

- Введён общий контракт `FieldSample / FieldProfile` в `src/projects/sun_fly/Physics/FieldSample.ts`.
- Введён общий `solveFieldContact(...)` в `src/projects/sun_fly/Physics/ContactSolver.ts`.
- `HeroMotion` переведён с surface-launch логики на `FieldSample + ContactSolver`.
- Для текущей земли добавлен `WorldField.sampleSurfaceField(...)` как surface-адаптер над картой высот.
- Motion debug и prediction переведены на новые силы: `boundary`, `stick`, `contact`.

## 2026-04-14

- Локализован рывок мира на `WorldField.rebuild`: генерация чанков и `surface-texture` оказались непрерывными, seam в самих данных не найден.
- Временные world-debug логи показали, что проблема была не в rebuild чанков, а в GPU-чтении `uTexture_height`.
- Исправлено чтение `uTexture_height` в `displace_text.glsl`:
  - sampling идёт по центрам texel,
  - используется сетка `resolution + 1`,
  - `resolution` жёстко округляется до целого.
- После этого рывок мира на границе перестройки окна исчез.
- `confCameraTarget` удалён из phase-пайплайна мира:
  - из `heightField.ts`,
  - из `field_core.glsl`,
  - из `WorldField`,
  - из MorphMesh/Grass/Particle/Three uniform-контракта.
- Phase мира теперь зависит только от `time`, `speed`, `fieldOffset`.
- В `Sun-FlayApp.draw()` оставлен ранний `morph_mesh.syncFieldState(frameElapsed)`, чтобы CPU и render читали один и тот же кадр мира.
- Временные `console.warn`/probe-хуки из `WorldField` убраны после локализации причины.

## Следующий этап

- `sampleSurfaceField(...)` вынесен из `WorldField` в отдельный `src/projects/sun_fly/Physics/SurfaceFieldAdapter.ts`. `WorldField` снова остался только runtime-полем/сэмплером.
- Из `HeroMotion` вынесены:
  - типы движения в `src/projects/sun_fly/Components/Hero/HeroMotionTypes.ts`,
  - базовые force-функции в `src/projects/sun_fly/Components/Hero/HeroForceStage.ts`.
- Горизонтальная часть движения и шаг jump-импульсов теперь считаются через отдельный force-stage, а `HeroMotion` остаётся координатором кадра, GUI, контакта и дебага.
- Вертикальная часть движения тоже переведена в `HeroForceStage.ts`: runtime и prediction теперь используют одну и ту же вертикальную математику для `jump/lift/gravity/dive/drag`.
- Упростить конфиг движения и поля под единую схему:
  - силы героя,
  - масса/инерция,
  - ответ поля,
  - contact solver.
- Конфиг героя упрощён по ролям:
  - `physics` переименован в `body`,
  - `impact_t` переименован в `contact_t`,
  - `restitution` убран из пользовательского GUI/конфига.
- Гравитация поля перенесена в `field.gravity`: герой больше не хранит свою “собственную” гравитацию в `fall`.
- Воздушный блок героя переименован и упрощён:
  - `fall.air_drag` -> `fall.hover_k`,
  - `fall_curve` -> `dive_curve`,
  - `fall_curve_preset` -> `dive_curve_preset`.
- Для старых сохранений сохранено legacy-чтение:
  - `physics.mass/impact_t/contact_t/inertia_t`,
  - `fall.gravity`,
  - `fall.air_drag`,
  - `fall.fall_curve`,
  - `fall.fall_curve_preset`.
- `HeroMotion` дочищен до нового конфига `field/body/fall` без живых ссылок на старый `physics` в runtime/prediction contact path.
- `ContactSolver` тоже упрощён под новую модель: отдельный `restitution` удалён, возврат от границы теперь должен рождаться из ответа поля, массы и скорости входа.
- Зафиксирована следующая архитектурная цель:
  - поле рассматривается как signed-граница с жёсткостью и проходимостью,
  - позже переход на другую сторону поля и инверсия гравитации должны расширять ту же модель, а не вводить новую физику.
- В `ContactSolver` добавлена касательная компонента гравитации поля относительно нормали поверхности.
- Контакт теперь умеет:
  - удерживать героя на слабом уклоне за счёт `friction_k`,
  - запускать сползание на сильном уклоне,
  - переносить импульс вдоль склона без отдельного slope-launch режима.
- Runtime debug и prediction теперь показывают вектор гравитации как реальный `field.gravity_v`, а не только вертикальный `Y`.
- Для читаемого дебага добавлен отдельный `forceSlope / slope`:
  - slope больше не растворяется визуально в общем `contact`,
  - можно отдельно видеть, когда склон сам толкает героя вдоль поверхности.
- Добавлен отдельный архитектурный документ:
  - `src/projects/sun_fly/PHYSICS_FIELD_ARCHITECTURE.md`
- В архитектурном документе зафиксировано:
  - поле как первичная сущность мира,
  - герой как тело внутри поля,
  - `contact` как частный случай near-field response,
  - отказ от `prediction-path` как главного debug-инструмента,
  - переход к отдельной world-anchored debug-сетке поля,
  - необходимость вынести будущий `FieldDebugSystem` в отдельный объект,
  - использование одной физики поля для земли, воздуха, космоса и будущих объёмных sampler-ов.

## 2026-04-15

- `prediction-path` удалён из hero debug:
  - из `src/projects/sun_fly/Components/Hero/Hero.ts`,
  - из `src/projects/sun_fly/Components/Hero/HeroMotion.ts`,
  - из `src/projects/sun_fly/Components/Hero/HeroMotionTypes.ts`.
- Внутри hero debug оставлены только live-векторы тела и field response текущего кадра.
- Из `HeroMotion` удалён prediction-конфиг и связанный GUI-блок:
  - больше нет `pred_enable / pred_t / pred_dt / pred_stride / pred_force_scale`,
  - legacy `source.debug.pred_*` из старых сохранений больше не участвует в runtime.
- Добавлен отдельный `src/projects/sun_fly/Physics/FieldDebugSystem.ts`.
- `FieldDebugSystem` сейчас:
  - живёт отдельно от `Hero` и `HeroMotion`,
  - привязан к мировому пространству через тот же `field shift`, что и мир,
  - читает те же активные world-chunks, что и runtime,
  - делит каждый chunk на под-сетку через `cells_per_chunk`,
  - рисует particle-like debug-носители:
    - точки центров ячеек,
    - короткие векторы `gravity / flow / boundary / slope / total`.
- Для `FieldDebugSystem` добавлен отдельный GUI-конфиг `-field_debug_config`:
  - `enable`,
  - `cells_per_chunk`,
  - `chunks_radius_x`,
  - `chunks_radius_z`,
  - `vector_scale`,
  - `point_size`,
  - `show_gravity`,
  - `show_flow`,
  - `show_boundary`,
  - `show_slope`,
  - `show_total`.
- `FieldDebugSystem` подключён в `src/projects/sun_fly/Sun-FlayApp.ts`:
  - создаётся рядом с `WorldFieldDebugView`,
  - обновляется в draw-loop,
  - имеет собственный GUI-раздел,
  - берёт текущий `FieldProfile` из героя, чтобы debug поля и текущая surface-физика читали один и тот же профиль среды.
- Сборка проекта проходит:
  - `npm run build` завершился успешно на этом шаге.
- Следующий изолированный этап после этой точки:
  - перестроить `ContactSolver` в `NearFieldResponse`,
  - ввести активную near-field зону у границы,
  - перевести `boundary/slide/stick` на одну весовую модель от `phi`.
