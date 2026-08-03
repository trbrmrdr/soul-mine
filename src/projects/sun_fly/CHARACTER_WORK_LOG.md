# Sun-Fly Character Work Log

Новые записи в этом логе вести на русском языке. Старые англоязычные записи не переписывать механически: при закрытии задачи переносить итог в русские правила или профильный md.

## 2026-07-09 MorphMesh Visual Ownership Pass

Цель:
- Развести визуальный слой поверхности и будущий Space field response, чтобы MorphMesh не становился владельцем физики удержания.

Итог:
- `MorphMesh` Tweakpane разделён на `Display`, `Surface size`, `Material`, `World field motion`, `Shader detail`.
- Добавлены локальные Info-блоки в `MorphMeshGuiMeta.ts`: роль слоя, размеры mesh, материал, carrier-speed/height sampler и shader-detail.
- `diffuse` поверхности выведен как `Material / color`.
- Зафиксировано: `World field motion / speed` остаётся carrier-speed для теста движения пространства, а удержание/поток должны переехать в `Space field`.

## 2026-07-09 Space Field GUI Ownership Pass

Цель:
- Закрепить новую структуру Tweakpane перед работой над `SpaceField`: движение героя, поле среды и сигнал камеры должны быть в разных смысловых местах.

Итог:
- `Space field` вынесен в отдельную корневую Tweakpane-группу; `HeroMotion` только наполняет её текущими настройками поля.
- Внутри `Space field`: `Core field`, `Surface arcade response`, `Near response legacy`, `Body response legacy`.
- `Jump/Dive/Landing assist` собраны в `Character motion / Flight cycle`, чтобы вертикальный цикл героя читался рядом.
- Старый `motion.camera.legacy_jump_signal_enable / jump_t` редактируется из `Camera / Jump grip / Legacy signal`; storage-ключи пока не мигрировали, чтобы не ломать сохранённые пресеты.
- `MOVEMENT_RULES.md` и `PHYSICS_FIELD_TASKS.md` обновлены на новые пути ручной диагностики.

## 2026-07-09 Character Motion HUD And Info Pass

Цель:
- Сделать Character Motion понятнее в Tweakpane и вынести частые игровые переключатели из debug-панели во внешний HUD.

Итог:
- Добавлен внешний HUD: кнопка `Q / Cam pitch` внизу слева переключает `Character motion / Camera control / enable`.
- Добавлен boost-индикатор рядом с `Q`: плитка показывает `boost_ready_k`, `boost_ready`, активный boost и текущую self-speed, но не управляет физикой.
- `HeroMotion` отдаёт для HUD готовый runtime snapshot, чтобы UI не дублировал boost-логику.
- Уточнение: HUD показывает визуальную готовность boost от `boost_ready_k`, а не `require_ready=false`; boost-плитка остаётся на экране, но становится почти прозрачной при низкой готовности.
- Уточнение: boost-импульс не должен сам заполнять `cruise_k`; после импульса скорость возвращается к обычному cruise target через `dec_time`.
- `Character motion` Info описывает не только диапазоны, но и зачем нужна настройка: Camera control, Start/Takeoff, Air support, Boost и Procedural pose.
- Reverse Brake не удалён: после отказа от полёта назад он остаётся визуальной защитой от разворота Bird на 180 градусов при `Shift+назад`.
- Camera control упрощён: pitch камеры в воздухе ведёт target vertical speed, но не запускает Start/Takeoff с земли и не заменяет Space/Ctrl.
- Forward-autotakeoff оставлен для settled near-ground состояния, но не ретриггерится во время landing/anti-bounce; Air Support при повторном разгоне начинает hold от текущей высоты, а не подтягивает птицу к старому уровню.
- В правила добавлен контракт внешних HUD-переключателей и требование писать в `Info`, какой игровой симптом лечит настройка.

## 2026-07-09 Bird Ctrl Descent Contract

Цель:
- Развести `Ctrl/down`, Landing Assist и остановку Bird: `Ctrl/down` должен снижать птицу, а не гасить горизонтальную скорость.

Итог:
- `HeroMotion`: `Ctrl/down` больше не сбрасывает `_takeoffCruiseActive` и не переводит boost в release. Boost мягко отпускается только от явной остановки `Shift+назад`.
- `Landing Assist` больше не применяет horizontal brake к `_moveVelocity/_inertiaVelocity`; near-ground `down_acc` остался вертикальным ассистом снижения.
- Горизонтальная остановка Bird остаётся в reverse brake (`Shift+назад`) и не создаёт полёт назад.
- `HeroMotionGui`: из `Landing assist` убраны ручки горизонтального brake (`decel_t`, `drag_k`, `cancel_speed`) и обновлены описания.
- `MOVEMENT_RULES.md`: добавлен инвариант `Bird / can_fly: вертикальные команды и остановка`.

## 2026-07-06 Bird Casual Pass: YZ Damping, Ground Jump, Landing Assist, Boost

Задача:
- Сделать Bird более казуальной и тестируемой: явная плавная посадка с мгновенной отменой, отсутствие резких Y/Z разворотов у земли, понятный jump по Space без Shift, стык-в-стык timing takeoff/land, boost по двойному forward.

Правки:
- `HeroProceduralPose`: добавлена тестируемая функция `yz_motion_k = speed_k * height_k * takeoff_k` (конфиг `animation.yz_pose`: `min/full_speed`, `min/full_height`, `takeoff_delay`, `in_t/out_t`, `curve`). Гасится только Y-разворот и Z-крен; X-pitch не гасится, он отвечает за вверх/вниз, прыжок и пике. Debug: `yz_speed_k`, `yz_height_k`, `yz_takeoff_k`, `yz_motion_k`, `y_angle_raw/final`, `z_roll_raw/final` в `Procedural pose / YZ damping`.
- `BaseHero`: forward press pulse (`forwardPressId/Time`) для KeyW/ArrowUp.
- `HeroMotion`: Space работает без Shift (`jump.requires_shift`, default false); `jump.ground_jump_visual_t` держит takeoff-сигнал, чтобы jump/takeoff клип был виден от поверхности; debug `jump_requested/ground_jump/air_jump/jump_visual_t/takeoff_anim_t`.
- `HeroMotion`: историческая версия 2026-07-06: Ctrl/down работает без Shift и стал `landingCommand`, ниже `landing.assist_h` включал brakeToLand. Устарело после 2026-07-09: актуально `Ctrl/down = descent`, Landing Assist не гасит горизонтальную скорость.
- `HeroMotion`: boost по двойному forward: `boost.double_tap_t`, `boost.active_t`, `boost.speed_mul`; `boosting/fastIntent` в `HeroMotionAnimationState`. Устарело после 2026-07-09: `Ctrl/down` больше не снимает boost, release идёт от явной остановки `Shift+назад`.
- `HeroAutoMotion`: ручной Ctrl/down ослабляет auto-forward (`manual_down_k` в runtime), чтобы автополёт не боролся с посадкой.
- `CharacterAnimationController`: `fastIntent` включает `fly_forward_fast` до достижения `fastSpeed01`; явная команда (Space/air impulse/boost/forward+moving) отменяет активный land сразу, без ожидания контактной точки и конца клипа; в runtime добавлен `sync_time_to_motion`, в Bird GUI — мониторы `time_scale` и `time_to_motion_start`.
- `HeroMotionGui`: новые группы `Boost`, `Landing assist`, `Procedural pose / YZ damping`; в `Jump` добавлены `requires_shift`, `jump_visual_t` и debug-мониторы.

Проверка:
- `npm run build`: см. итог задачи.
- Ручные сценарии на 2026-07-06: Space у земли без Shift даёт takeoff-клип; у земли на малой скорости Y/Z не крутят птицу, в полёте работают; Ctrl у земли тормозит и сажает; Shift+Ctrl+Left продолжает посадку; Space/forward во время landing сразу отменяет и стартует; двойной W включает boost и `fly_forward_fast`; при Auto Motion ручной Ctrl ослабляет auto forward. Сценарий `Ctrl у земли тормозит` устарел после 2026-07-09.

## 2026-07-06 Bird Yaw Latch And Motion Sync Takeoff/Land

Проблема:
- При повороте камерой со сменой направления остаток yaw-угла около 180° менял знак каждый кадр из-за wrap-нормализации: yaw застревал, а Z-крен щёлкал влево/вправо.
- В roll-hold при смене стороны live-крена (камерой, при удержанном A/D) старый `_rollHoldPeak` прежней стороны оставался и «через ноль» возвращал модель в старый правый/левый угол.
- `motionSync.takeoffRole/startMotionAt` читались в опции контроллера, но нигде не применялись; sync без pending был невозможен, потому что `update()` сбрасывал timeScale в 1 при пустом pending.
- Активный land-клип после активации играл со scale=1, поэтому его точка контакта (`land_at`) не совпадала с реальным касанием.
- Ранний предсказанный land мог доиграться до касания, вернуться в fly и на физическом `landed` проиграться второй раз.

Правка:
- `HeroProceduralPose`: латч направления разворота внутри reverse-band (остаток ≥ PI-0.35) — сторона выбирается один раз и держится до выхода из band; гистерезис порога yaw-источника (вход `idle_speed*0.25`, выход 60% от входа); при смене знака live bank target peak roll-hold прежней стороны сбрасывается.
- `HeroMotionAnimationState` получил `timeToMotionStart` — остаток физической стадии `Character motion / Start`.
- `CharacterAnimationController`: роль взлёта берётся из `motionSync.takeoffRole`; добавлен `_applyTakeoffSyncTimeScale` — активный takeoff масштабируется так, чтобы точка `start_at` совпала с концом стадии Start; добавлен `_applyLandContactTimeScale` — активный land масштабируется так, чтобы точка `land_at` совпала с `time_to_land`; scale ограничен `[1/max_scale, max_scale]`; timeScale сбрасывается в 1 только когда sync в кадре не активен.
- В Bird-профиле `land` получил `retriggerCooldown: 0.9`, чтобы после раннего предсказанного land физический `landed` не запускал второй land подряд.

Проверка:
- `npm run build`: см. итог задачи.
- Ручная проверка: разворот камерой на 180° при полёте вперёд (yaw не должен застревать, крен не должен щёлкать), удержание A/D с поворотом камеры (roll-hold не возвращает старую сторону), Auto Motion takeoff (takeoff-клип попадает в стартовую стадию), снижение до `land_h` (контакт land-клипа совпадает с касанием), повторный взлёт при pending land (land отменяется без двойного перехода).

## 2026-07-03 Character Motion Start/Cruise/Air Support Pass

Задача:
- Начать перенос движения героя в отдельную аркадную модель, чтобы удержание высоты героя, старт, накопление скорости и реакция поля не смешивались в одной группе параметров.

