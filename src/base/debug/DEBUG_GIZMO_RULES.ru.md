# Общий декларативный debug-контракт (Debug Gizmo Contract)

Этот документ фиксирует единый контракт world-debug данных для всех владельцев
Soulmine. Типы контракта: `src/base/debug/DebugGizmoContracts.ts`. Общие примитивы
отрисовки: `src/base/debug/DebugDrawGizmos.ts`.

Статус: контракт, renderer и scene host реализованы. Renderer: `DebugGizmoStage.ts`
(пул примитивов по стабильным key), scene host: `DebugGizmoHost.ts` (один stage на
сцену, канонический provider-API), автосборка легенды/каналов: `DebugGizmoAuto.ts`,
разрешение пространств: `DebugGizmoSpaceMath.ts`. Hero Motion и sparse Grass
Contact уже публикуются через общий host; их прежние renderer-ы сохранены только
как fallback и подавляются после подключения provider. Space Field пока остаётся
на специализированном renderer-е до отдельной миграции. Новый debug-код обязан
описывать данные в терминах этого контракта и регистрировать provider в host, не
создавая второй update-loop приложения.

## 1. Три слоя

1. **Static metadata** (`DebugGizmoMeta` / `DebugGizmoSetMeta`) — создаётся один раз
   рядом с `GuiMeta` владельца: ключ, kind, space, anchor, unit, color token, cost
   class, статические range/ticks/curve. Metadata не меняется на кадр.
2. **Read-only runtime snapshot** (`DebugGizmoOwnerSnapshot`) — заполняется владельцем
   в одной точке кадра только при включённом debug. Буферы переиспользуются
   (ноль аллокаций на кадр); потребители читают без мутации.
3. **Renderer** — `DebugGizmoStage` (общий пул поверх примитивов
   `DebugDrawGizmos`), которым владеет scene host `DebugGizmoHost`.
   Renderer читает 1 и 2 и не пишет ни в один из них.

Ключ датума (`meta.key`) — контракт: по нему живут пул renderer-а, канал легенды и
coverage ledger. Ключи не переименовываются; новый смысл получает новый ключ.

## 2. Semantic kind → примитив

Датум объявляет, ЧТО за величина; отображение фиксировано таблицей и не выбирается
заново в каждом владельце:

| kind | Величина | Примитив |
|---|---|---|
| `vector` | направленная величина (сила, скорость, нормаль) | стрелка `DebugFillArrow`: основание — полная длина, заполнение — progress |
| `phase` | фаза во времени (elapsed + duration) | шкала прогресса `DebugBarGauge` |
| `scalar` | число внутри диапазона (порог скорости/высоты) | линейка `DebugBarGauge` или сектор `DebugSectorGauge`: заполнение — response, маркер — current, тики — пороги |
| `angle` | знаковый угол | дуга `DebugArcGauge` в СВОЕЙ плоскости вращения |
| `interval` | окно `{min,max}` как величина | шкала с границами окна и справочным маркером current |
| `point` | точка (anchor, seed, sample) | точка/маленький маркер |
| `bounds` | объём/радиус/зона действия | wireframe box/sphere/cylinder |
| `count` | количество против бюджета | шкала `current / capacity`; без capacity датум скрыт (число без шкалы — домен monitors) |
| `path` | полилиния, контур, frustum | `DebugPathLine` (`LineSegments`-контур) |

Примитивы `point`/`bounds`/`path` — `DebugPointMark`, `DebugBoundsWire`,
`DebugPathLine` в `DebugDrawGizmos.ts`; прежние `DebugFillArrow`, `DebugBarGauge`,
`DebugSectorGauge`, `DebugArcGauge` не изменены и остаются совместимыми.

Детерминированный выбор формы для `scalar`: anchor `screen_stack` → линейка;
иначе пространство `OWNER_YAW` → горизонтальный сектор вокруг владельца;
иначе линейка в базисе своего пространства. Владелец не выбирает примитив сам.

## 3. Пространства

`DebugGizmoSpace` — единый список систем координат:

