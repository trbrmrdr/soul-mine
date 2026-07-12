import { FolderApi } from "tweakpane";

import "./TweakpaneFieldHelp.scss";

export type ConfigFieldHelpMeta = {
    name: string;
    label: string;
    desc: string;
};

export type ConfigFieldHelpItem = ConfigFieldHelpMeta & {
    api: any;
};

export type ConfigFieldHelpOverlay = {
    hide: () => void;
    toggle: () => void;
};

export type ConfigFieldHelpDescription = {
    name: string;
    label?: string;
    desc: string;
};

const ACTIVE_OVERLAY_BY_PANE = new WeakMap<HTMLElement, () => void>();

function getApiElement(api: any) {
    return api?.element instanceof HTMLElement ? api.element : null;
}

function getFolderElement(folder: FolderApi) {
    return (folder as any)?.element instanceof HTMLElement
        ? (folder as any).element as HTMLElement
        : null;
}

export function addConfigFieldHelpOverlay({
    folder,
    title,
    fields,
}: {
    folder: FolderApi;
    title: string;
    fields: ConfigFieldHelpItem[];
}): ConfigFieldHelpOverlay {
    if (typeof document === "undefined" || fields.length === 0) {
        return { hide: () => undefined, toggle: () => undefined };
    }

    const folderEl = getFolderElement(folder);
    const paneEl = folderEl?.closest(".tp-dfwv") as HTMLElement | null;
    if (!folderEl || !paneEl) {
        return { hide: () => undefined, toggle: () => undefined };
    }

    const rows = fields.map((field) => {
        const rootEl = getApiElement(field.api);
        const labelEl = rootEl?.querySelector(".tp-lblv_l") as HTMLElement | null;
        const valueEl = rootEl?.querySelector(".tp-lblv_v") as HTMLElement | null;
        return { field, rootEl, labelEl, valueEl, anchorEl: null };
    }).filter((row) => row.rootEl && row.labelEl && row.valueEl) as Array<{
        field: ConfigFieldHelpItem;
        rootEl: HTMLElement;
        labelEl: HTMLElement;
        valueEl: HTMLElement;
        anchorEl: HTMLElement | null;
    }>;

    if (rows.length === 0) {
        return { hide: () => undefined, toggle: () => undefined };
    }
    folderEl.dataset.tpFieldHelpBound = "true";

    const overlay = document.createElement("div");
    overlay.className = "tp-field-help-overlay";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", title);

    const header = document.createElement("div");
    header.className = "tp-field-help-overlay-header";
    const headerTitle = document.createElement("div");
    headerTitle.className = "tp-field-help-overlay-title";
    headerTitle.textContent = title;
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "tp-field-help-overlay-close";
    closeButton.textContent = "×";
    closeButton.title = "Закрыть описание";
    closeButton.setAttribute("aria-label", "Закрыть описание");
    header.appendChild(headerTitle);
    header.appendChild(closeButton);
    overlay.appendChild(header);

    rows.forEach(({ field }) => {
        const row = document.createElement("div");
        row.className = "tp-field-help-overlay-row";
        const name = document.createElement("span");
        name.className = "tp-field-help-overlay-name";
        name.textContent = field.label;
        const key = document.createElement("span");
        key.className = "tp-field-help-overlay-key";
        key.textContent = `(${field.name})`;
        const description = document.createElement("div");
        description.className = "tp-field-help-overlay-description";
        description.textContent = field.desc;
        row.appendChild(name);
        row.appendChild(key);
        row.appendChild(description);
        overlay.appendChild(row);
    });

    const pointer = document.createElement("div");
    pointer.className = "tp-field-help-pointer";
    pointer.hidden = true;
    pointer.setAttribute("aria-hidden", "true");
    paneEl.appendChild(pointer);
    paneEl.appendChild(overlay);

    let open = false;
    let positionFrame = 0;
    let resizeObserver: ResizeObserver | null = null;
    let connectionObserver: MutationObserver | null = null;
    let activeRow = rows[0];

    const setLabelState = (active: boolean) => {
        rows.forEach(({ labelEl }) => {
            labelEl.classList.toggle("tp-field-help-label-active", active);
            labelEl.setAttribute("aria-expanded", active ? "true" : "false");
        });
    };

    const positionOverlay = () => {
        positionFrame = 0;
        if (!open) return;
        const valueRect = activeRow.valueEl.getBoundingClientRect();
        const labelRect = activeRow.labelEl.getBoundingClientRect();
        const contentRect = activeRow.anchorEl?.getBoundingClientRect() ?? labelRect;
        if (valueRect.width <= 0 || labelRect.height <= 0) {
            hide();
            return;
        }

        const viewportPadding = 8;
        const width = valueRect.width;
        overlay.style.width = `${width}px`;
        overlay.style.maxHeight = `${Math.max(120, window.innerHeight - viewportPadding * 2)}px`;
        overlay.style.visibility = "hidden";
        overlay.hidden = false;

        const desiredHeight = Math.min(overlay.scrollHeight, window.innerHeight - viewportPadding * 2, 460);
        const paneRect = paneEl.getBoundingClientRect();
        const rightLimit = Math.min(window.innerWidth - viewportPadding, paneRect.right - 4);
        const maxLeft = Math.max(viewportPadding, rightLimit - width);
        const desiredLeft = contentRect.right + 6;
        const left = Math.min(Math.max(viewportPadding, desiredLeft), maxLeft);
        const maxTop = Math.max(viewportPadding, window.innerHeight - desiredHeight - viewportPadding);
        const top = Math.min(Math.max(viewportPadding, labelRect.top), maxTop);

        overlay.style.left = `${Math.round(left)}px`;
        overlay.style.top = `${Math.round(top)}px`;
        overlay.style.maxHeight = `${Math.round(desiredHeight)}px`;
        overlay.style.visibility = "";

        const pointerHeight = 14;
        const pointerTop = Math.min(
            Math.max(top + 8, labelRect.top + labelRect.height * 0.5 - pointerHeight * 0.5),
            top + desiredHeight - pointerHeight - 8,
        );
        pointer.style.left = `${Math.round(left - 7)}px`;
        pointer.style.top = `${Math.round(pointerTop)}px`;
        pointer.hidden = false;
    };

    const schedulePosition = () => {
        if (!open || positionFrame !== 0) return;
        positionFrame = window.requestAnimationFrame(positionOverlay);
    };

    const stopTracking = () => {
        window.removeEventListener("resize", schedulePosition);
        window.removeEventListener("scroll", schedulePosition, true);
        window.removeEventListener("keydown", onWindowKeyDown);
        resizeObserver?.disconnect();
        resizeObserver = null;
        connectionObserver?.disconnect();
        connectionObserver = null;
        if (positionFrame !== 0) {
            window.cancelAnimationFrame(positionFrame);
            positionFrame = 0;
        }
    };

    const startTracking = () => {
        window.addEventListener("resize", schedulePosition);
        window.addEventListener("scroll", schedulePosition, true);
        window.addEventListener("keydown", onWindowKeyDown);
        if (typeof ResizeObserver !== "undefined") {
            resizeObserver = new ResizeObserver(schedulePosition);
            resizeObserver.observe(paneEl);
        }
        if (typeof MutationObserver !== "undefined") {
            connectionObserver = new MutationObserver(() => {
                if (!paneEl.isConnected) hide();
            });
            connectionObserver.observe(document.body, { childList: true, subtree: true });
        }
    };

    function onWindowKeyDown(event: KeyboardEvent) {
        if (event.key === "Escape") hide();
    }

    function hide() {
        if (!open) return;
        open = false;
        overlay.hidden = true;
        pointer.hidden = true;
        setLabelState(false);
        stopTracking();
        if (ACTIVE_OVERLAY_BY_PANE.get(paneEl) === hide) {
            ACTIVE_OVERLAY_BY_PANE.delete(paneEl);
        }
    }

    const show = (anchorRow = rows[0]) => {
        if (open) return;
        ACTIVE_OVERLAY_BY_PANE.get(paneEl)?.();
        ACTIVE_OVERLAY_BY_PANE.set(paneEl, hide);
        activeRow = anchorRow;
        open = true;
        overlay.hidden = false;
        setLabelState(true);
        startTracking();
        positionOverlay();
    };

    const toggle = (anchorRow = rows[0]) => {
        if (open) hide();
        else show(anchorRow);
    };

    rows.forEach((row) => {
        const { field, labelEl } = row;
        labelEl.innerHTML = "";
        labelEl.classList.add("tp-field-help-label");
        labelEl.tabIndex = 0;
        labelEl.setAttribute("role", "button");
        labelEl.setAttribute("aria-label", `${field.label}. Показать описание параметров группы`);
        labelEl.setAttribute("aria-expanded", "false");

        const primary = document.createElement("span");
        primary.className = "tp-field-help-label-primary";
        primary.textContent = field.label;
        const key = document.createElement("span");
        key.className = "tp-field-help-label-key";
        key.textContent = `(${field.name})`;
        row.anchorEl = key;
        labelEl.appendChild(primary);
        labelEl.appendChild(key);

        labelEl.addEventListener("mousedown", (event) => event.preventDefault());
        labelEl.addEventListener("dblclick", (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
        labelEl.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (event.detail > 1) return;
            toggle(row);
        });
        labelEl.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            toggle(row);
        });
    });

    closeButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        hide();
    });
    overlay.addEventListener("keydown", (event) => {
        if (event.key === "Escape") hide();
    });
    (folder as any).on?.("fold", (event: any) => {
        if (event?.expanded === false) hide();
    });

    return { hide, toggle };
}

