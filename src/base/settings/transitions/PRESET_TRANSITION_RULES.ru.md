# Правила live-перехода Project Save

## Владение

- `ProjectPresetTransition` оркестрирует переход, но не знает внутренности систем проекта.
- Каждый сохраняемый config имеет одного runtime-owner и регистрирует один `RuntimeConfigAdapter` по своему portable `storageKey`.
- Capability map владельца явно классифицирует каждый поддержанный путь как `continuous`, `color`, `discrete`, `rebuild`, `ignored` или `unsupported`. Устаревшее поле старого save переводится в `ignored`, не воскрешается в runtime и оставляет актуальный default; ошибка типа или неполная актуальная схема остаётся `unsupported`.
- `Base` принадлежит framework-инструменту и не заменяется художественным вариантом сцены.

## Проверка до изменения runtime

- Target snapshot сначала полностью загружается, нормализуется и сравнивается с текущими owner-config.
- Coverage строится для всех изменённых storage keys и полей до первого `prepare`, config write или callback.
- `auto` и `live` при hard-ошибке coverage отказывают без изменений. `ignored` legacy-поля дают заметное warning, но не блокируют slot. Выбор Project Save никогда не вызывает page reload и не пытается применить поддержанную часть при hard-ошибке.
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
- Проект с физическими вариантами добавляет coverage-тест реальных snapshot-файлов. Каждая доступная пользователю пара SunFly обязана быть live-ready; hard `unsupported` считается ошибкой adapter-контракта и отказывает до мутации без reload. Допустимый `ignored` обязан быть только объяснённым legacy-полем и показывается как warning.
- Старый Project Save может быть разреженным относительно актуальной runtime-схемы. `adapter.normalize` обязан наложить только существующие в текущем owner поля save поверх полной актуальной схемы: отсутствие поля получает current/code default, удалённое поле save отбрасывается, объекты объединяются рекурсивно, массивы заменяются целиком. Операция с `undefined` после нормализации отказывается до мутации как настоящая ошибка adapter-схемы.
- Runtime `apply/rollback/commit` не обновляют Tweakpane самостоятельно. Все owner-callback и централизованный GUI refresh выполняются контроллером внутри suppression-секции, поэтому синхронное программное обновление не принимается за ручную правку и не отменяет переход.
- После изменения framework или owner-adapter выполняются профильные unit-тесты и standalone build проекта.
