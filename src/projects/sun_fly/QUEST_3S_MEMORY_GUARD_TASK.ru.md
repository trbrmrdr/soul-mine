# Quest 3S WebXR memory guard task

## Цель

Сделать режим `Sun-Flye` безопасным для Meta Quest 3S в браузерном WebXR:

- не давать проекту стартовать с заведомо тяжёлыми сохранёнными настройками;
- до создания тяжёлых объектов применять Quest-профиль качества;
- показывать в Tweakpane отдельное окно с оценкой памяти, FPS и причинами риска;
- предупреждать при редактировании деревьев, травы, частиц, чанков и visual lab;
- при входе в VR снижать framebuffer/эффекты так, чтобы шлем не зависал;
- оставить desktop/browser режим без потери текущей архитектуры.

## Короткий вывод

Да, базовую защиту можно сделать прямо в браузере. Браузерный WebXR может:

- определить Quest/VR-запуск по user agent, URL-профилю и активной XR-сессии;
- заранее зажать сохранённые параметры мира;
- поставить меньший XR framebuffer scale до старта XR-сессии;
- включить foveation;
- отключить composer/postprocessing в XR;
- считать свои CPU/GPU оценки по нашим массивам, текстурам и instance-count;
- показывать `renderer.info` и WebGL caps;
- ловить `webglcontextlost` и переводить проект в safe-профиль после перезагрузки.

Но браузер не может надёжно сказать: "сейчас у Quest свободно N MB GPU памяти". Поэтому guard должен быть не точным системным монитором, а консервативным бюджетом проекта.

PC render через Steam Link / Meta Link / native SDK - отдельная архитектура. Там рендер идёт на Windows GPU и стримится в шлем. WebXR в Quest Browser - это standalone render внутри шлема, и его надо оптимизировать как мобильный VR.

## Почему сейчас есть риск падения

В проекте уже есть `applyLowMemoryWorldFallback()` в `config.ts`, но он вызывается реактивно: в `Sun-FlayApp` тяжёлые объекты сначала создаются, и только если JS поймал `out of memory`, настройки немного режутся.

Для Quest это поздно. При большом GPU allocation браузер или WebGL-контекст могут быть убиты без нормальной JS-ошибки.

Основные опасные места:

- `BaseApp` ставит `renderer.setPixelRatio(window.devicePixelRatio)` без Quest clamp.
- `WorldField.updateSurfaceTexture()` строит текстуру поверхности размером `(ch_size * chunkResolution + 1)^2`.
- `WorldField` GUI разрешает `ch_size` до `31`, `chunkResolution` до `512`.
- `MorphMesh` создаёт отдельные `CustomPlaneGeometry` на каждый сектор видимой поверхности.
- `MorphMesh` GUI разрешает `ch_size` до `31`, `centerResolution` до `300`, `outerResolution` до `200`.
- `Grass` может хранить сотни тысяч инстансов и Float32 trail atlas.
- `Particle` GUI разрешает `count` до `1e6`.
- `WorldVisualLab` разрешает clouds до `5000`, dust до `20000`, jellyfish до `64`, trees до `1000`.

Пример риска: `WorldField` при `ch_size=31` и `chunkResolution=512` получает ширину текстуры `15873`. Только CPU/GPU данные поверхности могут уйти в гигабайты. Quest до такого состояния лучше вообще не доводить.

## Что можно измерять в браузере

Надёжно:

- `renderer.info.memory.geometries`;
- `renderer.info.memory.textures`;
- `renderer.info.programs.length`;
- `renderer.info.render.calls / triangles / points`;
- WebGL caps через `gl.getParameter`, например `MAX_TEXTURE_SIZE`, `MAX_RENDERBUFFER_SIZE`, `MAX_SAMPLES`;
- факт потери контекста через `webglcontextlost`;
- наш собственный estimate по формулам ниже.

Ограниченно:

- `performance.memory` можно показывать только как optional Chromium debug metric. Он non-standard/deprecated и не должен быть основой логики.

