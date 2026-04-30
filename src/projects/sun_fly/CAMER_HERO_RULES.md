Rules для Sun-Fly

Всегда наследуемся от BaseApp и используем его composer, startDraw, Keyboard, saveCamera;
 не создаём свои рендер-циклы.

Все параметры сцены (камера, свет, шум, количество частиц, размеры плоскости) храним в options
/Users/trbrmrdr/Documents/Project/3d_tree.js_canvas_drawing/Soulmine/src/projects/sun_fly/options.ts

изменения идут через Tweakpane с options.saveBase() и триггером setSizeMany/перезагрузки.
 

Постпроцесс включается только через addEffect/GUI; 
новые пассы добавлять там же.

Ассеты грузим через AssetLoader_sf.load и прогресс прокидываем в processLoader/visibleLoader; 
не создавать самостоятельные загрузчики.

TransformControls включаем только при options.hasDebug && gui.expanded, чтобы прод-режим не страдал.
Масштаб/разрешение террейна — только через conf_many и setSizeMany; 
любые ручные числа в геометрии считаются ошибкой.



все объекты делаем модульными так чтоб они и были самодостаточными и рабтали сами и можно было выключить или исползоват в других проекта

мы пишем игру
игра построена на функции шума/perlin3d
так чтоб поверхность по котрой двигаемсая генрируется в шефдере для массового изменния поверхности/объектов
так и в коде js - для точного и быстрого позифионирования обектов в пространстве



-при создании новых изменние в шедерха или классаХ
со сложной логикой прописывац коментарии
но коментарии всега пиши на русском
-в чате ответы и все текста пиши на русском

Правило для uniform и интерфейсов:
- это глобальное правило для всего проекта;
- если интерфейс используется в 2 и более местах, его нужно создавать и выносить в общее место;
- если интерфейс используется только в одном месте, его создавать не нужно, это шум для кода;
- для WorldField это общий контракт `WorldFieldUniforms` и `WorldFieldHeightTextureUniforms`;
- в материалах общий набор uniform описываем отдельным typed-блоком и затем добавляем в `uniforms` через spread;
- уникальные uniform конкретного материала не выносим в отдельный интерфейс, а описываем прямо внутри `uniforms`;
- не делать одноразовые интерфейсы ради одного материала, если они не переиспользуются.

Правило для камеры героя:
- камера строится как операторный стек, а не как набор прямых правок позиции;
- каждый слой камеры должен возвращать target/state, а реальная камера двигается только через финальный smooth/operator;
- если target может резко меняться каждый кадр, слой должен использовать damping-state: `current + velocity -> target`;
- после финального smooth не должно быть больших скрытых `copy`, hard clamp или surface correction;
- если emergency correction всё же сработал, внутреннее состояние камеры нужно синхронизировать, иначе будет обратный рывок;
- пользовательская орбита `yaw / pitch / radius` принадлежит только пользователю, GUI и явному capture camera;
- collision, adopt, force, debug и field response не должны писать в пользовательские `yaw / pitch / radius` в обычном runtime;
- debug-camera/frustum - только визуальная отрисовка состояния камеры и не должна управлять реальной scene camera;
- если `enable=false`, реальная scene camera остаётся внешней базовой камерой проекта;
- `debug_orbit` работает только при `enable=false`: debug/scene камера сохраняет свой offset/дистанцию до `hero.pos + focus_offset`, движется вместе с фокусом и держит orbit-control target на этом фокусе;
- `debug_orbit` не включает HeroCamera и не применяет collision/adopt/force к реальной scene camera;
- `adopt_t` не двигает финальную камеру напрямую;
- `adopt_t` постепенно адаптирует внутренний anchor/base-orbit к safe-орбите, чтобы камера перестала помнить плохую позицию под землёй/внутри горы;
- финальная камера должна двигаться к уже посчитанной safe/overlay позиции через damping по `cam_follow_t`;
- фокус базовой камеры всегда остаётся на `hero.pos + focus_offset`; `focus_offset` статичен для модели персонажа, а сглаживать нужно позицию оператора, иначе появляется качение и двойное запаздывание;
- hard clamp/projection нужен как safety math, но он должен происходить до финального flow, а не после него;
- если clamp виден глазами как скачок, это баг порядка операторов.