- `WORLD` — мировые координаты: вектора сил, chunk bounds, region trace;
- `OWNER_LOCAL` — полный базис актора (yaw/pitch/bank, Euler `YXZ` визуальной позы);
- `OWNER_YAW` — горизонтальный базис только по yaw владельца: сектора порогов и
  угловые дуги, плоскости которых строятся из курса;
- `CAMERA_BILLBOARD` — плоскость экрана камеры: стек линеек рядом с владельцем;
- `SURFACE_TANGENT` — касательная плоскость поверхности в точке anchor (нормаль
  из production sampler `WorldField`); владелец публикует `surfaceNormal` и
  `surfacePoint` в снапшоте — renderer сам поверхность не семплирует;
- `CHUNK_LOCAL` — field/chunk-space решётки `WorldField`: layout trace, sub-chunks,
  residency; владелец решётки публикует `chunkBasis` (origin + cellSize) в
  снапшоте; без него такие датумы честно скрыты;
- `MAP_2D` — нормированные координаты viewport Debug Map Dock.

Все датумы одного снапшота снимаются в одной точке кадра, поэтому значения одного
пространства сравнимы между собой напрямую (правило из motion-debug героя).

## 4. Правила нормализации

- **elapsed + duration → progress.** Тайминг фазы публикуется как нормализованный
  `progress = clamp01(elapsed / duration)` (`computePhaseProgress`). Сырые счётчики —
  только справка для мониторов; повторная нормализация ниже по цепочке запрещена.
- **Curve применяется к нормализованной фазе ровно один раз.** Либо продюсер
  публикует `eased`/`response`, либо renderer применяет объявленную `meta.curve` —
  оба сразу запрещены (двойной ease-in и визуальное залипание; то же правило, что у
  `MotionCurve` в `packages/tp-menu/docs/GUI_META_RULES.ru.md`, раздел 12).
- **angle → arc.** Знаковый угол рисуется дугой в своей плоскости вращения
  (тангаж — вертикальная плоскость по курсу, крен — фронтальная), а не плоским
  сектором, не процентом и не числом. Сектор остаётся для порогов 0..1.
- **vector → arrow.** Направленная величина рисуется стрелкой с полной длиной и
  заполнением-прогрессом, а не линией без направления и не числом длины.
- **radius / extents → bounds.** Радиус действия и полуразмеры всегда сводятся к
  `bounds` (сфера с равными extents либо box), чтобы зона была видна в мире.
- **Число без семантики не визуализируется.** У датума обязаны быть `kind`, `unit`
  и эффективный диапазон (`datum.range ?? meta.range`). Голый monitor-вывод числа —
  отдельный механизм Tweakpane, а не world-debug.
- **Тики и диапазоны** задаются в единицах `unit` датума; нормализация к 0..1
  по диапазону выполняется в одном месте.

## 5. Инварианты стоимости

- **Debug не изменяет simulation.** Снапшот read-only: физика и production-системы
  никогда не читают его обратно. Результаты композиции (`env`, `effective`,
  `total velocity`, итоговая позиция) не публикуются как «применённые силы» —
  правило границы Hero ↔ Space Field сохраняется.
- **Editable helper не является stage-renderer-ом.** Lifecycle единственного
  `TransformControls` нового контракта принадлежит app/scene-scoped
  `EditableTransformHost`, созданному в `BaseApp`; component не создаёт второй
  host. Обычный владелец регистрирует adapter с frame-математикой и изменяет
  только канонический config через live/commit contract. SunFly
  `Move Hero in World` — документированное production placement-исключение:
  Current Hero adapter задаёт absolute canonical runtime target Hero, HeroMotion
  samples contact и pin-ит его; он никогда не пишет `world_recipe.hero_start`.
  Отдельный mutually-exclusive Start adapter того же host-а редактирует только
  authored recipe и сохраняет его одним drag-end commit. Release Current Hero
  оставляет terminal pin на один advancing frame (и до resume
  при paused delta `0`), обнуляет camera-derived/self velocity и не разрешает
  contact-correction породить `WORLD_SCROLL`. Eligible
  numeric/Point2D/Point3D binding регистрируется явно и получает `⌖` с metadata
  `operation/valueKind/space/axes/frame/anchor`, локальным D-gate и общим color
  token. `DebugGizmoStage`, его snapshot и renderer остаются read-only; обычные
  source bone/mesh/simulation не мутируются. Hero placement не использует
  `DebugGizmoStage` как write-path и не даёт другим debug helpers такого права.
  Hover оси и drag блокируют camera input/follow/reset, но не simulation; visual
  pose фиксируется только на время drag. Live-значение не пишет storage, один
  commit выполняется при завершении drag. При `D Off` helper не создаётся и не
  обновляется.
