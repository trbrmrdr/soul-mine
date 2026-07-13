import type {
    ConfigDescriptionItem,
    DebugLegendItem,
} from "../../../../base/tweakpane/TweakpaneTools";

const field = (name: string, label: string, desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name,
    label,
    desc,
    bullets,
    fieldHelp: true,
});

const group = (name: string, desc: string, bullets?: readonly string[]): ConfigDescriptionItem => ({
    name,
    desc,
    bullets,
    fieldHelp: false,
});

type NumberControlMeta = {
    label: string;
    min: number;
    max: number;
    step: number;
};

type IntervalControlMeta = NumberControlMeta & {
    format?: (value: number) => string;
};

export const HERO_SPIRIT_GUI = {
    accent: "#76dfff",
    root: { title: "The Spirit" },
    emitter: { title: "Источник поверхности" },
    generator: {
        title: "Генератор",
        emissionRate: { label: "Поток", min: 0.01, max: 3, step: 0.01 } as NumberControlMeta,
        spawnDelay: { label: "Окно рождения", min: 0, max: 2, step: 0.01 } as IntervalControlMeta,
        lifetime: { label: "Время жизни", min: 0.1, max: 5, step: 0.05 } as IntervalControlMeta,
        startRamp: { label: "Плавный старт", min: 0.05, max: 5, step: 0.05 } as NumberControlMeta,
    },
    simulator: { title: "Симуляция" },
    flow: {
        title: "Отделение и дальний шлейф",
        relativeWind: { label: "Обратный поток", min: 0, max: 3, step: 0.01 } as NumberControlMeta,
        spread: { label: "Разлёт", min: 0, max: 3, step: 0.005 } as NumberControlMeta,
    },
    surfaceFlow: {
        title: "Поток у поверхности",
        enabled: "enabled",
        duration: { label: "Время у поверхности", min: 0.02, max: 2, step: 0.01 } as NumberControlMeta,
        follow: { label: "Следование перу", min: 0, max: 1, step: 0.01 } as NumberControlMeta,
        tangentWind: { label: "Касательный ветер", min: 0, max: 3, step: 0.01 } as NumberControlMeta,
        lift: { label: "Подъём от пера", min: 0, max: 1, step: 0.002 } as NumberControlMeta,
        curlForce: { label: "Поверхностный Curl", min: 0, max: 5, step: 0.01 } as NumberControlMeta,
        startSize: { label: "Начальный размер", min: 0.02, max: 1, step: 0.01 } as NumberControlMeta,
        curvePreset: "Плавность отделения",
        curve: "Кривая отделения",
    },
    rendering: {
        title: "Отрисовка",
        style: "Стиль частиц",
        emissiveIntensity: { label: "Светимость", min: 0, max: 6, step: 0.05 } as NumberControlMeta,
        particleSize: { label: "Размер", min: 0.05, max: 5, step: 0.01 } as NumberControlMeta,
        opacity: { label: "Прозрачность", min: 0.01, max: 1, step: 0.01 } as NumberControlMeta,
        color1: "Основной цвет",
        color2: "Цвет затухания",
        backgroundColor: "Цвет дымки при исчезновении",
    },
    birdMaterial: {
        title: "Материал птицы",
        mode: "Материал птицы",
    },
    post: { title: "Постобработка Spirit" },
} as const;

export const HERO_SPIRIT_EMITTER_LEGEND: readonly DebugLegendItem[] = [{
    id: "spirit-emitter",
    label: "Emitter",
    description: "Текущая локальная точка fallback-emitter относительно птицы.",
    color: "#ff2bd6",
    shape: "point",
}];

export const HERO_SPIRIT_SURFACE_FLOW_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "spirit-surface-normal",
        label: "Нормаль",
        description: "Направление наружу от выбранного пера или участка поверхности.",
        color: "#60e8ff",
        shape: "line",
    },
    {
        id: "spirit-surface-tangent",
        label: "Ветер вдоль пера",
        description: "Относительный ветер после проекции на касательную плоскость поверхности.",
        color: "#ffb347",
        shape: "line",
    },
    {
        id: "spirit-surface-release",
        label: "Выход в шлейф",
        description: "Итоговое обратное направление после завершения поверхностной фазы.",
        color: "#ff4fd8",
        shape: "line",
    },
];

export const HERO_SPIRIT_ROOT_INFO: ConfigDescriptionItem[] = [
    group("The Spirit", "GPU-система частиц, рождающихся на анимированной поверхности птицы и уходящих в воздушный шлейф.", [
        "Header Enable создаёт или освобождает тяжёлые GPU-ресурсы обычным component path.",
        "Новые частицы рождаются только во время взлёта и полёта; уже выпущенные частицы доживают после остановки.",
        "Поток у поверхности является opt-in и не меняет сохранённый дальний шлейф, пока выключен.",
    ]),
    field("enabled", "enabled", "Главный переключатель The Spirit; при выключении освобождает FBO и particle-геометрию."),
];