Правильный порядок камеры:
- `User Orbit` - строит желаемую орбиту из `yaw / pitch / radius`;
- `Base Anchor` - хранит внутреннюю орбиту/anchor без отдельного старого lerp, чтобы не было двойного сглаживания;
- `Collision Projection` - строит safe target по surface, ray и radius limits, но не двигает финальную камеру напрямую;
- `Collision Response` - сглаживает raw collision target через damping по `collision_response_t`;
- `Collision Adopt Memory` - через `collision_adopt_t` подтягивает внутренний anchor/base-orbit к safe-орбите при долгой collision;
- `Force Overlay` - добавляет временный self/world offset поверх safe target, но не меняет user orbit и не участвует в adopt;
- `Final Safety Projection` - проверяет итоговый target после overlay;
- `Final Camera Flow` - единственное место, где `posPhys` идёт к target.

Формула камеры:
```ts
base = orbitOperator(input, userOrbit)
anchor = baseAnchorOperator(base, dt)
safe = collisionOperator(anchor, field)
collision = collisionResponseOperator(safe, dt)
memory = collisionAdoptOperator(collision, dt)
reacted = forceOverlayOperator(memory, heroSignal, fieldSignal, dt)
projected = safetyOperator(reacted, field)
camera = finalFlowOperator(camera, projected, dt)
view = rawHeroFocus + focus_offset
```

Правило для Force Follow:
- старый Force Follow считается временной/устаревшей реализацией, потому что он добавлялся до collision и ломал архитектуру;
- новый Force Follow должен быть overlay-оператором после collision/adopt;
- `react_k = 0` означает applied offset = 0;
- input/source можно рисовать только как серый диагностический вектор;
- applied/current offset рисуется цветом и только он считается воздействием на камеру;
- Force Follow не должен писать в `yaw / pitch / radius`;
- Force Follow не должен участвовать в `collision_adopt_t`;
- Self и World должны иметь явное состояние: `source`, `targetOffset`, `currentOffset`, `applied`, `clamped`;
- повторная сила не должна создавать скачок: она только меняет target/current state, который продолжает плавность с текущего места.

Правило для damping:
- общий helper живёт отдельно от камеры и должен переиспользоваться другими объектами/реакциями;
- damping хранит `current`, `velocity`, `target`, `smoothTime`, `delta`;
- damping нужен для collision response, final camera flow, будущего Force Follow, ударов, бомб, потоков и реакций пространства;
- damping не нужен для чистой геометрии, debug-отрисовки и разового расчёта safe target;
- continuous input/constraint не должен превращаться в серию новых событий после окончания таймера;
- response-state нельзя запускать от обычного отставания камеры без реальной collision, иначе удержание Ctrl/dive даёт циклический reset-рывок;
- final damping velocity нельзя обнулять только потому, что камера почти догнала target; при прыжке/падении target продолжает двигаться и такой snap даёт заикание;
- look/focus damping не участвует в базовой позиции камеры; разрешён только статический `focus_offset`, а если позже нужен Aim-слой, он должен быть отдельным и не менять orbit/collision target;
- damping-helper для камеры по умолчанию не должен делать overshoot snap к target, потому что target героя движется каждый кадр;
- `response_curve` не должна применяться к микрошагу каждого кадра, иначе ease-in кривые превращаются в залипание;
- старые `cam_curve` и `response_curve` могут оставаться в конфиге для совместимости, но не должны показываться как рабочие настройки, если runtime их не использует;
- если нужен художественный профиль реакции, он должен управлять целевым событием/амплитудой, а не ломать физику damping.

Правило для связи камеры с движением героя:
- герой уже ближе к правильной архитектуре: input -> smooth velocity -> field/contact -> debug;
- камера должна использовать не сырые догадки, а явные сигналы от героя и поля;
- текущий `world = total - self` допустим как временный fallback, но не как финальная модель world reaction;
- в будущем поле должно отдавать камере отдельный сигнал: `field.flow`, `field.gravity`, `field.boundary_response`, `collision_pressure`, `surface_push`;
- если у героя часто работает deep penetration/emergency correction, это может давать raw-рывки и для камеры; такие коррекции нужно переводить в velocity/response, а не скрытые position jumps.

Debug камеры:
- debug обязан разделять `input/source`, `target`, `applied/current`, `final`;
- diagnostics должны показывать `view_angle`, чтобы видеть реальный угловой рывок кадра без отдельного графика скачка фокуса;
- input/source рисуется серым и не означает применённую силу;
- applied/current рисуется цветом и показывает реальный вклад оператора;
- минимальный world debug: `camera0` base orbit, `camera1` collision safe target, `camera2` response/adopt target, `final` real camera, radius min/max, surface/ray contacts;
- тяжёлые diagnostics и графики должны жить в отдельном файле/модуле, чтобы не раздувать `HeroCamera.ts`;
- console-log diagnostics включать только временно и не логировать микродвижения каждый кадр.

