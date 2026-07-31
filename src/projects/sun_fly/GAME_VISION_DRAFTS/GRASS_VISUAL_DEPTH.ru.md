# SunFly — Grass Visual Depth, Natural Edges and Shadows

Статус: **ИССЛЕДОВАНИЕ**.

Не является runtime-контрактом и не означает, что описанное решение принято.

Документ фиксирует желание автора, замечания к визуальному качеству травы, возможный
порядок экспериментов и границы оптимизации. Перед реализацией факты повторно сверяются
с актуальным кодом. После отдельного решения пользователя устойчивый результат может
быть перенесён в `../Components/Grass/GRASS_RENDER_EFFECTS_RULES.md`.

## Визуальная цель

Трава должна читаться как плотная живая масса, а не как равномерный набор тонких линий:

- листья немного шире и сохраняют видимую текстурную детализацию;
- нижняя часть поляны имеет мягкую внутреннюю светотеневую глубину;
- освещение различает стороны и наклон листа, но не делает траву пластиковой;
- на естественных границах поляны трава становится ниже и мягко растворяется;
- движение, Wind Glow, Pressure, Energy и свечение кончиков остаются читаемыми;
- технические chunk/LOD/camera-window границы никогда не проявляются изменением высоты.

Это цель для WebGL и публикации в Яндекс Играх. Полная физическая тень от каждой травинки
не является условием достижения нужного вида.

## Подтверждённые факты текущего renderer

- Трава построена из instanced alpha-cutout planes, а не объёмных листьев.
- Основные материалы — `RawShaderMaterial`; production shaders не читают normals,
  light uniforms или shadow map.
- `depthWrite` обеспечивает перекрытие по глубине, но не является световой тенью.
- Дефолтная геометрия: `w = 0.0187`, `h = 0.44`.
- Текущий равномерный `stretch` даёт высоту `1..2 × h`, то есть примерно
  `0.44..0.88`. Травинки никогда не ниже базовой высоты, поэтому поле выглядит высоким
  и однородным.
- Near/Mid/Far уже имеют `10/5/2` вертикальных joints. Увеличение геометрической
  детализации не является первым решением.
- `weed.png` уже содержит продольные прожилки, но узкий экранный силуэт и сжатый
  texture contrast делают их почти незаметными.
- Ground grass не настроена как shadow caster. У island grass стоит
  `castShadow = false`; один `receiveShadow = true` ничего не даёт, пока custom shader
  не делает shadow sampling.
- Канонические DirectionalLight и World Shadow map уже принадлежат MorphMesh. Нельзя
  создавать для Grass второй свет, renderer или shadow map.

## Критическая граница: natural edge, не технический border

В legacy fallback есть `borderHeightK`, уменьшающий высоту на технической границе. При
Organic Roots он намеренно отключён. Возвращать его нельзя:

- границы LOD, chunk и camera window двигаются вместе с камерой;
- height taper на них рисует квадратную траншею и раскрывает streaming;
- общий prefix Near/Mid/Far обязан сохранять полную высоту, а дополнительная
  плотность рождается clone-morph от общего root и завершает переход через
  coverage/alpha.

Желаемый низкий край строится по world-stable экологической границе поляны: effective
`Density × Ground/Biome Mask`. Значение уже вычисляется при allocation roots, но после
решения accept/reject теряется.

Рекомендуемый дешёвый путь:

1. сохранить effective density принятого root в normalized `Uint8` instance attribute;
2. получить в shader непрерывный `edgeHeightK`;
3. менять диапазон taper uniforms без layout rebuild;
4. не делать новый density sample, GPU readback или root scan каждый кадр.

При hard cap `500k` стоимость одного byte/root — не более примерно `0.5 MB`.
Настройка края не меняет root identity, accepted count или Near/Mid/Far prefix.

## Порядок экспериментов

### A. Форма и дешёвая глубина — делать первой

- A/B ширины `0.0187 / 0.025 / 0.032` без увеличения joints.
- Заменить нынешний диапазон высоты `1..2×` на настраиваемый, например
  `0.65..1.4×`, и проверить несколько распределений.
- Добавить world-stable variation ширины около `0.85..1.2×`.
- На natural density edge A/B проверить минимальную высоту `0.35..0.55×`.
- Усилить texture contrast существующих прожилок.
- Добавить root AO/затемнение нижней трети и мягкую directional side shading.

Это должно дать большую часть глубины концепта без нового render pass.

Shading применяется к Base Texture/Gradient Fill до Wind Glow, Pressure, Island
Influence и Energy. Энергия и светящиеся кончики остаются яркими в тени. Направление и
цвет солнца приходят через узкий Grass lighting port с neutral fallback; Grass не
импортирует concrete MorphMesh или CloudField.

### B. Получение крупной тени мира

После приёмки A проверить чтение уже существующей Morph World Shadow map:

- не создавать новый light/map/cascade/renderer;
- при выключенных World Shadows возвращаться к neutral fallback без sampling;
- отдельно измерить 1-tap и 4-tap PCF;
- проверить отсутствие swimming, detached shadow и рассинхрона в `WORLD_SCROLL`;
- сохранить один appearance contract для ground и island grass.

