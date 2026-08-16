# UI-state TP-меню: schema, stable keys и миграции

Этот документ фиксирует package-контракт browser-local UI-state
`TweakpaneStateManager`. Он дополняет [../RULES.ru.md](../RULES.ru.md) (§4:
ширина Pane, folds, tabs и numeric UI state — browser-local state, не Project
JSON) и [GUI_META_RULES.ru.md](./GUI_META_RULES.ru.md) (§12: numeric UI state
API). Термины: TP-меню — модуль `@soulmine/tp-menu`; Tweakpane — внешняя
библиотека.

Это не второй UI-store. Fold/tab/width/numeric state по-прежнему принадлежит
единственному `TweakpaneStateManager`; документ лишь фиксирует его schema.
`stateKey` задаёт устойчивую identity переименовываемых UI-узлов, а публичный
numeric UI state API даёт Quick/HUD/editor-проекциям событийный доступ к тем же
рабочим min/max/step без чтения storage, DOM и без mirror-state.

## 1. Что входит в UI-state store

Один store на Pane/namespace, host передаёт `read`/`write` через
`TweakpaneStateManagerConfig`. Записи store (schema `version: 5`):

- `rootFold: { expanded, updatedAt } | null` — expanded/collapsed root Pane;
- `folders: { [path]: { expanded, missingCount, updatedAt } }` — folds Folder;
- `tabs: { [path]: { pageTitles, selectedIndex, selectedKey, selectedTitle,
  missingCount, updatedAt } }` — выбранная страница Tab;
- `layout.paneWidth: { width, updatedAt } | null` — legacy ширина Pane
  (актуальные consumers хранят ширину через `onPaneWidthChange`);
- `numberInputs: { [path]: { step?, hardMin?, hardMax?, rangeMin?, rangeMax?,
  missingCount, updatedAt } }` — пользовательские overrides numeric popup.

Всё это session/browser UI-state: записи не входят в Project JSON, Copy/Save/
Import/Export и Remote snapshot. Root fold, Folder folds и Tab selection
сохраняются событийно (`fold`/`select` events Tweakpane); polling, timers и
MutationObserver запрещены.

## 2. Root Pane fold

- Состояние root Pane — отдельная package-owned запись `rootFold`, не запись в
  `folders`.
- `expanded` из params host-а при создании Pane остаётся только initial
  значением первого запуска; далее сохранённая запись восстанавливается при
  `attach` и обновляется по событию `fold` самого Pane (fold дочерних Folder в
  root-событие не попадает).
- Root Pane без `title` не имеет fold-бара: для него запись не пишется и не
  восстанавливается, чтобы не спрятать содержимое без способа развернуть.
- Host с собственной legacy-персистенцией root expanded (например
  session-storage ключ, который host сам читает в params и пишет по своим
  событиям) обязан свести её к first-run initial и убрать собственный
  механизм: со второй сессии запись `rootFold` восстанавливается раньше и
  выигрывает, а программные установки `pane.expanded` host-ом (например
  debug-режим) тоже фиксируются в `rootFold`. Двух независимых владельцев у
  root fold быть не должно.

## 3. Стабильные technical keys: `stateKey`

Identity записи — иерархический path из kind-префиксованных частей:
`pane:<ns>/folder:<title>#0/input:<key>#0`. По умолчанию части Folder/Tab/
страниц Tab строятся из отображаемого title (прежнее поведение, сохраняется
для всех существующих consumers).

Для владельцев с переименовываемыми title (Output/Layer/Source/Effect и
аналогичные) params `addFolder`/`addTab`/`addPage` принимают optional
`stateKey`. Декларации Tweakpane 3 не знают об этом поле, поэтому typed
consumer передаёт params через переменную, типизированную package-типами
(inline object literal у строго типизированного `addFolder` не пройдёт
excess-property check TypeScript; host, работающий через `any`-обёртку,
может передавать literal напрямую):

```ts
import type {
    TweakpaneStatefulFolderParams,
    TweakpaneStatefulTabParams,
} from "@soulmine/tp-menu/tweakpane/TweakpaneStateManager";

const layerFolderParams: TweakpaneStatefulFolderParams = {
    title: `Layer · ${layer.name}`,
    stateKey: `layer:${layer.id}`,
    expanded: true,
};
container.addFolder(layerFolderParams);

const mappingTabParams: TweakpaneStatefulTabParams = {
    stateKey: "mapping-tabs",
    pages: [
        { title: "OUT", stateKey: "out" },
        { title: "UV", stateKey: "uv" },
    ],
};
container.addTab(mappingTabParams);
```

Правила:

- `stateKey` — нейтральный technical идентификатор в терминах владельца
  (обычно стабильный id из config), не локализованный текст. Ключ определяет
  только identity UI-state и НЕ передаётся в Tweakpane: state manager удаляет
  его из params до вызова оригинального API.
- Path-части с explicit ключом получают собственные kind-префиксы
  `folder-key:`/`tab-key:`/`page-key:`, поэтому не сталкиваются с
  title-производными `folder:`/`tab:`/`page:`.
- Rename владельца (смена title) при наличии `stateKey` не меняет path:
  fold/tab/numeric state переживают переименование.
- Consumers без `stateKey` продолжают работать по title без изменений.
- Tab selection дополнительно хранит `selectedKey` (path-part выбранной
  страницы); восстановление идёт по ключу, затем по title, затем по index.
- Типы params для TS-consumers: `TweakpaneStateKeyParams`,
  `TweakpaneStatefulFolderParams`, `TweakpaneStatefulTabParams`,
  `TweakpaneStatefulTabPageParams` из
  `@soulmine/tp-menu/tweakpane/TweakpaneStateManager`.

## 4. Миграции и совместимость

- Store читается защитно: битые/чужие поля отбрасываются, отсутствующие
  секции получают пустой default. Записи v4 и старше валидны: `rootFold`
  отсутствует (root остаётся на initial host-а), `tabs` без `selectedKey`
  восстанавливаются по title/index, `numberSteps` (v2) продолжает читаться в
  `numberInputs`. Никакие прежние folders/tabs/width/numeric записи не
  теряются.
- Первый запуск владельца с новым `stateKey` выполняет adoption: записи со
  старого title-производного пути (сам fold и все вложенные folder/tab/numeric
  пути) переносятся на новый стабильный путь. Adoption строго одноразовый:
  если у keyed-пути уже есть любое состояние, перенос не повторяется — иначе
  он крал бы записи живого unkeyed-соседа, чей title совпадает с
  legacy-догадкой. Adoption — best effort по текущему title: уже
  переименованные к этому моменту владельцы начинают с чистого состояния.
- Исчезнувшие из GUI пути удаляются только после `MAX_MISSING_SESSIONS`
  подряд отсутствующих сессий (существующее правило sweep), поэтому временно
  скрытые блоки состояние не теряют.

## 5. Lifecycle

- Записи выполняются событийно и коалесцируются одним отложенным persist;
  финальный flush — на `beforeunload`/`pagehide`/`dispose()`.
- `dispose()` state manager-а делает его write-пути инертными; сами
  fold/select подписки живут на emitter-ах Tweakpane и освобождаются вместе с
  `pane.dispose()` (у Tweakpane 3 нет unsubscribe API). Повторного polling или
  наблюдателей DOM у state manager-а нет.
