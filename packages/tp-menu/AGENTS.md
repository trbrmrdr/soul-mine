# Инструкции для `@soulmine/tp-menu`

Эти инструкции действуют для всего дерева `packages/tp-menu`. Перед изменением
библиотеки полностью прочитать корневые `AGENTS.md`, `RULES.txt`, этот файл и
профильный документ из `docs/`.

## Термины

- **TP-меню** — общий модуль `@soulmine/tp-menu` и его UI/runtime-контракты.
- **Tweakpane** — внешняя npm-библиотека, на которой построено TP-меню.
- `TwinBake`, `TwinPeek` и `TwinPaint` — только legacy aliases. Новые API, файлы,
  правила и пользовательские подписи не получают эти имена.

## Владение и границы

- `packages/tp-menu` является единственным владельцем общей реализации TP-меню,
  Project Settings, Project Save Catalog и optional preset transitions.
- Versioned-код Soulmine импортирует package leaf entrypoints напрямую; создавать
  по одному compatibility-файлу на старый путь в `src/base/tweakpane` или
  `src/base/settings` запрещено. Внешние consumers также импортируют публичные
  package leaf entrypoints и не получают re-export bridge через host-дерево.
- Общий runtime принимает host capabilities и storage contracts. Он не импортирует
  конкретный App, сцену, Hero/Map/Chunks, Three.js camera/controls, launcher,
  project folders, manifest или project storage keys.
- Конкретные namespaces, legacy aliases, cookie cleanup, физический каталог
  `saves`, runtime-owner adapters, camera ownership и launcher business logic
  остаются у проекта/host adapter.
- Новая общая возможность сначала получает нейтральный package-контракт. Нельзя
  протаскивать в библиотеку concrete host только ради быстрого доступа к state.

## Сохранение поведения

- Это библиотечная граница существующей реализации, а не повод перепроектировать
  большой `TweakpaneTools` или делать косметический рефакторинг.
- DOM-классы, clipboard payload, storage schema, порядок callbacks и публичное
  поведение сохраняются, если отдельная миграция явно не согласована.
- Общие styles импортируются из package ровно один раз; wrapper не содержит их
  копию.
- Любые listeners, observers, popup, menu, toast и capability UI обязаны иметь
  симметричный `dispose()` и не создавать per-frame polling.
- UI source/reload подключается только через capability host-а. В release host не
  передаёт capability, поэтому `AUTO/LOCKED/SITE LIVE` и связанные элементы не
  должны создаваться даже скрытыми.

## Проверка изменений

- Действует корневая browser-first политика. Поведение TP-меню принимается в
  реальном host-приложении через реальные Folder/Button/Input, save/reload/reset,
  popup/focus и `dispose()`, а не через тестовую копию DOM или source-string
  assertions.
- Новые unit tests не являются обязательным результатом изменения пакета. Они
  допустимы только для маленьких чистых контрактов без UI/runtime, например
  codec/migration или математического easing, и не заменяют browser-acceptance в
  host-проекте.

## Документы

- Общий контракт: [RULES.ru.md](./RULES.ru.md).
- Config/GuiMeta и устройство GUI:
  [docs/GUI_META_RULES.ru.md](./docs/GUI_META_RULES.ru.md).
- Browser-local UI state, stable keys и миграции:
  [docs/UI_STATE_RULES.ru.md](./docs/UI_STATE_RULES.ru.md).
- Project JSON и storage:
  [docs/PROJECT_SAVE_RULES.ru.md](./docs/PROJECT_SAVE_RULES.ru.md).
- Optional live transition:
  [docs/PRESET_TRANSITION_RULES.ru.md](./docs/PRESET_TRANSITION_RULES.ru.md).

Project-specific дополнения читаются в `src/projects/<project>/PROJECT_RULES.ru.md`
и профильных правилах владельца. Они могут сужать host capability, но не могут
создать вторую общую реализацию TP-меню.
