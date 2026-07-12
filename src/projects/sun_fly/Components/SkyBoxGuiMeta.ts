import type { ConfigDescriptionItem, MonitorListItem } from "../../../base/tweakpane/TweakpaneTools";

export const SKY_BOX_GUI = {
    folder: "SkyBox",
    accent: "#6ee7ff",
} as const;

export const SKY_BOX_RUNTIME_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает выбранный render-path SkyBox. Выключенный второй path не обновляется и не рисуется.",
    },
    {
        name: "type",
        desc: "Original сохраняет прежнюю сферу. Star volume оставляет random volume-path. Star morph владеет всем звёздным полем, выключает legacy Cloud stars и превращает стабильные instances в шлейфы.",
    },
];

export const SKY_BOX_APPEARANCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "glow / saturation",
        desc: "Glow масштабирует энергию старых линий, saturation регулирует цветовое разделение original shader.",
    },
    {
        name: "count / length / width",
        desc: "Параметры исходного procedural streak-поля. Они сохранены отдельно и не влияют на Star volume.",
    },
];

export const SKY_BOX_MOTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "speed / angle",
        desc: "Скорость shader-time и горизонтальный поворот original streak-поля.",
    },
];

export const SKY_BOX_HERO_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero",
        desc: "Старый способ подмешивания движения Hero/WorldField в угол, glow и shader-time original режима.",
    },
    {
        name: "glow / speed delta",
        desc: "Сила старой реакции яркости и времени на движение. На Star volume эти параметры не действуют.",
    },
];

export const SKY_BOX_VOLUME_STARS_INFO: ConfigDescriptionItem[] = [
    {
        name: "layout",
        desc: "Backdrop держит дальние звезды на сферической оболочке, Volume дает настоящий параллакс в периодическом кубе, Hybrid объединяет оба слоя в одном instanced draw.",
    },
    {
        name: "backdrop share",
        desc: "Доля дальних звезд в Hybrid. Оставшиеся instances становятся объемными; отдельный генератор и второй набор случайных позиций не создаются.",
    },
    {
        name: "seed / count",
        desc: "Seed детерминирует позиции. Для Volume random count меняет число активных instances, для Night grid является жёстким лимитом после density-отбора.",
    },
    {
        name: "volume",
        desc: "Размер периодического куба вокруг камеры. Пересечение границы происходит по одной дальней звезде с fade, без общего сброса поля.",
    },
    {
        name: "size / brightness",
        desc: "Interval случайного размера и яркости стабильных звезд. Ближние звезды дополнительно увеличиваются перспективой.",
    },
    {
        name: "twinkle",
        desc: "Детерминированное мерцание каждой звезды. Не использует покадровый random и не создает дрожание всего неба.",
    },
];

export const SKY_BOX_VOLUME_SHAPE_INFO: ConfigDescriptionItem[] = [
    {
        name: "softness",
        desc: "Меняет форму аналитического capsule-профиля от плотной линии к широкому мягкому свечению без дополнительного blur-pass.",
    },
    {
        name: "head",
        desc: "Яркость исходной точки на полной скорости. В покое звезда всегда сохраняет читаемую голову и не заменяется другим слоем.",
    },
    {
        name: "exposure",
        desc: "Финальный множитель энергии Star volume до post effects. Он не меняет скорость, длину или количество звезд.",
    },
];

export const SKY_BOX_MORPH_INFO: ConfigDescriptionItem[] = [
    {
        name: "ray length / width",
        desc: "Interval длины и относительная ширина четырех аналитических лучей. Это часть того же fragment shader, без texture и дополнительного прохода.",
    },
    {
        name: "long ray share",
        desc: "Доля звезд с заметными длинными лучами. Остальные получают короткий мягкий крест, поэтому idle-кадр остается естественным и дешевым по overdraw.",
    },
    {
        name: "ray fade",
        desc: "Interval effect, внутри которого лучи исчезают и проявляется шлейф той же instance-звезды. Позиция и цвет звезды не пересоздаются.",
    },
    {
        name: "trail / star",
        desc: "Отношение толщины шлейфа к радиусу звезды. Значение меньше единицы оставляет светящуюся голову заметно крупнее линии; линия дополнительно сужается к хвосту.",
    },
    {
        name: "tip light",
        desc: "Яркость компактного ядра на полной скорости. Ядро остается на конце своего шлейфа и не растворяется вместе с лучами.",
    },
];

