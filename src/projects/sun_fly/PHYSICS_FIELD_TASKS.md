# Physics Field Tasks

- [x] Ввести общий контракт `FieldSample / FieldProfile` для поверхности и будущих объёмных полей.
- [x] Ввести общий `ContactSolver`, который работает только с `FieldSample`.
- [x] Перевести `HeroMotion` на чтение поля и убрать старые slope-launch параметры.
- [x] Перестроить debug-векторы и prediction вокруг `field/contact` отклика.
- [x] Убрать временную world-debug диагностику после локализации рывка мира.
- [x] Убрать `confCameraTarget` из phase-пайплайна мира и из uniform-контракта MorphMesh/Grass/Particle/Three.
- [x] Вынести типы движения героя и базовый force-stage из `HeroMotion` в отдельные модули.
- [x] Вынести vertical force-stage и перевести prediction на ту же вертикальную математику, что и runtime.
- [ ] Ручная проверка сценариев: ходьба, прыжок, повторный прыжок, dive, скольжение по склону, удар в склон.
- [x] Вынести `sampleSurfaceField(...)` из `WorldField` в отдельный `SurfaceFieldAdapter`.
- [ ] Упростить конфиг движения под единую схему `forces -> velocity -> field -> contact`.
- [ ] Подготовить тот же контракт для будущих полей `air / space` без смены ядра движения.

## План конфигов

- [ ] Оставить `field` единственным блоком среды и границы поля: `block_k`, `soft_depth`, `stick_k`, `drag_k`, `friction_k`.
- [ ] Оставить `physics` только для собственных свойств героя: `mass`, `restitution`, `impact_t`, `inertia_t`.
- [ ] Не смешивать параметры среды и героя: `field` не хранит массу, `physics` не хранит трение поверхности.
- [ ] `move` оставить только для горизонтального ввода и базового режима `HERO_MOVE / WORLD_SCROLL`.
- [ ] `jump` оставить только для подъёма и повторного подъёма.
- [ ] `fall` на следующем шаге пересобрать в более точный `air`: `gravity`, `hover/air hold`, `dive_acc`, `dive_t`, `fall_curve`.
- [ ] После стабилизации поведения убрать legacy-миграцию `source.physics.friction -> field.friction_k`.
