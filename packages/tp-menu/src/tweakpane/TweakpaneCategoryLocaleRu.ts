const CATEGORY_PHRASES_RU: Record<string, string> = Object.create(null);
CATEGORY_PHRASES_RU.analysis_performance = "Анализ · производительность";
CATEGORY_PHRASES_RU.pose_wrist_fallback_visible_only = "Запасная кисть из Pose · только видимая";
CATEGORY_PHRASES_RU.alignment_camera_scene = "Выравнивание · камера → сцена";
const CATEGORY_WORDS_RU: Record<string, string> = {
    advanced: "Расширенные",
    allow: "Разрешения",
    analysis: "Анализ",
    aqua: "Аква-эффект",
    base: "База",
    bloom: "Свечение",
    capability: "Возможности",
    count: "Количество",
    debug: "Отладка",
    diagnostics: "Диагностика",
    display: "Отображение",
    enable: "Включение",
    enabled: "Включено",
    fxaa: "Сглаживание FXAA",
    input: "Управление",
    layout: "Раскладка",
    mode: "Режим",
    pbr: "PBR-материал",
    pencil: "Карандашный эффект",
    performance: "Производительность",
    preview: "Просмотр",
    project: "Проект",
    render: "Рендер",
    runtime: "Выполнение",
    saves: "Сохранения",
    seed: "Сид",
    size: "Размер",
    source: "Источник",
    timeline: "Временная шкала",
    timing: "Тайминги",
    tools: "Инструменты",
    transition: "Переход",
    type: "Тип",
    uv: "UV-координаты",
    uv2: "UV2-координаты",
    volume: "Объём",
};

export type TweakpaneCategoryLocaleRuRegistration = {
    phrases?: Readonly<Record<string, string>>;
    words?: Readonly<Record<string, string>>;
};

/** Registers host/project vocabulary without transferring folder ownership to the package. */
export function registerTweakpaneCategoryLocaleRu(
    registration: TweakpaneCategoryLocaleRuRegistration,
) {
    const phraseEntries = Object.entries(registration.phrases ?? {}).map(([key, value]) => {
        const normalized = normalizeConfigCategoryTitle(key);
        const previous = CATEGORY_PHRASES_RU[normalized];
        CATEGORY_PHRASES_RU[normalized] = value;
        return { normalized, previous, value };
    });
    const wordEntries = Object.entries(registration.words ?? {}).map(([key, value]) => {
        const normalized = normalizeConfigCategoryTitle(key);
        const previous = CATEGORY_WORDS_RU[normalized];
        CATEGORY_WORDS_RU[normalized] = value;
        return { normalized, previous, value };
    });

    return () => {
        phraseEntries.forEach(({ normalized, previous, value }) => {
            if (CATEGORY_PHRASES_RU[normalized] !== value) return;
            if (previous === undefined) delete CATEGORY_PHRASES_RU[normalized];
            else CATEGORY_PHRASES_RU[normalized] = previous;
        });
        wordEntries.forEach(({ normalized, previous, value }) => {
            if (CATEGORY_WORDS_RU[normalized] !== value) return;
            if (previous === undefined) delete CATEGORY_WORDS_RU[normalized];
            else CATEGORY_WORDS_RU[normalized] = previous;
        });
    };
}

export function normalizeConfigCategoryTitle(value: string) {
    return value
        .replace(/\([^)]*\)/g, "")
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .replace(/(?:->|→)/g, "_")
        .trim()
        .toLowerCase()
        .replace(/[^a-zа-яё0-9]+/gi, "_")
        .replace(/^_+|_+$/g, "");
}

export function isConfigCategoryTitlePassthrough(value: string) {
    const normalized = normalizeConfigCategoryTitle(value);
    return !normalized
        || /[а-яё]/i.test(value)
        || /^light_?\d+$/i.test(normalized)
        || /^[\W_]+$/.test(value);
}

export function translateConfigCategoryTitle(value: string): string | null {
    const normalized = normalizeConfigCategoryTitle(value);
    if (isConfigCategoryTitlePassthrough(value)) return null;
    const phrase = CATEGORY_PHRASES_RU[normalized];
    if (phrase) return phrase;
    const words = normalized.split("_").filter(Boolean);
    if (words.length === 0 || !words.every((word) => CATEGORY_WORDS_RU[word])) return null;
    return words.map((word) => CATEGORY_WORDS_RU[word]).join(" ");
}
