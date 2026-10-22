# SunFly Debug Map Dock

Все runtime-карты в левом нижнем углу принадлежат одному `DebugMapDock`. Новый
источник регистрируется в реестре dock/provider API и не создаёт собственный
absolute-overlay, второй WebGL context или отдельный цикл обновления.

## Реестр карт

Dock содержит семнадцать самостоятельных карт со стабильными id и owner metadata:

- `World / Morph`;
- `Ground Height`;
- `Surface Object Records`;
- `Grass Density`;
- `Grass LOD Transition`;
- `Grass Contact Trail`;
- `Grass Island Influence`;
- `Tree Density`;
- `Tree LOD Records`;
- `World Wind Density`;
- `World Wind Vectors`;
- `Surface Resolved Wind`;
- `Grass Resolved Wind`;
- `Cloud Resolved Wind`;
- `Trees Resolved Wind`;
- `Cloud State`;
- `Hero Camera`.

Флаг карты хранится у фактического владельца. Нативные карты Dock
(`World / Ground / Grass / Grass LOD`) используют его собственный config; для внешнего
owner Dock не создаёт зеркальный debug-флаг. `Hero Camera` читает `Hero Camera → debug preview`,
`Grass Contact Trail` использует `Grass → Interaction → Pressure Pulse → D`, а
`Grass Island Influence` — sibling `Grass → Interaction → Island Influence → D`,
Surface Object Records — `MorphMesh.environment.scatter.map_debug_enabled`, Tree карты — отдельные
`density_debug` и `lod_map_debug` в `WorldVisualLab.trees`, все Wind карты — локальные
флаги `WorldWind.debug`, Cloud — `CloudField.state_field.debug_map_enabled`.
Старый `CloudField.state_field.debug_map_size` остаётся только внутренним fallback
совместимости и не показывается в GUI: пользовательский размер принадлежит Dock.

2D map-флаг и 3D world-debug одного владельца независимы. В частности, Grass Density,
Grass LOD Transition, Grass Contact Trail и Grass Island Influence не включают Grass chunk trace, Tree LOD Records не включает Tree chunk trace, а
Surface Object Records не включает Surface Object chunk trace. Обратной связи тоже
нет: 3D trace не меняет содержимое соседней 2D-карты владельца.

Если owner-флаг включён, но production-источник выключен или недоступен, карта не
исчезает молча: tab блокируется с причиной, а Stack показывает placeholder. Выключенный
owner-флаг означает выключенную карту, а не ошибку источника.

## Добавление карты или provider

1. Создать стабильные `id`, English primary name, owner metadata и тип `CPU / GPU`; сложное назначение объяснить по-русски в owner `GuiMeta`/`ⓘ`.
2. Флаг видимости хранится в debug-config фактического owner и сохраняется его обычным path. Dock, Quick `DBG` и provider не создают mirror-флаг.
3. Provider читает production sampler, texture, retained records или renderer state. Создавать вторую density/height map, второй physics source или readback только для красивого debug запрещено.
4. Объявить availability отдельно от enabled. Если owner/source выключен или ещё не подключён, вернуть понятную причину; tab/Quick control остаётся disabled, а не исчезает.
5. Зарегистрировать definition/provider в едином Dock и переиспользовать его viewport/update rate. Для GPU-карты использовать выданный viewport/scissor; отдельный WebGL context и цикл запрещены.
6. Добавить в Quick `DBG` отдельную именованную кнопку `2D`/`GPU` и точный target ID canonical map input. Независимая 3D trace получает собственную кнопку `3D` и другой target; одна не включает другую.
7. Если карта имеет независимо выключаемые цветовые каналы, использовать owner `DebugLegendItem.channel` и общие color tokens. Quick accent, Dock legend и renderer читают те же tokens.
8. Сохранить disposer navigation target/provider registration и освободить его вместе с owner. После пересоздания GUI старая ссылка не должна закрывать Quick panel или обращаться к уничтоженному API.
9. Проверить `Tabs / Stack / Overlay`, unavailable placeholder, 2D/3D независимость, точный `↗`, сохранение после reload и нулевой sampling/update cost при выключенной или невидимой карте.

## Layout

- `Tabs` показывает одну включённую доступную карту. Клик по DOM-tab меняет `active` и
  сохраняет выбор.
- `Stack` показывает отдельную панель для каждой включённой карты. Недоступная включённая
  карта остаётся отдельной панелью с пояснением.
- `Overlay` использует один квадратный world-xz viewport: доступные CPU-карты
  накладываются, а `Cloud State` может быть GPU-базой. `Hero Camera` является
  screen-preview и доступна только отдельно в `Tabs`/`Stack`; смешивать экранные UV с
  мировыми XZ запрещено.
- В `Tabs` компактная вертикальная owner-группа слева от viewport всегда перечисляет
  весь реестр. Выключенные/недоступные элементы disabled и содержат причину в tooltip.