Изменения:
- Добавлен `confHero.motion` с группами `start`, `cruise`, `air_support`, `camera`.
- `Character motion / Start` управляет нулевой стадией: `duration`, `speed_curve`, `lift_curve`; скорость и высота берутся из общих `Animation / idle_speed` и `Animation / land_h`.
- `Character motion / Cruise` управляет собственной скоростью героя: `base_speed`, `max_speed`, `acc_time`, `dec_time`, `acc_curve`, `dec_curve`, `inertia_t`.
- `Character motion / Air support` заменяет ручной `fall.hover_k`: герой удерживает набранную высоту по скорости и grace/decay таймерам, а Space Field остаётся отдельной реакцией поверхности.
- `Jump` получил отдельные `jump_window` для double jump у нелетающих персонажей и `air_repeat` для повторного подлёта у летающих.
- Стартовый подъём теперь может идти по отдельной `Start / lift_curve`, а не по общей `Jump / jump_curve`.
- Камера получает сглаженный jump-сигнал через `camera_jump_t`, чтобы повторный подлёт меньше дёргал follow.
- Debug-векторы расширены: `start`, `jump`, `jump_camera`, `air_support`; в Info-модулях добавлены runtime-мониторы `state`, `start_k`, `cruise_k`, `support_w`, `jump_window`, `jump_v`, `cam_jump_v`.
- Default `field.controller` для чистого конфига теперь `ARCADE_FLOW`; сохранённый пользовательский выбор не перезаписывается.

Проверка:
- `npm run build`: прошёл.
- Ручная проверка: включить `Hero / Character motion / D`, смотреть векторы `start`, `air_support`, `jump_camera`; в `Start/Cruise/Air support` смотреть графики и runtime-мониторы во время старта, набора скорости, повторного подлёта и отпускания управления.

Дополнение по стабилизации:
- `Air support` больше не включается от одного `field_w`, чтобы птица не подпрыгивала у земли как мяч без скорости/потока.
- При спокойном контакте с поверхностью `ARCADE_FLOW capture_w` сбрасывается сразу, чтобы старый runtime-слой не подбрасывал героя после посадки.
- Первый forward-input на земле у летающего героя запускает ту же `Start`-стадию, что и Space/takeoff.
- Procedural pose теперь разделён: `yaw_k` включает Y-разворот у `land_h`, а `pose_k` плавно включает Z/X позу до `align_h`.
- `Character motion / D` отделён от field-векторов: character debug показывает input/start/jump/air-support, а field-векторы остаются в `Field debug / hero_vecs`.
- Во время dive текущая высота становится новой `Air support` hold-height, чтобы после отпускания пике не было резкого возврата наверх.

## 2026-07-02 Motion GUI Ownership Pass

Задача:
- Развести настройки героя, движения, режима мира и legacy-физики, чтобы ARCADE_FLOW не смешивался с NEAR_FIELD и старым Body.

Изменения:
- `Hero / World Mode` стал отдельной группой для `WORLD_SCROLL / HERO_MOVE` и кнопок синхронизации камеры/героя.
- `Hero / Character motion / Speed` стал единым местом для текущих arcade-скоростей `cruise_speed`, `acc_time`, `dec_time`, `inertia_t`.
- В `Speed` добавлены runtime-мониторы `target`, `input`, `inertia`, `self`, `carrier`, `effective`, `speed01`, чтобы видеть вклад input и MorphMesh/WorldField speed.
- `Speed` виден только в `ARCADE_FLOW`; `Body` переименован в `Body legacy` и виден только для `NEAR_FIELD`.
- `Hero / Space field` стал отдельной группой для реакции героя на поле поверхности: `Field`, `Arcade flow`, `Near field legacy`, `Body legacy`.
- `Arcade flow` больше не содержит дублирующую группу `Arcade move`; внутри остались capture/layer/surface.
- `Model / Mount` заменён на `Character / Model mount`, потому что scale/position модели относятся к выбранному персонажу и не требуют вложенной группы.
- `Bird Settings` переименован в нейтральный `Hero settings`.
- Локальный свет героя переименован в `Local light legacy` и выключен по умолчанию; основной свет должен жить в сцене/мире.

Проверка:
- Нужно проверить в UI: раскрыть `Hero`, убедиться, что `Character / Model mount`, `World Mode`, `Character motion / Speed`, `Space field / Field`, `Space field / Arcade flow` читаются без дублей.
- В ARCADE_FLOW `Body legacy`, `Near field legacy`, `Move legacy` должны не мешать активной настройке.

## 2026-07-02 HeroMotion File Split Pass

Задача:
- Уменьшить `HeroMotion.ts`, не меняя поведение движения, поля и анимационных сигналов.

Изменения:
- `HeroMotionConfig.ts`: вынесены defaults, legacy migration, normalize и общие helper-ы диапазонов/чисел.
- `HeroMotionGui.ts`: вынесена вся Tweakpane-структура `Character motion`, `Space field`, `World Mode`, curve controls и visibility handles.
- `HeroLandingPredictor.ts`: вынесен прогноз `time_to_land`, `time_to_idle` и ArcadeFlow landing simulation для `Auto Landing`.
- `HeroMotionDebug.ts`: вынесено создание debug-векторов и списка отображения.
- `HeroMotion.ts` стал фасадом runtime-кадра и сократился примерно с 2922 до 1460 строк.

Проверка:
- `npm run build`: прошёл.
- `git diff --check`: прошёл.
- Поведение должно остаться прежним; визуально проверить нужно только, что GUI-группы и debug-векторы не пропали.

## 2026-06-26 Bird Animation Transition Pass

Задача:
- Сделать Bird более игровым: старт движения должен включать стартовый клип, loop-переходы не должны ломаться, а поворот модели должен сохранять последний угол при отсутствии горизонтального вектора.

Изменения:
- `HeroMotionAnimationState` получил edge-сигналы `startedMoving`, `stoppedMoving`, `releasedMove`.
- `HeroMotion._updateModelYaw` теперь читает единый effective-вектор движения; если горизонтального вектора нет, yaw не обновляется и остаётся последний игровой угол.
- `CharacterAnimationController` получил явное `interrupt`-правило для ролей, которым разрешён немедленный вход.
- В controller добавлен authoring-режим fast finish: при включённой настройке pending-переход не режет loop, а ускоряет доигрывание текущего цикла.
- В Bird-профиле immediate-вход включён для `takeoff`, `fly_impulse`, `dive`, `turn_left`, `turn_right`.
- В настройках `Hero / Character / Animation` добавлены сохраняемые параметры `fast_finish`, `finish_speed`, `min_remain`.

Проверка:
- Требуется runtime-проверка Bird в сцене: старт с idle, переход в loop, dive/turn, включение/выключение `fast_finish`.

Date: 2026-04-29

## 2026-04-30 UV2 / Fur Coordinate Boundary

Decision:
- Do not extract UV coordinates from Sketchfab/browser memory for a model that is visible online but not available to us as an authorized source package.
- Local assets remain the source of truth until the original purchased/downloaded package is provided.

Tooling:
- Added `scripts/sun_fly/inspect_character_uvs.js`.
- It reads local GLTF/GLB files and reports which mesh primitives have `TEXCOORD_0`, `TEXCOORD_1`, plus UV ranges and UV2/detail-looking image names.

Current finding:
- The Cheetah runtime file has the UV2-named texture image, but the mesh primitives do not carry `TEXCOORD_1`.
- Synthetic UV2 guessing was removed because it produced wrong coordinates.
- The next valid path for correct Cheetah fur is to obtain the original source package/export that contains the real secondary UV set, then re-export the runtime model from that source.

## 2026-04-30 Cheetah Procedural Fur Prototype

Reference:
- User provided a visual target showing the intended big-cat fur: translucent fur cards with thin strand cutouts over the spotted body texture.

Implementation:
- Kept `cheetah_runtime.gltf`; no generated UV2 assets were restored.
- Added a Cheetah-only procedural fur shader patch on `runtime_cheetah_fur`.
- The fur layer still uses UV0 for body color, but alpha is now generated procedurally into thin broken hair lines instead of treating each fur card as an opaque square.
- Cheetah fur material is now transparent with low alpha cutout and disabled depth write to behave more like layered fur cards.

Limitation:
- This is an approximation for the current incomplete local asset. It should visually read closer to fur, but the author-correct result still requires the original model package with real secondary fur UVs.

## 2026-04-30 Cheetah Ground Locomotion Animation Fix

Issue:
- The animation controller treated every grounded character as `idle`.
- That was acceptable for the flying bird prototype, but wrong for Cheetah: while grounded and moving, the controller kept resolving back to idle/start/stop style clips.
- Cheetah turn roles also included `_run_turnL_start_cheetah` and `_run_turnR_start_cheetah` first, so held turns could look like one-shot starts instead of continuous turns.

Fix:
- Removed the separate `locomotionMode` profile flag.
- Animation now reads the existing motion config through `HeroMotionAnimationState.canFly`.
- When `can_fly=false`:
  - grounded + no movement = `idle`;
  - grounded + movement = `fly_forward` / `fly_forward_fast` as semantic walk/run roles;
  - grounded + side input = continuous turn loop;
  - airborne jump/fall keeps a temporary action, then returns to walk/run if horizontal movement continues.
- Cheetah profile now uses:
  - walk loop: `_walk_cheetah`;
  - run loops: `_run1_cheetah`, `_run2_cheetah`;
  - turn loops: `_run_turnL_cheetah`, `_run_turnR_cheetah`;
  - start/end clips only for short one-shot transition candidates.
- Cheetah config seed now sets `confHero.can_fly = false` and uses grounded movement/jump defaults instead of the inherited flying bird motion.

Follow-up:
- Removed the temporary `Hero.setCharacterProfile()` override that forced `can_fly=false` for every ground-locomotion profile.
- The issue was in `BaseOptions.seedCharacterConfig()`: first-time character config creation copied active/base scoped config before applying profile seed, so explicit profile fields like Cheetah `confHero.can_fly=false` could be ignored.
- New first-time character configs now inherit active/base settings and then deep-merge the profile seed over them.
- Existing saved character configs are not overwritten, so `can_fly` remains user-editable per character in the Motion controls.

## 2026-04-30 Loop Animation Reset Fix

Issue:
- Whale `fly_forward` has multiple loop clips (`swim1`, `swim2`) and `roleVariantEvery: 12`.
- The animation controller rotated the loop variant after the timer and passed `reset=true`.
- That made the next loop start from frame 0, so the whale visibly looked like the animation restarted.
- A temporary phase-sync attempt (`40% -> 40%`) was rejected because it is only valid for technically identical cycles, not different authored clips.

Fix:
- Character animation switching now uses a pending transition queue.
- When the controller wants a different clip, it stores that clip as pending and lets the current clip finish first.
- Loop clips finish the current loop cycle before switching.
- Non-loop clips finish the full clip before switching.
- The next clip starts from frame 0 only after the previous clip has finished its allowed playback segment.
- `hold`/`minDuration` no longer drives automatic switching; the real `AnimationClip` duration does.
- The character settings UI no longer exposes `hold`.