- **Видимость `⌖`-гизмо управляется явным owner-state.** Обычно гизмо
  показывается `⌖` у canonical Tweakpane binding-а и скрывается повторным `⌖`,
  выключением локального D владельца или dispose хоста. Единственное production-
  исключение — SunFly `Move Hero in World`: World Recipe, Quick `⌖ HERO` и
  Debug Map переключают один `HeroPlacementEditor.requested`; это три UI-проекции
  одного state/adapter, а `⌖ START` эксклюзивно включает authored Start adapter
  того же host-а. Клик в пустое место сцены или по
  любому другому объекту НЕ скрывает гизмо и НЕ снимает attach; Escape/blur/cancel
  завершают только активный drag (с одним commit по общему правилу), не меняя
  visibility state. (Зафиксировано 2026-07-25; реализация
  `EditableTransformHost` приведена к контракту в тот же день: click-away
  удалён, `Escape`/blur/cancel завершают только drag через
  `finishActiveDrag(...)`.)
- **`D` Off — строго ноль.** При выключенном debug владельца не выполняются
  sampling, update снапшота, обход истории и создание объектов; скрытый gizmo не
  обновляется (инварианты `DebugDrawGizmos.ts` и `FieldDebugSystem.update`).
- **Cost class обязателен** (`free / cheap / sampled / dense`). `sampled` идёт через
  явный бюджет владельца (пример: `sample_node_budget`); `dense` исполняется только
  специализированным backend.
- **Dense fields/maps используют специализированные backend, но тот же контракт.**
  Плотные объёмы и карты (`FieldNodeVolume` + `FieldVectorBufferRenderer`,
  `FieldSurfaceLayerRenderer`, providers `DebugMapDock`) не рисуются пообъектным
  пулом gizmo: `DebugGizmoStage` жёстко пропускает датумы с `cost: "dense"`
  (как и `MAP_2D`). При этом они публикуют те же `DebugGizmoMeta` (key, kind,
  space, unit, color token, channelKey, `backendHint`), поэтому легенда, каналы
  и coverage ledger едины для редких и плотных данных.
- Геометрия создаётся один раз; на кадр меняются только transform/scale/drawRange.
  Экранная стабильность (компенсация дистанции камеры) — свойство renderer-а,
  данные датумов не масштабируются.

## 6. Связь с существующими контрактами

- `D`, иерархия debug, легенда и каналы — общий Debug Contract в
  `packages/tp-menu/docs/GUI_META_RULES.ru.md` (раздел 10). `meta.channelKey` — мост к
  `DebugLegendItem.channel`: renderer читает ту же маску каналов из config владельца.
- `meta.color` — общий color token владельца (`HeroDebugColors.ts` и аналоги);
  локальные HEX в metadata и renderer-е запрещены.
- Классификация данных Space Field `planned / active / applied / focus` не
  отменяется: это классы источников снапшота, контракт описывает форму их датумов.
- 2D-карты остаются в `DEBUG_MAP_DOCK.md`; `space: "MAP_2D"` объявляет карту в том
  же реестре датумов владельца, но рисует её Dock.
- Стандарт функций движения героя — `Components/Hero/HERO_MOTION_DEBUG_RULES.ru.md`;
  он остаётся профильным документом Hero поверх этого общего контракта.

## 7. Coverage ledger владельца

Каждый owner world-debug составляет ledger (`DebugCoverageLedger`) — таблицу
`field → runtime consumer → backend → debug datum → status`. Типы находятся в
`DebugGizmoContracts.ts`, dev/test-аудит — в `DebugCoverageLedger.ts`.

