# MorphMesh Environment

`MorphMesh > Environment (SeedThree)` — opt-in слой окружения поверх существующего
`WorldField`. Корневой `enable` и все тяжёлые подсистемы выключены по умолчанию,
поэтому старые пресеты продолжают использовать прежнюю формулу высоты, материал,
ветер травы, небо и renderer shadow state.

## Контракт

- `terrain.enabled` добавляет детерминированные domain-warp и
  macro/hills/ridge/detail слои. Результат всё равно сначала попадает в chunk-data
  `WorldField`, а уже затем читается героем, MorphMesh, травой и debug.
- `material.source = environment` лениво загружает три PBR-слоя выбранной темы.
  Доступны пять temperate и три desert темы; переключение темы пересоздаёт только материалы поверхности;
  настройка tiling/blend меняет uniforms. `global texture scale` пропорционально
  масштабирует Ground/Transition/Rock и macro-patch; базовые размеры слоёв
  задаются в физических метрах. UV материала движутся вместе с world flow через
  отдельную непрерывную фазу. Дискретный offset окна height-map в них не
  используется, поэтому recycle чанка не создаёт скачка или шва.
- Общий `Morph Mesh > opacity` управляет и legacy, и Environment PBR. Для
  прозрачного PBR depth-only маска отключается, иначе она визуально перекрывала
  небо и создавала впечатление, что alpha не применяется. Environment использует
  отдельный alpha-uniform и при editor fade ограничивает HDR radiance перед
  смешиванием: яркое солнце больше не превращает малую alpha в белую дымку на
  чёрном SkyBox; CloudField продолжает композититься за поверхностью.
- PBR-грунт не наследует legacy metalness. Как в локальном SeedThree terrain,
  `metalness = 0`, а `roughness floor` по умолчанию равен `0.88`; roughness-map
  добавляет вариацию, но не делает землю полированной.
- `scatter.enabled` добавляет инстансированные камни, desert shrubs и temperate
  ground cover. Распределение детерминировано seed и chunk coordinates, фильтруется
  по уклону и имеет отдельные near/mid/preload radius и density. Mid/preload
  переиспользуют один заранее подготовленный chunk record; границы LOD проходят
  через shrink + dither fade без пустого кадра. Растительные карточки используют
  тот же Morph wind.
- `scale` калибрует окружение относительно птицы: по умолчанию одна единица мира
  равна 0.1 м (длина колибри). Опциональная 10-сантиметровая линейка отображается
  рядом с героем; общий object scale не меняет размер самого MorphMesh.
- `wind.enabled` может временно передать единые direction/speed/strength траве и
  direction/speed облакам. При выключении Grass снова читает собственный preset,
  а CloudField восстанавливает значения, активные до синхронизации.
- `sun.enabled` создаёт один `DirectionalLight`, следующий за игровой камерой.
  Направление берётся из Morph manual controls или из Cloud timeline.
  Shadows включаются отдельно; MorphMesh сохраняет и восстанавливает прежнее
  состояние `renderer.shadowMap`. Поверхность и opt-in scatter подключены к теням;
  у scatter cast shadows имеет отдельный выключенный по умолчанию флаг.
- Настройки сохраняются внутри `morphMesh_config.environment` со
`schema_version: 3`. Конфиги Grass и CloudField не перезаписываются синхронизацией.

Готовые `Temperate balanced` и `Desert balanced` атомарно включают terrain, PBR
material, соответствующий biome scatter, wind sync и sun, но оставляют shadow map выключенной. Корневой
`Environment > enable` также сразу активирует текущий полный стиль без
дополнительного нажатия Template. `Legacy / all off` одним
действием возвращает полностью совместимый режим.

## Производительность

- При выключенном корневом флаге нет загрузки PBR/scatter textures, нового света,
  shadow map или дополнительных вычислений высоты.
- После выключения Environment/material или смены biome старые PBR textures
  освобождаются из GPU-кеша; повторная активация загружает нужный biome заново.
- Terrain material использует существующие Near/Mid/Far sectors и одну группу
  общих WorldField uniforms; отдельный streaming-runtime не создаётся.
- Scatter выключен вместе с Environment по умолчанию. После активации persistent
  pool строит `InstancedMesh` только для активных Near/Mid и невидимого preload
  кольца; при движении карты общие texture/material/geometry не освобождаются.
- Shadow map по умолчанию выключена. Размер и радиус задаются явно в GUI.
- Изменение height-параметров пересобирает chunk-data по state key; обычный кадр
  переиспользует чанки и surface texture.

## Источник

Идеи biome-слоёв, процедурного terrain и исходные PBR textures адаптированы из
[SkyeShark/SeedThree](https://github.com/SkyeShark/SeedThree), локальная ревизия
`3a1b511ebb891cb2274ac1b1fbad4fd22d48d5ad`, лицензия MIT.
Точный список файлов и ссылка на локальный источник находятся в
`public/assets/sun_fly/environment/seedthree/SOURCES.md`; копия лицензии — рядом в
`SEEDTHREE_LICENSE.txt`.