Expected result:
- Whale `swim1` plays from 0% to 100%, then `swim2` starts from 0%.
- The same rule applies to all characters.
- Future forced interrupts should be added as explicit per-character/per-role rules, not as the default behavior.

## Goal

Build a character layer over the existing hero system so the current bird can have its own animation map, model setup, and movement tuning without hard-coding bird-specific behavior into the base `Hero`.

## Current State

- Base movement, camera, field contact, grass interaction, and debug helpers remain in `Components/Hero`.
- Bird asset source is backed up at `public/assets/sun_fly/_backups/glb_common_kingfisher_original`.
- Backup folder is ignored by Git via `.gitignore`.

## Decisions

- `Hero` stays the shared body/controller.
- Character-specific animation names live in character profiles.
- `BirdHero` is the first concrete character class.
- Animation logic uses semantic roles like `fly_forward`, `takeoff`, `turn_left`, not raw GLTF clip names.
- The bird runtime asset should remove visible fish/cylinder props and food clips while preserving the original backup.

## Work Queue

1. Done: add generic character profile and animation controller.
2. Done: expose a compact motion animation state from `HeroMotion`.
3. Done: move bird-specific animation choices out of base `Hero`.
4. Done: add `BirdProfile` and `BirdHero`.
5. Done: point `Sun-FlayApp` at the bird character through `createHeroByCharacter("bird")`.
6. Done: generate cleaned bird runtime asset and load it instead of the raw Sketchfab export.
7. Done: run TypeScript/webpack checks and list visual checks still needed.

## Runtime Bird Asset

Path: `public/assets/sun_fly/bird/glb_common_kingfisher_runtime/scene.gltf`

Changes:
- Removed food clips: `Bird|fishing_A`, `Bird|devour_A`.
- Removed visible fish and cylinder meshes from runtime nodes.
- Removed Guppy and Cylinder materials/images from the runtime GLTF.
- Copied only Kingfisher textures into the runtime folder.
- Kept source backup at `public/assets/sun_fly/_backups/glb_common_kingfisher_original`.

Known limitation:
- `scene.bin` is still the original binary buffer, so unused binary ranges remain. This is safe for runtime, but a later Blender/gltf-transform pass can compact the binary further.

## Verification

- `npm run build`: passed.
- `./node_modules/.bin/tsc --noEmit`: blocked by existing repo-wide declaration issues in `global.d.ts`, `Resources/ExamplePencilLines`, `libs-extend/@esotericsoftware/*`, `@types/three`, and related packages.

## Needs Visual Check

- Pick the best ground idle from `idle_A1`, `idle_A2`, `idle_C1`, `idle_C2`, `idle_B1`, `idle_B2`.
- Check whether `fly_start_B` or `fly_start_C` works better as the first takeoff.
- Check if `rise` and `dive` need custom clips later; they currently reuse existing flight/takeoff variants.
- Confirm the removed cylinder/guppy props do not leave unexpected leg or beak poses.

## Animation Smoothing Fix

Issue found after first runtime check:
- Animation roles were too reactive and could switch every frame.
- Turn/takeoff/dive were treated like continuous states, so quick input could restart or interrupt clips.
- `HeroModel.setAction()` always reset the new action, which is wrong for loop states that should continue smoothly.

Fix:
- Added animation rules per role: `loop`, `oneShot`, `minDuration`, `fade`, `retriggerCooldown`.
- `takeoff`, `rise`, `dive`, `turn_left`, and `turn_right` are now one-shot style clips with short locks.
- `idle`, `fly_forward`, `fly_forward_fast`, `fly_glide`, and `fly_long` remain looping state clips.
- `HeroModel.setAction()` now supports fade duration, optional reset, and loop mode.

## Character Animation Preview

Added first-pass bird animation preview controls under `Hero / Character / Animation preview`.

Controls:
- `preview`: pauses automatic animation state switching.
- `clip`: selects any clip referenced by `BirdProfile.animations.roleMap`.
- `fade`, `loop`, `reset`: playback parameters for checking transitions.
- `play clip`: restarts/plays the selected clip.
- `resume auto`: returns to movement-driven animation selection.

Ground rule:
- Bird turn clips are now ignored while the bird is grounded. They only fire when the last known animation state is airborne.

## Bird Animation Map Update

Decision update from runtime review:
- `Bird|idle_C1` and `Bird|idle_C2` are the only primary grounded idle clips.
- `Bird|fly_start_B` and `Bird|fly_start_C` are only for first takeoff from the ground.
- Air jumps/impulses no longer use start clips.
- `Bird|fly_B1` and `Bird|fly_B2` are stable flight variants, switched by controlled timing rather than randomness.
- `Bird|fly_B3` and `Bird|fly_B4` are used for air impulse/rise variants.
- `Bird|fly_B3` is the current dive/down fallback.
- `Bird|fly_end_A` and `Bird|fly_end_B` are kept in the profile as landing candidates, but still need visual approval before runtime use.

Implementation note:
- `HeroMotionAnimationState` now distinguishes `takingOff` from `airImpulse`.

## Airborne Animation Continuity Fix

Issue:
- When the bird was airborne with little/no movement input, animation could appear to stop.

Fix:
- Airborne fallback is always stable flight (`Bird|fly_B1` / `Bird|fly_B2`).
- Removed no-input `fly_glide` selection from the automatic airborne path.
- Airborne action clips (`takeoff`, `rise`, `fly_impulse`, `dive`, `turn_left`, `turn_right`) are loop-safe while held by the controller, so they cannot freeze on the final frame before returning to stable flight.
- Grounded state still resolves to `Bird|idle_C1` / `Bird|idle_C2`.

## Whale Character Prototype

Added `Humpback Whale` as the second selectable character.

Asset:
- `public/assets/sun_fly/04- Humpback.Whale/model.gltf`

Discovered animations:
- idle: `idle1`
- swim: `swim1`, `swim2`, `swim3`
- swim transitions: `swim_start`, `swim_end`
- turns: `turn_L_start`, `turn_L_swim1`, `turn_L_swim2`, `turn_L_end`, `turn_R_start`, `turn_R_swim1`, `turn_R_swim2`, `turn_R_end`
- leaps/impulses: `leap1`, `leap2`, `leap3`
- extra mouth/feeding candidates: `swallow1`, `swallow2`

Integration:
- Added `WhaleProfile`.
- Added shared `CharacterProfiles`.
- Character dropdown is available under `Hero / Character`.
- Switching character applies the selected profile, reloads the model from `AssetLoader_sf.assets`, and updates the animation controller profile.
- Animation preview dropdown now includes clips from all registered profiles.

Known limitation:
- The whale profile is a first-pass mapping. Scale/rotation/motion/camera need visual tuning in the scene.

## Character Dropdown + Extra Animal Prototypes

Added first-pass selectable profiles:
- `Eurasian Tree Sparrow`
- `Platypus`
- `Cheetah`

Assets:
- `public/assets/sun_fly/05- Eurasian.Tree.Sparrow/aacd534ec7b648e0a1fd264f2c50e3a1_Textured.gltf`
- `public/assets/sun_fly/05- Platypus/ae648e2107d94387b316943e15f714fc_Textured.gltf`
- `public/assets/sun_fly/08- Cheetah/7ab852bab0cd48c28c2cb5b4a8090ac8_Textured.gltf`

UI changes:
- `Hero / Character` is now created at the top of the Hero debug group.
- Character-specific settings are rebuilt when the selected character changes.
- `Animation preview` now lists only clips from the active character profile.
- Added character-level `fade` control. It overrides per-role fade while the character is active.
- Added character-level `hold` control for default minimum role duration.
- Added character-level `speed` control when the active character has a move profile.

Current animation mapping:
- Sparrow uses its flight/start/end/idle/jump clips as the closest match to the existing bird-flight roles.
- Platypus maps float/swim/dive clips onto the current movement roles as a prototype.
- Cheetah maps idle/walk/run/turn/sit clips onto the current roles for preview and early testing.

Known limitations:
- Sparrow still includes prop meshes (`Cylinder`, `Plane`) in the raw textured asset and should get a cleaned runtime copy later.
- Platypus should eventually get a water/swim-specific movement controller.
- Cheetah should eventually get a ground-specific movement controller instead of reusing the flight-oriented role names.

## Character Profile Scope Fix

Issue:
- The selectable character profile only exposed animation-focused controls.
- Camera settings still behaved like global Hero camera settings instead of active-character settings.
- New characters did not explicitly carry the full current movement/camera baseline.

Fix:
- Added `camera` to `CharacterProfile`.
- Added `CharacterDefaults` with the current saved bird-like motion and camera baseline from `saves/v01.json`.
- Bird, Whale, Sparrow, Platypus, and Cheetah profiles now all carry model, motion, camera, and animation data.
- `Hero.applyCharacterProfile()` now applies model mount, motion config, and camera config.
- `HeroCamera` now has public `applyConfig()`.
- `Hero / Character / <Character> Settings` now rebuilds per selected character and includes:
  - `Animation`: fade and hold.
  - `Model`: position, rotation, scale.
  - `Motion`: can_fly, move speed/accel/decel, jump, fall.
  - `Camera`: enable, radius, follow, orbit, collision.

Remaining:
- Per-character settings are editable in the runtime profile object, but a dedicated persistent save/load layer for `character_profile_<id>` is still the next step if each character must remember independent tuning across reloads.

## Character Material Pass

Issue:
- `Eurasian Tree Sparrow` and `Cheetah` GLTF files contain material/texture definitions, but their mesh primitives do not reference material indices.
- Without a runtime fix these meshes can render with default/white materials instead of feathers/fur.
- `Platypus` has assigned materials, but the separate sheen texture for fur was not used by the default loader path.

Fix:
- Added animal material profiles to `apply_KHR_Material_GLTF`.
- `BaseAssetLoader` now detects `sparrow`, `platypus`, and `cheetah` source paths and applies the matching material profile.
- Sparrow:
  - assigns runtime body/eye/lens/feather materials by mesh name;
  - uses TreeSparrow diffuse, bump, feather normal, subsurface/alpha, and spec textures;
  - hides the raw `Cylinder` and `Plane` support props at runtime.
- Platypus:
  - assigns body/eye/fur runtime materials;
  - uses diffuse, bump, spec, fur bump, and sheen textures;
  - fur now uses MeshPhysical sheen settings.
- Cheetah:
  - assigns runtime body/fur/eye/lens materials by mesh name;
  - uses diffuse, body bump, fur bump, and spec textures;
  - fur now uses MeshPhysical sheen settings.

Verification:
- `npm run build` passes after the material pass.