План итеративной работы по камере:
- сначала выключить старый Force Follow из runtime и проверить камеру без него;
- довести базовую камеру: user orbit, base follow, collision, adopt, final flow;
- добиться, чтобы без Force Follow не было видимых ступенек на земле, горе, съезде, прыжке, dive и ручном повороте;
- убрать или перенести лишние debug-графики из `HeroCamera.ts`;
- вынести debug draw и diagnostics в отдельные файлы;
- после стабильной базы написать новый Force Follow как overlay operator;
- сначала добавить только Self overlay и проверить руками;
- потом добавить World overlay от явного field/space signal;
- после проверки удалить старые force-поля и старую runtime-логику.

Текущий статус:
- старый Force Follow в runtime выключен внутренним флагом, чтобы он не влиял на collision/adopt/final camera;
- GUI и конфиг Force Follow сохранены, но папка Force Follow заблокирована, чтобы настройки не выглядели рабочими;
- [x] добавлен общий `smoothDampVector3` для камеры и будущих реакций пространства;
- [x] `collision_response` переведён на damping по `collision_response_t`;
- [x] `collision_response` больше не сбрасывает velocity сразу при кратком исчезновении collision;
- [x] финальный ход камеры переведён на damping по `cam_follow_t`;
- [x] финальный damping больше не делает snap-to-target и не обнуляет velocity при движущемся target;
- [x] `focus_t` удалён из runtime базовой камеры: фокус снова всегда на `hero.pos + focus_offset`;
- [x] добавлен `focus_offset` в Follow-настройки камеры для разных моделей персонажей без возврата к сглаживанию фокуса;
- [x] добавлен `debug_orbit`: при выключенной HeroCamera debug/scene камера держит текущую дистанцию до фокуса героя;
- [x] `adopt_t` переведён на внутренний `orbit anchor`: collision/adopt больше не должен возвращать ручной поворот к старому углу под землёй;
- [x] debug-camera оставлена как независимая отрисовка/превью; она не подменяет реальную scene camera;
- [x] diagnostics оставляют `view_angle` без сглаженного focus-state и без лишнего графика скачка фокуса;
- [x] `smoothDampVector3` по умолчанию отключает overshoot snap, чтобы движущийся camera target не заикался;
- [x] старый Force Follow отключён из runtime;
- [x] старый Force Follow заблокирован в Tweakpane, но конфиги не удалены;
- [x] `cam_curve` скрыт из Tweakpane, потому что base follow больше не использует старый curve/lerp;
- [x] `response_curve` скрыт из Tweakpane, потому что collision response теперь работает через damping-state;
- [x] убрано двойное сглаживание `orbitPosPhys -> posPhys`: `orbitPosPhys` теперь anchor/safe state, а плавное движение делает финальный camera flow;
- [x] post-final clamp убран из основного кадра: safety должен считаться до final flow;
- [ ] `adopt` пока оставлен в рабочей текущей логике;
- [ ] проверить руками, что `final_clamp_jump` остаётся нулём; если появится emergency correction после final flow, нужно синхронизировать state;
- [ ] новый Force Follow нужно писать только после стабильной базовой камеры;
- следующий шаг после ручной проверки - чинить только базовую камеру/коллизию, если рывки остались уже без Force Follow.

Ориентир по качественным игровым камерам:
- как в Unity Cinemachine, damping/dead/soft-zone не должны реагировать на каждый микросдвиг как телепорт;
- как в Unreal SpringArm, collision ограничивает target, а lag/smooth возвращает камеру без ступенек;
- noise/shake/reaction должны быть отдельными overlay-слоями и не должны менять накопленное состояние follow.

Правило для физики и движения героя:
- движение героя строится через единый контур сил: `F_total -> a=F/m -> v -> p`;
- все новые воздействия (прыжок, пике, ветер, гравитационные ямы, поток среды) добавляются как вектор силы/вектор скорости среды;
- `world_mode` сохраняется как временный checkpoint:
- `WORLD_SCROLL` — двигается поверхность (базовый поток);
- `HERO_MOVE` — двигается герой;
- земля является ограничением контакта, а не режимом "магнита";
- при контакте с поверхностью считаются:
- коррекция проникновения,
- импульс удара,
- трение по касательной,
- отскок с коэффициентом `restitution`;
- отрыв со склона определяется скоростью контакта/удара, а не отдельным искусственным бустом;
- в debug используется единый масштаб `vec_scale` для всех векторов скорости и сил;
- интерфейс среды должен быть расширяемым:
- сейчас 2D поверхность (Perlin по плоскости),
- позже 3D поля (ветер/гравитация/космос) без переписывания ядра движения.