export const HERO_SPIRIT_EMITTER_INFO: ConfigDescriptionItem[] = [
    group("Источник поверхности", "Выбирает реальную анимированную поверхность птицы или диагностический point fallback."),
    field("mode", "Источник", "Surface рождает частицы на перьях, крыльях, корпусе и хвосте; Point использует одну локальную точку.", ["Surface — основной рабочий режим.", "Point — fallback для диагностики ассета."]),
    field("follow", "Следовать за emitter", "Переносит fallback-emitter вместе с героем и сохраняет непрерывность между кадрами."),
    field("offset_right", "Сдвиг вправо", "Сдвигает fallback-emitter вдоль локальной правой оси птицы."),
    field("offset_up", "Сдвиг вверх", "Сдвигает fallback-emitter вдоль локальной вертикальной оси птицы."),
    field("offset_back", "Сдвиг назад", "Сдвигает fallback-emitter против продольного направления птицы."),
    field("scale", "Масштаб эффекта", "Масштабирует локальное пространство Spirit относительно фактического размера текущего персонажа."),
    field("reset_distance", "Порог телепорта", "Сбрасывает историю и GPU-state после большого скачка, чтобы шлейф не пересёк всю сцену."),
    field("surface_anchors", "Surface anchors", "Количество стабильных точек, обновляемых на skinned-поверхности; больше точек дают более равномерное покрытие, но увеличивают CPU upload."),
    field("surface_offset", "Отступ от поверхности", "Смещает место рождения вдоль нормали, предотвращая пересечение точки с пером."),
];

export const HERO_SPIRIT_GENERATOR_INFO: ConfigDescriptionItem[] = [
    group("Генератор", "Управляет индивидуальным циклом рождения и смерти внутри фиксированного GPU-пула."),
    field("emission_rate", "Поток", "Множитель скорости индивидуальных таймеров рождения; не создаёт CPU-генератор и не зависит от FPS."),
    field("spawn_delay", "Окно рождения", "Случайная пауза min–max перед повторным использованием умершей частицы; размывает синхронные полосы."),
    field("lifetime", "Время жизни", "Случайная длительность min–max от рождения на птице до полного затухания в шлейфе."),
    field("start_ramp", "Плавный старт", "Распределяет первое заполнение particle-пула во времени и предотвращает общий стартовый burst."),
];

export const HERO_SPIRIT_SIMULATOR_INFO: ConfigDescriptionItem[] = [
    group("Симуляция", "Определяет GPU-бюджет, временной масштаб и общий характер вихревого поля."),
    field("amount", "amount", "Размер GPU particle-пула; изменение пересоздаёт FBO, геометрию точек и shadow/motion материалы."),
    field("speed", "Скорость симуляции", "Масштабирует simulation delta; влияет одновременно на движение и старение частиц."),
    field("radius", "Радиус fallback", "Размер облака рождения только для диагностического Point-режима."),
    field("curlSize", "Масштаб Curl Noise", "Пространственная частота вихрей: большее значение создаёт более мелкие завитки."),
    field("attraction", "Притяжение fallback", "Возвращает Point-частицы к emitter; отрицательное значение отталкивает их."),
];

export const HERO_SPIRIT_FLOW_INFO: ConfigDescriptionItem[] = [
    group("Отделение и дальний шлейф", "Управляет скоростью после отрыва от пера и тем, как частица входит в сохранённый Bezier-шлейф."),
    field("attach_time", "Время крепления legacy", "Длительность старого прямого удержания у surface anchor; новый режим использует собственное время у поверхности."),
    field("surface_follow", "Следование поверхности legacy", "Сила старого удержания позиции около surface anchor до отделения."),
    field("detach_speed", "Скорость отделения", "Начальный импульс вдоль нормали поверхности в момент рождения."),
    field("spread", "Разлёт", "Случайный боковой импульс после отделения; большое значение разрушает читаемую форму крыльев."),
    field("velocity_inherit", "Наследование назад", "Доля обратной скорости героя, напрямую добавляемая частице."),
    field("air_drag", "Воздушное сопротивление", "Скорость, с которой свободная частица сходится к относительному воздушному потоку."),
    field("wind_influence", "Влияние ветра", "Вес внешнего MorphMesh-ветра и обратного потока в release velocity."),
    field("relative_wind", "Обратный поток", "Добавляет ветер против полного XYZ-вектора движения птицы."),
    field("curl_force", "Сила Curl Noise", "Интенсивность свободных вихрей после отделения от поверхности."),
    field("guide_strength", "Bezier-направляющая", "Притягивает дальний шлейф к истории реальной траектории птицы."),
    field("trail_seconds", "История шлейфа", "Интервал истории позиции героя, из которого строятся четыре Bezier-контрольные точки."),
];