Remaining:
- This is a runtime rendering fix. A later asset-cleanup pass can bake material indices into cleaned runtime GLTF files for Sparrow and Cheetah, similar to the cleaned Kingfisher asset.

## Sparrow/Cheetah Runtime GLTF Material Indices

Follow-up:
- Created runtime GLTF copies for models whose primitives had no material indices.

Runtime assets:
- `public/assets/sun_fly/05- Eurasian.Tree.Sparrow/runtime/sparrow_runtime.gltf`
- `public/assets/sun_fly/08- Cheetah/runtime/cheetah_runtime.gltf`

Changes:
- Sparrow runtime GLTF now has material indices for all 10 mesh primitives.
- Cheetah runtime GLTF now has material indices for all 11 mesh primitives.
- `SparrowProfile.assetSrc` now points to the Sparrow runtime GLTF.
- `CheetahProfile.assetSrc` now points to the Cheetah runtime GLTF.

Verification:
- Static check reports `missingMaterial=0` for Sparrow runtime and Cheetah runtime.
- `npm run build` passes after switching the profiles to runtime GLTF files.

## Sparrow/Platypus Texture Correction

Issue:
- Sparrow could show pink texture regions when runtime code replaced too many GLTF materials with one broad custom material.
- Platypus fur did not read as fur because `A_Uv2_Platypus_bump` is visually a black/white hair mask, not a normal/bump texture.

Fix:
- Sparrow now keeps the runtime GLTF material assignments and only tunes existing materials:
  - hides `Cylinder` and `Plane` support meshes;
  - makes `eyelens` transparent/glossy;
  - applies the TreeSparrow UV2 alpha/subsurface texture only as a feather cutout mask;
  - keeps the diffuse atlas on the original material, avoiding broad remapping that can expose pink atlas areas.
- Platypus fur now uses:
  - diffuse color atlas as `map`;
  - UV1 bump as `normalMap`;
  - UV2 hair texture as `alphaMap`;
  - sheen/spec textures for soft fur response;
  - alpha cutout with depth write enabled so hair/fur remains stable in the scene.

Verification:
- `npm run build` was started for this pass but webpack did not finish in the sandbox after several minutes.
- The previous build passed before this correction; the latest change still needs a local/server visual check for Sparrow pink regions and Platypus fur.

## Animal Fur/Feather Detail Shader Pass

Issue:
- Pink Sparrow texture regions were fixed, but the secondary feather/fur detail still was not visible enough.
- Platypus and Cheetah fur textures were present on disk and assigned in code, but fur did not read visually in the scene.

Finding:
- Current Sparrow, Platypus, and Cheetah GLTF meshes expose only `TEXCOORD_0`; they do not expose a runtime `TEXCOORD_1`/`uv2` attribute.
- The asset filenames contain `UV2`/`Uv2`, but the GLTF geometry currently cannot sample them through a real second UV channel.
- Because of that, simply assigning these textures to `alphaMap`, `normalMap`, `roughnessMap`, or `sheenColorMap` is too weak or maps through the wrong available UV set.

Fix:
- Added `applyAnimalDetailOverlay()` in `ThreeHelper`.
- The overlay injects a small material shader patch and samples the fur/feather detail texture through the active map UV.
- It mixes the detail texture into surface color and, where needed, alpha, so the second-layer fur/feather texture is visually present even before a proper UV2 asset cleanup pass.
- Sparrow feather meshes now also use the UV2 normal/subsurface textures as a visible detail layer.
- Platypus fur uses its UV2 bump/hair texture as both alpha/detail overlay.
- Cheetah fur uses its UV2 bump texture as a visible fur detail overlay.

Verification:
- `npm run build`: passed after this shader detail pass.

Remaining:
- Proper long-term fix is to rebuild/clean the GLTF assets so fur/feather meshes include a real `TEXCOORD_1` attribute. Then these UV2 textures can be sampled as true second-UV maps rather than runtime overlay fallback.

## Cheetah Fur Texture Investigation

Finding:
- Cheetah has four texture files:
  - `RGB_uv1_Cheetah_diff` 2048x2048 body atlas;
  - `R_uv1_Cheetah_bump` 2048x2048 body bump/roughness atlas;
  - `RGB_uv1_Cheetah_spec` 2048x2048 spec atlas;
  - `R_uv2_Cheetah_bump` 512x512 fur strand pattern.
- The 512x512 fur texture is not a body atlas. It is a tile/pattern: white background with dark vertical hair strands.
- The current Cheetah GLTF exposes only `TEXCOORD_0`, so there is no real runtime UV2 channel to sample this as authored.

Fix:
- Updated the Cheetah detail shader path to treat `R_uv2_Cheetah_bump` as a synthetic tiled fur layer.
- The shader now repeats the fur texture across the existing map UV and uses the dark strands as the visible hair mask instead of sampling the white background as detail.
- Cheetah fur overlay currently repeats at `7 x 13` over UV1 and darkens surface lines to make hair visible.

Verification:
- `npm run build`: passed after the Cheetah fur tiling change.

Remaining:
- Visual tuning may need different repeat/strength values after checking the running scene.
- True authored fur still requires a GLTF cleanup/export with real `TEXCOORD_1`.

## Cheetah Fur Alpha Synthesis

User feedback:
- Cheetah body/fur texture assignment improved the general look, but the visible fur cards still looked bad because the fur mesh was not cut out by alpha.
- The model visibly contains many square fur polygons, so the right first target is the existing fur mesh, not a body-wide painted overlay.

Finding:
- `cheetah_skin_fur_fur_0` is a separate large fur mesh with 48,969 vertices.
- Its existing `TEXCOORD_0` is not random; it stays roughly in the 0..1 range and is suitable for the fur strand texture.
- Therefore the first synthesis pass does not need to rebuild the whole model. It can derive a proper alpha mask from the existing fur strand texture and apply it to the existing fur mesh UVs.

Fix:
- Generated `public/assets/sun_fly/08- Cheetah/runtime/cheetah_fur_alpha_from_uv2.png` from `R_uv2_Cheetah_bump`.
- The generated texture inverts the source: pale background becomes transparent/black mask, dark hair strands become opaque/white mask.
- Cheetah fur material now uses this generated texture as `alphaMap` with `alphaTest=0.18`.
- The shader detail overlay also supports cutout/discard and is enabled on Cheetah fur as a second safety layer.

Verification:
- `npm run build`: passed after the alpha synthesis pass.

Next tuning:
- If the fur becomes too sparse, lower `alphaTest` or `cutoutThreshold`.
- If square card backgrounds are still visible, raise `alphaTest` or make the generated mask more aggressive.
- If the card UV direction is wrong, the next step is a runtime GLTF script that writes a synthetic `TEXCOORD_1` accessor for `cheetah_skin_fur_fur_0`.

## Animal Detail Shader Conflict Fix

Issue:
- Sparrow `feather` material is shared by multiple meshes.
- `applyAnimalDetailOverlay()` could patch the same material more than once.
- That produced duplicate `animalDetail*` uniform and local variable declarations in the generated fragment shader.

Fix:
- `applyAnimalDetailOverlay()` is now idempotent per material.
- It stores the applied overlay key in `material.userData` and skips repeated patching of the same material.

Verification:
- `npm run build`: passed after the shared-material shader fix.

## Cheetah Fur Alpha Correction

Issue:
- First generated Cheetah fur alpha mask put the useful mask mainly into PNG alpha while RGB stayed white.
- Three.js `alphaMap` samples texture intensity, so white RGB made the fur cards remain mostly opaque.
- The extra shader discard then cut the wrong values and produced large broken square/triangle artifacts.

Fix:
- Regenerated `cheetah_fur_alpha_from_uv2.png` from the source texture alpha channel.
- The generated mask now stores the same cutout value in RGB and alpha, so `alphaMap` can sample it correctly.
- Disabled the extra Cheetah shader cutout and left alpha cutting to `alphaMap + alphaTest`.

Verification:
- `npm run build`: passed after the corrected Cheetah alpha mask.

## Cheetah Synthetic UV2 Runtime Asset

Goal:
- Create the first real generated UV2 pass for Cheetah instead of relying only on body UV/shader overlay.

Finding:
- `cheetah_skin_fur_fur_0` is a separate fur-card mesh.
- It has 48,969 vertices and its triangle strip indices follow a repeated 6-vertex card pattern.
- That makes it possible to synthesize card-local UVs automatically.

Implementation:
- Added `scripts/sun_fly/generate_cheetah_fur_uv2.js`.
- The script reads `cheetah_runtime.gltf`, generates a new `TEXCOORD_1` accessor for `cheetah_skin_fur_fur_0`, and writes:
  - `public/assets/sun_fly/08- Cheetah/runtime/cheetah_runtime_uv2.gltf`
- Each 6-vertex fur card receives local UVs:
  - left/right across U;
  - three rows down the hair strand across V.
- `CheetahProfile.assetSrc` now points to `cheetah_runtime_uv2.gltf`.
- Cheetah fur detail/alpha textures now sample `channel=1`, so they use generated UV2 while the base diffuse atlas keeps UV0.

Verification:
- Static check confirms `cheetah_skin_fur_fur_0` now has `TEXCOORD_1`.
- `npm run build`: passed after switching Cheetah to the generated UV2 asset.

Next tuning:
- If hair direction is flipped, swap V from `0..1` to `1..0` in the generator.
- If cards still look too sparse/dense, tune `alphaTest` and the generated alpha mask.

## Cheetah Fur Alpha Inversion Fix

User feedback:
- Generated UV2 direction appears correct.
- Transparency was inverted: fur card background stayed filled while hair strokes were transparent.

Fix:
- Regenerated `cheetah_fur_alpha_from_uv2.png` with inverted source alpha.
- The alpha map now targets Three.js convention: bright mask keeps fur strokes, dark mask cuts card background.

Verification:
- `npm run build`: passed after alpha inversion.

## Cheetah UV2 Strand-Rect Remap

Issue:
- Generated UV2 existed and direction looked correct, but every fur card sampled the whole 512x512 fur texture.
- That made each card show atlas fragments/hatching instead of one hair strand or one small strand group.

Fix:
- Updated `generate_cheetah_fur_uv2.js`.
- The generator now splits the source fur sheet into narrow vertical strand rectangles:
  - top-left strand panel;
  - top-right strand panel;
  - lower strand panel.
- Each 6-vertex fur card now receives one narrow strand rectangle instead of the full texture range.
- Regenerated `cheetah_runtime_uv2.gltf` with 35 deterministic strand source rectangles distributed over the 8,162 cards.
- Regenerated `cheetah_fur_alpha_from_uv2.png` from the source alpha and verified it on a checker preview: white hair strokes, transparent/dark background.

Verification:
- `npm run build`: passed after the strand-rect remap.

## Cheetah Material Texture Interpretation Fix