export const SKY_BOX_MORPH_SOURCE_INFO: ConfigDescriptionItem[] = [
    {
        name: "star source",
        desc: "Night grid переносит четыре spherical-grid слоя прежнего Cloud shader в стабильные SkyBox instances. Volume random сохраняет предыдущий генератор объёма.",
    },
    {
        name: "grid density / scale",
        desc: "Density задаёт hash-threshold существования звезды, scale меняет число spherical cells. Перестроение выполняется только при изменении настройки, не каждый кадр.",
    },
    {
        name: "grid intensity",
        desc: "Множитель энергии перенесённого Night grid после brightness и twinkle. На скорость, число и форму шлейфов не влияет.",
    },
    {
        name: "warp share",
        desc: "Seed-стабильная доля звёзд, которая получает движение и шлейф. Остальные instances остаются статичными звёздами; изменение share не создаёт новый random.",
    },
    {
        name: "night ownership",
        desc: "При активном Star volume/Star morph CloudField не вызывает свой renderSkyStars. Night factor только плавно управляет видимостью Night grid внутри SkyBox.",
    },
];

export const SKY_BOX_MORPH_PATH_INFO: ConfigDescriptionItem[] = [
    {
        name: "trail path",
        desc: "Straight использует прежний один quad/draw. Motion history строит ribbon по истории итогового getSkyMotionVelocity. Flow добавляет к той же истории seed-синусоиду.",
    },
    {
        name: "segments",
        desc: "Число ribbon-сегментов на движущуюся звезду: 4/6/8. Стоимость trail triangles растёт линейно; Balanced обычно достаточно для плавного поворота.",
    },
    {
        name: "history time / mix",
        desc: "History time задаёт возраст сохранённой общей траектории, history mix смешивает прямой шлейф с траекторией. История одна на всё небо, а не отдельный буфер на звезду.",
    },
    {
        name: "wave amplitude / frequency",
        desc: "Interval seed-вариации Flow. Amplitude является долей экранной длины шлейфа; синус обнуляется у головы и хвоста, поэтому линия остаётся прикреплённой к звезде.",
    },
];

export const SKY_BOX_OPTIMIZATION_INFO: ConfigDescriptionItem[] = [
    {
        name: "draws / triangles",
        desc: "Straight использует один star draw. History/Flow добавляет второй draw только пока effect видим; frame показывает текущую стоимость, budget — максимум выбранных настроек.",
    },
    {
        name: "source cells / generated",
        desc: "Source cells проверяются CPU только при перестроении Night grid. Generated — прошедшие density threshold звёзды, active дополнительно ограничен count.",
    },
    {
        name: "build ms / rebuilds",
        desc: "Build ms — длительность последней CPU-пересборки source, а не расход каждого кадра. Rebuilds растет только при изменении seed, grid scale, density, count или source.",
    },
    {
        name: "attribute / history KiB",
        desc: "Attribute показывает GPU instance-данные текущего source. History — небольшой общий CPU-буфер с повторным использованием Vector3; per-star история не хранится.",
    },
    {
        name: "что уменьшать первым",
        desc: "Главные рычаги стоимости: warp share, segments, count/density, trail length и glow. History time почти не влияет на GPU, а grid scale влияет только на редкое CPU-перестроение.",
    },
];

export const SKY_BOX_VOLUME_WARP_INFO: ConfigDescriptionItem[] = [
    {
        name: "travel speed",
        desc: "Interval визуальной скорости прохождения объема от покоя к полному effect. Позиция интегрируется вперед и не откатывается при остановке.",
    },
    {
        name: "trail length",
        desc: "Interval длины шлейфа той же instance-звезды. При нуле звезда остается точкой, а не заменяется другим procedural-слоем.",
    },
    {
        name: "width / glow",
        desc: "Ширина аналитического capsule-профиля и его мягкий ореол. Это один shader pass без render texture.",
    },
    {
        name: "rgb spread",
        desc: "Interval разделения RGB-каналов вдоль одного шлейфа. Текущее значение интерполируется по effect.",
    },
    {
        name: "color / saturation",
        desc: "Mix сохраняет белые, спектральные, темные и редкие galaxy-звезды. Spectrum окрашивает обычные звезды, Classic оставляет теплый белый свет. Доплер считается по 3D-вектору.",
    },
];

