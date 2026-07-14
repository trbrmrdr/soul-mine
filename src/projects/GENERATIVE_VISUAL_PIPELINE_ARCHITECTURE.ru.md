# Generative Visual Pipeline: архитектура прототипа

## Назначение и терминология

Generative Visual Pipeline — планируемый локальный инструмент Soulmine для проектирования настроения, ключевых кадров, переходов и повторяющихся видеофрагментов. Он нужен для быстрого поиска визуального языка заставок и фонов: хрустальные медузы, панорамное небо, полёт персонажа или птицы, смена света, темпа и внутреннего ритма.

`Tweakpane` — существующая панель настроек Soulmine. Устные названия «TwinPy», «TwinPane» и «TwinPaint» в контексте контролов следует понимать как Tweakpane, если отдельно не объявлен новый продукт с таким именем. Tweakpane редактирует канонический config, но не является хранилищем проекта, генеративным provider и очередью задач.

Рабочий id будущего инструмента: `generative-visual-lab`. До реализации он является архитектурным планом, а не зарегистрированным target: не добавлять пустые записи в основной `dev-targets.json`, `package.json` или launcher manifest.

## Место в Soulmine

Инструмент является самостоятельным локальным workspace, а не частью `src/projects`, SunFly, CornFlight или production launcher. Рекомендуемое расположение внутри общего каталога Soulmine:

```text
Soulmine/
  .local-projects/
    generative-visual-lab/
      .git/                         # отдельный Git только по решению пользователя
      package.json
      tsconfig.json
      webpack.common.js
      webpack.dev.js
      webpack.prod.js
      public/
        index.html
      src/
        index.ts
        GenerativeVisualApp.ts
        GenerativeVisualConfig.ts
        PromptComposer.ts
        TimelineController.ts
        ProjectRepository.ts
        generation/
        ui/
        schemas/
        defaults/

dev-targets.json                   # общий versioned реестр Soulmine
dev-targets.local.json             # ignored локальные внешние targets
scripts/dev-control/               # один общий контроллер процессов
```

Внутренняя структура локального workspace:

```text
generative-visual-lab/
  PROJECT_RULES.ru.md
  src/...
  runtime-projects/                 # ignored пользовательские проекты/assets/jobs
```

`.local-projects/`, `dev-targets.local.json`, runtime projects, secrets и generation results игнорируются родительским Git Soulmine. Если workspace получает собственный `.git`, родительский репозиторий всё равно видит только игнорируемый каталог и не хранит gitlink/submodule. Создавать submodule не нужно. Git-инициализацию выполняет только пользователь или Codex после прямого запроса именно на эту Git-операцию.

Workspace имеет собственные зависимости и Webpack 5, чтобы его сборка не входила в dependency graph Soulmine и не пересобирала игровые target. Он может использовать актуальный TypeScript и Tweakpane независимо от зафиксированных версий корневого проекта. Импортировать исходники Soulmine через относительные пути запрещено; реально нужный общий код позднее выносится в явный пакет, а не связывает два webpack-графа.

Это DOM-приложение, поэтому наследование от `BaseApp`, Soulmine Loader и Three.js lifecycle не требуются. Визуальный canvas/Three.js preview добавляется только когда появляется конкретная функция, которой недостаточно обычного video/image preview.

## Границы runtime

Система состоит из четырёх независимых runtime-блоков:

1. **Browser UI target** показывает Tweakpane, сетку вариантов и таймлайн; составляет промпты и читает сохранённый проект.
2. **Local application service** является небольшим Node HTTP API внутри того же workspace: безопасно читает/пишет JSON и assets в разрешённом runtime root. Он нужен уже в MVP, если требуется настоящее автосохранение без browser download dialogs.
3. **Generation worker** является опциональным процессом для API providers, polling, скачивания результатов и будущего FFmpeg. В ручном MVP его можно объединить с application service, сохранив модульную границу в коде.
4. **Внешний provider** создаёт изображение или видео и возвращает job/result. Codex в первом прототипе используется вручную и не выдаётся за программный API.

Browser UI не хранит API-ключи, не вызывает shell и не пишет произвольные пути. При появлении worker секреты остаются только в его environment/local secret-файле, который игнорируется Git и никогда не попадает в project JSON, browser bundle, Dev Control log или Firebase.

## Dev Control

Dev Control остаётся единой точкой запуска локальных процессов, но не становится генеративным backend и не принимает произвольные команды.

Локальный workspace регистрируется не в versioned `dev-targets.json`, а в ignored `dev-targets.local.json`. Dev Control при старте объединяет оба списка, проверяет дубли `id`/`port` и показывает локальные карточки рядом с Soulmine targets. Отсутствие local manifest или workspace является штатным состоянием для другого компьютера и production checkout.

