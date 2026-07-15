# CloudField

`CloudField` — единственный владелец экранных облаков, дневного/ночного неба и
солнечной траектории SunFly. Система остаётся одним screen-pass и не создаёт
собственный spatial/chunk runtime поверх `WorldField`.

## Режимы и возврат к стабильному виду

- Стабильный screen-pass не удаляется. При выключенном volume experiment он
  использует сохранённые stable `altitude / height / haze` и прежний алгоритм
  raymarch.
- Экспериментальные профили `Both / Above / Below / Island` хранят собственные
  `altitude / height / haze`. Переключение профиля не должно перезаписывать
  stable-настройки. Для `Island` эти же controls имеют surface-relative смысл:
  `altitude` — зазор под Morph cap, `height` — глубина нижнего объёма.
- `Above` и `Below` являются side-gate верхнего cloud slab, а не отдельными
  наборами облаков. Пока камера находится внутри slab, обе стороны сохраняются,
  чтобы объём не исчезал во время пролёта; поэтому FPS внутри слоя может быть
  одинаковым у `Both / Above / Below`.
- Island-ветка является отдельным opt-in shader interval. Выключение общего
  volume experiment обязано исключать experimental variant-код и возвращать
  прежний результат screen-pass.

## Island underside

- Верхняя крышка острова уже принадлежит `MorphMesh`. CloudField не создаёт её
  копию и не генерирует новый mesh.
- Нижний облачный объём читает существующие `WorldField.heightTexture` и
  `Ground Height Mask`, которые публикует Morph Terrain Alpha. Новая CPU-карта,
  render target, texture upload или cloud chunks запрещены.
- Проверка границ height texture и Ground Height Mask выполняется до дорогого
  noise/raymarch. За пределами texture window выборка отклоняется или плавно
  гасится; clamp-повтор края запрещён.
- Верхний slab и Island underside трассируются как независимые интервалы и
  композитятся ближний-к-дальнему. При overlap верхний слой владеет общей частью,
  а обе непересекающиеся Island-части сохраняются. Нельзя маршировать overlap
  дважды или соединять слои через пустое пространство.
- Island допускается только с depth-writing Morph cap (`Masked`, opaque или
  depth-safe dither). `Soft preview` не пишет надёжную глубину, поэтому safety
  gate блокирует Island. Если mask/depth-cap недоступны, `Island only` выдаёт
  пустой cloud buffer и не маскируется обычным верхним slab.

## Цвет и свет

- CloudField хранит одну каноническую дневную/ночную cloud palette. Stable и
  experimental shader paths читают её, а старые `color_low / mid / high`
  используются только для миграции сохранений.
- Цвета облаков не принадлежат профилям `Both / Above / Below / Island`:
  профиль меняет геометрию слоя, а палитра применяется ко всем типам.
- CloudField является владельцем направления, видимого цвета и интенсивности
  солнца. Тот же runtime передаётся MorphMesh; второй ручной азимут/высота/цвет
  в World Shadows не создаётся.
- MorphMesh владеет `DirectionalLight`, shadow map и shadow camera только как
  потребитель CloudField sun runtime. Его GUI настраивает тени, не солнечную
  траекторию.

## SkyTime и debug

- Один `evaluateCloudFieldSkyTime(...)` задаёт направление shader-солнца,
  MorphMesh light, marker и solar spline. Альтернативная debug-формула запрещена.
- World debug показывает сферу вокруг героя, толстую полную 24-часовую
  траекторию и marker текущего часа. Геометрия пути пересобирается только при
  изменении его параметров; при выключенном `D` нет per-frame rebuild.
- Все новые controls следуют `TWEAKPANE_INFO_RULES.md`: локальный Info, header
  Enable/Debug, `DebugLegendItem` с независимыми channel и Reset in-place.

## Производительность

- `Both / Above / Below` экономят GPU только когда камера полностью находится
  на отсекаемой стороне slab. Внутри слоя одинаковый FPS является ожидаемым.
- Island даёт экономию, когда Ground Height Mask оставляет мало занятых
  пикселей и bounds/mask отбрасываются до noise. Пустая маска должна почти сразу
  завершать Island-ветку.
- Дополнительная постоянная GPU-память Island v1 — только uniforms и shader
  variant; существующие height/mask textures переиспользуются.
- Debug sphere/path и Island experiment выключены по умолчанию. Они не должны
  менять stable pixel path, аллоцировать кадр-за-кадром или запускать CPU readback.