export const SKY_BOX_VOLUME_RESPONSE_INFO: ConfigDescriptionItem[] = [
    {
        name: "follow hero / manual",
        desc: "Follow hero читает итоговую XYZ-скорость Hero или Probe. В manual сила задается вручную, а направление берется от камеры с yaw/pitch поправкой.",
    },
    {
        name: "activation speed",
        desc: "Interval start..full в единицах итоговой XYZ-скорости после input scale: speed_t = clamp((speed - start) / (full - start), 0, 1). Ниже start звёзды статичны, выше full шлейф максимален.",
    },
    {
        name: "rise / fall time",
        desc: "Независимые времена реакции: rise задаёт набор шлейфа, fall — возврат к статичным звёздам. Они не являются min/max и могут быть больше друг друга в любом порядке.",
    },
    {
        name: "effect curve / Hero limits",
        desc: "Curve преобразует сглаженный speed_t в effect. Cruise и boost — ориентиры из текущего motion-профиля Hero; Fit Hero ставит start=cruise и full=boost, но не связывает настройки навсегда.",
    },
];

export const SKY_BOX_VOLUME_DIRECTION_INFO: ConfigDescriptionItem[] = [
    {
        name: "direction time / curve",
        desc: "Плавность полного XYZ-направления: time задаёт время реакции, Curve меняет усиление по угловой ошибке. Camera только проецирует поле и не становится источником движения при follow hero.",
    },
];

export const SKY_BOX_VOLUME_DEBUG_INFO: ConfigDescriptionItem[] = [
    {
        name: "debug",
        desc: "Final показывает итог, Stars/Trails/Rays изолируют части профиля, Doppler проверяет направление, Static и Moving показывают seed-разделение warp share.",
    },
    {
        name: "runtime",
        desc: "Speed показывает вход, effect — фактическую силу, direction — отфильтрованный world-space вектор, travel и trail — переданные в shader значения.",
    },
];

export const SKY_BOX_VOLUME_MOTION_MONITORS: MonitorListItem[] = [
    { key: "speed_raw", label: "speed", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_scaled", label: "scaled", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_t", label: "speed_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect_target", label: "target", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect", label: "effect", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "travel_speed", label: "travel", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "trail_length", label: "trail", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "rgb_spread", label: "rgb", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "active_stars", label: "stars", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "backdrop_stars", label: "backdrop", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "volume_stars", label: "volume", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "speed_t", label: "speed graph", view: "graph", min: 0, max: 1 },
    { key: "effect", label: "effect graph", view: "graph", min: 0, max: 1 },
];

export const SKY_BOX_VOLUME_SPEED_MONITORS: MonitorListItem[] = [
    { key: "speed_raw", label: "speed raw", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_scaled", label: "speed input", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "cruise_speed", label: "Hero cruise", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "boost_speed", label: "Hero boost", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "speed_t", label: "speed_t", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "effect", label: "effect", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "response_time", label: "response t", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "response_mode", label: "response", format: (v: number) => Number(v) > 0.5 ? "rise" : Number(v) < -0.5 ? "fall" : "hold" },
    { key: "speed_t", label: "speed graph", view: "graph", min: 0, max: 1 },
    { key: "effect", label: "effect graph", view: "graph", min: 0, max: 1 },
];

export const SKY_BOX_VOLUME_DIRECTION_MONITORS: MonitorListItem[] = [
    { key: "direction_x", label: "dir x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "direction_y", label: "dir y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "direction_z", label: "dir z", format: (v: number) => Number(v || 0).toFixed(3) },
];

export const SKY_BOX_OPTIMIZATION_MONITORS: MonitorListItem[] = [
    { key: "source_mode", label: "source", format: (v: number) => Number(v) > 0.5 ? "night_grid" : "random" },
    { key: "night_factor", label: "night", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "source_cells", label: "source cells", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "generated_stars", label: "generated", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "source_build_ms", label: "build ms", format: (v: number) => Number(v || 0).toFixed(2) },
    { key: "source_builds", label: "rebuilds", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "active_stars", label: "active", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "static_stars", label: "static", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "moving_stars", label: "moving", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "path_mode", label: "path", format: (v: number) => Number(v) > 1.5 ? "flow" : Number(v) > 0.5 ? "history" : "straight" },
    { key: "path_segments", label: "segments", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "history_samples", label: "history samples", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "star_draws", label: "draws frame", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "star_draws_budget", label: "draws budget", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "frame_triangles", label: "tri frame", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "budget_triangles", label: "tri budget", format: (v: number) => Number(v || 0).toFixed(0) },
    { key: "attribute_kib", label: "attribute KiB", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "history_kib", label: "history KiB", format: (v: number) => Number(v || 0).toFixed(1) },
    { key: "frame_triangles", label: "tri graph", view: "graph", min: 0, max: 240000 },
];