Текущий контракт описывает только webpack target внутри Soulmine. Перед регистрацией локального workspace Dev Control расширяется двумя явными kind без ослабления существующей проверки:

- `kind: "external-app"` — процесс из разрешённого локального workspace, имеющий health URL и open URL;
- `kind: "worker"` — фоновый процесс без обязательного HTML/output.

Основные Soulmine targets продолжают проходить прежнюю строгую webpack-валидацию. Нельзя маскировать service/worker под лабораторию или обходить validator фиктивными файлами.

Пример ignored local manifest:

```json
[
  {
    "id": "generative-visual-lab",
    "name": "Generative Visual Lab",
    "kind": "external-app",
    "workspaceRoot": ".local-projects/generative-visual-lab",
    "port": 3410,
    "openUrls": ["http://localhost:3410/"],
    "healthUrl": "http://localhost:3410/health",
    "command": ["npm", "run", "dev"]
  }
]
```

`workspaceRoot` после `realpath` обязан находиться внутри разрешённого `.local-projects/`; `..`, symlink escape и произвольный абсолютный cwd запрещены. Команда по-прежнему ограничена маской `npm run <существующий-script>`. Dev Control передаёт `SOULMINE_CONTROLLED=true`, чтобы локальный dev script не открывал вкладку автоматически.

Целевой контракт Dev Control для worker:

- отдельный `kind: "worker"` в ignored local manifest;
- только заранее зарегистрированная команда `npm run worker:generative-visual`;
- явные status/health/queue counts без вывода prompt payload и секретов в общий лог;
- worker не запускается автоматически вместе с Dev Control или UI-target;
- остановка UI не обязана отменять внешние jobs; восстановление выполняется по сохранённой очереди;
- ошибка provider не завершает Dev Control и другие target;
- LAN-доступ к mutating worker endpoints требует того же control-token/Host/Origin подхода и рассчитан только на доверенную сеть;
- публикация worker в интернет, port forwarding и перенос ключей в Firebase Hosting запрещены.

Для MVP оптимален один `external-app` script, который запускает application service и Webpack middleware/dev compiler в одном управляемом Node-процессе. Так одна карточка Dev Control соответствует одной лаборатории, один stop корректно завершает HTTP и watcher, а UI и JSON API используют один origin. Generation worker отделяется во второй target только после появления долгоживущих jobs, которые должны переживать перезапуск UI.

Codex не запускает Dev Control или local target сам. Пользователь запускает их кнопками общей панели или даёт прямую команду в текущем сообщении. Наличие записи в local manifest не является разрешением на автозапуск.

## Владельцы данных

### Runtime config

`GenerativeVisualConfig` содержит настройки текущего интерфейса и генерации промпта: настроение, темп, число вариантов, длительность, выбранный preset. Это канонический config Tweakpane и обычного save/reset path Soulmine.

### Project document

Project document содержит творческую работу: описание мира, кадры, выбранные assets, переходы, таймлайн и overrides. Он не должен целиком храниться внутри `BaseOptions` или localStorage-ключа Tweakpane.

### Prompt library

Prompt library содержит переиспользуемые блоки: материалы, камера, свет, ограничения, mood phrases и motion phrases. Изменение библиотеки не переписывает автоматически уже зафиксированный итоговый промпт завершённого job.

### Job journal

Job journal хранит состояние асинхронных операций. Job является append/update record с устойчивым id; выбранный asset ссылается на job, но не зависит от того, открыт ли сейчас интерфейс.

### Assets

Изображения и видео являются файлами. В JSON хранятся относительные пути, metadata, checksum при необходимости и пользовательские флаги. Base64/blob не записываются в project JSON.

## Формат локального проекта

```text
projects/<project-slug>/
  project.json
  jobs.json
  assets/
    images/
      source/
      selected/
    videos/
      source/
      selected/
    previews/
  trash/
```

`project.json` — переносимый документ проекта. `jobs.json` — восстанавливаемый журнал очереди. `trash/` реализует обратимое удаление до явной очистки. Абсолютные пути компьютера в переносимых JSON запрещены.

В рекомендуемом MVP файловым владельцем является local application service. Он работает только внутри настроенного `runtime-projects/`, нормализует slug/path и выполняет атомарную запись через временный sibling-файл и rename. UI общается с ним через same-origin API. Tweakpane-кнопки `Export JSON`/`Import JSON` сохраняются как переносимый backup и обмен с другим компьютером; localStorage хранит только UI/session preferences и аварийный draft, но не считается основной базой.

## Контракт project.json

Минимальная форма:

