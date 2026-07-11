import type { ConfigDescriptionItem, MonitorListItem } from "../../base/tweakpane/TweakpaneTools";

export const CORN_FLIGHT_GUI_ACCENT = "#f25346";

export const PROJECT_INFO: ConfigDescriptionItem[] = [
    { name: "Planetary", desc: "Экспериментальная вариация с полными планетами и перелётами. Classic сохраняется отдельным приложением и не меняется вместе с этой сценой." },
    { name: "↺", desc: "Сбрасывает только текущую группу. Кнопка в заголовке Project Settings возвращает весь проект к исходным значениям." },
];

export const CLASSIC_PROJECT_INFO: ConfigDescriptionItem[] = [
    { name: "Classic · как было", desc: "Эталонная вариация по The Aviator: цилиндрическое море, кольцо облаков, исходная камера и плоская орбита бонусов." },
    { name: "Изоляция", desc: "Classic использует отдельный storage-конфиг. Настройки Planetary не меняют море, небо и раскладку Classic." },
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
    { name: "current / next", desc: "Выбирают пресеты активной и следующей планеты; Apply перестраивает только выбранный объект без перезапуска приложения." },
    { name: "radius", desc: "Радиус поверхности в world units. Высота самолёта и орбита игровых объектов автоматически считаются от радиуса текущей планеты." },
    { name: "seed / roughness", desc: "Seed детерминированно повторяет форму поверхности, roughness задаёт амплитуду смещения вершин сферы." },
    { name: "land coverage / terrain", desc: "Полная water-сфера остаётся морем, а отобранные seed-noise треугольники образуют поднятые материки и острова над водой." },
    { name: "planet / water rotation", desc: "Планета, её биомы, облака и сферическое gameplay-поле вращаются вместе; вода имеет дополнительное медленное независимое вращение." },
    { name: "biome density", desc: "Количество seed-распределённых low-poly объектов и облачных кластеров на всей поверхности планеты." },
    { name: "Generate next", desc: "Создаёт следующий seed, радиус и палитру для тестового перелёта; auto generate повторяет это после посадки." },
];

export const TRANSFER_INFO: ConfigDescriptionItem[] = [
    { name: "distance", desc: "Расстояние между центрами планет; перед каждым перелётом target размещается на этой дистанции." },
    { name: "duration", desc: "Полное время кинематографического перелёта takeoff → cruise → approach → landing." },
    { name: "arc height / lateral", desc: "Контрольные точки cubic Bezier поднимают маршрут над планетами и добавляют боковую глубину траектории." },
    { name: "bank", desc: "Максимальный визуальный крен самолёта в середине перелёта; камера сохраняет устойчивый горизонт." },
];

export const INPUT_INFO: ConfigDescriptionItem[] = [
    { name: "keyboard", desc: "WASD и стрелки формируют оси управления; Space запускает перелёт, Z переключает изменение плоскости орбиты." },
    { name: "pointer", desc: "Мышь и touch задают нормализованную позицию [-1..1] внутри игрового экрана." },
    { name: "double tap", desc: "Два коротких touch-тапа внутри delay и distance вызывают тот же action, что Space; drag не считается тапом." },
    { name: "orbit", desc: "В режиме ORBIT вертикальная ось меняет наклон flight frame до max inclination, не меняя высоту самолёта в локальной плоскости." },
];

export const CAMERA_INFO: ConfigDescriptionItem[] = [
    { name: "follow", desc: "Отдельный camera rig экспоненциально следует за самолётом и не наследует его crash/transfer rotation." },
    { name: "look ahead", desc: "Точка взгляда смещается вперёд по локальной оси самолёта, чтобы раньше показывать маршрут." },
    { name: "cinematic FOV", desc: "Во время перелёта FOV плавно расширяется в середине маршрута и возвращается к игровому значению при посадке." },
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