export function enhanceTweakpanePaneFieldHelp(pane: { element?: HTMLElement }) {
    if (typeof document === "undefined" || !(pane?.element instanceof HTMLElement)) return 0;
    let enhanced = 0;
    pane.element.querySelectorAll<HTMLElement>(".tp-fldv").forEach((folderEl) => {
        if (folderEl.classList.contains("tp-desc-inline-folder") || folderEl.dataset.tpFieldHelpBound === "true") return;
        const title = (folderEl.querySelector(":scope > .tp-fldv_b .tp-fldv_t")?.textContent ?? "Параметры").trim();
        const adapter = {
            element: folderEl,
            title,
        } as unknown as FolderApi;
        const overlay = addConfigFieldHelpFromDescriptions({
            folder: adapter,
            title: `Описание: ${title}`,
            items: [{
                name: title,
                desc: `Параметры группы «${title}». Точное назначение специализированных полей дополняется в GuiMeta владельца.`,
            }],
        });
        if (overlay) enhanced += 1;
    });
    return enhanced;
}

const FIELD_WORDS_RU: Record<string, string> = {
    enable: "Включено",
    enabled: "Включено",
    debug: "Отладка",
    mode: "Режим",
    speed: "Скорость",
    max: "Максимум",
    min: "Минимум",
    count: "Количество",
    size: "Размер",
    scale: "Масштаб",
    radius: "Радиус",
    distance: "Расстояние",
    height: "Высота",
    width: "Ширина",
    angle: "Угол",
    intensity: "Интенсивность",
    strength: "Сила",
    opacity: "Прозрачность",
    color: "Цвет",
    mix: "Смешивание",
    threshold: "Порог",
    density: "Плотность",
    coverage: "Покрытие",
    softness: "Мягкость",
    quality: "Качество",
    resolution: "Разрешение",
    time: "Время",
    duration: "Длительность",
    follow: "Слежение",
    loop: "Повтор",
    play: "Воспроизведение",
    hour: "Час",
    clouds: "Облака",
    sun: "Солнце",
    stars: "Звёзды",
    fast: "Быстрое",
    finish: "Завершение",
    remain: "Остаток",
    line: "Линия",
    vector: "Вектор",
    point: "Точка",
    world: "Мир",
    frame: "Система координат",
    exposure: "Экспозиция",
    background: "Фон",
    camera: "Камера",
    actor: "Персонаж",
    input: "Управление",
    boost: "Ускорение",
    focus: "Фокус",
    axis: "Ось",
    manual: "Ручной",
    auto: "Автоматический",
    render: "Рендер",
    preload: "Предзагрузка",
    mobile: "Мобильные устройства",
    characters: "Персонажи",
    creatures: "Существа",
    trees: "Деревья",
    vertical: "Вертикаль",
    horizontal: "Горизонталь",
    jump: "Прыжок",
    dive: "Падение",
    curve: "Кривая",
    release: "Возврат",
    hold: "Удержание",
    ramp: "Нарастание",
    target: "Цель",
    position: "Позиция",
    rotation: "Поворот",
    rough: "Шероховатость",
    roughness: "Шероховатость",
    normal: "Нормали",
    environment: "Окружение",
    env: "Окружение",
    lens: "Линза",
    eyes: "Глаза",
    feathers: "Перья",
    detail: "Детали",
    body: "Тело",
    map: "Карта",
    maps: "Карты",
    cutout: "Отсечение",
    reflect: "Отражение",
    contrast: "Контраст",
    saturation: "Насыщенность",
};