```json
{
  "schemaVersion": 1,
  "id": "crystal-jellyfish-flight",
  "name": "Crystal Jellyfish Flight",
  "createdAt": "2026-07-15T00:00:00.000Z",
  "updatedAt": "2026-07-15T00:00:00.000Z",
  "format": {
    "aspectRatio": "16:9",
    "width": 1536,
    "height": 1024
  },
  "scene": {
    "world": "Панорамное небо над холмистым полем",
    "subjects": ["Хрустальные медузы", "Летящий по ветру персонаж"],
    "actions": [],
    "visualAnchors": ["cobalt depth", "prismatic glass", "large sky volume"],
    "required": [],
    "avoid": ["text", "watermark", "duplicated character"]
  },
  "mood": {
    "valence": 20,
    "energy": 25,
    "tension": -30,
    "awe": 70
  },
  "keyframes": [],
  "transitions": [],
  "timeline": [],
  "selectedAssetIds": [],
  "promptOverrides": {}
}
```

Все документы имеют `schemaVersion`. Загрузчик сначала валидирует JSON, затем применяет последовательные миграции `v1 -> v2`; молча угадывать неизвестные поля или сохранять поверх более новой версии запрещено.

## Ключевые кадры и варианты

Ключевой кадр описывает не только картинку, но и состояние истории:

```json
{
  "id": "frame-a",
  "order": 0,
  "label": "A",
  "storyState": {
    "camera": "wide panoramic establishing shot",
    "subjectMotion": "jellyfish enter from lower left",
    "sun": "low on horizon",
    "changeFromPrevious": ""
  },
  "promptSnapshot": "...",
  "variantAssetIds": ["img-a-01", "img-a-02"],
  "selectedAssetId": "img-a-02",
  "status": "selected"
}
```

Допустимые состояния кадра: `draft`, `queued`, `generating`, `ready`, `selected`, `failed`. Вариант не становится выбранным автоматически только потому, что завершился первым.

Итоговый prompt каждого отправленного job сохраняется как snapshot. После изменения бегунков UI показывает новый draft, но история уже отправленного job остаётся воспроизводимой.

## Mood-модель и Tweakpane

Вместо конфликтующих независимых эмоций используется четыре нормализованные оси `-100..100`:

- `valence`: грустное ↔ радостное;
- `energy`: сонное ↔ активное;
- `tension`: спокойное ↔ тревожное;
- `awe`: камерное ↔ восторженное/величественное.

Отдельные настройки движения:

- `motionSpeed`;
- `changeMagnitude`;
- `eventDensity`;
- `smoothness`;
- `loopDurationSec`;
- `variantCount`.

Tweakpane редактирует эти значения и вызывает один `applyConfig()/composeDraftPrompts()` path. Диапазоны, подписи, descriptions и reset boundaries находятся в `GenerativeVisualGuiMeta.ts`; Asset Grid и Timeline View читают тот же state, не создавая mirror-config.

У standalone workspace есть собственные `defaults/*.json` и schema migrations. Он не использует `BaseOptions.projectDefaultsLoader`, `projectSettingsFilePath` или `release:reset-settings`, потому что это контракты runtime Soulmine. Кнопки Reset в Tweakpane читают defaults workspace, а творческие проекты пользователя ими не подменяются.

## Сборка промпта

`PromptComposer` работает детерминированно и собирает draft без сетевого LLM-вызова:

```text
visual foundation
+ scene description
+ current keyframe state
+ delta from previous frame
+ mood phrases
+ motion and camera
+ light and materials
+ continuity constraints
+ negative constraints
```

Авторские поля хранятся отдельно от скомпилированного текста. Пользователь может:

- изменить исходное описание сцены;
- добавить постоянный акцент;
- добавить override одного кадра или перехода;
- заморозить prompt snapshot;
- сравнить draft с последним отправленным prompt.

Для перехода prompt явно описывает только изменение между выбранными первым и последним кадрами и требует сохранить идентичность мира, персонажей, материалов и камеры там, где изменение не задано.

## Timeline и экономия генераций

Базовый timeline использует цепочку выбранных ключевых кадров:

```text
[A] -- AB -- [B] -- BC -- [C] -- CD -- [D]
       x5           x5           x5
```

Генерируются три исходных перехода `A -> B`, `B -> C`, `C -> D`. Повторы, ускорение, reverse/ping-pong, паузы и crossfade выполняются локально. Пять повторов перехода не означают пять платных генераций.

Контракт transition:

```json
{
  "id": "transition-ab",
  "fromKeyframeId": "frame-a",
  "toKeyframeId": "frame-b",
  "durationSec": 5,
  "repeatCount": 5,
  "speedStart": 0.75,
  "speedEnd": 1.0,
  "repeatMode": "forward",
  "crossfadeMs": 250,
  "promptSnapshot": "...",
  "selectedVideoAssetId": null
}
```

Финальный MP4/FFmpeg не входит в первый MVP. До появления export worker Timeline View является планом и preview player; позднее export renderer читает тот же JSON.

## Provider API

UI и timeline не зависят от конкретной нейросети:

