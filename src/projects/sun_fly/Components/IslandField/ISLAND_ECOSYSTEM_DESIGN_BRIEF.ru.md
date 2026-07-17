# Island Ecosystem — design brief

## Обещание игроку

Летающий остров должен читаться как часть того же живого мира: на его верхней
поверхности растут знакомые трава и деревья, оболочка физически непроходима, а
облака визуально расходятся вокруг объёма. Появление не должно выдавать стриминг
резким pop или отдельной сеткой потребителя.

## Игровой цикл

1. Игрок замечает силуэт в Far и выбирает траекторию.
2. В Mid проявляются форма и крупная растительность.
3. В Near становятся доступны плотная трава, деревья, контакт травы и collision.
4. Игрок облетает shell, садится сверху либо скользит вдоль боковой/нижней границы.
5. После выхода остров плавно исчезает; его runtime-ресурсы освобождаются.

Основные действия: полёт, обход препятствия, посадка сверху и чтение направления
ветра/облаков. Награда текущего прототипа — безопасная поверхность и визуальная
вариативность; authored ресурсы, сбор предметов и бой пока не входят.

## Архитектурный срез

- `IslandField` владеет только sparse XYZ records, закрытой shell, общим
  Near/Mid/Far transition и analytic solid query.
- `Grass` и `WorldVisualLab / Trees` являются независимыми opt-in consumers.
  Они переиспользуют существующие textures, density samplers, материалы и
  WorldWind, но не копируют residency.
- `CloudField State Field` получает bounded 2.5D obstacle adapter без нового
  render target. Полная 3D fluid/SDF simulation остаётся отдельным исследованием.
- Базовый проект является контрольной группой: все новые consumer-флаги и solid
  field выключены по умолчанию, а Off обязан освобождать собственные ресурсы.

## LOD и читаемость

- Far: shell и самый дешёвый растительный набор; никакой контактной логики.
- Mid: средняя геометрия и ограниченный набор деревьев/травы.
- Near: полный разрешённый budget, анимация деревьев, тени и direct grass contact.
- Preload: только record/asset readiness; скрытые GLTF clones и grass buffers не
  создаются.
- Frustum берётся от активной игровой камеры. Закрытая shell владеет depth;
  растительность гарантированно с обратной стороны не должна отправляться в draw.

## Критерии готовности прототипа

- При выключенных `Grass on Islands`, `Trees on Islands`, `Island flow` и
  `Solid Field` поведение и ресурсы baseline не меняются.
- Density zero создаёт ноль принятых roots; одинаковые seed/XYZ сохраняют identity
  между LOD и повторным входом.
- Общий cap не превышается в steady state; допустим только bounded overlap одного
  retiring LOD во время общего transition.
- Птица не проходит через верх, бок или низ установленной collision shell; только
  верх может давать grounded/support.
- Cloud obstacle остаётся совмещён с shell при WORLD_SCROLL и движении procedural
  phase, а его выключение не оставляет старую дырку в State Field.

## Ручная приёмка

- На границе Far→Preload shell, Grass и Trees затухают одним transition без pop;
  новый preload-only record не создаёт grass buffer или GLTF clone.
- При выключенном master Trees дочерний `Trees on Islands` можно заранее
  настроить; включение master применяет сохранённый профиль без второй копии GUI.
- `instances ≤ max_instances`, а `submitted ≤ 2 × max_instances` только при
  ненулевом monitor `LOD / asset overlap`; после стабилизации значения совпадают.
- При WORLD_SCROLL/автономной phase оранжевая obstacle-карта остаётся на shell
  независимо от поворота камеры; Off возвращает deterministic State baseline.

## Не входит в этот этап

Индивидуальные tree colliders, inverted perch/анимация сцепления ногами, persistent
trail на вертикально сложенных островах, authored biome editor, объекты/вода/реки,
разрушение, caves и полноценная 3D cloud-fluid simulation.
