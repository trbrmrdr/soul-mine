# Runtime Sync Protocol v1 — reference-only SDL prototype

Статус: этот контракт не подключён к `BaseApp`, Dev Control или Unreal и не является
production sync-протоколом. Он сохранён только как проверенный transport/CAS
эксперимент локального `.local-projects/soulmine-native`. Будущая production-
интеграция должна получить отдельный актуальный контракт; отсутствующий внешний
migration-документ не считается частью правил этого репозитория.

## Назначение и граница

`contracts/runtime-sync` задаёт transport-neutral контракт между browser runtime,
Dev Control broker и native host. Он не открывает сокеты, не управляет процессами и
не заменяет владельцев настроек.

- `ProjectSettingsManager` по-прежнему владеет каталогом и storage-транзакцией.
- Live transition применяет настройки через зарегистрированные callbacks владельцев.
- Runtime Sync получает только уже подготовленный portable Project Save и доставляет
  его другим runtime.
- WebSocket, local IPC или тестовый in-memory transport передают одинаковые сообщения.
- Authentication, Origin, reconnect/backoff и process-control не входят в этот пакет.

Нормативные схемы находятся в `schemas/`, исполняемый Node reference codec и чистый
revision reducer — в `src/protocol-v1.js`.

## Четыре независимых состояния

### Project Save

Формат не меняется: plain object `relative localStorage key -> raw string`.
Перед передачей snapshot обязан пройти штатный target prepare. Framework service
records `__release_settings_revision__`, Tweakpane layout/width и character-scoped
варианты layout в portable snapshot запрещены.

Project Save содержит настройки редактора/мира. Положение героя, время симуляции,
GPU handles, игровой прогресс и build status в него не входят.

### Working Profile

```text
projectId + profileId + baseSaveId + schemaVersion
+ revision + dirty + snapshotHash
```

- `baseSaveId` — `last`, `variant` или `null`, если профиль не основан на каталоге.
- `revision` увеличивается ровно на один после атомарного commit.
- `dirty` сообщает, отличается ли рабочая версия от выбранного save.
- `snapshotHash` — `sha256:` от канонического Project Save.
- Build revision намеренно отсутствует в профиле.

### Build State

`soulmine.build-state.v1` ведёт собственный `buildRevision` для каждого `targetId`.
Успешная webpack-сборка не увеличивает config revision, а изменение slider не создаёт
новую build revision. Native artifact идентифицируется отдельно через `artifactId`.

### Runtime State

`soulmine.runtime-state.v1` хранит состояние симуляции для module reload/migration.
У него собственные `schemaVersion` и `stateRevision`; ссылки на применённые
`configRevision` и `buildRevision` нужны только для диагностики воспроизводимости.
`payload` имеет отдельный `stateHash`. Runtime State никогда нельзя загружать через
Project Save Catalog.

## Канонизация и hash

Reference codec использует JSON Canonicalization Scheme (RFC 8785 subset для
JSON-совместимых JS-значений):

1. object keys сортируются по UTF-16 code units;
2. порядок array сохраняется;
3. Unicode не нормализуется;
4. одиночные surrogate, циклы, sparse arrays, `undefined`, `BigInt`, `NaN` и
   `Infinity` отклоняются;
5. результат хэшируется SHA-256 по UTF-8 и записывается как
   `sha256:<64 lowercase hex>`.

Native codec обязан давать тот же байтовый canonical JSON. Обычный `JSON.stringify`
объекта недостаточен: integer-like keys он может перечислить не в лексическом порядке.

## Сообщения ProjectConfigProtocol

Все сообщения имеют `protocol: soulmine.project-config.v1`, `type` и `messageId`.
Transport может добавлять своё framing снаружи, но не меняет message body.

- `config.snapshot` — полный профиль и полный Project Save для connect/reconnect.
- `config.patch` — атомарные операции `set/remove` относительно `baseRevision`.
- `config.replace` — атомарная замена полного Project Save, например `last -> variant`.
- `config.ack` — commit принят. При retransmit содержит исходный committed profile и
  актуальный `currentProfile`.
- `config.nack` — mutation не применена; active state остаётся неизменным.
- `resync.required` — сторона просит новый `config.snapshot`.

`nextSnapshotHash` обязателен и для patch, и для replace. Broker сначала собирает
candidate в памяти, вычисляет hash и только после совпадения выполняет commit.

## Revision и idempotency

Writer выдаёт уникальный `mutationId` в пределах writer session. Broker выполняет
проверки в таком порядке:

1. project/profile совпадают с active profile;
2. уже известный `mutationId` проверяется до `baseRevision`;
3. одинаковый повтор возвращает `config.ack` с `duplicate: true` и не увеличивает
   revision;
4. тот же `mutationId` с другим содержимым получает
   `mutation-id-conflict` без мутации;
5. неизвестная mutation со старой `baseRevision` получает `stale-revision` и требует
   full resync;
6. candidate применяется к клону, проверяется hash, затем одним commit увеличивает
   revision.

`messageId` не входит в fingerprint mutation: transport вправе выдать новый messageId
при retransmit. Mutation history хранится broker-ом минимум до конца writer session.
После потери истории сторона запрашивает full snapshot, а не пытается угадать commit.

Два разных writer не разрешают конфликт через last-write-wins. Lease/ownership —
задача broker-а; этот reducer гарантирует только compare-and-swap по `baseRevision`.

## Patch и replace

Patch используется для live-настроек:

```json
{
  "protocol": "soulmine.project-config.v1",
  "type": "config.patch",
  "messageId": "browser:42",
  "mutationId": "browser-session-a:17",
  "projectId": "sun-fly",
  "profileId": "main",
  "baseRevision": 16,
  "dirty": true,
  "operations": [
    { "op": "set", "key": "hero_camera", "value": "{\"yaw\":0.4}" }
  ],
  "nextSnapshotHash": "sha256:<computed hash>"
}
```

Один key может встретиться в patch только один раз. Patch не меняет `baseSaveId` и
`schemaVersion`.

Replace используется для save switch или полного push:

```text
baseRevision + baseSaveId + schemaVersion + dirty + save + nextSnapshotHash
```

Переключение `last -> variant` отправляется одной `config.replace`, а не серией patch:
native runtime никогда не должен увидеть половину выбранного save.

## Ошибки и last-good

`config.nack` не мутирует save, profile или revision. Коды v1:

- `profile-mismatch`;
- `stale-revision`;
- `mutation-id-conflict`;
- `snapshot-hash-mismatch`.

Schema/codec error означает malformed message и обрабатывается transport boundary до
reducer. Broker сначала durable-сохраняет новый authoritative revision и только затем
рассылает commit. Каждый runtime применяет его собственной frame-boundary транзакцией;
при локальной ошибке runtime сохраняет last-good image, сообщает ошибку отдельно и
повторяет authoritative snapshot после исправления. Распределённого двухфазного
commit между browser и всеми native consumers в v1 нет.

## Проверка

Конечные тесты не требуют npm-пакетов:

```bash
node --test contracts/runtime-sync/test/protocol-v1.test.js
```

Они проверяют канонизацию, raw-string границу Project Save, patch/replace, stale
revision, idempotent retransmit, conflict mutationId, hash rollback и разделение
ProjectConfig/BuildState/RuntimeState.
