# Physics Field Log

## 2026-04-13

- Added a shared `FieldSample` / `FieldProfile` contract in `src/projects/sun_fly/Physics/FieldSample.ts`.
- Added a generic `solveFieldContact(...)` module in `src/projects/sun_fly/Physics/ContactSolver.ts`.
- Started migrating `HeroMotion` away from slope-specific launch variables toward boundary/block/stick/friction field terms.
- Added `WorldField.sampleSurfaceField(...)` so the current ground acts as a surface-field adapter over the height map.
- Migrated `HeroMotion` contact resolution from surface-specific launch logic to `FieldSample + solveFieldContact(...)`.
- Rebuilt motion debug vectors and trajectory prediction to display `boundary`, `stick`, and generic contact responses instead of legacy launch vectors.

- Reduced periodic world-field recentering by adding sticky chunk-window centering in WorldField; this should remove time-based surface hitches when the world flows with no user input.
