# Roses — правила владельца

Roses — самостоятельный runtime-owner роз, растущих среди травы. Один config
(`roses_config`), один normalize/apply path (`Roses.applyConfig()`), два
LOD instanced draw над общим пулом. Retro-заметки и ход решений — в
`../Grass/NOTES.ru.md`.

## 1. Границы

- Roses не импортируют concrete `MorphMesh`, `WorldWind`, `Hero`, `Lights`,
  `Grass`. Всё внешнее приходит через порты `RosesContext.ts`:
  `RosesWorldContext` (якорь, field↔world, spawn-маска, uniforms высоты, demand
  height texture), `RosesWindContext`, `RosesContactContext`, `RosesLightContext`.
  Каждая заглушка — корректный режим: плоскость y=0, безветрие, без контакта,
  manual свет.
- Production-мосты соседей живут в `RosesWorldAdapters.ts` и импортируют только
  типы/структурные срезы: `createMorphMeshRosesWorldContext(morphMesh, { grass })`,
  `createWorldWindRosesContext(worldWind)` (consumer `grass`),
  `createHeroRosesContactContext(hero)`, `createRosesLightContext({...})`.
- Рост от касания травы (`contact_spawn`, `RosesGrassSpawnAdapter.ts`):
  `RosesGrassContactSpawner` — Roses-side consumer структурного среза
  `GrassEnergySurfacePort` (тот же порт, что у EnergyFlow): точка, радиус и
  фактический production stamp закраски → `roses.spawnBurst(...)` в закрашенном
  пятне с cooldown/min_distance/pool_share. Grass о розах не знает; adapter
  создаёт интегратор (`Sun-FlayApp`) и вызывает `update(delta)` после
  `roses.update`. Пороги и лимиты — только в `roses_config.contact_spawn`.
- Геометрия — только роза False Earth (mesh + VAT-анимация оригинала:
  `RosesVatAssets.ts`, `shaders/roses_vat.*`, ассеты в
  `public/assets/roses/false-earth/` с LICENSE); ассеты грузятся при первом
  включении (кэш модуля). Два LOD-меша (Rose / RoseLowPoly) читают один logical
  pool, но имеют независимые compact instance-буферы. Owner каждый кадр
  фильтрует alive records по published active chunks и frustum единственной
  `optimizationCamera`, затем сразу пишет запись в High либо Low по
  `rose.lod_distance`. Render-pass/Development Camera этот выбор не меняет;
  vertex shader занимается VAT/lifecycle и только проецирует уже выбранные
  instances. `rose.mesh=auto` отправляет до двух LOD draw, `high`/`low` — до
  одного. Блок `rose` (сама роза) пресеты не трогают.
- Группа `Roses` остаётся в начале координат: vertex shader переводит canonical
  data-field XZ в world (`uRoseFieldOrigin = fieldToWorld(0,0,0)`) и берёт высоту
  через `getPosInMesh` теми же WorldField GLSL-партиалами, что трава. Поэтому
  розы переживают WORLD_SCROLL и живут на текущем рельефе без CPU-выборок.

## 2. Пул и lifecycle

- `spawn.capacity` — единственный rebuild-параметр (пересоздаёт instance-буферы
  и сбрасывает живые розы). Всё остальное — uniforms/числа CPU.
- CPU сохраняет identity logical slots, seed и timing без перестановки. GPU
  submission независимо компактуется в High/Low: только alive + render-resident
  + frustum-visible запись попадает ровно в один LOD buffer. При нуле submitted
  оба `instanceCount` равны 0, оба mesh скрыты и rose draw calls нет.
- Instance-атрибуты: `iField` (data-field XZ), `iSeed`, `iTiming`
  (абсолютные секунды: начало роста, конец роста, конец удержания, конец
  увядания; `x < 0` — слот мёртв). Shader вычисляет grow/hold/wilt сам; CPU в
  throttled tick (`spawn_interval_s`) освобождает слоты (`now ≥ dieEnd`),
  досрочно увядает ambient-розы за `despawn_radius` (из достигнутой фазы, без
  скачка) и досеивает до `target_count`.