User correction:
- The generated UV2 direction was usable, but the source texture itself was not the problem.
- The problem was material interpretation: Three.js `alphaMap` does not read the PNG alpha channel in the way this Cheetah fur texture needs.

Fix:
- Stopped using the generated `cheetah_fur_alpha_from_uv2.png` mask.
- Cheetah fur now uses the original `R_uv2_Cheetah_bump.png` as `alphaMap` on generated UV2.
- Added shader patch option `alphaMapFromTextureAlpha`, which overrides Three's default alpha-map sampling and reads `texture2D(alphaMap, vAlphaMapUv).a`.
- Removed the generated alpha mask from runtime assets to avoid confusion.

Verification:
- `npm run build`: passed after switching back to original texture alpha interpretation.

## Cheetah Dedicated Fur Shader

User correction:
- The Cheetah source fur texture should not be replaced or regenerated.
- The failure was that the material interpreted the Cheetah fur texture like a generic feather/detail overlay.
- Cheetah fur alpha is intentionally inverted compared with feather-style assets.

Fix:
- Removed Cheetah from the generic `applyAnimalDetailOverlay()` path.
- Added a dedicated `applyCheetahFurAlpha()` shader patch.
- Cheetah fur now:
  - uses original `R_uv2_Cheetah_bump.png`;
  - samples it through generated `TEXCOORD_1`;
  - reads the PNG alpha channel directly;
  - inverts that alpha in shader;
  - does not recolor or detail-mix the fur through the feather overlay logic.

Verification:
- `npm run build`: passed after separating the Cheetah fur shader.

## Cheetah Fur Alpha Toggle

User request:
- Test the opposite interpretation of the hair transparency.

Change:
- `applyCheetahFurAlpha(fur, furBump, false)` now reads the original texture alpha without shader inversion.
- UV2 and the source texture remain unchanged.

Verification:
- `npm run build`: passed after toggling Cheetah fur alpha inversion off.

## Cheetah UV2 Rotation Variants

User request:
- Try rotating the generated Cheetah fur UV2 by 90 degrees and keep cycling through the four orientations if needed.

Implementation:
- `generate_cheetah_fur_uv2.js` now supports `--rotation=0|90|180|270`.
- Generated runtime variants:
  - `cheetah_runtime_uv2.gltf`
  - `cheetah_runtime_uv2_rot90.gltf`
  - `cheetah_runtime_uv2_rot180.gltf`
  - `cheetah_runtime_uv2_rot270.gltf`
- `CheetahProfile.assetSrc` now points to `cheetah_runtime_uv2_rot90.gltf` for the current visual test.

Verification:
- `npm run build`: passed with the active `rot90` Cheetah runtime asset.

## Cheetah Fur Runtime Switcher

Issue:
- Color/diffuse atlas and fur alpha/detail texture can have different UV orientation and alpha interpretation.
- Checking one hard-coded combination at a time is too slow.

Fix:
- Added `Cheetah Fur Lab` under the active Cheetah character settings.
- Runtime controls:
  - `uv2`: `0`, `90`, `180`, `270`;
  - `invert alpha`: toggles the Cheetah alpha interpretation in shader;
  - `reload fur`: reloads the selected combination.
- Generated all four runtime GLTF UV2 variants and the UI loads them by variant asset name, so cached combinations can be revisited quickly.
- Cheetah default profile points to `cheetah_runtime_uv2_rot90.gltf`.

Verification:
- `npm run build`: passed after adding the Cheetah Fur Lab switcher.

## Cheetah UV2 Experiment Reset

User decision:
- The generated UV2 variants did not match the authored fur texture coordinates.
- Remove the experimental generated Cheetah models and reset Cheetah to the stable runtime asset.

Cleanup:
- Removed generated Cheetah UV2 runtime assets:
  - `cheetah_runtime_uv2.gltf`
  - `cheetah_runtime_uv2_rot90.gltf`
  - `cheetah_runtime_uv2_rot180.gltf`
  - `cheetah_runtime_uv2_rot270.gltf`
- Removed `scripts/sun_fly/generate_cheetah_fur_uv2.js`.
- Removed `Cheetah Fur Lab` from Character UI.
- `CheetahProfile.assetSrc` now points back to `cheetah_runtime.gltf`.
- Removed dedicated Cheetah alpha runtime switching code.

Finding Across Characters:
- Kingfisher bird runtime has authored `TEXCOORD_1` and `TEXCOORD_2` on feather/wings meshes.
- Sparrow runtime has UV2-named textures but no `TEXCOORD_1` attributes in geometry.
- Platypus has UV2-named textures but no `TEXCOORD_1` attributes in geometry.
- Cheetah has UV2-named fur texture but no `TEXCOORD_1` attributes in geometry.
- Whale has no fur/feather UV2 case.

Verification:
- `npm run build`: passed after resetting the Cheetah UV2 experiment.

## Character Config Scope Fix

Issue:
- Character profiles temporarily started owning `motion`, `camera`, and `model` config directly.
- That broke the intended storage shape: existing systems already read/write `confHero`, `confCamera`, `hero_confModel`, `hero_light_param`, and tweakpane state through `Options`.
- Rebuilding Character subfolders also made it look like settings were separate from the real Hero groups.

Fix:
- `BaseOptions` now supports an active character config scope.
- The old keys stay unchanged inside each scope:
  - `confHero`
  - `confCamera`
  - `hero_confModel`
  - `hero_light_param`
  - `character_animation_config`
  - `__tweakpane_ui_state__`
- Storage now maps these keys to `Sun-Flay-character-<id>-<key>` while shared world/grass/sky settings remain under the normal `Sun-Flay-<key>` namespace.
- On first use of a character scope, existing base values are copied first so old data is preserved.
- `CharacterProfile` was simplified back to skin/asset/animation metadata plus optional seed values for first-time storage.
- `Hero / Character` now only switches character and exposes animation controls/preview.
- The real `Hero / Motion`, `Hero / Camera`, `Hero / Model`, and `Hero / Light` groups remain the source of truth and reload from the active character scope on character change.

Verification:
- `npm run build`: passed.

## Bird Animation Speed Gate

Issue:
- Bird could leave idle and rotate back toward a default direction from tiny effective movement caused by contact/slope/field drift.
- The previous transition pass improved clip continuity but still used raw effective velocity as the animation/yaw signal.

Fix:
- Added `confHero.animation.idle_speed` as the minimum horizontal speed for leaving idle.
- `HeroMotion` now exposes live animation runtime metrics: `anim_speed`, `idle_speed`, `moving`, and `speed01`.
- Bird `Character / Bird Settings / Animation` shows `idle_speed`, `anim_speed`, an `anim_speed` graph, and the current `moving` state.
- Model yaw target updates only when `anim_speed` is above `idle_speed`; below the limiter, the last yaw target is preserved.

Verification:
- `npm run build`: passed.

## Bird Animation Role/Yaw Fix

Проблема:
- `oneShot` был прописан в профилях, но контроллер запускал клип как loop, если у роли стоял `loop: true`.
- Из-за этого Bird `takeoff` мог повторяться при удержании Space или при смене состояния.
- Когда герой на кадр терял `grounded` от слабой физики земли, `canFly`-ветка могла выбрать `fly_forward` даже при `anim_speed < idle_speed`.
- Yaw считался от полного `_effectiveMoveVelocity`, куда попадали инерция и мелкие остаточные сдвиги.

Правка:
- `CharacterAnimationController` теперь запускает `oneShot` как `LoopOnce`, даже если в старом профиле осталось `loop: true`.
- Попытка защититься от ложного air-state через low-speed `idle` в airborne-ветке оказалась неверной; финальная схема описана в следующей записи через animation-grounded grace.
- В Bird-профиле `takeoff` оставлен настоящим `oneShot`, а rise/dive/turn/fly_impulse возвращены в loop-роли.
- `idle` у Bird получил interrupt-переход, чтобы не ждать длинный полётный loop, когда состояние уже ниже `idle_speed`.
- Yaw теперь берёт направление только из явного input или surface/world flow выше `idle_speed`; при `none` последний угол сохраняется.
- В Bird Animation GUI добавлена диагностика `role`, `clip`, `pending`, `one_shot`, `loop`, `clip_t`, `yaw_src`.

Проверка:
- `npm run build`: прошёл.

## Bird Procedural Curve And Interval Fix

Проблема:
- `IntervalInputPlugin` был зарегистрирован, но его Sass не импортировался в общий `styles/style.scss`, поэтому interval binding мог отображаться не как полноценный range-slider.
- В `HeroMotion` `x_curve` применялась дважды: к переводу вертикальной скорости в X-target и к temporal blend. Для `ease_in_out` это делало старт носа слишком медленным; `linear` визуально работал лучше.

Правка:
- В `styles/style.scss` добавлен импорт `libs-extend/plugin-essentials-main/src/sass/_interval.scss`.
- `x_curve` теперь отвечает только за форму реакции вертикальная скорость -> X-наклон.
- Временной переход X идёт напрямую от текущего угла к target через `x_in/x_out`, без повторного применения curve.
- Дефолт `x_curve` сменён на `linear`; горизонтальные `y_curve`, `z_turn_curve`, `z_input_curve` сменены на более быстрый стартовый `ease_out`.
- В локальном `_interval.scss` убраны устаревшие Sass-деления, которые появились после подключения interval-стилей.

Проверка:
- `npm run build`: прошёл.
- `git diff --check`: прошёл.
- `http://localhost:3379/`: отвечает 200.

## Airborne Animation Grounding Fix

Проблема:
- После предыдущей правки airborne-ветка могла вернуть `idle`, если горизонтальная скорость была ниже `idle_speed`.
- Это ломало базовое игровое правило: если персонаж уже в полёте и ещё не коснулся земли, анимация не должна становиться idle только из-за остановки управления.

Правка:
- `CharacterAnimationController` больше не выбирает `idle` в airborne-ветках для can-fly и non-fly персонажей.
- `HeroMotion` получил короткий animation-grounded grace: единичный прыгающий кадр контакта не переключает стоящего персонажа в полёт, но настоящий takeoff/rise/dive/fall сразу считается воздухом.
- В Bird Animation GUI добавлен монитор `grounded`.

Проверка:
- `npm run build`: прошёл.
- `npm run dev`: поднят на `http://localhost:3379/`.
- Страница перезагружена; новых runtime error нет.

## Bird Landing Animation Fix

Проблема:
- При касании земли контроллер сразу выбирал `idle`, поэтому Bird перескакивала из полёта в стоячую анимацию.
- В профиле Bird уже есть `land` клипы (`Bird|fly_end_A`, `Bird|fly_end_B`), но роль `land` не выбиралась на событии приземления.
- `idle` имел `interrupt: true` и мог срезать активный полётный/посадочный клип.

