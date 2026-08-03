# Optional live-переход Project Save

## 1. Владение

- `ProjectPresetTransition` — optional export `@soulmine/tp-menu`: catalog и
  Project JSON workflow работают и без него.
- Transition оркестрирует переход, но не знает конкретные системы проекта.
- Каждый сохраняемый config имеет одного runtime-owner и регистрирует один
  `RuntimeConfigAdapter` по portable `storageKey`.
- Capability map явно классифицирует каждый изменяемый path как `continuous`,
  `color`, `discrete`, `rebuild`, `ignored` или `unsupported`.
- Удалённое legacy field становится объяснённым `ignored`; type error, неизвестное
  актуальное поле или неполная schema остаются `unsupported`.
- TP-меню — общий модуль; Tweakpane — внешняя UI-библиотека. Legacy aliases
  TwinBake/TwinPeek/TwinPaint не являются именами transition API.

## 2. Coverage до мутации

- Target snapshot сначала полностью загружается, unwrap-ится, нормализуется и
  сравнивается с current owner configs.
- Coverage строится для всех changed storage keys/paths до первого `prepare`,
  config write или callback.
- `auto` и `live` при hard error отказывают без изменений. `ignored` даёт заметный
  warning, но не блокирует slot.
- Выбор Project Save не вызывает page reload и не применяет поддержанную часть при
  hard error.
- Неизвестное поле нельзя маскировать как `discrete`: оно получает явную
  capability или честный `unsupported`.
- Sparse legacy snapshot нормализуется поверх полной current schema: отсутствующее
  получает current/code default, известные объекты merge-ятся рекурсивно, arrays
  заменяются целиком, удалённые fields отбрасываются. `undefined` после normalize
  является hard schema error до мутации.

## 3. Порядок кадра

- Transition обновляется единственным host render loop через
  `update(deltaSeconds)`. Собственный RAF, timer или второй loop запрещён.
- В каждом кадре сначала записываются values всех owners в стабильном priority
  order, затем в том же order вызываются callbacks. Callback не видит наполовину
  обновлённый набор configs.
- `continuous` и `color` меняются по easing curve; color интерполируется в
  linear-RGB, если capability не объявляет иной осмысленный contract.
- `discrete` и `rebuild` переключаются ровно один раз на объявленном threshold.
- Runtime callback применяет state без storage write и без самостоятельного GUI
  refresh.

## 4. Commit и rollback

- После достижения target каждый owner получает `commit` в стабильном order.
- Project snapshot записывается ровно один раз после успешных owner commits.
- Ошибка `prepare`, `apply` или `commit` откатывает owner configs in-place и
  вызывает rollback callbacks в обратном order.
- Неудачный переход не меняет active slot и не оставляет partial snapshot.
- Storage error различает успешно восстановленный rollback и неопределённое
  состояние; последнее показывается как hard failure.
- Capture working-copy/dirty events подавляется на весь programmatic
  apply/commit/rollback и балансируется на каждом terminal path.

## 5. GUI и ручное вмешательство

- Централизованный GUI refresh ограничивается `guiRefreshHz` и выполняется внутри
  suppression section, поэтому программное обновление не считается ручным edit.
- Owner `apply/rollback/commit` не вызывает `Pane.refresh()` самостоятельно.
- Ручная правка во время transition использует явно настроенную policy:
  `accept-current` или `rollback`.
- Retarget использует только объявленную policy; новый target всё равно проходит
  coverage до применения.
- Status/warnings отображаются общим `ProjectRuntimeTools`, не modal и не
  project-local overlay.

## 6. Dispose

- `dispose()` отменяет transition по policy, снимает subscriptions и запрещает
  последующие callbacks освобождённым owners.
- Dispose не пишет storage и не оставляет RAF/timer/deferred GUI refresh.
- Runtime owner обязан снять adapter registration вместе со своим lifecycle.

## 7. Проверки

- Unit tests покрывают easing, linear-RGB, одноразовые thresholds, двухфазный
  owner order, отсутствие промежуточных storage writes и coverage refusal до
  первой мутации.
- Отдельно проверяются rollback в обратном order, storage failure, cancel/manual
  edit policy, retarget и dispose.
- Project с physical saves проверяет coverage реальных snapshots. Hard
  `unsupported` является ошибкой adapter/schema, а не поводом для reload fallback.
- Допустимый `ignored` всегда объяснён legacy migration и виден как warning.
- На уже запущенном target-е проверяются live change без reload, один финальный
  storage commit, centralized GUI refresh и сохранение active slot только после
  success.