function normalizeFieldName(value: string) {
    return value
        .replace(/\([^)]*\)/g, "")
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
}

function getDescriptionAliases(name: string) {
    return name
        .split(/\s*(?:\/|,|\bor\b)\s*/i)
        .map(normalizeFieldName)
        .filter(Boolean);
}

function createAutomaticRussianLabel(name: string) {
    const words = normalizeFieldName(name).split("_").filter(Boolean);
    if (words.length === 0) return name;
    const translated = words.map((word) => FIELD_WORDS_RU[word] ?? word);
    const label = translated.join(" ");
    return label.charAt(0).toUpperCase() + label.slice(1);
}

function createFallbackFieldDescription(name: string, groupTitle: string, items: ConfigFieldHelpDescription[]) {
    const normalized = normalizeFieldName(name);
    const words = normalized.split("_").filter(Boolean);
    const subject = createAutomaticRussianLabel(name).toLowerCase();
    const group = groupTitle.replace(/^Описание:\s*/i, "");
    if (words.some((word) => word === "enable" || word === "enabled")) {
        return `Включает или выключает режим «${group}».`;
    }
    if (words.includes("debug")) return `Управляет отладочным отображением «${group}».`;
    if (words.includes("speed")) return `Задаёт скорость для режима «${group}».`;
    if (words.includes("time") || normalized.endsWith("_t")) return `Задаёт время или длительность реакции в группе «${group}».`;
    if (words.includes("count")) return `Задаёт количество элементов в группе «${group}».`;
    if (words.includes("size") || words.includes("scale")) return `Задаёт ${subject} для группы «${group}».`;
    if (words.includes("color")) return `Задаёт цвет в группе «${group}».`;
    if (words.includes("opacity") || words.includes("alpha")) return `Задаёт прозрачность или alpha-порог в группе «${group}».`;
    if (words.includes("intensity") || words.includes("strength")) return `Задаёт силу воздействия в группе «${group}».`;
    if (words.includes("min") || words.includes("max")) return `Задаёт границу диапазона «${subject}» в группе «${group}».`;
    const context = items.length === 1 ? ` ${items[0].desc}` : "";
    return `Настраивает параметр «${subject}» в группе «${group}».${context}`;
}

