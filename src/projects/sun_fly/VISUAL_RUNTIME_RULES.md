# VISUAL_RUNTIME_RULES — правила визуальных слоёв поверх chunk-системы

Итог discovery-аудита и фаз 0-5 (2026-07). Роли систем:

- **WorldField** — camera-independent data core: чанки, высоты, surface texture,
  field-space конверсии. Камеры здесь нет и не будет — это контракт для
  физики и детерминизма.
- **VisualChunkRuntime** (`Components/WorldField/VisualChunkRuntime.ts`) —
  read-only слой видимости поверх WorldField + camera: frustum-видимость по
  честным Y-bounds, LOD-кольца near/mid/far, пространственный fade с
  hysteresis, детерминированные per-chunk seeds, бюджеты. Камера попадает
  в визуальные слои ТОЛЬКО отсюда.
- **PerfMonitor** (`Components/PerfMonitor.ts`) — секции CPU-времени кадра,
  draw calls/triangles за весь кадр, счётчики rebuild'ов. Любая оптимизация
  доказывается его цифрами против baseline, а не «на глаз».

## Правила для новых visual layers

1. Видимость/LOD/fade/seed нового слоя берутся из VisualChunkRuntime —
   не изобретать собственные окна и не читать камеру напрямую.
2. Размеры окон задаются только в чанках (`inner_ch` / `fade_ch`);
   world-unit окна без chunk binding запрещены.
3. Per-frame geometry rebuild запрещён. Rebuild — только по layout key,
   и ключ не должен зависеть от позиции (движение ≠ rebuild).
4. Массовые объекты обязаны иметь per-chunk budget + LOD + fade/hysteresis.
   Скаттер — только seed-stable (`VisualChunkRuntime.hashChunkSeed`),
   Math.random в скаттере запрещён: чанк обязан регенерироваться идентично.
   Образец: `Components/Grass/GrassChunkRenderer.ts`.
5. `frustumCulled = false` запрещён в production-слоях. Вместо этого —
   корректные bounds: chunk-local координаты + смещение через mesh.position
   дают статичный bounding volume и бесплатный нативный culling
   (паттерн GrassChunkRenderer).
6. Полная перезаливка текстур каждый кадр запрещена. History/wake-поля —
   маленькие, chunk-aligned, с гейтом «спит, когда след погас»
   (образец: `Components/CloudField/CloudWakeField.ts`; антипример,
   подлежащий починке: `GrassInteractionField._composeAtlas`).
7. Шейдерные LOD-фичи выключаются через `#define`-варианты материала
   (2-3 варианта на слой), а не через uniform-ветвление: uniform-ветки
   держат весь код живым в одной программе (register pressure).
   Образец: `#ifdef PER_CHUNK / GRASS_LOD_*` в `shaders/grass/vertex.glsl`,
   `#ifdef CLOUD_LEGACY_MODES` в CloudScreenPass.
8. Uniform-объекты, одинаковые для всех сабмешей слоя, шарятся по ссылке
   и биндятся один раз за кадр (паттерн `MorphMesh._ensureSharedFieldUniforms`).
   Per-draw значения — через `mesh.onBeforeRender`.
9. WorldFieldDebugView и debug-поля — не production renderer: из них
   берутся паттерны (state key, bounds), но не код (per-rebuild аллокации,
   depthTest:false).
10. Конфиг-миграции — только back-fill в normalize-функциях: legacy-ключи
    читаем, не пишем и не удаляем сразу (образцы: `normalizeGrassConfig`
    per_chunk-деривация, кламп screen_scale в `normalizeCloudFieldConfig`).
11. Camera/hero-системы не трогаются без отдельной задачи.
12. Screen-space пассы (CloudScreenPass) не культятся по чанкам — они
    получают от runtime domain summary (окно/fade в чанках, дальнюю границу)
    и chunk-aligned текстуры (wake) в field-space.

## Инструменты проверки

- GUI → Perf (phase 0): frame ms/p95, draw calls, triangles, секции,
  счётчики rebuild'ов, cloud_pass_ms, grass_chunks.
- GUI → Visual runtime (proto): active/visible/culled/near/mid/far + debug draw.
- Помнить про vsync: при frame_ms << 16.6 FPS упирается в монитор,
  и прирост выражается в headroom/p95, а не в числе FPS.