- В `Overlay` над viewport находится одна компактная горизонтальная строка только для
  карт с включённым owner-флагом. Включённая, но временно недоступная карта остаётся
  disabled с причиной; выключенные owner-карты скрыты. При нехватке ширины строка
  прокручивается горизонтально без переноса.
- В Overlay каждая CPU-карта имеет собственную прозрачность. GPU viewport является
  единственной непрозрачной базой; его opacity-slider скрыт, пока shader владельца не
  поддерживает корректное alpha-composite. Прозрачность CPU-карты сохраняется по её id
  в конфиге проекта и восстанавливается после повторного включения и reload.
- Если provider подтверждает одинаковый composite-key двух CPU-каналов, Overlay рисует
  только один представитель и помечает второй как связанный. Tabs/Stack сохраняют обе
  самостоятельные карты для сравнения; availability этим не подменяется. Если active
  указывал на связанную копию, remap на представителя сохраняется сразу.
- `legend` больше не рисуется поверх карты. Названия карт и owner Info являются
  контрактом объяснения каналов.

## CPU и GPU

- CPU-карты используют Canvas2D и уже существующие CPU samplers/data. Частота ограничена
  общим `update_hz`; закрытые или невидимые карты не перерисовываются.
- `World / Morph` показывает опубликованный height-atlas, chunk/LOD и hero/camera.
  Atlas — tiled ring (`slot = chunk mod (window + 1)`, запасной slot, дублированные
  границы tile), поэтому Dock **не читает `image.data` линейно**, а берёт значение
  через owner-sampler `WorldField.sampleSurfaceTextureNormalizedAtField` — тот же
  ring-decode, что в `displace_text.glsl`. Линейное чтение давало масштаб `(n+1)/n`
  и циклический сдвиг тайлов после пересечения чанка (исправлено 22.10.2026).
  `null` от sampler (atlas не опубликован/неполон/точка вне окна) рисуется как
  нейтральный фон, а не как плоскость.
- `Ground Height`, `Grass Density` и `Tree Density` читают production samplers. Они не
  создают debug-only texture или вторую density map.
- `Grass LOD Transition` читает фактические retained tile, их Near/Mid/Far band,
  production LOD MotionCurve и внешний stream-fade. Цвет обозначает band, яркость —
  долю проявленных roots, прозрачность — готовность streamed edge. Карта не создаёт
  дополнительную геометрию и доступна только при активном Grass Camera Tile renderer.
- `Grass Contact Trail` читает production trail atlas: применённый trail, сохранённый
  pressure, fresh-contact и короткий локальный Pressure Pulse. Поверх карты рисуются
  фактическое trail-окно, границы его WorldField-чанков и текущий contact radius. Она не включает Island.
- `Grass Island Influence` читает production propagation field и ту же effective
  Density × Ground Mask. Debug reachable-компонента существует только при включённом
  owner `D`; поверх карты рисуются propagation-чанки, seed и radius. Active-яркость
  усредняет тот же tip-to-base fill, который читает shader. Выключенный Island освобождает production texture/arrays.
- `Surface Object Records` обходит существующие retained chunk records и их реальные
  generation points без второго sampler или второй карты материала.
- `Tree LOD Records` показывает фактические Near/Mid/Far/Preload records и candidates
  только работающего Tree layer; 3D chunk trace имеет другой флаг.
- `Cloud State` и `Hero Camera` остаются GPU-only без readback. Их viewport/scissor
  выдаёт dock, но только Cloud State участвует в общем world-xz Overlay.
- Прозрачный decoration canvas добавляет на world-карту `N/S/E/W`, Hero, Camera и
  направление активного Sun. Он не выполняет sampling и может обновляться каждый кадр.

## Wind maps

`world-wind` — backward-compatible provider с optional channel contract:

- `Wind Density` вызывает provider с `channel = density` и рисует детерминированные
  точки, вероятность которых равна реальному `density01` выбранного slice;
- `Wind Vectors` вызывает provider с `channel = vectors` и рисует выбранный
  Base/Volume/Resolved/Difference вектор;
- движущийся flow-marker внутри `Wind Vectors` использует persistent integrated
  debug-clock; изменение текущей скорости, направления, Blend или marker-speed влияет
  только на следующий шаг и не пересчитывает накопленную фазу;
- оба канала включаются независимо и не зависят от сценовых `Scene Vectors`;
- `Surface / Grass / Cloud Resolved Wind` вызывают тот же consumer resolver с реальным
  local-входом владельца и выбранным `Off / Local / World / Blend`; Surface/Grass
  используют высоту поверхности, Cloud — фактическую высоту облачного слоя;
- `Trees Resolved Wind` присутствует в реестре, но возвращает unavailable reason, пока
  Tree renderer фактически не подключит consumer `trees`; рисовать фиктивный ветер
  деревьев запрещено;