```ts
interface GenerationProvider {
    readonly id: string;
    capabilities(): ProviderCapabilities;
    createImage(request: ImageGenerationRequest): Promise<GenerationJob>;
    createVideo(request: VideoGenerationRequest): Promise<GenerationJob>;
    getJob(jobId: string): Promise<GenerationJob>;
    cancelJob?(jobId: string): Promise<void>;
}
```

Первая очередь providers:

- `ManualCodexProvider`: формирует prompt/manual job; пользователь генерирует изображение в Codex и импортирует результат;
- `LocalImportProvider`: регистрирует уже существующий файл;
- `MockProvider`: тестирует ожидание, success, failure, retry и restore без затрат;
- API adapters добавляются позднее и исполняются worker, а не browser bundle.

ChatGPT/Codex Pro не считается API credential. Приложение не пытается извлечь browser session или токен Codex. Автоматический provider подключается только с отдельно настроенными API credentials и явным cost policy.

## Очередь и восстановление

Job содержит:

- устойчивый `id` и `providerId`;
- `kind: image | video`;
- `status: draft | queued | submitted | polling | succeeded | failed | cancelled | imported`;
- immutable request snapshot;
- provider job id;
- timestamps и attempt count;
- нормализованную ошибку без секрета;
- result asset ids;
- оценку/фактическую стоимость, если provider её сообщает.

Очередь сохраняет `jobs.json` после каждого значимого перехода состояния. После перезапуска `submitted/polling` jobs проверяются снова. Retry создаёт новую attempt-запись или увеличивает attempt по явному контракту; он не должен незаметно отправлять платный запрос повторно.

Для каждого provider задаются `maxConcurrent`, polling interval, timeout, retry policy и optional budget limit. UI показывает ожидание и ошибку, но не блокирует редактирование других кадров.

## Assets, удаление и кэш

У asset есть флаги:

- `selected` — выбран для кадра/перехода;
- `pinned` — защищён вручную;
- `derived` — preview или локальная производная;
- `projectRefCount` — число ссылок из проекта;
- `trashedAt` — перемещён в корзину.

Команда `Clear generated cache` удаляет только производные previews и невыбранные/unpinned assets без ссылок. Выбранные, pinned и используемые timeline файлы защищены. Очистка проекта сначала переносит файлы в `trash/`; окончательное удаление является отдельным подтверждённым действием.

Service Worker Soulmine не должен считать рабочую папку генераций вечным asset-cache. Его Cache Storage предназначен для опубликованных URL-ассетов. Локальные project files управляются `ProjectRepository`; browser object URLs отзываются при замене/закрытии preview.

## Первая итерация

В первый работающий срез входят:

1. Самостоятельный local workspace с Webpack UI и application service, зарегистрированный через ignored local manifest Dev Control.
2. Четыре mood axes и motion controls в Tweakpane.
3. Редактор сцены, акцентов и ограничений.
4. Детерминированные prompts для четырёх кадров `A/B/C/D`.
5. Сетка импортированных/ручных вариантов и выбор одного варианта.
6. Переходы `AB/BC/CD`, repeat/speed plan и video prompt preview.
7. `project.json`, schema validation, import/export, атомарное service autosave и аварийный browser draft.
8. Manual Codex, Local Import и Mock providers.
9. Защищённая очистка previews/невыбранных assets.

Не входят: Firebase, многопользовательский режим, browser secrets, автоматический видео-API, отдельный generation worker, FFmpeg export и публикация лаборатории в production launcher. Они добавляются после проверки промптов и выбранного provider.

## Порядок реализации и приёмка

1. Один раз расширить Dev Control поддержкой ignored `dev-targets.local.json` и безопасного `external-app` workspace, не меняя поведение существующих targets.
2. Создать `.local-projects/generative-visual-lab/`, его правила, package/webpack и schemas/defaults. Не выполнять `git init` без прямого запроса пользователя.
3. Реализовать application service, чистые `PromptComposer` и JSON migrations с unit tests.
4. Реализовать repository и mock/manual queue до настоящего API.
5. Собрать Tweakpane, Asset Grid и Timeline View поверх одного state.
6. Только после существования scripts добавить запись в ignored `dev-targets.local.json`.
7. Выполнить корневой `npm run dev:validate`, тесты local workspace и его production build.
8. Browser-проверку проводить через уже запущенный пользователем target по URL из manifest.

Приёмка MVP:

- перезапуск страницы восстанавливает проект и manual/mock jobs;
- изменение mood меняет draft prompts, но не старые snapshots;
- `A/B/C/D` могут иметь несколько вариантов и ровно один выбранный asset;
- переходы всегда ссылаются на выбранные граничные кадры;
- cache cleanup не удаляет выбранные/pinned/timeline assets;
- отсутствие worker/API-ключа является штатным manual mode, а не ошибкой;
- никакой секрет или абсолютный локальный путь не попадает в export JSON и логи.
