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
