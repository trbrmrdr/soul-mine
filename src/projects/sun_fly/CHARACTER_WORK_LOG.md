# Sun-Fly Character Work Log

Новые записи в этом логе вести на русском языке. Старые англоязычные записи не переписывать механически: при закрытии задачи переносить итог в русские правила или профильный md.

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
- Added `CharacterDefaults` with the current saved bird-like motion and camera baseline from `saves/last.json`.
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
- `http://localhost:3379/`: страница перезагружена, новых console error нет.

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
