import type { ConfigDescriptionItem, MonitorListItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";

export const CORN_FLIGHT_GUI_ACCENT = "#f25346";

export const PROJECT_INFO: ConfigDescriptionItem[] = [
    { name: "Planetary", desc: "Режим единого проекта с полными планетами и перелётами. Classic и Planetary используют один launcher-entry, но сохраняют раздельные настройки своих сцен." },
    { name: "↺", desc: "Сбрасывает только текущую группу. Кнопка в заголовке всего Pane возвращает проект к штатным значениям." },
];

export const PROJECT_VARIANT_INFO: ConfigDescriptionItem[] = [
    { name: "variant", desc: "Выбирает Classic или Planetary внутри одного проекта «Полёт туда». Изменение сохраняется до перезапуска сцены и применяется через общий launcher transition." },
    { name: "relaunch", desc: "Переключение варианта пересоздаёт активную сцену: WebGL-ресурсы старого режима освобождаются, а launcher удерживает переход до готовности нового кадра." },
];

export const FLIGHT_MODES_INFO: ConfigDescriptionItem[] = [
    { name: "Arcade Surface", desc: "Сохраняет существующий боковой режим The Aviator с локальным движением самолёта и Space-перелётом." },
    { name: "Chase Prototype", desc: "Включает камеру сзади, инерционное движение по сфере, управление высотой и прицеливание маршрута через Q." },
    { name: "изоляция", desc: "Переключение меняет только controller и camera rig; планеты, генератор, palette и TransferRoutePlan остаются общими." },
];

export const CHASE_MODE_INFO: ConfigDescriptionItem[] = [
    { name: "W / S", desc: "W накапливает скорость до max speed, S тормозит до min speed; без ввода текущая инерция сохраняется." },
    { name: "A / D", desc: "Поворачивает касательную движения вокруг локальной нормали планеты, позволяя лететь по всей сфере." },
    { name: "Space / Shift", desc: "Управляет высотой внутри min/max altitude; высота и вертикальная скорость сглаживаются climb response." },
    { name: "Q + double Space", desc: "Q показывает прогноз маршрута, двойной Space запускает перелёт по построенному spline." },
    { name: "camera", desc: "Chase rig следует сзади по forward/up персонажа и не использует OrbitControls во время игры." },
];

export const CLASSIC_PROJECT_INFO: ConfigDescriptionItem[] = [
    { name: "Classic · как было", desc: "Эталонная вариация по The Aviator: цилиндрическое море, кольцо облаков, исходная камера и плоская орбита бонусов." },
    { name: "Изоляция", desc: "Classic использует отдельный scene-конфиг внутри единого проекта. Настройки Planetary не меняют море, небо и раскладку Classic." },
    { name: "↺", desc: "Сбрасывает текущую группу к классическим значениям без перезапуска приложения." },
];

export const PALETTE_INFO: ConfigDescriptionItem[] = [
    { name: "The Color Palette", desc: "Каноническая палитра The Aviator. Все материалы сцены читают эти значения и обновляются без перезагрузки." },
    { name: "preset", desc: "Default, Neon, Night и Vintage применяют готовый набор. Ручное изменение любого цвета автоматически включает Custom." },
    { name: "skyTop / skyBottom", desc: "Цвета CSS-градиента за прозрачным WebGL canvas; fog задаёт цвет дальнего растворения объектов." },
];

export const SCENE_INFO: ConfigDescriptionItem[] = [
    { name: "fogNear / fogFar", desc: "Диапазон THREE.Fog: объекты начинают растворяться после fogNear и полностью смешиваются с небом к fogFar." },
    { name: "exposure", desc: "Экспозиция WebGLRenderer, влияющая на общий световой баланс сцены." },
];

export const LIGHT_INFO: ConfigDescriptionItem[] = [
    { name: "hemisphere", desc: "Мягкий свет неба и земли, формирующий общий low-poly объём." },
    { name: "ambient", desc: "Тёплый заполняющий свет из статьи, смягчающий тени." },
    { name: "sun", desc: "DirectionalLight с тенями; position задаёт направление освещения всей сцены." },
];

export const AIRPLANE_INFO: ConfigDescriptionItem[] = [
    { name: "response", desc: "Экспоненциальное сглаживание target -> plane position; большее значение даёт более быстрый отклик." },
    { name: "range", desc: "Mouse/touch input [-1..1] переводится в диапазон rangeX/rangeY вокруг defaultHeight." },
    { name: "roll / pitch", desc: "Наклон пропорционален оставшейся ошибке между target и текущим положением самолёта." },
];

export const SEA_INFO: ConfigDescriptionItem[] = [
    { name: "wave amplitude", desc: "Каждая вершина BufferGeometry движется по своей фазе между min/max amplitude." },
    { name: "wave speed", desc: "Скорость изменения фаз волн в радианах в секунду; анимация зависит от delta-time." },
];

export const SKY_INFO: ConfigDescriptionItem[] = [
    { name: "cloudCount", desc: "Количество процедурных low-poly облаков; изменение перестраивает только Sky object." },
    { name: "height / depth / scale", desc: "Диапазоны seeded-раскладки облаков вокруг общего радиального кольца." },
];

export const PLANETS_INFO: ConfigDescriptionItem[] = [
    { name: "Полная планета", desc: "Замкнутая geosphere без шва по азимуту: вода, песок, земля и трава вычисляются непрерывным 3D noise по направлению вершины." },
    { name: "Локальные группы", desc: "Current, Surface, Water, Biomes и Next имеют собственные настройки и сброс. Все изменения применяются автоматически без перезапуска приложения." },
];

export const CURRENT_PLANET_INFO: ConfigDescriptionItem[] = [
    { name: "preset", desc: "Reference возвращает спокойную поверхность в духе оригинального The Aviator; остальные пресеты меняют генератор и палитру." },
    { name: "radius / seed", desc: "Радиус задаёт масштаб мира, seed детерминированно повторяет материки, берег и распределение биомов." },
];

export const SURFACE_GENERATOR_INFO: ConfigDescriptionItem[] = [
    { name: "continents", desc: "Scale задаёт размер материков, octaves — количество уровней деталей непрерывного сферического noise." },
    { name: "sea / coast / sand", desc: "Sea level отделяет сушу от воды; coast и sand формируют мягкие цветовые пояса без открытых краёв и разрывов mesh." },
    { name: "live update", desc: "После изменения параметра планета автоматически перестраивается с короткой задержкой, чтобы результат сразу был виден во время настройки." },
];

export const WATER_PLANET_INFO: ConfigDescriptionItem[] = [
    { name: "waves", desc: "Амплитуда, частота и скорость анимируют вершины отдельной полной water-geosphere поверх рельефа." },
    { name: "rotation", desc: "Вода вращается вместе с планетой и получает дополнительное независимое движение." },
];

export const BIOME_PLANET_INFO: ConfigDescriptionItem[] = [
    { name: "density", desc: "Seeded low-poly объекты распределяются по всей пригодной поверхности, выше уровня песка и моря." },
];

export const ROTATION_PLANET_INFO: ConfigDescriptionItem[] = [
    { name: "planet", desc: "Вращает всю планету вместе с биомами и сферическим gameplay-полем; значение применяется без перестройки mesh." },
];

export const NEXT_PLANET_INFO: ConfigDescriptionItem[] = [
    { name: "next", desc: "Следующая планета создаётся заранее и остаётся видимой в мире до начала бесшовного перелёта." },
    { name: "auto generate", desc: "После посадки создаёт новую следующую планету с новым seed, радиусом и пресетом." },
];

export const TRANSFER_INFO: ConfigDescriptionItem[] = [
    { name: "distance", desc: "Расстояние между центрами планет; перед каждым перелётом target размещается на этой дистанции." },
    { name: "duration", desc: "Полное время кинематографического перелёта takeoff → cruise → approach → landing." },
    { name: "departure / arrival speed", desc: "Множители граничных скоростей Hermite motion profile; самолёт не останавливается перед переключением на локальную орбиту." },
    { name: "palette 50/50", desc: "Цветовая схема смешивается по пройденной длине маршрута: currentWeight=1-t, nextWeight=t, поэтому в середине пути веса ровно равны." },
    { name: "без телепорта", desc: "В конце маршрута world-transform самолёта сохраняется, а игровая frame принимает ориентацию точки входа." },
];

export const TRANSFER_ROUTE_INFO: ConfigDescriptionItem[] = [
    { name: "departure arc", desc: "Угол продолжения текущего движения вокруг первой сферы; маршрут сначала скользит над планетой и только затем выходит в межпланетный участок." },
    { name: "departure lift", desc: "Дополнительная высота точки схода над поверхностью первой планеты, набираемая плавно вдоль departure arc." },
    { name: "arrival arc", desc: "Угол огибающей второй планеты от зоны захвата до игровой точки посадки с сохранением конечной касательной." },
    { name: "arrival clearance", desc: "Высота начала посадочной дуги над поверхностью второй планеты." },
    { name: "arc height / lateral", desc: "Смещение центральной точки bridge-участка относительно связанных departure/arrival arcs." },
    { name: "endpoint / mid handle", desc: "Длины Bézier-handles мостового участка; общие касательные на стыках с планетарными дугами сохраняются автоматически." },
];

export const TRANSFER_CAMERA_PATH_INFO: ConfigDescriptionItem[] = [
    { name: "linked path", desc: "Камера генерируется из выборок airplane route, поэтому перестраивается вместе с дугами вылета, моста и посадки." },
    { name: "min / max distance", desc: "Ограничивает расстояние camera path от самолёта; overview не может бесконтрольно уйти от маршрута." },
    { name: "overview start / end", desc: "Диапазон маршрута, в котором камера переходит от follow framing к общему кадру двух планет и обратно." },
    { name: "plane framing", desc: "Вес самолёта в точке взгляда общего кадра: 0 держит центр между планетами, 1 полностью следует за самолётом." },
    { name: "path tension", desc: "Натяжение Catmull-Rom camera path между связанными с самолётом опорными позициями." },
    { name: "fit padding", desc: "Запас вокруг bounding-сфер планет при расчёте общего кадра; итог всё равно ограничивается max distance." },
];

export const INPUT_INFO: ConfigDescriptionItem[] = [
    { name: "desktop source", desc: "Выбирает Keyboard или Mouse только для desktop. Общий Touch Controls работает независимо; Touch only сохраняет совместимость старых конфигов, Off отключает весь ввод planetary-режима." },
    { name: "keyboard", desc: "WASD и стрелки плавно набирают управление за press duration и отпускают его за release duration; Space запускает перелёт." },
    { name: "pointer", desc: "Mouse задаёт нормализованную позицию [-1..1]. Touch проходит через общий AppInputRouter и два режима FLIGHT / CAMERA." },
    { name: "double Space", desc: "В Chase задаёт интервал между двумя нажатиями Space для запуска прыжка при активной траектории." },
    { name: "orbit", desc: "В режиме ORBIT вертикальная ось меняет наклон flight frame до max inclination, не меняя высоту самолёта в локальной плоскости." },
];

export const CAMERA_INFO: ConfigDescriptionItem[] = [
    { name: "follow", desc: "Отдельный camera rig экспоненциально следует за самолётом и не наследует его crash/transfer rotation." },
    { name: "look ahead", desc: "Точка взгляда смещается вперёд по локальной оси самолёта, чтобы раньше показывать маршрут." },
    { name: "cinematic FOV", desc: "Во время перелёта FOV плавно расширяется; перед посадкой follow-rig заранее сходится с игровой камерой по кривой с нулевой скоростью на границе." },
];

export const GAMEPLAY_INFO: ConfigDescriptionItem[] = [
    { name: "speed", desc: "Скорость мира растёт от baseSpeed к maxSpeed через acceleration и влияет на дистанцию, spawn и анимацию." },
    { name: "energy", desc: "Убывает со временем, пополняется монетами и при нуле переводит игру в состояние replay." },
    { name: "planet rings / obstacles", desc: "Количество колец и опасностей, заранее распределённых по сферическому полю каждой текущей и следующей планеты." },
];

export const CLASSIC_GAMEPLAY_INFO: ConfigDescriptionItem[] = [
    { name: "speed", desc: "Исходная иллюзия полёта: самолёт остаётся перед камерой, а море, облака, кольца и препятствия движутся вокруг него." },
    { name: "ring spawn", desc: "Группы колец появляются по пройденной дистанции и движутся по той же круговой плоскости, что в референсе." },
    { name: "obstacle spawn", desc: "Красные препятствия появляются отдельно от колец и вызывают классический collision displacement самолёта." },
];

export const DEBUG_INFO: ConfigDescriptionItem[] = [
    { name: "paused", desc: "Останавливает simulation update, оставляя GUI и renderer активными." },
    { name: "collision radii", desc: "Показывает дешёвые wireframe-сферы только по явному debug-флагу." },
];

export const FLIGHT_MONITORS: MonitorListItem[] = [
    { key: "inputX", label: "input_x", format: (v) => Number(v).toFixed(2) },
    { key: "inputY", label: "input_y", format: (v) => Number(v).toFixed(2) },
    { key: "targetY", label: "target_y", format: (v) => Number(v).toFixed(1) },
    { key: "responseError", label: "response", format: (v) => Number(v).toFixed(2) },
    { key: "responseError", label: "response graph", view: "graph", min: 0, max: 200 },
];

export const GAMEPLAY_MONITORS: MonitorListItem[] = [
    { key: "speed", label: "speed", format: (v) => Number(v).toFixed(3) },
    { key: "energy", label: "energy", format: (v) => Number(v).toFixed(1) },
    { key: "distance", label: "distance", format: (v) => Number(v).toFixed(0) },
    { key: "level", label: "level", format: (v) => String(Math.floor(Number(v))) },
    { key: "energy", label: "energy graph", view: "graph", min: 0, max: 100 },
];