Нельзя надёжно:

- получить полный свободный VRAM/RAM budget Quest Browser;
- узнать, сколько памяти забрали OS, passthrough, браузер и WebXR runtime;
- гарантировать, что Android не убьёт вкладку при резком allocation spike.

## Архитектура guard

Новые модули:

```text
src/projects/sun_fly/QuestMemory/QuestRuntimeProfile.ts
src/projects/sun_fly/QuestMemory/QuestMemoryEstimator.ts
src/projects/sun_fly/QuestMemory/QuestMemoryGuard.ts
src/projects/sun_fly/QuestMemory/QuestMemoryGuardPanel.ts
```

### QuestRuntimeProfile

Отвечает только за выбор профиля:

- `desktop` - обычный режим;
- `quest-safe` - жёсткий standalone Quest WebXR;
- `quest-balanced` - позже, когда safe стабилен;
- `quest-debug` - safe + расширенные мониторы.

Источники выбора:

- `?questProfile=quest-safe`;
- `navigator.userAgent` содержит Quest/Oculus Browser;
- пользователь нажал WebXR enter;
- предыдущий запуск потерял WebGL context и записал аварийный флаг.

### QuestMemoryEstimator

Чистые функции без доступа к Three scene. На вход получают текущие конфиги, на выход отдают:

```ts
type QuestMemoryEstimate = {
  totalBytes: number;
  level: "green" | "yellow" | "red";
  items: Array<{
    key: string;
    label: string;
    bytes: number;
    reason: string;
  }>;
};
```

Базовые формулы:

- `WorldField surface`: `width = ch_size * chunkResolution + 1`, budget примерно `width * width * 12`.
- `Grass trail atlas`: `resolution * resolution * 16` CPU + примерно столько же GPU для `FloatType RGBA`.
- `Particle geometry`: `count * (3 + 1 + 1 + 1) * 4 + count * 4`.
- `MorphMesh geometry`: сумма по секторам `resolution^2 * vertexAttributeBudget`.
- `WorldVisualLab`: count-based estimate для clouds/dust/trees/jellyfish + texture estimate.

Это не точный VRAM, а наш внутренний safety budget, чтобы не создавать заведомо опасные массивы.

### QuestMemoryGuard

Запускается до `_make_object()` в `Sun-FlayApp`.

Задачи:

- прочитать сохранённые настройки;
- посчитать estimate;
- если профиль `quest-safe`, применить hard caps до создания `WorldField`, `MorphMesh`, `Grass`, `Particle`, `WorldVisualLab`;
- сохранить snapshot исходных authoring-настроек под отдельным ключом;
- в обычном desktop режиме ничего автоматически не резать.

Первый вариант может писать effective safe-значения в текущие storage keys, потому что текущие constructors сами читают `options.Read(...)`. Чтобы не терять авторские настройки, перед записью нужен snapshot и кнопка restore.

Долгосрочно лучше разделить:

```text
authoring config -> runtime effective config -> constructors
```

Тогда Quest сможет запускаться с урезанным effective config, а редакторские сохранения останутся нетронутыми.

### QuestMemoryGuardPanel

Отдельная папка в Tweakpane:

```text
Quest Guard
  profile
  active
  estimated MB
  pressure: green/yellow/red
  last clamp reason
  fps avg/min
  frame ms avg/max
  renderer textures/geometries/programs
  render calls/triangles/points
  WebGL max texture/renderbuffer/samples
  world surface texture size
  morph chunks/resolution
  grass count/trail atlas
  particles top/bottom count
  visual lab counts
  Apply safe now
  Restore authoring snapshot
  Save Quest safe default
  Export diagnostics
```

Панель должна быть видна при `hasDebug` или `?questGuardPanel=1`. На Quest её лучше держать свернутой, потому что сама debug UI тоже стоит FPS.

## Safe caps v1

Стартовые консервативные лимиты для `quest-safe`:

```text
renderer pixel ratio: <= 1
XR framebuffer scale: 0.7-0.8, обязательно до старта XR-сессии
XR foveation: 1
composer/postprocessing in XR: off

WorldField:
  ch_size <= 7
  chunkResolution <= 48

MorphMesh:
  ch_size <= 7
  ch_size_c <= 3
  centerResolution <= 96
  outerResolution <= 32

Grass:
  enabled can stay true
  ch_size <= 7
  ch_size_c <= 3
  prt_grass <= 120000
  prt_grass_out <= 40000
  interaction.resolution <= 256

Particle:
  count top <= 8000
  count bottom <= 4000
  ch_size <= 7

WorldVisualLab:
  clouds.count <= 160
  clouds.surface_resolution <= 32
  clouds.volume_steps <= 3
  dust.count <= 1500
  trees.count <= 40
  jellyfish.count <= 8
  jellyfish.physical_glass = false
```

Эти числа не финальные. Они нужны, чтобы шлем перестал падать. После стабильного запуска можно поднимать каждую группу отдельно.

## Runtime degradation

После запуска guard не должен резко пересоздавать весь мир каждый кадр. Нужна ступенчатая деградация:

1. Если XR активен - composer off, framebuffer safe, foveation max.
2. Если средний кадр хуже целевого FPS 3-5 секунд:
   - снизить clouds volume/detail;
   - снизить dust count на следующем rebuild;
   - выключить outline/expensive glass;
   - снизить grass trail resolution;
   - снизить particle count на следующем rebuild.
3. Если пойман `webglcontextlost`:
   - `event.preventDefault()`;
   - записать аварийный флаг `quest_guard_context_lost`;
   - показать сообщение в DOM;
   - при следующем запуске включить `quest-safe` до создания мира.

## Порядок реализации

1. Добавить `QuestMemoryEstimator` и unit-like smoke через простые config fixtures.
2. Добавить `QuestRuntimeProfile` и URL flags:
   - `?questProfile=quest-safe`;
   - `?questGuardPanel=1`;
   - `?questGuardOff=1`.
3. Добавить `QuestMemoryGuard.applyStartupProfile()` до `_make_object()` в `Sun-FlayApp`.
4. Добавить hard caps v1 и snapshot исходных настроек.
5. Добавить `QuestMemoryGuardPanel` в `initGUI`.
6. Добавить WebGL caps/renderer info monitors.
7. Добавить `webglcontextlost/webglcontextrestored` обработчики.
8. Подключить XR framebuffer scale/foveation в `SunFlyXRBridge` до входа в XR.
9. Проверить:
   - desktop browser без `questProfile`;
   - desktop `?questProfile=quest-safe`;
   - Quest Browser по HTTPS;
   - восстановление после принудительного context lost через dev flag.

## Что не смешивать с этой задачей

Не нужно в этой задаче делать Steam Link, Meta Link, OpenXR native app или Windows spectator view.

Для будущей SDK/PCVR задачи схема другая:

```text
Windows app/native shell
  -> Three/WebGPU/WebGL or native renderer
  -> OpenXR/Meta runtime
  -> headset stream
  -> desktop spectator camera
```

А текущая задача:

```text
Quest Browser
  -> WebXR
  -> mobile GPU inside headset
  -> conservative standalone budget
```

## Ссылки на внешние ограничения

- Three.js `WebXRManager.setFramebufferScaleFactor()` нужно вызывать до XR-сессии.
- Three.js `WebXRManager.setFoveation()` поддерживает диапазон `0..1`.
- Three.js `WebGLRenderer.info` даёт статистику GPU objects/rendering, но не байты всей VRAM.
- MDN помечает `performance.memory` как non-standard/deprecated и unreliable.
- MDN `webglcontextlost` - стандартный путь узнать, что user agent потерял WebGL drawing buffer.
- WebGL `getParameter()` позволяет читать caps, но не свободную память.