- points/size/opacity/jitter, map vector scale и flow-marker speed принадлежат
  `WorldWind.debug`; density кодируется количеством одинаковых точек;
- sample grid и hashes используют глобальные logical cell id, поэтому при сдвиге
  viewport сохраняются identity точек и индивидуальные offsets маркеров;
- выключенный World Wind возвращает availability reason, поэтому включённая карта видна
  как недоступная и не запускает sampling.

## Пространство, навигация и стоимость

- Все world-xz карты используют единый field-space center/span и `fieldToMap`. Cloud
  State получает тот же center/span через GPU UV-window; отдельного масштаба у него нет.
- Нижний scaler, `+ / -`, wheel и touch-pinch меняют один `world_zoom` для всех
  world-xz карт. Slider логарифмический: одинаковая длина drag даёт одинаковое
  относительное изменение масштаба на близком и дальнем краю. Компактная группа
  `C | Hero | Camera | World | Free` выбирает только `follow_target` центра viewport и не меняет физический
  travel mode; span подписан в chunks и world units. Максимальное приближение
  ограничено динамическим span размера текущего персонажа, а не константой Bird.
- В режиме `Map` drag меняет только field-space center и автоматически переводит follow в
  `Free`; drag не пишет в WorldField и Hero.
- Активный `Map` выделяется зелёным как безопасный свободный режим и двигает
  только viewport. Основная соседняя команда `⌖ HERO` включает один
  `HeroPlacementEditor` общего `BaseApp.editableTransformHost`; drag общего
  TransformControls-гизмо в карте редактирует XZ того же canonical target,
  который в сцене редактируется по XYZ. Обычный Map drag остаётся viewport pan.
  Правая кнопка над world-xz картой всегда временно панорамирует только viewport
  и не открывает browser context menu.
- `⌖ HERO` вызывает `SunFlyApp.moveHeroInWorld(...)` напрямую: placement минует
  `HeroDebugTravelQueue`, speed limiter/remainder и не создаёт `WORLD_SCROLL`.
  Paused использует editor tick при simulation delta `0`; release оставляет
  Hero точно в target без placement-derived inertia.
- Raw `HERO_MOVE` / `WORLD_SCROLL` и `↺` reset находятся только в collapsed
  `Legacy Travel Modes`. Там Dock по-прежнему выдаёт однокадровую XZ-дельту,
  `HeroMotion` расходует её по speed/substep budget, а reset гасит
  pointer/pending input, возвращает Hero в spawn и обнуляет travel-offset.
  Legacy-команды не являются основным перемещением.
- `1:1` возвращает zoom и follow к Hero, не меняя Hero/World runtime.
- Центр viewport обновляется каждый кадр с небольшой dead zone и плавным follow.
  Тяжёлые samplers продолжают работать на `update_hz`: CPU-карта рисуется в overscan
  cache, а видимое окно между sampling-шагами только дешёво сдвигает/crop-ит cache.
- Каждая definition содержит `coordinateSpace` и точный `settingsTarget`. Owner Links и
  Quick `↗` открывают canonical input владельца, а не приблизительную соседнюю папку.
- Размер canvas меняется только при изменении `size`; ImageData переиспользуется.
- Availability каналов и отрисовка ограничены одним `update_hz`; при выключенном dock
  update сразу завершается и не опрашивает владельцев. Cooldown `update_hz` — UI-cadence:
  он уменьшается по большему из simulation delta и wall-clock delta (cap 1 с), поэтому в
  Map Editor `simulation = paused` (`frameDelta = 0`) карты и их availability продолжают
  обновляться, а выключение owner-флага из Quick убирает панель без сброса cooldown.
- Один provider draw выполняется только для видимого channel и не вызывается при
  выключенном owner-флаге или недоступном источнике.
- Debug Map не участвует в production physics и не имеет per-frame polling Tweakpane.
  Каждый кадр разрешены только дешёвые viewport/crop/decorations для плавного движения.

## Контракт будущих 2.5D и 3D видов

- Текущий production-viewport остаётся `top-xz`. Боковые виды добавляются как явные
  проекции `profile-xy` и `profile-zy`, а не как изменение знаков в текущей XZ-математике.
- Provider объявляет поддерживаемые проекции и height/slice contract. Если production-данных для
  профиля нет, Dock показывает unavailable reason; он не строит фиктивную 3D-карту.
- Hero, Camera, chunk bounds, Sun, cloud/wind samples и другие anchors проецируются одним
  общим projector API; каждый owner не пишет собственную версию мировых осей.
- Полноценный 3D-preview должен использовать viewport/scissor основного `WebGLRenderer`, ту же scene
  и тот же render loop. Второй renderer, canvas, WebGL context или `requestAnimationFrame` для Debug Map запрещены.
