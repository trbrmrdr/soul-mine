# Правила live-перехода Project Save

## Владение

- `ProjectPresetTransition` оркестрирует переход, но не знает внутренности систем проекта.
- Каждый сохраняемый config имеет одного runtime-owner и регистрирует один `RuntimeConfigAdapter` по своему portable `storageKey`.
- Capability map владельца явно классифицирует каждый поддержанный путь как `continuous`, `color`, `discrete`, `rebuild`, `ignored` или `unsupported`. Необъявленное поле не применяется частично.
- `Base` принадлежит framework-инструменту и не заменяется художественным вариантом сцены.

## Проверка до изменения runtime

- Target snapshot сначала полностью загружается, нормализуется и сравнивается с текущими owner-config.
- Coverage строится для всех изменённых storage keys и полей до первого `prepare`, config write или callback.
- `live` при неполном coverage отказывает без изменений. `auto` до изменений вызывает штатный reload path. `reload` всегда использует только штатный reload path.
- Нельзя скрывать неизвестное поле под `discrete`: оно обязано получить явную capability или честный fallback.

## Порядок кадра и транзакция

- Переход обновляется единственным `BaseApp` render loop через `update(deltaSeconds)`; собственный RAF, timer или второй loop запрещён.
- В каждом кадре сначала записываются значения всех owners в стабильном priority-order, затем в том же порядке вызываются owner callbacks. Callback не должен видеть наполовину обновлённый набор конфигов.
- `continuous` и `color` меняются по easing-кривой. `discrete` и `rebuild` переключаются один раз на своих порогах.
- Runtime callback применяет состояние без записи storage. Project snapshot записывается ровно один раз после успешных owner `commit`.
- Ошибка `prepare`, `apply` или `commit` откатывает все owner-config in-place, вызывает rollback callbacks в обратном порядке и не оставляет частично сохранённый snapshot.

## GUI, отмена и dispose

- GUI refresh ограничивается `guiRefreshHz` и не считается ручным редактированием. Ручная правка во время перехода использует настроенную политику `accept-current` или `rollback`.
- Retarget использует только настроенную политику; новый target также обязан пройти coverage до применения.
- `dispose` не вызывает callback уже освобождённого project-owner, не пишет storage и не создаёт отложенную работу.

## Проверки

- Unit-тесты обязаны проверять интерполяцию, linear-RGB, однократные пороги, двухфазный порядок, отсутствие промежуточных storage writes, fallback до мутации, rollback и cancel policy.
- Проект с физическими вариантами добавляет coverage-тест реальных snapshot-файлов. Для SunFly `last` и `variant` обязаны оставаться полностью live-ready.
- После изменения framework или owner-adapter выполняются профильные unit-тесты и standalone build проекта.