- `active` — поле читается runtime-ом и показано собственным датумом;
- `dependent` — поле влияет через формулу/другое поле; показывается составным
  датумом (каким — в `note`);
- `legacy` — поле живёт только ради миграции/совместимости save; runtime не читает;
- `unused` — поле нигде не читается: кандидат на удаление, а не на визуализацию.

Правила ledger:

- живёт рядом с `GuiMeta` владельца и обновляется вместе с изменением config или
  набора датумов;
- backend задаётся явно: `gizmo / map / dense / monitor / legend / info / none`;
- строка `active/dependent` обязана ссылаться на существующий consumer;
- `gizmo/map/dense` дополнительно обязаны ссылаться на существующий `meta.key`;
- `monitor/info/legend` не создают ложный world datum только ради прохождения аудита;
- `legacy/unused` используют backend `none`; рабочее поле не может иметь `none`;
- ledger — вход аудита («у какого поля нет debug», «какой датум ничего не
  показывает»), а не runtime-данные: он не читается в update/render loop;
- поле `owner` у датума — диагностическая принадлежность и тоже не читается
  солвером.

`auditDebugCoverageLedger(ledger, setMeta, { expectedFields })` вызывается в pure
tests или dev audit. `expectedFields` перечисляет полный набор значимых config/runtime
полей owner-а; поэтому новое поле не может молча остаться без классификации. Audit
проверяет owner, повторные fields/keys, отсутствующие consumer/datum и metadata без
строки ledger. Он не запускается на кадр.

### 7.1 Как классифицировать настройки

Тип TypeScript `number` ничего не говорит о визуализации. Семантика задаётся явно:

- force/velocity/direction/normal → `vector`/стрелка;
- yaw/pitch/bank → `angle`/дуга в заявленном пространстве;
- elapsed/duration/state timing → `phase`/progress gauge;
- threshold/window → `scalar` или `interval` с тиками;
- radius/height/extents → `bounds`;
- count + capacity → `count`; число без capacity остаётся monitor;
- easing/MotionCurve → одна нормализованная фаза и один eased response; сам график
  живёт в локальном `ⓘ`, если он нужен по профильному контракту;
- плотные cells/density/records → Debug Map или специализированный dense backend;
- material/color/boolean/mode → legend/info/preview, если мировой gizmo не объясняет
  их пользовательский эффект.

World gizmo показывает текущую величину, диапазон и направление. История чисел и
график функции принадлежат Tweakpane Info/monitor, а пространственное распределение —
Debug Map. Один backend не имитирует другой.

## 8. Renderer: DebugGizmoStage

`DebugGizmoStage` — общий pooled renderer контракта. Владелец регистрирует
статический набор и публикует снапшоты; всё остальное (примитивы, каналы,
легенда) создаётся автоматически из metadata.

```ts
const stage = new DebugGizmoStage();
scene.add(stage);
stage.registerSet(OWNER_SET_META, createDebugGizmoChannelSource(config.debug));
// каждый кадр, один вызов:
stage.update({ snapshots, camera, lineScale });
// в dispose владельца сцены:
stage.dispose();
```

Правила stage:

- **Пул по стабильным key.** Примитив создаётся лениво при первом живом датуме и
  переиспользуется; на кадр меняются только transform/scale/drawRange/цвет.
  Ноль аллокаций на кадр (тики — переиспользуемые буферы, скратчи — поля).
- **Активная камера передаётся снаружи** во frame; stage не выбирает камеру и не
  читает сцену сам. Stage добавляется в scene с единичным transform: все
  разрешённые координаты уже мировые.
- **Экранная читаемость.** Толщина стрелок и размер шкал/дуг/секторов используют
  общий `computeDebugScreenScale`: perspective учитывает дистанцию и effective
  FOV, orthographic — высоту view; коэффициент ограничен safety ceiling.
  Тот же расчёт использует pooled Hero Camera renderer. Компенсация — свойство
  renderer-а; данные датумов, физические bounds и scale владельца не меняются.