export function addConfigFieldHelpFromDescriptions({
    folder,
    title,
    items,
}: {
    folder: FolderApi;
    title: string;
    items: ConfigFieldHelpDescription[];
}) {
    if (typeof document === "undefined") return null;
    const folderEl = getFolderElement(folder);
    if (!folderEl || folderEl.dataset.tpFieldHelpBound === "true") return null;
    const contentEl = folderEl.querySelector(":scope > .tp-fldv_c") as HTMLElement | null;
    if (!contentEl) return null;

    const descriptions = new Map<string, ConfigFieldHelpDescription>();
    items.forEach((item) => {
        getDescriptionAliases(item.name).forEach((alias) => descriptions.set(alias, item));
    });

    const fields: ConfigFieldHelpItem[] = [];
    Array.from(contentEl.children).forEach((child) => {
        if (!(child instanceof HTMLElement) || !child.classList.contains("tp-lblv")) return;
        const labelEl = child.querySelector(":scope > .tp-lblv_l") as HTMLElement | null;
        const technicalName = (labelEl?.textContent ?? "").trim();
        if (!technicalName) return;
        const item = descriptions.get(normalizeFieldName(technicalName));
        fields.push({
            api: { element: child },
            name: technicalName,
            label: item?.label ?? createAutomaticRussianLabel(technicalName),
            desc: item?.desc ?? createFallbackFieldDescription(technicalName, title, items),
        });
    });
    if (fields.length === 0) return null;
    return addConfigFieldHelpOverlay({ folder, title, fields });
}