export const HERO_SPIRIT_SURFACE_FLOW_INFO: ConfigDescriptionItem[] = [
    group("Поток у поверхности", "Короткая ранняя фаза: частица следует за анимированным пером, скользит по касательной и плавно переходит в готовый дальний шлейф.", [
        "Не создаёт второй particle pool или дополнительный render pass.",
        "Касательный ветер вычисляется проекцией относительного воздуха на плоскость пера.",
        "Кривая отделения меняет только переход от поверхности к дальнему шлейфу.",
    ]),
    field("enabled", "enabled", "Включает близкий surface-режим, не меняя сохранённые параметры дальнего шлейфа."),
    field("duration", "Время у поверхности", "Среднее экранное время, в течение которого новая частица остаётся возле движущегося пера."),
    field("follow", "Следование перу", "Вес привязки к текущему skinned surface anchor; меньшее значение разрешает больше скольжения вдоль крыла."),
    field("tangent_wind", "Касательный ветер", "Множитель относительного ветра, спроецированного вдоль поверхности пера."),
    field("lift", "Подъём от пера", "Небольшая скорость наружу по нормали, отделяющая точку от геометрии без резкого выброса."),
    field("curl_force", "Поверхностный Curl", "Сила мелкого касательного завихрения только во время близкой фазы."),
    field("start_size", "Начальный размер", "Доля общего размера в момент рождения; к концу поверхностной фазы частица вырастает до обычного размера."),
    field("release_curve_preset", "Плавность отделения", "Preset общей MotionCurve, определяющий скорость потери привязки к перу."),
    field("release_curve", "Кривая отделения", "Редактируемая cubic-bezier функция surface age 0..1 → release 0..1."),
];

export const HERO_SPIRIT_RENDER_INFO: ConfigDescriptionItem[] = [
    group("Отрисовка", "Цвет, форма и прозрачность частиц; параметры не меняют физическую траекторию."),
    field("style", "Стиль частиц", "Применяет безопасную цветовую палитру и светимость; Custom сохраняет ручные цвета без скрытого изменения физики.", ["Spirit — холодный исходный образ.", "Fire — яркое тёплое ядро и красное затухание.", "Ice — бело-голубое ядро и синее затухание.", "Custom — ручные значения полей ниже."]),
    field("emissive_intensity", "Светимость", "Умножает итоговый цвет до общего post-processing: значения выше 1 помогают глобальному bloom увидеть огонь без отдельного Spirit bloom-pass."),
    field("shadowDarkness", "Затемнение", "Вес общей shadow mask в цвете частиц."),
    field("useTriangleParticles", "Triangle particles", "Переключает круглые GPU-points на ориентированные по скорости треугольники."),
    field("color1", "Основной цвет", "Цвет новой и плотной частицы возле птицы."),
    field("color2", "Цвет затухания", "Цвет зрелой частицы перед финальным исчезновением."),
    field("bgColor", "Цвет дымки при исчезновении", "Слабый оттенок последних кадров жизни; это не фон сцены и не отдельный прозрачный pass."),
    field("particle_size", "Размер", "Общий экранный размер; поверхностный режим дополнительно уменьшает его около пера."),
    field("opacity", "Прозрачность", "Общая alpha частиц после fade-in и fade-out."),
];

export const HERO_SPIRIT_BIRD_MATERIAL_INFO: ConfigDescriptionItem[] = [
    group("Материал птицы", "Выбирает исходный сложный материал или Flow-owned dither-копию с сохранением карт и UV2."),
    field("mode", "Материал птицы", "Original не меняет материал; Dither создаёт управляемую Spirit-копию материала."),
    field("opacity", "Плотность Dither", "Доля фрагментов исходной птицы, остающихся после dither-discard."),
    field("tint", "Оттенок", "Цвет, подмешиваемый в исходные texture maps материала."),
    field("tint_mix", "Смешивание оттенка", "Вес Spirit tint относительно исходного цвета материала."),
    field("glow", "Свечение материала", "Добавляет цветовую яркость птице; отдельный bloom-pass не создаётся."),
    field("dither_scale", "Масштаб Dither", "Размер пространственного dither-паттерна растворения."),
];

export const HERO_SPIRIT_POST_INFO: ConfigDescriptionItem[] = [
    group("Постобработка Spirit", "Legacy локальные screen-pass настройки; для огня предпочтителен общий bloom проекта."),
    field("fxaa", "FXAA", "Включает локальное сглаживание результата Spirit post-pass."),
    field("motionBlur", "Motion blur", "Добавляет экранное размытие; выключено по умолчанию, чтобы точки не превращались в прямые линии."),
    field("motionBlurPause", "Пауза Motion Blur", "Замораживает motion history для диагностики."),
    field("motionMaxDistance", "Дальность Motion Blur", "Ограничивает максимальную длину экранного motion-вектора."),
    field("motionMultiplier", "Сила Motion Blur", "Масштабирует рассчитанное экранное смещение."),
    field("motionBlurQuality", "Качество Motion Blur", "Определяет число samples и стоимость motion-pass."),
    field("bloom", "Локальный Bloom", "Legacy bloom только для Spirit; не нужен для нового огня при рабочем глобальном bloom."),
    field("bloomRadius", "Радиус Bloom", "Радиус legacy Spirit bloom."),
    field("bloomAmount", "Сила Bloom", "Интенсивность legacy Spirit bloom."),
];