- **`D`/канал Off прекращает update.** Владелец с выключенным `D` не публикует
  снапшот — его примитивы скрываются без работы. Датум с выключенным
  `channelKey` пропускается целиком (даже transform не трогается). Маску каналов
  stage читает через `DebugGizmoChannelSource` из того же debug-config, что GUI.
- **Пустой кадр не обходит пул.** Когда все `D` выключены (нет снапшотов),
  скрытие пула выполняется один раз на переходе active → empty; последующие
  пустые кадры завершаются сразу, без обхода и записи `visible`.
- **MAP_2D и `cost: "dense"` пропускаются всегда**: такие датумы объявляются в
  наборе ради ledger и легенды, но рисуют их Debug Map Dock и специализированные
  dense-backend соответственно.
- **Vec_scale — отображение, не данные.** Снапшоты несут физические значения;
  `frame.vectorScale` (Base → DebugDraw `vec_scale`) применяется к длине
  стрелок только при отрисовке.
- **Цвета осей разложения** — общие токены `BASE_DEBUG_COLORS.worldAxisX/Y/Z`;
  локальные HEX в stage запрещены.
- **X/Y/Z-разложение** (`meta.axisDecomposition: world | owner_yaw | owner_local`)
  рисует до трёх компонентных стрелок цветами осей; нулевые компоненты скрыты;
  `frame.axisDecomposition: false` подавляет разложение глобально.
- **Curve один раз**: `resolveDebugGizmoFill(curve4, progress, eased)` —
  единственная точка применения кривой (готовый `eased` побеждает; при
  объявленной `meta.curve` продюсер обязан отдавать сырой `progress`).
- `unregisterSet`/`dispose` освобождают примитивы владельца; юнит-геометрии
  остаются общими для модуля и не освобождаются.

## 8.1 Scene host: DebugGizmoHost

`DebugGizmoHost` — канонический владелец stage на сцене: один host = один stage.
Приложение (SunFly или standalone-лаборатория) создаёт host один раз и делает
один вызов за кадр; владельцы систем только регистрируют provider и не трогают
update-loop.

```ts
// приложение (один раз, scene с единичным transform):
const host = new DebugGizmoHost(this.scene, {
    getDebugDrawStyle: () => this.options.base.debugDraw, // line_w + vec_scale
});
// приложение, каждый кадр ПОСЛЕ обновления всех owners:
host.beginFrame();                 // providers опрошены ровно один раз
host.prepareRender(frameCamera);   // перед основным render (XR-aware камера кадра)
host.prepareRender(previewCamera); // перед каждым доп. render pass, без re-poll
// приложение (вместе со сценой):
host.dispose();

// владелец (один раз, без изменения update-loop):
host.registerProvider({
    setMeta: OWNER_SET_META,
    channels: createDebugGizmoChannelSource(config.debug),
    isEnabled: () => config.debug.enabled === true,   // master D владельца
    getSnapshot: () => ownerSnapshotOrNull,           // read-only, физические значения
});
host.unregisterProvider("owner_id"); // в dispose владельца
```

Правила host:

- кадр разделён на две фазы: `beginFrame()` собирает снапшоты один раз за кадр,
  `prepareRender(camera)` выполняет только camera-specific подготовку stage и
  вызывается по разу перед каждым render pass. `update(camera)` — короткая форма
  для приложений с единственным pass;
- `beginFrame()` вызывается после обновления всех owners кадра (Hero, Grass,
  WorldVisualLab, particles, …): providers публикуют состояние уже завершённого
  кадра симуляции;
- в `BaseApp` camera-specific `prepareRender` вызывается из
  `beforeMainSceneRender(camera)`, после development/keyboard camera controls и
  `camera.updateMatrixWorld(true)`, непосредственно перед фактическим render;
  вызывать его заранее перед `super.draw()` запрещено — billboard/scale будут
  отставать на кадр;
- multi-camera: каждый следующий pass (Hero preview и другие) перепроецирует
  тот же cached snapshot через `prepareRender(previewCamera)`;
  `provider.getSnapshot()` в preview pass не вызывается;
- host собирает снапшоты только включённых провайдеров: при `isEnabled() === false`
  `getSnapshot()` не вызывается вовсе (D Off — строго ноль); пустой host не
  обходит ни providers, ни пул stage;
