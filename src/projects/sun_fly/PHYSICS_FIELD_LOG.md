# Physics Field Log

## 2026-04-13

- Added a shared `FieldSample` / `FieldProfile` contract in `src/projects/sun_fly/Physics/FieldSample.ts`.
- Added a generic `solveFieldContact(...)` module in `src/projects/sun_fly/Physics/ContactSolver.ts`.
- Started migrating `HeroMotion` away from slope-specific launch variables toward boundary/block/stick/friction field terms.
- Added `WorldField.sampleSurfaceField(...)` so the current ground acts as a surface-field adapter over the height map.
- Migrated `HeroMotion` contact resolution from surface-specific launch logic to `FieldSample + solveFieldContact(...)`.
- Rebuilt motion debug vectors and trajectory prediction to display `boundary`, `stick`, and generic contact responses instead of legacy launch vectors.

- Reduced periodic world-field recentering by adding sticky chunk-window centering in WorldField; this should remove time-based surface hitches when the world flows with no user input.
- Synced `MorphMesh` field state before `Hero.prepareFrame()` so CPU contact and rendered surface use the same world-field phase within one frame.
- Forced grass root transport to follow the exact same world-field phase as the surface (`flow = 1.0` for geometry), removing guaranteed drift when GUI `flowMul` differs from one.
- Detached world-field phase from `confCameraTarget`: terrain/grass now move only from `time/speed/fieldOffset`, so camera follow smoothing can no longer inject false world motion.
- Switched grass root and interaction transport to `getEnvironmentShiftWorld(1.0)` so both use the same linear environment scroll as the surface.
- Откатила экспериментальные маски и общий wrap травы: они искажали распределение center/side секторов и не давали чистого ответа по корневой причине дрожания.
- Добавила диагностические `console.warn` для рывков мира: смена `chunk`-центра, прыжок `uTexture_offset`, wrap `fieldOffset` и большой скачок `uFlowOffset` у травы.
- Автоподстройку окна мира убрала. Вместо неё `MorphMesh` теперь пишет только warning, если окно `WorldField` меньше рекомендуемого запаса вокруг видимой поверхности.
- Откатила sticky-пересборку окна чанков `WorldField` и вернула обычный `generator.getWindowLayout(...)`.
- Убрала ранний `morph_mesh.syncFieldState(...)` перед `Hero.prepareFrame()`, чтобы вернуть исходную очередность обновления мира в кадре.
- Вернула исходную phase-схему мира через `confCameraTarget` в `heightField/field_core/WorldField`, потому что после её замены rebuild мира продолжал давать визуальный откат.
- Добавила `rebuild_probe` в `WorldField`: на момент пересборки логируются высоты одной и той же world-точки по старым чанкам, новым чанкам, surface-texture и аналитике, чтобы отделить seam данных от дёргания камеры/героя.
- `rebuild_probe` показал непрерывность данных: старые чанки, новые чанки и surface-texture совпадают в одной и той же world-точке. После этого убрала `confCameraTarget` из phase-поля в `heightField/field_core/WorldField`: target камеры не должен двигать сам мир.
- Вернула ранний `morph_mesh.syncFieldState(frameElapsed)` в `Sun-FlayApp.draw()`, но уже после отвязки phase от camera target. Теперь CPU (`HeroMotion`) читает мир на том же кадре, который потом рисуется, вместо чтения состояния прошлого кадра.
- Исправила GPU-чтение `uTexture_height` в `displace_text.glsl`: теперь texture читается через центры texel (`resolution + 1`, half-texel shift), а не как непрерывный `uv = x / size`. Это точечный фикс под рывок на `rebuild`, где `uTexture_offset` прыгает между соседними окнами.
- Дополнительно зафиксировала `resolution` в shader как целое через `floor(... + 0.5)`, чтобы убрать float-растяжение поля после перехода на texel-center sampling.
