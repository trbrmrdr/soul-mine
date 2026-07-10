# World Visual Lab Rules

Файл правил для тестовой визуальной группы. Держать коротким и обновлять при изменении подхода.

## Границы задачи

- `WorldVisualLab` является экспериментальной визуальной группой.
- Новые слои не влияют на `HeroMotion`, `SurfaceFieldAdapter`, collision и camera physics, пока это явно не будет вынесено в отдельный этап.
- Все слои читают `WorldField`, но не мутируют его.
- Любой слой должен иметь дешевое выключение через `enabled`.

## Структура

- Runtime: `src/projects/sun_fly/Components/WorldVisualLab/WorldVisualLab.ts`
- Config: `src/projects/sun_fly/Components/WorldVisualLab/WorldVisualLabConfig.ts`
- GUI metadata: `src/projects/sun_fly/Components/WorldVisualLab/WorldVisualLabGuiMeta.ts`
- Progress: `src/projects/sun_fly/WORLD_VISUAL_LAB_README.md`

## Производительность

- Не пересоздавать geometry/material каждый кадр.
- Rebuild делать по layout key.
- Для массовых элементов использовать `BufferGeometry`, `Points`, `InstancedMesh` или общий shader.
- GLTF-персонажи держать малым числом; массовость делать частицами.
- Основного героя/птичку не трогать при добавлении дополнительных существ.
- Дополнительные существа живут отдельными visual blocks внутри `WorldVisualLab`.
- GLTF-creature блоки с собственным `enabled` должны включаться по своему флагу и demand-load нужные ассеты, без ожидания общей фоновой очереди.
- Если GLTF-блок заметно замедляет общий loader, переносить его на lazy-load, а не грузить вместе со всеми деревьями.
- GLTF visual blocks не должны напрямую использовать исходные материалы ассета: клонировать/создавать runtime material, чтобы GUI мог менять прозрачность без мутации source asset.
- Для прозрачных GLTF-слоев по умолчанию использовать optimized transparency: `alphaTest`, управляемый `depthWrite`, material-specific side policy, `forceSinglePass` только там, где это нужно.
- Не добавлять GUI-настройку инверсии/стороны для починки модели. Если материал сломан, фиксировать по конкретному имени материала или по asset policy.
- `MeshPhysicalMaterial`/glass режим считать диагностическим тяжелым режимом и держать за отдельным toggle; при включении допустим rebuild.
- Runtime параметры прозрачности должны применяться к уже созданным объектам, если не меняется класс материала.
- Floating creatures должны каждый кадр учитывать `WorldField.sampleHeightWorld` под текущими X/Z; высота считается от нижней точки модели относительно поверхности.
- Для Jellyfish `min_h/max_h` задают высоту нижней точки относительно surface и могут быть отрицательными для теста ниже поверхности; размер задается диапазоном `min_scale/max_scale`.
- Cloud/debug anchors не являются финальной формой объекта; финальная форма должна иметь отдельный surface/mesh/sprite layer.
- Точки можно использовать как maxima/debug, но не как единственное художественное представление слоя.
- GUI должен сохранять ссылки на вложенные config-объекты. Нормализация только in-place, без замены `config.clouds`, `config.dust`, `config.space`.
- Параметры, меняющие геометрию, обязаны сбрасывать layout key.
- Для каждого visual object/layer должен быть height band `min_h / max_h`, чтобы слой можно было тестировать рядом с землей.
- Размер visual space для новых слоев считать через chunk-window, а не через произвольный world-unit `width`.
- Каждый крупный visual layer должен иметь `inner_ch` и `fade_ch`: `inner_ch` - full-scale inner window, `fade_ch` - outer band для появления/ухода.
- Runtime config property для `inner_ch` остается `ch_size`; в GUI показывать понятный label `inner_ch`.
- `compact` применяется как множитель chunk-window, чтобы можно было держать слой компактнее внутри выбранной размерности.
- Не держать legacy `width` в `WorldVisualLabConfig`; размерность visual layers задается только chunk-window моделью.
- Layout key не должен зависеть от текущей позиции `MorphMesh`; движение должно решаться wrap/flow/sample-функцией, а не пересозданием слоя.
- В fade band объекты обязаны плавно менять scale/alpha/visibility, как деревья на границе.
- `Space.follow_flow` является общим flow-interaction флагом. Внутри слоев не добавлять отдельные `follow_flow` toggles; допустимы только strength/amount параметры.
- Облака не строить как горбатый terrain. Геометрия может быть только дешевой подложкой, форма облака должна идти из shader density/noise.
- Для Shadertoy-like облаков сначала использовать дешевый FBM/domain-warp shader. Volumetric raymarch выносить отдельным этапом после проверки производительности.
- Если слой должен двигаться постоянно, движение должно быть в shader uniforms/vertex shader. CPU update допустим только временно для привязки к `WorldField` height.
- ShaderToy snippets с ограничительной лицензией не копировать в проект. Использовать только как технический ориентир и писать собственную реализацию.
- Для Shadertoy channel-подхода использовать generated `DataTexture` или локальные ассеты с понятным provenance. Не добавлять неизвестные внешние textures.
- `uCloudNoise` и `uCloudDither` считаются частью runtime, а не asset pipeline, пока визуал не стабилизирован.
- Частицы не должны двигаться как улетающий контейнер. Fixed-count particles должны пересчитывать позицию внутри bounded visual space через функцию и wrap.
- Если слой следует за flow поля, flow применяется к координатам sample domain, а не как бесконечный translate всей группы.
- Частицы не должны быть равномерной размазней. Минимум для energy-particles: per-particle size, color, seed, energy.
- Реакция на героя считается через позицию/скорость героя, но остается визуальной: она не меняет `HeroMotion` и field physics.
- Цветовая реакция должна быть читаемой: базовая холодная палитра, теплая вспышка при `energy`.
- Близость к герою и быстрая ионизация должны быть разными сигналами. Proximity только светлит/слегка увеличивает, speed-ionization разбрасывает/поднимает/нагревает цвет.
- Размеры particle-layer должны иметь отдельные множители для base size, proximity size и ionized size.
- Surface trees должны иметь две зоны: full-scale inner window и outer fade band.
- Tree fade должен учитывать X/Z и диагональный полет, не только одну ось.
- Tree `scale` и `root_y` должны применяться на каждом update, не только при следующем rebuild.

