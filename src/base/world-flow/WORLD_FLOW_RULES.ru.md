# World Flow — правила общего ядра

## Назначение

`src/base/world-flow` хранит переиспользуемую математику непрерывного движения
между областями мира. Ядро не знает о CornFlight, Solo Mine, DOM, renderer,
animation loop, input, Tweakpane, сохранении config и конкретной графике.

Визуальный проект подключает ядро через собственный adapter и остаётся владельцем
lifecycle. `BaseApp` остаётся единственным владельцем renderer, frame loop и
общего input-router.

## Канонический state

- `WorldFlowMotionState` является одним переносимым state героя для поверхности,
  перехода и космоса.
- У state один runtime-writer. Route, Camera, Inspector и debug читают snapshot,
  но не конкурируют за transform героя.
- Ссылки на `Vector3`, `Quaternion` и `WorldFlowWorldAddress` стабильны весь
  lifecycle. Их значения обновляются через `copy/set`; заменять буферы нельзя.
- На границе режима переносятся position, velocity, acceleration, frame,
  orientation, angular velocity, local offset/velocity и route distance.
- Frame правый: `right = up × tangent`; `orientation` строится из basis
  `right/up/tangent`. Нулевой или вырожденный frame нормализуется владельцем до
  передачи следующей системе.
- `localOffset.x/y/z` означает соответственно `right/up/tangent`; локальная
  скорость хранится в той же системе координат.

## World Graph

- `WorldFlowWorldGraph` хранит region nodes, направленные transition edges и
  target anchors. Граф не выбирает gameplay-state и не запускает переход сам.
- Идентификаторы region/edge/anchor стабильны. Дубли запрещены; edge можно
  добавить только после его regions и используемых anchors.
- Region хранит rigid transform `region-local → world`; масштаб и procedural
  surface принадлежат adapter проекта.
- `WorldFlowWorldAddress.localPosition/localOrientation` всегда region-local.
  `cellId/cellX/Y/Z` и `anchorId` — семантическая адресация сетки, а не скрытая
  дополнительная transform-иерархия.
- Перемещение region не инвалидирует адрес: world pose вычисляется через
  `resolveAddress`. Для живой позиции редактируемого anchor используется
  `resolveTargetAnchor`, а не старый snapshot адреса.
- Topology редактируется генератором/редактором вне горячего simulation update.
  Resolve и transform-операции обязаны писать в переданные output-буферы.

## Производительность и детерминизм

- Update/sample/resolve не создают frame-объекты, массивы, geometry или material.
- Временные математические значения принадлежат runtime-owner как заранее
  созданные scratch-буферы.
- Одинаковые graph/state/route input обязаны давать одинаковый snapshot.
- Preview и Timeline используют тот же evaluator, но отдельные output-state;
  scrub не меняет production state.

## Порядок одного кадра

Интеграция проекта обязана сохранять один и тот же порядок:

1. `AppInputRouter` публикует один input snapshot;
2. editor вычисляет simulation delta с учётом Pause/Step/Timeline;
3. активный domain-solver обновляет surface, transfer либо open-space движение;
4. project adapter один раз публикует канонический `WorldFlowMotionState`;
5. gameplay, route, camera, debug и visual читают этот snapshot;
6. Camera Director вычисляет virtual gameplay camera;
7. Development Camera при необходимости наблюдает сцену, не меняя simulation;
8. renderer выводит готовый кадр.

Повторное чтение input, второй writer transform героя или обновление камеры до
публикации World Flow state запрещены.

## Инварианты перехода

- Обычная смена domain не является reset: первая точка нового solver должна
  совпадать с последней опубликованной world-position предыдущего.
- Входящие world velocity и acceleration передаются как физические граничные
  условия, а не восстанавливаются только из scalar speed.
- Траектория и camera handoff сохраняют непрерывность `C2`: position, velocity и
  acceleration. Явный snap разрешён только editor-reset действием.
- Camera transition строится как затухающий residual относительно живой baseline
  новой камеры. Baseline продолжает двигаться во время перехода и не замирает в
  начальной или конечной pose.
- Runtime, Timeline и debug-preview используют одинаковый evaluator. Допустимы
  разные output-буферы, но не альтернативная формула пути.
- Дешёвые live-настройки изменяют уже существующий solver/evaluator без
  пересоздания geometry, material, state или camera controller.

## Границы следующих слоёв

- `Trajectory` строит и вычисляет путь, принимая boundary state как данные.
- `Camera` выводит desired/safe/final camera state из пути героя и не владеет
  героем.
- Project adapter переводит `AppInputRouter` snapshot в intent и единолично
  обновляет `WorldFlowMotionState`.
- GUI меняет canonical project config и вызывает owner-action; mirror-config
  внутри World Flow запрещён.
