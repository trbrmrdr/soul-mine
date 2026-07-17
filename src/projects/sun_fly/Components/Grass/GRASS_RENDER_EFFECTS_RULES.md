# Grass Render Effects Rules

Этот контракт отвечает только за внешний вид уже размещённых травинок: Blade Renderer,
Outline, Grass Wind и цветовые надстройки. Он не владеет root distribution и не пишет
production trail-memory.

Соседние владельцы:

- `GRASS_ROOT_DISTRIBUTION_RULES.md` — canonical roots, Density/Ground masks, LOD и streaming;
- `../../GRASS_TRAIL_RULES.md` — contact producer, trail storage, timings, bend application и seed;
- этот файл — визуальное применение ветра и цвета в Grass material.

## 1. Blade Renderer и Outline

- `Blade Renderer` владеет шириной, высотой, fill и базовыми bottom/top цветами.
- `Outline` является альтернативным типом Blade Renderer, а не цветовым эффектом.
- При включённом Outline значения fill/bottom/top сохраняются, но их controls визуально
  блокируются, потому что материал использует outline color/glow.
- Width и height остаются активными в обоих типах рендера.
- Переключение Outline не меняет roots, interaction atlas или Grass Wind.

## 2. Grass Wind

- Canonical художественные параметры живут только в `tree.wind`: `enabled`, Local
  direction/physical speed, phase scale, bend gain, variation, wave scale и smoothing.
- `uTest_1/2/3`, `wind_wave_scale`, `noise_bias` и `flowMul` допускаются только как
  migration aliases и не возвращаются в нормализованный config.
- `Local` сохраняет Grass/Surface вход, `World` читает resolved World Wind, `Blend`
  соединяет их по consumer mix, `Off` даёт нулевую скорость и изгиб.
- Physical speed интегрирует непрерывную фазу. Direction, speed, bend и wave scale
  сглаживаются экспоненциально и не входят в root/layout key.
- Wind-domain использует тот же WorldField shift, что и canonical roots. Отдельный
  parallax/world-follow multiplier запрещён: он создаёт скольжение волны по траве.
- `bend_gain` ограничен 60 градусами. `variation` меняет только локальную
  неравномерность, а технический `noise_bias` не является художественной настройкой.

## 3. Color Effects

Цветовые слои являются надстройками над текущим Blade Renderer и никогда не меняют
геометрию, physics, root layout или production trail:

1. `Ambient Pulse (Legacy)` подмешивается обычным bounded mix к базовому цвету.
2. `Wind Glow` накладывается screen-композицией с коэффициентом `0..1`.
3. `Pressure Pulse` и `Island Influence` сначала объединяются bounded union:
   `contact = 1 - (1 - local) * (1 - island)`.
4. Общий contact-слой один раз накладывается screen-композицией.

Правила:

- additive-сложение одинаковых цветов выше `1` запрещено;
- каждый слой обязан быть ограничен `0..1` до смешивания;
- выключение одного эффекта не сбрасывает и не перенастраивает остальные;
- `Ambient Pulse` использует собственное время и не называется физическим ветром;
- `Wind Glow` читает реальную фазу ветрового изгиба и выключается вместе с Wind;
- `Pressure Pulse` читает production `peak/age`, но не создаёт вторую contact map;
- `Island Influence` читает готовое поле распространения и не ищет соседние roots в shader.

## 4. TwinBake

Корневая структура Grass:

- `Blade Renderer` → blade size/colors и вложенный `Outline`;
- `Color Effects` → `Ambient Pulse (Legacy)`, `Wind Glow`, `Pressure Pulse`,
  `Island Influence`;
- `Interaction` → storage/contact/timing/debug;
- `Grass Wind` → только движение травинок от ветра.

У каждой самостоятельной сохраняемой группы есть локальный Reset. Header Enable является
единственным каноническим переключателем группы. `D` включает только принадлежащую группе
диагностику и не включает сам эффект.

## 5. Debug и производительность

- Существующие Contact Trail и Island Influence каналы остаются в общем Debug Map Dock.
- Тяжёлый Interaction preview plane остаётся отдельным явным debug-режимом; заменять или
  автоматически включать его world-space линиями запрещено.
- World-space Contact Footprint debug переиспользует один набор line geometry/material и
  не создаёт canvas, renderer или update loop.
- Метрики Pressure/Island собираются только при раскрытом локальном Info.
- Выключенный Island Influence освобождает полноразмерную texture и рабочие arrays,
  оставляя только `1x1` fallback.

## 6. Проверка

- Outline блокирует только fill/bottom/top, сохраняя их значения.
- Включение/выключение любого Color Effect не меняет bend и root count.
- Одинаковый цвет Pressure + Island не даёт скачка яркости выше bounded результата.
- Wind и все эффекты не увеличивают Grass layout rebuild counter.
- При выключенных `D` отсутствуют preview sampling и обновление debug canvas.