Правка:
- `HeroMotionAnimationState` получил edge-сигналы `landed` и `leftGround`.
- `CharacterAnimationController` выбирает `land` на кадре `landed`, если роль есть в профиле.
- Pending `land` не перетирается на следующем кадре обычным `idle`, поэтому посадка ждёт конец текущего loop-а и затем проигрывается.
- В Bird-профиле `land` настроен как `loop: false, oneShot: true`, а `idle` больше не interrupt.
- В Bird Animation GUI добавлен монитор `landed`.

Проверка:
- `npm run build`: прошёл.
- Dev-сервер на `http://localhost:3379/` перекомпилировался успешно.
- Страница перезагружена; новых runtime error нет.

## Bird Physical Flight State Fix

Проблема:
- `can_fly` давал вертикальный hover без проверки фактической скорости, поэтому Bird могла висеть или проигрывать полёт на месте.
- На земле can-fly ветка контроллера могла выбрать `fly_forward` только из-за горизонтального движения/дрожания поверхности.
- `diveHeld` выключал surface hold даже на земле, из-за чего модификатор мог ломать контакт с поверхностью до настоящего отрыва.

Правка:
- `stepVerticalMotion` теперь масштабирует hover по фактической горизонтальной скорости: ниже `animation.idle_speed` подъём не включается, герой падает и должен приземляться.
- В эту скорость входит не только управление персонажем, но и surface/world flow, поэтому движущееся пространство остаётся валидным источником полёта.
- Если Bird физически `grounded`, `CharacterAnimationController` больше не выбирает `fly_forward`/`fly_forward_fast`; наземное состояние остаётся `idle` или `land`.
- Surface hold теперь отключается от dive только после реального отрыва от земли.
- В Bird Animation GUI добавлены мониторы `vertical_v` и `height` для проверки физического состояния.

Проверка:
- `npm run build`: прошёл.
- `npm run dev`: поднят на `http://localhost:3379/`, webpack compiled successfully.

## Bird Speed-State Animation Fix

Проблема:
- Предыдущая схема всё ещё смешивала speed-порог с физическими `grounded/leftGround/landed`.
- `takeoff` мог выбираться от потери контакта с поверхностью, хотя для Bird основным сигналом должен быть рост горизонтальной скорости.
- `idle_speed` работал как монитор `moving`, но не был единственным входом для start/stop анимаций.

Правка:
- `HeroMotion` получил простое анимационное состояние `idle | takeoff | fly | land`.
- Основной сигнал состояния: горизонтальная `anim_speed = hero movement + inertia + surface/world flow + environment`.
- Вертикальная скорость не входит в `anim_speed`; она только помогает выбрать rise/dive loop уже внутри активного полётного состояния.
- `takeoff` теперь запускается от перехода скорости выше `idle_speed` или от отдельного вертикального jump/takeoff-сценария.
- `land` запускается от падения скорости ниже `idle_speed` после реального speed-flight, либо от возвращения на поверхность после вертикального тестового взлёта без скорости.
- Can-fly ветка `CharacterAnimationController` больше не выбирает `takeoff` по `leftGround`; контакт с землёй перестал быть главным триггером Bird анимаций.
- В Bird Animation GUI добавлен монитор `state`.

Проверка:
- `npm run build`: прошёл.

## Bird Stop-On-Ground Cleanup

Проблема:
- После speed-state правки `land` мог появиться сразу при падении скорости ниже `idle_speed`, даже если Bird ещё была над поверхностью.
- Pending `land` был слишком жёстко защищён и мог доиграться, даже если до фактического включения stop-клипа скорость снова выросла.
- Bird Animation GUI содержал много временной диагностики и общий fade override, из-за чего профиль ролей становился менее понятным.

Правка:
- `HeroMotion` теперь удерживает `fly`, если скорость ниже `idle_speed`, но физический контакт с поверхностью ещё не восстановлен.
- `land` появляется только когда speed-flight уже был активен, скорость ниже порога и физический `_isGrounded` снова true.
- Pending `land` можно заменить новым `takeoff/fly`, если скорость выросла до включения stop-клипа.
- Bird Animation GUI сокращён до `idle_speed`, `state`, `anim_speed`, графика скорости, `role`, `pending`, `clip_t`, `clip_len` и fast-finish настроек.
- Общий fade override убран из GUI; переходы снова используют `fade` из правил ролей профиля.

Проверка:
- `npm run build`: прошёл.
- `http://localhost:3379/`: отвечает 200.

## Bird Axis Config Cleanup

Проблема:
- После переименования GUI старые config-ключи всё ещё оставались внутри `HeroMotionConfig` и `HeroMotion`.
- Это создавало двойной язык: в панели были `x/y/z`, а в исходниках и сохранении — `turn_speed`, `bank_angle`, `side_roll_angle`, `up_angle`.
- Совместимость со старой схемой для текущего проекта не нужна.

Правка:
- Config и runtime-поля procedural motion переименованы в реальные осевые ключи: `y_rotate`, `y_fast`, `y_fast_angle`, `z_turn_roll`, `z_turn_t`, `z_input`, `z_input_roll`, `z_input_t`, `x_up`, `x_down`, `x_speed`, `x_in`, `x_out`, `x_ground_h`.
- Чтение старых ключей из сохранённого `confHero.animation` удалено; после reload старые значения не переносятся и берутся новые тестовые defaults.
- Для Bird выставлены стартовые тестовые значения: `y_rotate=2.2`, `y_fast=6.5`, `y_fast_angle=1.2`, `z_turn_roll=0.42`, `z_input_roll=0.35`, `x_up=-0.32`, `x_down=0.22`.

Проверка:
- `npm run build`: прошёл.

## Bird Velocity Yaw And Bank

Проблема:
- Визуальный yaw Bird брался от `_desiredMoveVelocity`, то есть от почти мгновенного input/camera direction.
- Debug-вектор движения уже был сглаженным, а модель могла резко целиться в новую сторону.
- `turn_left/right` запускались через keydown и имели `interrupt`, из-за чего могли резать текущий loop и давать стыки.

Правка:
- `HeroMotion` теперь разворачивает модель к `_effectiveMoveVelocity`, то есть к фактическому сглаженному вектору движения героя/flow.
- Скорость yaw адаптивная: маленький угол поворачивает мягко, большой угол ускоряет разворот до `animation.turn_fast_speed`.
- Добавлен отдельный visual bank/крен модели через `HeroModel.setMotionBank`.
- Настройки `turn_speed`, `turn_fast_speed`, `turn_fast_angle`, `bank_angle`, `bank_smooth` добавлены в `confHero.animation` и Bird Animation GUI.
- Ручной запуск `turn_left/right` из `BirdHero.onTurnLeft/onTurnRight` удалён.
- Bird `turn_left/right`, `dive`, `fly_impulse` больше не имеют `interrupt`, чтобы переходы снова шли через pending и границы loop.

Проверка:
- `npm run build`: прошёл.

## Bird Animation GUI Description Restore

Проблема:
- При чистке Bird Animation GUI был удалён стандартный `addConfigDescriptionList`, хотя правила проекта требуют оставлять `ⓘ` описание для группы настроек.

Правка:
- В `Character / Bird Settings / Animation` возвращён компактный `ⓘ` блок описаний.
- Описаны только оставшиеся поля: `idle_speed`, `rotate`, `fast_rotate`, `fast_angle`, `bank`, `bank_smooth`, `state`, `anim_speed`, `role / pending`, `clip_t / clip_len`, `fast_finish`, `finish_speed`, `min_remain`.

Проверка:
- `npm run build`: прошёл.

## Bird Landing Height Gate

Проблема:
- При развороте в воздухе горизонтальная скорость могла падать ниже `idle_speed`.
- Анимационная логика считала это остановкой/посадкой, если физический contact solver уже отдавал `grounded`, даже когда Bird визуально ещё была выше поверхности.

Правка:
- В `confHero.animation` добавлен `land_height`.
- `land` теперь разрешён только если текущая высота `height` не выше `land_height`.
- Если скорость упала в воздухе, но `height > land_height`, Bird остаётся в состоянии полёта/падения и не запускает посадку.
- В Bird Animation GUI добавлены `land_h` и монитор `height`, оба описаны в `ⓘ` блоке.

Проверка:
- `npm run build`: прошёл.

## Bird Pending Land Cancel Fix

Проблема:
- `CharacterAnimationController` сначала проверял границу loop-а и мог включить старый `pending land`.
- Только после этого контроллер сверял pending с новым состоянием героя.
- Поэтому при повторном подъёме сразу после замедления мог проигрываться `land`, а затем новый старт/подъём.

Правка:
- Pending-цель теперь пересчитывается по свежему `HeroMotionAnimationState` до проверки границы loop-а.
- Если герой снова летит, поднимается или получает воздушный импульс, старый `pending land` больше не успевает активироваться.
- В `HeroMotion` ground `takeoff` отделён от air impulse: повторный подъём в воздухе остаётся в полётной ветке, а не обязательно превращается в новый старт с поверхности.

Проверка:
- `npm run build`: прошёл.

## Bird Motion Sync Forecast

Проблема:
- `land` ставился только после входа в `land_height`, поэтому длинный fly-loop мог доигрываться уже у поверхности.
- Физика знала текущую высоту/скорость, а контроллер знал длительность клипов, но между ними не было прогнозного слоя.

Правка:
- `HeroMotion` теперь отдаёт только прогнозные значения: `landingPredicted`, `timeToLanding`, `timeToIdleSpeed`.
- `CharacterAnimationController` получил `motionSync` из профиля персонажа и заранее ставит `pending land`, если `timeToLanding` меньше остатка текущего loop-а плюс lead land-клипа.
- Добавлен мягкий sync timeScale для текущего loop-а с лимитом из профиля, без резкого interrupt.
- `HeroModel/Hero` теперь отдают длительность клипа по имени, чтобы контроллер мог считать `landLead`.
- В Bird-профиль добавлен `motionSync` для ролей `land` и `takeoff`.
- В Bird GUI добавлена группа `Motion sync` с настройками, runtime-мониторами и `ⓘ` описанием.

Проверка:
- `npm run build`: прошёл.

## Bird Late Model Animation Sync

Проблема:
- При долгой загрузке GLB/текстур Bird `loadModel` жёстко запускал `idle`.
- Если к этому моменту Morph Mesh speed/физика уже перевели героя в полёт или посадку, поздно загруженная модель всё равно начинала с ожидания.

Правка:
- `BirdHero` запоминает последний `HeroMotionAnimationState`, который отдаёт общий motion/animation слой.
- После `loadModel` контроллер сбрасывается и сразу применяет последнее состояние, если выключен preview.
- Принудительный `playRole("idle")` убран: начальную роль теперь выбирает тот же state-machine по скорости, высоте и прогнозу посадки.
- При выходе из `Animation preview` авто-анимация также сразу возвращается к последнему состоянию, без промежуточного idle.