Цель этого этапа — тени холмов, островов и крупных объектов на траве, а не чёткие
силуэты каждой отдельной травинки.

### C. Cast shadow от blades — только optional High/Cinematic

Текущая ширина листа заметно меньше texel существующей World Shadow map: при radius
около `36` и `1024²` один texel порядка `0.07 wu`, тогда как лист имеет ширину
`0.0187`. Полный дополнительный pass для сотен тысяч alpha-cutout instances дорог,
а результат может остаться размытым и нестабильным.

Если A–B недостаточны, эксперимент допускается только так:

- caster только для Near tiles;
- High/Cinematic opt-in; Balanced/Yandex/mobile default — Off;
- custom depth material использует те же wind/trail/interaction deformation,
  alpha cutoff, LOD coverage и fade, что color pass;
- общий shader source/compile define вместо независимой копии большого vertex shader;
- корректный per-tile shadow hook, а не предположение, что обычный `onBeforeRender`
  выполнится и в shadow pass.

## Архитектурный шов

`Grass.ts` находится в красной зоне более 3000 строк. Общий рефакторинг не входит в эту
задачу, но новая material/lighting/depth ответственность не должна увеличивать монолит.
Естественный шов — `GrassBladeMaterial.ts` и, только если понадобится этап C,
`GrassShadowMaterial.ts` с общими uniforms/deformation sources.

Config остаётся в `GrassConfig.ts`, metadata — в `GrassGuiMeta.ts`. Новая настройка не
создаёт top-level owner и не дублирует Density/Ground textures.

## Baseline и измерения

Для каждой фазы использовать одинаковые camera, time of day и Project Save. Перед A/B
зафиксировать:

- p50/p95 frame time;
- renderer calls и triangles;
- candidate/accepted/visible instances;
- layout rebuild counter;
- состояние World Shadows;
- скриншоты сверху, сбоку у земли и в быстром полёте.

Целевые границы:

- A/B не добавляет draw calls;
- дополнительная instance memory — не более `1 byte/root` для edge factor;
- фазы A и fake depth: p95 regression не более `10%` baseline;
- world-shadow receive: не более `15%` baseline;
- mobile Balanced: целевой p95 не выше `33.3 ms`;
- near caster принимается только если весь выбранный профиль остаётся в своём frame
  budget; одного красивого скриншота недостаточно.

## Приёмка

- Листья толще и их texture detail различим, но поле не превращается в широкие ленты.
- Natural density edge выглядит нерегулярно и приклеен к миру.
- Ни одна LOD/chunk/stream/window граница не читается через высоту.
- Root identity, accepted count и общий Near/Mid/Far prefix сохранены.
- Полёт камеры не увеличивает layout rebuild counter.
- Texture, Gradient Fill, Outline, wind, trail и Energy остаются согласованы.
- Ground и island grass используют единый appearance contract.
- Feature-off и D-off не создают sampling, pass или allocations.

## Запрещённые решения

- `castShadow` для всего поля до измеренного near-only эксперимента;
- второй shadow renderer, map, cascade или light;
- height taper по Near/Mid/Far, chunk или camera window;
- вторая Density/Ground texture;
- новый density sampler/root scan/GPU readback каждый кадр;
- больше joints, crossed cards или transparent blending без отдельного A/B;
- gameplay-состояние энергии внутри material/shadow code;
- изменение root allocation ради визуального края;
- незаметная смена публичного preset до сравнения и приёмки.

## Черновой prompt для будущего исследования

Этот prompt не является командой на реализацию. Его можно использовать только после
отдельного поручения пользователя.

> Исследуй `Grass Visual Depth` по этому документу. Перед работой полностью прочитай
> `RULES.txt`, `PROJECT_RULES.ru.md`, `GAME_VISION.ru.md`, `GRASS_TRAIL_RULES.md`,
> `GRASS_ROOT_DISTRIBUTION_RULES.md`, `GRASS_RENDER_EFFECTS_RULES.md` и
> `MORPH_ENVIRONMENT.md`. Не запускай/перезапускай dev server, build или watch; используй
> уникальный agent profile с MorphMesh + Grass + каноническим солнцем на уже запущенном
> target. Сначала сними одинаковый baseline и подтверди текущие RawShaderMaterial,
> w/h, stretch, joints, texture, borderHeightK и shadow facts. Реализуй и измерь только
> фазу A: варианты ширины/height distribution, stable width variation, natural density-
> edge taper через максимум один normalized byte/root, texture contrast, root AO и мягкую
> directional shading через neutral lighting port. Не меняй root identity/count, не
> уменьшай высоту на технических границах, не добавляй pass/caster и не увеличивай joints.
> Если пользователь отдельно подтвердит реализацию, вынеси material responsibility из
> `Grass.ts`, обнови профильные правила, сравни p50/p95,
> draw calls, memory, rebuilds и три одинаковых ракурса. После A/B отдельно предложи,
> но не смешивай в patch, фазу B получения существующей World Shadow map.