- Ambient-посев: кольцо `radius` вокруг якоря порта мира, равномерно по площади,
  фильтры published active-chunk residency, `sampleSpawnMask ≥ mask_threshold` и
  `min_spacing`. Burst/contact используют тот же residency gate; новая запись за
  окном не создаётся. При chunk exit существующая запись немедленно исчезает из
  submission, получает обычную die-фазу и затем освобождается штатным lifecycle.
  Burst
  (`spawnBurst(worldX, worldZ, radius, count)`, кнопка «Burst at anchor») делит
  тот же пул и не считается ambient (не участвует в target/despawn).
- PRNG сессии детерминирован (mulberry32); порядок посева воспроизводим при
  одинаковом якоре и маске.

## 3. Геометрия и материал

- Роза — `Rose.glb`/`RoseLowPoly.glb` с VAT-позицией и oct-нормалью по `uv1` +
  кадр (грузятся `GLTFLoader`/`EXRLoader`(HalfFloat)/`TextureLoader`); кадр из
  lifecycle: grow 0→1, hold 1, die назад; масштаб `rose.size` в метрах через
  max Y VAT; yaw по seed с довортом к герою, наклон по рельефу, качание верхней
  части по полю ветра, radial push героя — порт `vatMaterial.ts`. Ловушки:
  строки VAT читаются как `1 - uv1.y`; `snoise` во fragment только highp;
  вершины GLB лежат в нуле (позиция целиком из VAT); мусорные texel-ы
  схлопываются.
- Материал — `RawShaderMaterial` (по одному на LOD, общие uniform-объекты
  owner-а): petal texture × outline × noise с hue/value-shift по seed,
  стебель/лист — шум между двумя зелёными, normal map через TBN, наш half-lambert
  по направлению `RosesLightContext`/manual, просвечивание, fresnel-сияние
  контура и бегущая волна оригинала (питают Bloom), затухание в конце жизни.
  Все слои bounded 0..1, screen-композиция.
- Uniform `uRoseTime` объявлен `highp` в обеих стадиях: точность общего uniform
  обязана совпадать.

## 4. TP-меню

Folder `Roses (Розы)`: header `⏻` (master `enabled`, по умолчанию Off), `ⓘ` с
lazy-мониторами (`runtimeState`: alive/resident/chunk culled/frustum culled,
High/Low submitted, сумма submitted instances, rose draw calls, candidate triangles/источники
портов/последний burst), `↺`, `preset` (dropdown), кнопки `Burst at anchor` и
`Clear all`, затем `Spawn (Появление)` Folder, Folder `Grass Touch Growth (Рост
от касания травы)` (свой `⏻`, `ⓘ`, `↺`, поля `contact_spawn`), Section `Lifecycle`, Section
`Shape`, Folder `Color & Light` (Sections Petals / Stem & Leaves / Light / Glow),
Folder `Wind & Contact` (Sections Wind / Contact). Каждая группа имеет `↺` и `ⓘ`;
русские подписи задаёт `RosesGuiMeta.ts`. Пресет переписывает блоки in-place,
ручная правка → `custom`; master пресетом не меняется. `D`/legend отсутствуют
намеренно: debug-слоя у Roses пока нет.

## 5. Стоимость и проверка

- Стоимость submission: `highSubmitted × highTriangles + lowSubmitted ×
  lowTriangles`; это точные compact `instanceCount`, а не capacity/alive/span.
  `auto` даёт не более двух draw, `high`/`low` не более одного, ноль submitted
  или master Off — ноль draw. CPU — один scan logical pool на owner-frame для
  residency/frustum/LOD и tick раз в
  `spawn_interval_s` с проверкой `min_spacing` O(alive) на кандидата. Height
  texture demand регистрируется как `"roses"`.
- Проверка: включить Roses (`⏻`), убедиться, что розы стоят на рельефе и не
  скользят при полёте (WORLD_SCROLL), `wild_white`/`night_neon` меняют вид без
  пересборки, `capacity` пересоздаёт пул, `Burst at anchor` сеет вокруг героя,
  контакт птицы приминает ближние розы, `off`-профиль агента `{"enabled":false}`
  даёт нулевую стоимость (draw скрыт).