Проверка:
- `npm run build`: прошёл.
- `http://localhost:3379/`: отвечает 200.

## Bird Procedural Vertical Pitch

Проблема:
- У Bird нет отдельной качественной clip-анимации для подъёма/снижения, а роли `rise/dive` используют те же fly-клипы.
- При вертикальном движении модель оставалась почти горизонтальной, поэтому подъём/пике визуально не читались.
- Рядом с землёй down-pitch нельзя применять напрямую: surface normal должен оставаться приоритетом, чтобы модель не клевала носом в поверхность.

Правка:
- В `confHero.animation.vertical_pose` добавлен процедурный pitch модели: `enabled`, `up_angle`, `down_angle`, `full_v`, `in_t`, `out_t`, `ground_h`.
- `HeroMotion` считает target pitch от фактического `vertical_v`, сглаживает вход/выход разными временами и отдаёт `modelPitch`.
- Down-pitch гасится по высоте от `land_h` до `pitch_ground_h`; у самой земли множитель `ground_k` становится 0.
- `HeroModel` применяет pitch вместе с mount rotation и bank, поверх текущих animation clips.
- В Bird Animation GUI добавлены настройки, live monitors/graph и `ⓘ` описания.

Проверка:
- `npm run dev`: прошёл, сервер поднят на `http://localhost:3379/`.
- `http://localhost:3379/`: отвечает 200.

## Bird Procedural Motion GUI Split

Проблема:
- Параметры procedural pitch были добавлены прямо в основную группу `Animation` рядом с `idle_speed`, `land_h`, clip-state и fast finish.
- Из-за этого настройки clip-переходов смешались с визуальной процедурной позой модели.

Правка:
- Внутри `Character / Bird Settings / Animation` добавлена отдельная группа `Procedural motion`.
- Горизонтальная поза вынесена в `Procedural motion / Horizontal`: `enabled`, yaw/rotate, fast rotate, fast angle, bank и debug-мониторы.
- Вертикальная поза вынесена в `Procedural motion / Vertical`: `enabled`, pitch angles, speed/time/ground настройки и debug-мониторы.
- Для horizontal pose добавлен config-флаг `confHero.animation.horizontal_pose.enabled`; если он выключен, yaw не пересчитывается, а bank плавно возвращается к 0.
- У каждой новой подгруппы есть отдельный `ⓘ` description.

Проверка:
- `npm run dev`: hot-reload прошёл, финальная пересборка webpack успешна.

## Bird Axis Labels And Z Input Roll

Проблема:
- В GUI использовались термины `yaw`, `pitch`, `bank`, которые сложно быстро связать с осями модели.
- `bank` был только креном от скорости Y-разворота, поэтому при боковом input график мог почти не двигаться.

Правка:
- В `Procedural motion` описаны оси: `Y` — разворот носа, `X` — нос вверх/вниз, `Z` — крен крыла.
- Horizontal GUI переименован в осевые labels: `y_rotate`, `y_fast`, `y_fast_angle`, `z_turn_roll`, `z_turn_t`.
- Добавлен отдельный Z-крен от бокового input: `z_input`, `z_input_roll`, `z_input_t`.
- Runtime показывает `z_turn_now`, `z_input_now` и итоговый `z_roll_now`.
- `z_roll graph` сжат до диапазона `-0.6..0.6`, чтобы малые углы крена были видны в графике.
- Vertical GUI переименован в `x_up`, `x_down`, `x_speed`, `x_in`, `x_out`, `x_ground_h`.

Проверка:
- `npm run build`: прошёл.
- `http://localhost:3379/`: отвечает 200.

## Bird Z Roll From Turn Angle

Проблема:
- `z_input_roll` работал только от бокового input, поэтому поворот камеры при полёте вперёд почти не создавал Z-крен.
- `z_turn_roll` считался от мгновенной скорости Y-разворота; при быстром догоне направления крен был коротким и визуально слабым.
- `z_turn_smooth` / `z_input_smooth` воспринимались как плавность, но технически были скоростью реакции: большое значение делало крен резким.

Правка:
- `z_turn_roll` теперь берётся от оставшегося угла до velocity-вектора: маленький угол даёт слабый крен, большой угол выходит на полный крен.
- Поворот камерой и боковой input теперь оба видны через общий velocity/Y target.
- `z_turn_smooth` и `z_input_smooth` заменены на времена реакции `z_turn_t` и `z_input_t`: больше значение мягче, меньше значение резче.
- Для Bird снижена резкость Y-разворота и усилен видимый Z-крен: `y_rotate=2.2`, `y_fast=6.5`, `y_fast_angle=1.2`, `z_turn_roll=0.42`, `z_turn_t=0.18`, `z_input_roll=0.35`, `z_input_t=0.16`.

Проверка:
- `npm run build`: прошёл.

## Bird X Pitch Test Defaults

Проблема:
- Vertical X-pitch работал математически, но при дефолтах `x_down=0.22` и `x_speed=2.4` обычное падение `x_vertical_v≈-0.9` давало только `x_target≈0.085` рад.
- Такой угол меньше 5 градусов и визуально почти не читается, поэтому создавалось ощущение, что X-поворот при прыжке/падении не работает.

Правка:
- Для теста X-позы усилены значения: `x_up=-0.9`, `x_down=0.75`, `x_speed=0.85`, `x_in=0.08`, `x_out=0.22`.
- Horizontal defaults приведены ближе к текущему ручному тесту Bird: `y_rotate=3.2`, `y_fast=10`, `y_fast_angle=2.35`, `z_turn_roll=1`, `z_turn_t=0.45`, `z_input_roll=-1`, `z_input_t=0.5`.

Проверка:
- `npm run build`: прошёл.

## Hero Auto Motion

Проблема:
- Для теста полёта без клавиатуры использовался `MorphMesh / WorldField speed`, но это скорость carrier-а среды, а не команда управления героем.
- Удалять или обнулять эту скорость нельзя: на ней держится общая система движения пространства и field-flow.

Правка:
- В `Hero` добавлен отдельный слой `Auto Motion` выше `Motion`.
- `Auto Motion` генерирует нормализованный input героя, а не записывает скорость напрямую и не меняет MorphMesh speed.
- Первый режим: `Forward` с interval-параметром `ramp_t` и bezier-кривой набора `input_z`.
- При включении можно отправить один `takeoff` pulse, чтобы птица после перезагрузки сразу входила в летное состояние.
- В GUI добавлены `ⓘ` descriptions и runtime-мониторы: `input_z`, `speed`, `ramp_k`, `pulse`.

Правило:
- `Hero / Auto Motion` использовать для автопути/автолета персонажа.
- `MorphMesh / WorldField speed` оставлять как carrier-flow среды и не смешивать с прямой настройкой скорости героя.

## Hero Auto Motion Mix And Debug

Проблема:
- Первая версия `Auto Motion` заменяла manual input, поэтому при автополёте нельзя было добавлять left/right/down/back вручную.
- Numeric monitors в Tweakpane не заменяют сценовый debug: для input-направлений нужны вектора над героем.

Правка:
- Добавлен `mix_manual`: auto input складывается с manual input, а итоговый `final` уходит в `HeroMotion`.
- Clamp и физическая скорость остаются в `HeroMotion`; `Auto Motion` хранит только нормализованные команды.
- Добавлена header-кнопка `D` через общий `addConfigDebugToggle(...)`; состояние сохраняется в `hero_auto_motion.debug`.
- В сцене рисуются три вектора: `auto_input`, `manual_input`, `final_input`.
- Общий GUI-контракт (ныне `packages/tp-menu/docs/GUI_META_RULES.ru.md`) дополнен правилами для `D`, interval input и `MotionCurve`.

## Hero Auto Motion Sequence

Проблема:
- Для настройки камеры, air lift и затяжного падения нужен повторяемый автосценарий, а не только постоянный forward input.
- Автосценарий должен симулировать кнопки героя, но не дублировать физику `HeroMotion`.

Правка:
- В `Hero / Auto Motion` добавлена группа `Sequence` с `cycle_t`, `loop`, `edge_t`.
- В `Sequence / Vertical` добавлены включаемые действия: `jump_hold`, `double_jump_t`, `dive_hold`, `dive_guard_h`, `dive_full_h`.
- В `Sequence / Horizontal` добавлены включаемые действия: `left_hold`, `right_hold`, `side_power`.
- `jump_hold` и `double_jump_t` отправляют те же Space-pulse события, что и ручное управление; double jump остаётся на стороне `HeroMotion`.
- `dive_hold` удерживает `auto_y=-1`, но гасится по высоте через guard, чтобы автотест не врезал птицу в землю постоянно.
- Manual input по-прежнему смешивается через `mix_manual`, поэтому во время сценария можно вручную вмешиваться.

## Bird Procedural Motion Ranges And Curves

Проблема:
- Procedural motion разросся набором одиночных чисел: `y_rotate`, `y_fast`, `y_fast_angle`, `x_speed`.
- При резкой смене вертикального направления вверх-вниз X-pitch считал смену знака быстрым входом через `x_in`, из-за чего нос мог дёргаться.

Правка:
- Старые одиночные ключи procedural motion удалены из активной схемы конфига.
- Y-разворот переведён на `y_speed_range`, `y_angle_range` и `y_curve`.
- Z-крен от разворота переведён на `z_turn_angle_range`, `z_turn_roll`, `z_turn_t` и `z_turn_curve`.
- Z-крен от бокового input переведён на `z_input_range`, `z_input_roll`, `z_input_t` и `z_input_curve`.
- X-наклон переведён на `x_speed_range`, `x_up`, `x_down`, `x_in`, `x_out`, `x_ground_h` и `x_curve`.
- При смене X-направления модель больше не возвращается через 0: текущий X-угол напрямую сглаживается к новому target через curve, а смена знака использует мягкий `x_out`.
- В Bird GUI подключены существующие `Interval` inputs и `addCustomBezierControl`; описания `ⓘ` обновлены под диапазоны и кривые.

Дефолты:
- Horizontal: `y_speed_range=2.63..5.54`, `y_angle_range=0.08..1.2`, `z_turn_angle_range=0.05..1.2`, `z_turn_roll=-1.1`, `z_turn_t=0.245`, `z_input_roll=-1.01`, `z_input_t=0.477`.
- Vertical: `x_up=-0.95`, `x_down=0.76`, `x_speed_range=0.08..0.905`, `x_in=0.031`, `x_out=0.3`, `x_ground_h=0.42`.

Проверка:
- `npm run build`: прошёл.

## Bird Animation GUI Separators And Z Side Roll

Проблема:
- В `Animation / Procedural motion` основные параметры, runtime monitors и graph-мониторы были смешаны в одном списке, поэтому панель стала шумной.
- `z_input` назывался как input от клавиш, но визуально ожидался крен от фактического бокового движения птицы относительно камеры.
- Из-за сырого `inputDir.x` крен мог щёлкать от кнопки и быстро пропадать, даже если птица продолжала лететь боком относительно камеры.