- активная камера передаётся снаружи и является той же камерой, которой рисуется
  соответствующий render pass (XR/preview-aware); host камеру не выбирает и не хранит;
- `line_w`/`vec_scale` читаются из существующего `Base → DebugDraw` config через
  `getDebugDrawStyle`; host не создаёт собственный стиль-config;
- `line_w` гарантирован как ручной множитель поверх автоматической экранной
  компенсации для mesh/gizmo stage и pooled Hero Camera cylinders.
  Нативный WebGL `LineBasicMaterial`/стандартный Three Helper обычно остаётся
  однопиксельным; выдавать его за поддерживающего толщину запрещено, миграция
  такого helper-а на mesh либо `Line2` является отдельной локальной задачей;
- **provider публикует физические значения** (скорости, силы, углы) без visual
  `vec_scale` и других масштабов отображения — масштаб применяет stage;
- снапшот обязан быть стабильным до конца кадра: его буферы переиспользуются
  владельцем между кадрами, но не мутируют между render pass-ами одного кадра;
- повторная регистрация того же `ownerId` заменяет провайдера; `unregister`
  освобождает пул владельца; `dispose` снимает stage со сцены;
- ноль аллокаций на кадр: массив снапшотов и frame-объект переиспользуются.

В SunFly host создан в `Sun-FlayApp` (`this.debugGizmoHost`, stage на
`this.scene`): `beginFrame()` стоит в `draw()` после обновления всех owners,
`beforeMainSceneRender` готовит stage после camera controls перед основным render,
а `_renderHeroCameraPreview` перепроецирует тот же кадр через
`prepareRender(previewCamera)` перед preview render.
`Sun-FlayApp` централизованно регистрирует Hero Motion и Grass Contact providers и
там же снимает их до dispose владельцев. Компоненты не регистрируют себя сами.
Space Field и лаборатории подключаются последующими owner-adapter задачами через
тот же путь.

## 8.2 Editable transform host

`EditableTransformHost` — отдельный write-contract поверх canonical config, а не
расширение read-only `DebugGizmoHost`. `BaseApp` создаёт один host на свою scene;
его единственный `TransformControls` появляется лениво только при первом
разрешённом `activate`. В выключенном локальном `D` host не создаёт controls, не
resolve-ит owner frame и не обновляет proxy.

Контракт разделяет две независимые классификации:

- `operation: move / rotate / scale` выбирает режим `TransformControls`;
- `valueKind: world-position / framed-local-offset / local-euler /
  uniform-radius / xyz-extents` задаёт смысл канонического значения и обратное
  преобразование;
- `axes` вместе с ориентированным local frame ограничивает одну ось, XY/XZ/YZ
  либо произвольную плоскость. Отдельный 2D-helper запрещён.

Общие codecs находятся в `EditableTransformCodecs.ts`. `world-position` пишет и
читает мировую точку; `framed-local-offset` использует `frame * offset` и
обратный quaternion; `local-euler` хранит XYZ Euler относительно frame;
`uniform-radius` нормализует scale к одному числу; `xyz-extents` хранит три
полуразмера. Owner может менять только proxy и canonical value. Bone, skin,
render mesh, physics transform и read-only debug snapshot не являются attach-
целью. Для SunFly Hero Placement canonical value является runtime target Hero:
его меняет только `moveHeroInWorld`, а не attach к Hero mesh/physics object.

Автоматичность GUI означает обязательство автора GUI, а не runtime-поиск. Если
canonical numeric/Point2D/Point3D параметр семантически является редактируемой
world-точкой, offset, rotation, radius или extents и у owner есть однозначный
world frame плюс локальный `D`, агент обязан явно зарегистрировать metadata,
adapter и `⌖` через `registerTweakpaneEditableGizmo(...)`. Поиск по имени, label
или форме объекта запрещён. Read-only debug vectors, derived values, physics
output и значения без однозначного обратного преобразования не регистрируются.
SunFly Current Hero — явно документированный command-level owner: его Point3d
binding находится в root `World Recipe`, а Quick/Debug Map только переключают
тот же зарегистрированный adapter. В той же Folder находится отдельный authored
Point3d `Hero Start`; он использует mutually-exclusive adapter общего host-а и
не является mirror current Hero.

