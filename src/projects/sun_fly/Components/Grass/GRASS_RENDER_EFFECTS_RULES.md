# Grass Render Effects Rules

Этот контракт отвечает только за внешний вид уже размещённых травинок: Blade Renderer,
Outline, Grass Wind и цветовые надстройки. Он не владеет root distribution и не пишет
production trail-memory.

Соседние владельцы:

- `GRASS_ROOT_DISTRIBUTION_RULES.md` — canonical roots, Density/Ground masks, LOD и streaming;
- `../../GRASS_TRAIL_RULES.md` — contact producer, trail storage, timings, bend application и seed;
- этот файл — визуальное применение ветра и цвета в Grass material.

## 1. Blade Renderer и Outline

- `Blade Renderer` владеет geometry и одним явным Base Style:
  `Texture`, `Gradient Fill` или `Outline`.
- `Outline` является базовым типом Blade Renderer, а не Color Effect.
- Canonical config пока сохраняет `fill` и `outline.enabled`; UI обязан проецировать
  их в один выбор типа, а не показывать два конфликтующих toggle.
- Неактивные Gradient/Outline controls скрываются, но их значения сохраняются.
- Width и height остаются активными во всех трёх типах.
- Переключение Base Style не меняет roots, interaction atlas или Grass Wind.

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
3. `Island Influence` снижается под actual contact:
   `islandVisible = island * (1 - local)`.
4. Pressure/Island сводятся в один bounded-слой и один раз накладываются screen-композицией.

Правила:

- additive-сложение одинаковых цветов выше `1` запрещено;
- каждый слой обязан быть ограничен `0..1` до смешивания;
- выключение одного эффекта не сбрасывает и не перенастраивает остальные;
- `Ambient Pulse` использует собственное время и не называется физическим ветром;
- `Wind Glow` читает фазу и resolved Local/World/Blend activity после smoothing; Wind/Consumer `Off` даёт ноль;
- `Pressure Pulse` имеет два механизма одного owner-config (`pulse.mode`).
  `Press` (default) — состояние: цвет повторяет применённый изгиб (линейно
  отфильтрованный `B`) под гейтом фактического контакта из `A`, поэтому краска
  растёт с `open` и гаснет с `close` синхронно с позой; travel/fade/soft в этом
  режиме не участвуют и скрыты. `Impulse` — событие: разовый конверт по касанию,
  который читает actual-contact `peak/age` из `A`. В обоих режимах predictive
  front из `B` не запускает цвет: без фактического контакта краски нет;
- в `Impulse` тайминги конверта синхронизированы с памятью следа общим
  контрактом связанных чисел: `travel ↔ Timing/open`, `fade ↔ Timing/close`
  (`pulse.travel_link_open` / `pulse.fade_link_close`, по умолчанию включены).
  Ручная правка отвязывает число, `↺` восстанавливает связь; рассинхрон
  «прижимание vs заливка» проверяется графиками `bend applied` / `paint output`
  в Pressure Pulse `ⓘ` — обе кривые собираются с одних и тех же живых текселей;
- `Island Influence` читает готовое поле распространения и не ищет соседние roots в shader.

`Pressure Pulse` и `Island Influence` имеют разные цвета. Островной канал является
фоном: `islandVisible = island * (1 - local)`. Материал сводит их в один bounded-слой,
поэтому перекрытие не создаёт яркостный шов, а actual contact имеет приоритет.

## 4. TwinBake

Корневая структура Grass:

- `Blade Renderer` → `Geometry`, явный `Base Style` и только настройки активного типа;
- `Color Effects` → `Ambient Pulse (Legacy)`, `Wind Glow`, `Pressure Pulse`,
  `Island Influence`;
- `Interaction` → storage/contact/timing/debug;
- `Grass Wind` → только движение травинок от ветра.

`Island Influence` внутри `Color Effects` разделён Section Blade:

- `Propagation` — `radius`, `speed`, `life`;
- `Color Envelope` — `fade_in_time`, `end_falloff_width`, `release_time`;
- `Appearance` — собственные `color`, `mix`;
- `Connectivity & Grid` — production-mask threshold и плотность клеток;
- `Diagnostics` — ленивые runtime-метрики без повторения словаря полей.

Group Info объясняет поток данных и стоимость. Назначение каждого неочевидного control
живёт только в его Field Help; Section Blade имеет собственный локальный Reset.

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
- Sparse Contact Debug публикуется через стабильный `debugGizmoProvider`: point,
  core/soft bounds, forward/motion vectors и height/speed/pressure/close gauges
  используют только production runtime values. Dense tiles, roots и island records
  остаются WorldLayer/Debug Map backend и не превращаются в пообъектные scene gizmos.
- Contact-датумы разделены между двумя renderer-ами без дублирования. Общий
  scene host рисует sparse линии, reach-цилиндр и заполняемые шкалы; двухцветный
  градиентный Stamp gradient (диск фактической записи, front-сектор цветом
  упреждения) принадлежит `GrassInteractionContactDebugView` и живёт под тем же
  `Contact Footprint D`. Заливка — независимый канал легенды
  (`preview.contact_fill`), выключаемый и из агрегированной легенды корневого
  Grass `D`. После `setDebugGizmoHostAttached(true)` view скрывает только
  продублированные host-ом линии, но не заливку; без host view остаётся полным
  fallback. `D Off` не вызывает sampling surface и не собирает snapshot.
- `GRASS_DEBUG_COVERAGE` хранится рядом с Grass debug metadata и связывает поле,
  production consumer и фактический backend (`gizmo / map / dense`).

## 6. Проверка

- Base Style однозначно выбирает Texture, Gradient Fill или Outline и сохраняет неактивные значения.
- Включение/выключение любого Color Effect не меняет bend и root count.
- Одинаковый цвет Pressure + Island не даёт скачка яркости выше bounded результата.
- `front_fade > 0` может наклонить траву впереди, но Pressure/Island до actual contact там остаются нулевыми.
- Wind и все эффекты не увеличивают Grass layout rebuild counter.
- При выключенных `D` отсутствуют preview sampling и обновление debug canvas.