Правка:
- В длинные Tweakpane-группы Animation добавлены стандартные `folder.addSeparator()` между смысловыми блоками.
- Graph/runtime monitors перенесены в локальные `ⓘ` description-блоки: основной вид теперь содержит только часто редактируемые параметры.
- `z_input_*` удалён из активной схемы и заменён на `z_side_*`.
- `z_side` считается не от сырой клавиши, а от фактической боковой доли velocity относительно камеры: `z_side_k = abs(z_side_speed) / horizontal_speed`.
- В `ⓘ` добавлены `z_side_speed` и `z_side_k`, чтобы было видно, от чего работает `z_side_range`.

Правило:
- `z_turn_*` отвечает за Z-крен от Y-разворота к velocity-вектору.
- `z_side_*` отвечает за Z-крен от бокового полёта относительно камеры.
- Если нужен диагностический graph, сначала прятать его в `ⓘ`, а не оставлять постоянно в основной группе.

## Bird Z Strafe Roll Source

Проблема:
- `z_side` брал боковую долю от `effectiveVelocity` относительно текущей камеры.
- При резком повороте или переключении камеры сама камера меняла `cameraRight`, и удерживаемый Z-крен мог включаться без реального strafe-намерения.
- `z_turn` и `z_side` складывались напрямую, поэтому при совпадающих источниках крен мог становиться слишком сильным, а при разных знаках возникал визуальный конфликт.

Правка:
- `z_side_*` заменён на `z_strafe_*`.
- `z_strafe` считается от управляющего input-вектора: `z_strafe_k = abs(input.x) / length(input.xz)`.
- Поворот камеры сам по себе больше не включает удерживаемый strafe-крен; его включает только A/D, W+D или другой боковой input.
- Итоговый `z_roll` больше не является простой суммой: при одном знаке берётся сильнейший крен, при конфликте знаков приоритет получает `z_turn`.
- В `saves/v01.json` для `character-bird-confHero.animation` записана новая активная схема `y/z_turn/z_strafe/x` с текущими тестовыми значениями.

Правило:
- `z_turn_*` использовать для короткого динамического крена от разворота к velocity-вектору.
- `z_strafe_*` использовать для удерживаемого крена от бокового управляющего направления.
- Камера не должна быть источником удерживаемого strafe-крена; она может только менять velocity-направление, которое уже обработает `z_turn`.

## Tweakpane Header Debug Buttons

Проблема:
- Сценовые helper-ы и debug-вектора включались разными способами: часть через раскрытие Tweakpane-группы, часть через checkbox.
- После перезагрузки было неочевидно, какие world-preview активны, потому что fold-state и debug-state смешивались.

Правка:
- Добавлен общий `addConfigDebugToggle(...)` для header-кнопки `D` рядом с `ⓘ`.
- Hero root/light, Hero Motion/Interaction/Auto Motion, Hero Model, Hero Camera, Field debug, Grass Interaction preview, Cloud field preview и World Visual Lab debug используют сохранённые config-флаги.
- Сценовые helper-ы больше не зависят от `folder.expanded`; раскрытие группы теперь только раскрывает UI.

Проверка:
- `npm run build`: прошёл.
- `localhost:3379` отдаёт обновлённый bundle с `tp-debug-inline-toggle`.

## Hero Procedural Pose Runtime

Проблема:
- Процедурная поза героя (Y-разворот, Z-крен, X-наклон) жила внутри `HeroMotion.ts`, рядом с физикой, surface field и animation state.
- GUI для общей процедурной позы находился в `BirdHero.ts`, из-за чего Bird-профиль отвечал за настройки, которые должны применяться и к другим летающим персонажам.
- Название `z_strafe` путало смысл: фактически нужна не отдельная strafe-анимация, а удержание последнего удачного Z-roll.

Правка:
- Runtime процедурной позы вынесен в `Components/Hero/HeroProceduralPose.ts`.
- `HeroMotion.ts` теперь отдаёт в procedural pose уже готовые `effectiveMoveVelocity`, `inputDir`, `verticalSignal`, `phi/land_h`, а получает `yaw/bank/pitch` и debug runtime.
- GUI `Horizontal` и `Vertical` перенесён из `BirdHero.ts` в общий `HeroMotionGui.ts` в группу `Character motion / Procedural pose`.
- `z_strafe_*` заменён на `z_roll_hold`, `z_roll_hold_min`, `z_roll_release_t`.

Правило:
- `z_turn_*` создаёт live Z-крен от Y-разворота к velocity-вектору.
- `z_roll_hold` не создаёт новый крен и не замедляет обычный набор крена. Он только удерживает уже пойманный signed peak `z_turn_now`, пока A/D удерживается.
- При отпускании A/D или смене стороны удержанный roll мягко снимается через `z_roll_release_t`, чтобы модель не прыгала из сохранённого угла в live-угол.

Проверка:
- `npm run build`: прошёл.

## Character Motion Debug And Landing Gate

Проблема:
- После перехода на Start/Cruise/Air Support landing predictor мог запускать посадочную анимацию раньше фактического касания поверхности: скорость уже падала, но air support ещё удерживал высоту.
- Общий `Character motion / D` показывал все motion-векторы сразу, из-за чего Start, Cruise, Jump, Dive и Air Support смешивались в один шум.
- В Arcade layer пике мог конфликтовать с запомненным runtime-слоем `ride_phi`: слой продолжал тянуть героя к старой высоте, пока игрок явно давит вниз.

Правка:
- Landing predictor теперь блокируется, пока `air_support_w > 0.08` и герой ещё выше `land_h`; в runtime причина видна как `landing_block_reason=air_support`.
- Motion-векторы получили группы: `start`, `cruise`, `jump`, `dive`, `air_support`.
- В папках `Start`, `Cruise`, `Air support`, `Jump`, `Dive` добавлены локальные header-кнопки `D`. Они фильтруют векторы внутри общего `Character motion / D`.
- При удержании пике Arcade layer обновляет `ride_phi` от текущей высоты, чтобы поток не работал как невидимый потолок.

Правило:
- `Character motion / D` включает сам debug-слой, а локальные `D` в подпапках выбирают, какие группы векторов сейчас видны.
- Посадочная анимация не должна предугадываться, пока любой активный motion-слой реально держит героя в воздухе.
- Пике имеет приоритет над удержанием runtime-слоя поля: поле может замедлять выход по своим коэффициентам, но не должно блокировать явную команду вниз.

Проверка:
- `npm run build`: прошёл.
- `git diff --check`: чисто.

## Shared Start And Land Thresholds

Проблема:
- `Start / start_speed` и `Start / lift_h` были отдельными от `Animation / idle_speed` и `Animation / land_h`.
- Из-за этого старт мог использовать одну скорость/высоту, а остановка и предсказание посадки — другую.
- `time_to_idle` считался, но планирование land могло ориентироваться на контакт с поверхностью раньше, чем птица реально замедлилась до idle-порога.

Правка:
- Runtime старта теперь берёт стартовую скорость из `animation.idle_speed`.
- Runtime стартового подъёма теперь берёт высоту из `animation.land_height`.
- Normalize зеркалит legacy `motion.start.start_speed/lift_h` в общие animation-пороги, чтобы старые сохранения не расходили модель.
- `Start` в Tweakpane больше не редактирует отдельные `start_speed/lift_h`; вместо этого показывает read-only `idle/start_v` и `land/start_h`.
- Планируемое `time_to_land` для анимации теперь берёт максимум из времени контакта и времени замедления до `idle_speed`.
- Procedural pose больше не использует `Start / lift_h` как fade-границу; для fade используется `land_h -> align_h`.

Правило:
- `idle_speed` — единый порог скорости для старта и остановки.
- `land_h` — единая высота для стартового подъёма и завершения посадки.
- `Start` управляет только длительностью и кривыми входа в эти общие пороги, но не создаёт отдельные значения скорости/высоты.

## Character Motion Debug Categories And Colors

Проблема:
- В `ⓘ` описаниях были строки `name: "D"`, которые объясняли саму кнопку, но не помогали понять, что реально рисуется в сцене.
- Локальные `Start/Cruise/Air support/Jump/Dive` debug-кнопки работали как фильтры, но не включали общий `Character motion / D`, поэтому по ним можно было нажимать и не увидеть результата.
- Surface markers рисовались без отдельной категории, поэтому при выключенных локальных категориях всё равно оставались линии/точки.

Правка:
- Из Hero/Character Motion описаний удалены строки `name: "D"`.
- Локальные motion-кнопки теперь при включении сами включают общий `conf.debug.motion`.
- Добавлена категория `motion_capability` для surface-маркеров: `surface`, `align_h`, `hero height`, `surface normal`.
- `Start` получил прямые настройки `idle_speed` и `land_h`, потому что это общие пороги старта/остановки и высоты старта/посадки.
- Дублирующие controls `idle_speed` и `land_h` удалены из `Hero settings / Animation`; единственное место редактирования теперь `Character motion / Start`.
- В описания добавлены цвета debug-векторов: Start #38bdf8, Cruise cyan/violet/green/white, Air support lime/yellow/red/pink, Jump yellow, Dive orange.

Правило:
- В `ⓘ` не описывать, зачем нужна кнопка `D`; описывать, какие runtime-данные и какие цвета в сцене она показывает.
- Если category-debug рисует marker/vector, у него должен быть локальный toggle и описание цвета.
- `idle_speed` и `land_h` редактируются только в `Character motion / Start`, потому что это пороги старта и посадки одновременно.

## Procedural Pose Yaw Gate

Проблема:
- Один `pose_k` управлял всем procedural pose: Y-разворотом, Z-креном и X-наклоном.
- У летающей птицы `pose_k` плавно растёт от `land_h` к `align_h`, поэтому у стартовой высоты Y-разворот тоже был почти выключен.
- Y-разворот ещё требовал скорость строго выше `idle_speed`; стартовая скорость равна `idle_speed`, поэтому на старте птица могла уже двигаться, но не поворачиваться.

Правка:
- Добавлен отдельный `yaw_k`: для летающего героя он становится 1 после достижения `Character motion / Start / land_h`.
- Y-разворот теперь умножается на `yaw_k`, а не на `pose_k`.
- Z-крен и X-наклон остаются на `pose_k`, который плавно растёт от `land_h` до `align_h`.
- Порог скорости для Y-target снижен до `max(0.01, idle_speed * 0.25)`, чтобы поворот работал на стартовой скорости.
- В `Procedural pose / Horizontal` добавлен monitor `yaw_k`.

Правило:
- Y-разворот модели — базовое направление полёта и должен включаться у стартовой высоты.
- Z/X поза — визуальная добавка, её можно задерживать до `align_h`, чтобы птица не кренилась и не клевала носом у земли.