Host централизованно блокирует development camera input/follow/reset при hover
оси или drag. Только drag включает app-level gameplay input gate; simulation и
physics продолжают кадр. Owner bone socket дополнительно фиксирует render-camera
и полную visual pose на время drag. `prepareRender(frameCamera)` принимает
фактическую Perspective либо Orthographic camera каждого pass; после временного
preview-pass interaction camera возвращается к main pass. Каждая смена camera
обязана в том же `prepareRender` пересчитать root/gizmo/picker matrices общего
`TransformControls`: простая замена ссылки на camera оставляет invisible
hit-area от последнего preview-pass и отдаёт видимый main-pass drag камере.

Завершение interaction также централизовано: `pointerup` делает не более одного
commit и сразу снимает gates. Requested visibility принадлежит owner-state
(обычно Tweakpane `⌖`/локальный `D`; у Hero Placement — те же state через
World Recipe, Quick или Debug Map). Pointer-down по свободному canvas НЕ
выключает editor и НЕ снимает attach. `Escape`, `pointercancel`, потеря pointer
capture и blur окна завершают только активный drag (один commit) и освобождают
axis/visual pose без ожидания double-click, не меняя requested visibility.

### Compatibility boundary

До отдельных миграций вне нового contract остаются только:

- studio light editor `HeroLabApp._lightTransform`.

Hero Placement мигрирован полностью: World Recipe, Quick `⌖ HERO` и основная
Hero-команда Debug Map включают один `HeroPlacementEditor`, зарегистрированный в
`BaseApp.editableTransformHost`; World Recipe `⌖ START` включает отдельный
mutually-exclusive `WorldRecipeHeroStartEditor` того же host-а. В сцене,
production-only Map и видимой через Development Camera authored Map projection
выбранная world-точка использует XYZ в одном local/render frame. Canonical target
восстанавливается только на command boundary. Toggle любого `⌖` не меняет
Development/Hero Camera, Orbit target, view/input owner и не запускает либо
retarget-ит Map flight; camera-команды остаются отдельными явными действиями. Старые
`Sun-FlayApp.makeTransformKontrol()` и
`_recipeGizmo` отсутствуют в обычном runtime-пути.

HeroLab studio light остаётся лабораторным compatibility-исключением, не
регистрируется в app host и не даёт права создавать второй host в production.

## 9. Автосборка GUI-контракта из metadata

`DebugGizmoAuto.ts` выводит Tweakpane Debug Contract из того же
`DebugGizmoSetMeta`, без ручного дублирования по владельцам:

- `createDebugGizmoLegend({ setMeta, channelModel, onChange })` →
  `DebugLegendItem[]` для `addConfigDebugToggle(...)`: id/label/description/цвет
  из metadata, форма маркера — `legendShape` либо default по kind, channel —
  общий объект на каждый `channelKey`, пишущий флаг прямо в debug-config
  владельца и вызывающий его обычный save (`onChange`);
- `createDebugGizmoChannelSource(channelModel)` — та же маска для stage;
  отсутствующий ключ считается включённым;
- GUI и renderer читают один config: правило `packages/tp-menu/docs/GUI_META_RULES.ru.md`, раздел 10,
  (master `D` не стирает маску, renderer не зависит от существования GUI)
  выполняется автоматически.

Автоматический аудит контракта относится к отдельной dev/release-задаче. Он не
добавляется автоматически в каждую итерацию визуальной разработки и никогда не
входит в runtime/update-loop.

## 10. Чего контракт пока не делает

- Space Field (`FieldDebugSystem`) пока не мигрирован: его dense node/vector/surface
  backend остаётся специализированным, а sparse provider будет отдельной задачей.
- Legacy Hero/Grass renderers не удалены: они являются fallback для сцены без
  `DebugGizmoHost`, но двойной sparse-render после подключения host запрещён.
- Автопроверка coverage ledger (сверка с config владельца) — вместе с общим
  audit-механизмом (`?tweakpaneAudit=1`).
