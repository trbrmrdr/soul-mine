# Sun-Fly Character Work Log

Date: 2026-04-29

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
