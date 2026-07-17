# Browser ↔ Unreal Config Bridge

Этот мост — узкая opt-in интеграция. Без session descriptor в текущей вкладке
обычный SunFly не создаёт WebSocket, не меняет конфигурацию и продолжает работать
как самостоятельный browser-проект.

## Контракт первого среза

- Unreal PIE владеет подтверждённой конфигурацией и монотонной `revision`.
- Browser/Tweakpane отправляет draft и возвращает control к последнему
  authoritative value до `config.patch.applied`.
- Whitelist владельца `sunfly.cloud-field` содержит `/sky_time/hour` и `/height`.
  Browser Tweakpane draft-handler пока подключён только к часу; `/height` уже имеет
  canonical native API, revision/persist, transport path и native QuickPanel
  adapter без raw JSON.
- Смена native preset `01/02` одним `config.changed` публикует оба canonical значения
  активного владельца; повторный snapshot для этого не требуется.
- Внутренний `Parameters.messageId` остаётся строкой. Внешний Unreal transport
  `Id` — независимый JSON integer `1..2147483647`; после максимума счётчик
  начинается с `1`.
- Каждый экземпляр browser client получает отдельные `clientId` и session nonce,
  поэтому `mutationId` не сталкиваются после reload и между вкладками.
- Ответ `READ_ONLY` до старта PIE повторяет `bridge.hello` с bounded exponential
  backoff. `AUTH_FAILED`, `PROTOCOL_MISMATCH` и `PROJECT_MISMATCH` являются fatal:
  нужен новый descriptor, а не бесконечный повтор старого секрета.
- Поддерживаемый Unreal route принимает `bridge.ping`; browser client умеет явно
  запросить `bridge.pong` и при расхождении revision запрашивает новый snapshot.
  Периодический heartbeat в первом срезе не создаётся: закрытие socket уже запускает
  reconnect, а частота heartbeat должна задаваться отдельной runtime-политикой.

## Ручной handoff текущей итерации

Unreal Editor с `-SunFlyConfigBridge` создаёт локальный файл:

`SoulmineUnreal/Saved/SunFly/Bridge/session-v1.json`

В открытой вкладке SunFly (`http://127.0.0.1:3379`) откройте DevTools Console и
выполните команду ниже. Она не содержит token; полный JSON descriptor нужно
вставить в появившееся поле:

```js
const d = JSON.parse(prompt("Вставьте session-v1.json") || "");
sessionStorage.setItem("soulmine.sunfly.unreal-bridge-session.v1", JSON.stringify(d));
location.reload();
```

Descriptor хранится только в `sessionStorage` этой вкладки. Для отключения:

```js
sessionStorage.removeItem("soulmine.sunfly.unreal-bridge-session.v1");
location.reload();
```

После перезапуска Unreal token и session меняются: нужно импортировать новый файл.
Старый descriptor завершится `AUTH_FAILED` и намеренно не будет перебирать повторы.

## Почему handoff пока не автоматический

Страница на loopback-адресе не имеет права сама читать sibling-файл
`SoulmineUnreal/Saved/.../session-v1.json`. Класть token в URL, `localStorage`,
репозиторий или публичный web-root нельзя. Автоматизация требует отдельного
доверенного bootstrap-механизма: например, user-initiated file picker либо
loopback endpoint Soulmine Dev Control с проверкой origin, коротким сроком жизни
и запретом выдачи секрета не-SunFly клиентам. Это отдельное security/API решение,
а не недостающий вызов в runtime.

## Проверка

Профильные unit tests запускаются без dev-server:

```sh
node --test \
  src/base/settings/bridge/__tests__/ProjectConfigBridgeClient.test.js \
  src/projects/sun_fly/RuntimeConfig/__tests__/SunFlyUnrealConfigProjection.test.js \
  src/projects/sun_fly/RuntimeConfig/__tests__/SunFlyUnrealBridgeRuntime.test.js
```