## GUI

- Следовать `CONFIG_META_RULES.md` и `TWEAKPANE_INFO_RULES.md`.
- Новые группы получают локальный `Info`.
- Debug-preview обновляется только когда слой включен.
- Пространственные/heavy параметры будущих production-слоёв регистрируются в едином `Chunks` GUI через тот же config-объект и тот же apply callback; исходная группа может иметь синхронный дубликат и ссылку `↗`, но не отдельную копию состояния.
- Цвет заголовка обозначает владельца слоя. Зелёный/жёлтый/красный зарезервированы внутри карт и LOD-контролов для Near/Mid/Far.
- `Field Debug` остаётся диагностическим consumer-ом `WorldField`; production-слои не читают его debug geometry или его локальные window/resolution параметры.

## Ручные проверки

- Просить пользователя проверять только после законченного визуального среза.
- Для текущего этапа уже использована проверка 1.
- Следующую проверку просить после realtime/height/space правок или после первого character registry, если cloud surface собирается без ошибок.

## Общие правила визуальных слоёв (2026-07)

`WorldField` остаётся единственным источником chunk-space, высоты и движения мира.
Visual-слои не создают поверх него второй streaming-runtime: постоянные carrier-
сетки отсеиваются фактической камерой, а world-объекты используют существующие
чанки `WorldField`. Rebuild разрешён только по layout key, а не от полёта.
