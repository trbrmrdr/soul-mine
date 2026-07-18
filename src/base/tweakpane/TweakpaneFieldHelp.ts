import { FolderApi } from "tweakpane";
import {
    isConfigCategoryTitlePassthrough,
    translateConfigCategoryTitle,
} from "./TweakpaneCategoryLocaleRu";

import "./TweakpaneFieldHelp.scss";

export type ConfigFieldHelpMeta = {
    name: string;
    label: string;
    desc: string;
    bullets?: readonly string[];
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
    bullets?: readonly string[];
    fieldHelp?: boolean;
};

export type ConfigFieldHelpRequest = {
    folder: FolderApi;
    title: string;
    items: ConfigFieldHelpDescription[];
    scopeStartEl?: HTMLElement | null;
};

type FieldHelpRow = {
    field: ConfigFieldHelpItem;
    rootEl: HTMLElement;
    labelEl: HTMLElement;
    anchorEl: HTMLElement | null;
};

type FieldHelpScope = {
    title: string;
    rows: FieldHelpRow[];
};

type SharedFieldHelpOverlay = {
    hide: (scope?: FieldHelpScope) => void;
    toggle: (scope: FieldHelpScope, row: FieldHelpRow) => void;
};

const SHARED_OVERLAY_BY_PANE = new WeakMap<HTMLElement, SharedFieldHelpOverlay>();

const SECTION_ROW_CLASS = "tp-section-blade-hide-label";
const HELPER_CLASSES = [
    "tp-section-inline-folder",
    "tp-desc-inline-folder",
    "tp-section-panel-hide-label",
    "tp-desc-hide-label",
];

function getApiElement(api: any) {
    return api?.element instanceof HTMLElement ? api.element : null;
}

function getFolderElement(folder: FolderApi) {
    return (folder as any)?.element instanceof HTMLElement
        ? (folder as any).element as HTMLElement
        : null;
}

function isSameLabel(name: string, label: string) {
    return name.trim().toLowerCase() === label.trim().toLowerCase();
}

function renderHelpLabel(labelEl: HTMLElement, name: string, label: string) {
    labelEl.innerHTML = "";
    const primary = document.createElement("span");
    primary.className = "tp-field-help-label-primary";
    primary.textContent = name;
    labelEl.appendChild(primary);
    let anchorEl: HTMLElement = primary;
    if (!isSameLabel(name, label)) {
        const key = document.createElement("span");
        key.className = "tp-field-help-label-key";
        key.textContent = `(${label})`;
        labelEl.appendChild(key);
        anchorEl = key;
    }
    return anchorEl;
}

function readCategoryTechnicalTitle(titleEl: HTMLElement) {
    const stored = titleEl.dataset.tpCategoryKey;
    if (stored) return stored;
    const directText = Array.from(titleEl.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? "")
        .join(" ")
        .trim();
    return (directText || (titleEl.textContent ?? "").trim())
        .replace(/\s*↗+\s*$/, "")
        .trim();
}

function renderCategoryTitle(titleEl: HTMLElement, technicalTitle: string, translatedTitle: string) {
    Array.from(titleEl.childNodes).forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) node.remove();
    });
    titleEl.querySelectorAll(":scope > .tp-category-label-primary, :scope > .tp-category-label-key")
        .forEach((node) => node.remove());

    const primary = document.createElement("span");
    primary.className = "tp-category-label-primary";
    primary.textContent = technicalTitle;
    const key = document.createElement("span");
    key.className = "tp-category-label-key";
    key.textContent = `(${translatedTitle})`;
    titleEl.insertBefore(key, titleEl.firstChild);
    titleEl.insertBefore(primary, key);
}

function enhanceTweakpaneCategoryTitles(paneEl: HTMLElement) {
    paneEl.querySelectorAll<HTMLElement>(".tp-fldv_t, .tp-section-blade-title").forEach((titleEl) => {
        if (titleEl.dataset.tpCategoryLabelBound === "true") return;
        titleEl.dataset.tpCategoryLabelBound = "true";
        const technicalTitle = readCategoryTechnicalTitle(titleEl);
        titleEl.dataset.tpCategoryKey = technicalTitle;
        if (isConfigCategoryTitlePassthrough(technicalTitle)) {
            titleEl.dataset.tpCategoryStatus = "passthrough";
            return;
        }
        const translatedTitle = translateConfigCategoryTitle(technicalTitle);
        titleEl.dataset.tpCategoryStatus = translatedTitle ? "translated" : "missing";
        if (translatedTitle) renderCategoryTitle(titleEl, technicalTitle, translatedTitle);
    });
}

function createSharedFieldHelpOverlay(paneEl: HTMLElement): SharedFieldHelpOverlay {
    const overlay = document.createElement("div");
    overlay.className = "tp-field-help-overlay";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");

    const header = document.createElement("div");
    header.className = "tp-field-help-overlay-header";
    const headerTitle = document.createElement("div");
    headerTitle.className = "tp-field-help-overlay-title";
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "tp-field-help-overlay-close";
    closeButton.textContent = "×";
    closeButton.title = "Close description (Закрыть описание)";
    closeButton.setAttribute("aria-label", "Close description (Закрыть описание)");
    header.appendChild(headerTitle);
    header.appendChild(closeButton);
    overlay.appendChild(header);

    const body = document.createElement("div");
    body.className = "tp-field-help-overlay-body";
    overlay.appendChild(body);

    const renderScope = (scope: FieldHelpScope) => {
        headerTitle.textContent = scope.title;
        overlay.setAttribute("aria-label", scope.title);
        body.replaceChildren();
        scope.rows.forEach(({ field }) => {
            const row = document.createElement("div");
            row.className = "tp-field-help-overlay-row";
            const name = document.createElement("span");
            name.className = "tp-field-help-overlay-name";
            name.textContent = field.name;
            row.appendChild(name);
            if (!isSameLabel(field.name, field.label)) {
                const key = document.createElement("span");
                key.className = "tp-field-help-overlay-key";
                key.textContent = `(${field.label})`;
                row.appendChild(key);
            }
            const description = document.createElement("div");
            description.className = "tp-field-help-overlay-description";
            description.textContent = field.desc;
            row.appendChild(description);
            const bullets = field.bullets ?? [];
            if (bullets.length > 0) {
                const list = document.createElement("ul");
                list.className = "tp-field-help-overlay-bullets";
                bullets.forEach((bullet) => {
                    const li = document.createElement("li");
                    li.textContent = bullet;
                    list.appendChild(li);
                });
                row.appendChild(list);
            }
            body.appendChild(row);
        });
    };

    const pointer = document.createElement("div");
    pointer.className = "tp-field-help-pointer";
    pointer.hidden = true;
    pointer.setAttribute("aria-hidden", "true");
    document.body.appendChild(pointer);
    document.body.appendChild(overlay);

    let open = false;
    let positionFrame = 0;
    let resizeObserver: ResizeObserver | null = null;
    let connectionObserver: MutationObserver | null = null;
    let activeScope: FieldHelpScope | null = null;
    let activeRow: FieldHelpRow | null = null;

    const syncThemeVariables = () => {
        const computed = window.getComputedStyle(paneEl);
        for (let index = 0; index < computed.length; index++) {
            const name = computed.item(index);
            if (!name.startsWith("--tp-") && !name.startsWith("--soulmine-")) continue;
            const value = computed.getPropertyValue(name);
            overlay.style.setProperty(name, value);
            pointer.style.setProperty(name, value);
        }
    };

    const setLabelState = (scope: FieldHelpScope | null, active: boolean) => {
        scope?.rows.forEach(({ labelEl }) => {
            labelEl.classList.toggle("tp-field-help-label-active", active);
            labelEl.setAttribute("aria-expanded", active ? "true" : "false");
        });
    };

    const positionOverlay = () => {
        positionFrame = 0;
        if (!open) return;
        if (!activeRow) return;
        const labelRect = activeRow.labelEl.getBoundingClientRect();
        if (labelRect.height <= 0) {
            hide();
            return;
        }

        const viewport = window.visualViewport;
        const viewportLeft = viewport?.offsetLeft ?? 0;
        const viewportTop = viewport?.offsetTop ?? 0;
        const viewportWidth = viewport?.width ?? window.innerWidth;
        const viewportHeight = viewport?.height ?? window.innerHeight;
        const viewportRight = viewportLeft + viewportWidth;
        const viewportBottom = viewportTop + viewportHeight;
        const viewportPadding = 8;
        const paneRect = paneEl.getBoundingClientRect();
        // Просторный popup слева от панели; внутри панели только когда слева нет места.
        const spaceLeftOfPane = paneRect.left - viewportLeft - viewportPadding - 10;
        const placeLeftOfPane = spaceLeftOfPane >= 240;
        const width = placeLeftOfPane
            ? Math.min(380, spaceLeftOfPane)
            : Math.min(380, Math.max(220, Math.min(paneRect.width - viewportPadding, viewportWidth - viewportPadding * 2)));

        overlay.style.width = `${Math.round(width)}px`;
        overlay.style.maxHeight = `${Math.max(120, viewportHeight - viewportPadding * 2)}px`;
        overlay.style.visibility = "hidden";
        overlay.hidden = false;

        const desiredHeight = Math.min(overlay.scrollHeight, viewportHeight - viewportPadding * 2, 420);
        let left: number;
        if (placeLeftOfPane) {
            left = paneRect.left - width - 10;
        } else {
            const contentRect = activeRow.anchorEl?.getBoundingClientRect() ?? labelRect;
            const rightLimit = Math.min(viewportRight - viewportPadding, paneRect.right - 4);
            const maxLeft = Math.max(viewportLeft + viewportPadding, rightLimit - width);
            left = Math.min(Math.max(viewportLeft + viewportPadding, contentRect.right + 6), maxLeft);
        }
        const maxTop = Math.max(viewportTop + viewportPadding, viewportBottom - desiredHeight - viewportPadding);
        const top = Math.min(Math.max(viewportTop + viewportPadding, labelRect.top), maxTop);

        overlay.style.left = `${Math.round(left)}px`;
        overlay.style.top = `${Math.round(top)}px`;
        overlay.style.maxHeight = `${Math.round(desiredHeight)}px`;
        overlay.style.visibility = "";

        const pointerHeight = 14;
        const pointerTop = Math.min(
            Math.max(top + 8, labelRect.top + labelRect.height * 0.5 - pointerHeight * 0.5),
            top + desiredHeight - pointerHeight - 8,
        );
        pointer.classList.toggle("tp-field-help-pointer-flip", placeLeftOfPane);
        pointer.style.left = `${Math.round(placeLeftOfPane ? left + width - 1 : left - 7)}px`;
        pointer.style.top = `${Math.round(pointerTop)}px`;
        pointer.hidden = false;
    };

    const schedulePosition = () => {
        if (!open || positionFrame !== 0) return;
        positionFrame = window.requestAnimationFrame(positionOverlay);
    };

    const onTrackedScroll = (event: Event) => {
        const target = event.target;
        if (target instanceof Node && overlay.contains(target)) return;
        schedulePosition();
    };

    const onDocumentPointerDown = (event: PointerEvent) => {
        const path = event.composedPath();
        if (path.includes(overlay)) return;
        if (activeRow && path.includes(activeRow.labelEl)) return;
        hide();
    };

    const onWindowBlur = () => hide();

    const stopTracking = () => {
        document.removeEventListener("pointerdown", onDocumentPointerDown, true);
        window.removeEventListener("resize", schedulePosition);
        window.removeEventListener("scroll", onTrackedScroll, true);
        window.removeEventListener("keydown", onWindowKeyDown);
        window.removeEventListener("blur", onWindowBlur);
        window.visualViewport?.removeEventListener("resize", schedulePosition);
        window.visualViewport?.removeEventListener("scroll", schedulePosition);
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
        document.addEventListener("pointerdown", onDocumentPointerDown, true);
        window.addEventListener("resize", schedulePosition);
        window.addEventListener("scroll", onTrackedScroll, true);
        window.addEventListener("keydown", onWindowKeyDown);
        window.addEventListener("blur", onWindowBlur);
        window.visualViewport?.addEventListener("resize", schedulePosition);
        window.visualViewport?.addEventListener("scroll", schedulePosition);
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
        setLabelState(activeScope, false);
        stopTracking();
        activeScope = null;
        activeRow = null;
    }

    const show = (scope: FieldHelpScope, anchorRow: FieldHelpRow) => {
        if (open) hide();
        activeScope = scope;
        activeRow = anchorRow;
        renderScope(scope);
        syncThemeVariables();
        open = true;
        overlay.hidden = false;
        setLabelState(scope, true);
        startTracking();
        positionOverlay();
    };

    closeButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        hide();
    });
    body.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
    overlay.addEventListener("keydown", (event) => {
        if (event.key === "Escape") hide();
    });

    return {
        hide: (scope) => {
            if (!scope || activeScope === scope) hide();
        },
        toggle: (scope, row) => {
            if (open && activeScope === scope) hide();
            else show(scope, row);
        },
    };
}

function getSharedFieldHelpOverlay(paneEl: HTMLElement) {
    const current = SHARED_OVERLAY_BY_PANE.get(paneEl);
    if (current) return current;
    const created = createSharedFieldHelpOverlay(paneEl);
    SHARED_OVERLAY_BY_PANE.set(paneEl, created);
    return created;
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
        return { field, rootEl, labelEl, anchorEl: null };
    }).filter((row) => (
        row.rootEl && row.labelEl && row.rootEl.dataset.tpFieldHelpBound !== "true"
    )) as FieldHelpRow[];

    if (rows.length === 0) {
        return { hide: () => undefined, toggle: () => undefined };
    }

    rows.forEach(({ rootEl }) => {
        rootEl.dataset.tpFieldHelpBound = "true";
    });
    const scope: FieldHelpScope = { title, rows };
    const shared = getSharedFieldHelpOverlay(paneEl);

    rows.forEach((row) => {
        const { field, labelEl } = row;
        labelEl.classList.add("tp-field-help-label");
        labelEl.tabIndex = 0;
        labelEl.setAttribute("role", "button");
        labelEl.setAttribute("aria-label", `${field.label}. Показать описание параметров группы`);
        labelEl.setAttribute("aria-expanded", "false");
        row.anchorEl = renderHelpLabel(labelEl, field.name, field.label);

        labelEl.addEventListener("mousedown", (event) => event.preventDefault());
        labelEl.addEventListener("dblclick", (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
        labelEl.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (event.detail > 1) return;
            shared.toggle(scope, row);
        });
        labelEl.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            shared.toggle(scope, row);
        });
    });

    (folder as any).on?.("fold", (event: any) => {
        if (event?.expanded === false) shared.hide(scope);
    });

    return {
        hide: () => shared.hide(scope),
        toggle: () => shared.toggle(scope, rows[0]),
    };
}

// Стандартные термины: не переводятся и не переименовываются. Явный item из GuiMeta
// всё равно может дать им описание (например, значения type), но label остаётся исходным.
const FIELD_STANDARD_TERMS = new Set([
    "enabled",
    "enable",
    "disabled",
    "type",
    "layout",
    "seed",
    "count",
    "volume",
    "size",
    "min",
    "max",
    "clip",
    "reset",
    "fxaa",
    "bloom",
    "columns",
]);

// Устойчивые словосочетания целиком. Приоритет ниже явного label из GuiMeta.
const FIELD_PHRASES_RU: Record<string, string> = {
    "air lift": "Затяжной подъём",
    "air lift v": "Скорость затяжного подъёма",
    "air lift t": "Время затяжного подъёма",
    "adopt mode": "Режим принятия орбиты",
    "adopt t": "Время принятия орбиты",
    "alpha maps": "Карты прозрачности",
    "alpha uv": "UV прозрачности",
    "back color": "Цвет фона",
    "backdrop share": "Доля дальнего слоя",
    "blade h": "Высота травинки",
    "blade w": "Ширина травинки",
    "body bump": "Bump тела",
    "body meshes": "Meshes тела",
    "beak": "Клюв",
    "center": "Центр",
    "coat": "Покрытие",
    "camear ortho": "Ортографическая камера",
    "can fly": "Может летать",
    "capture t": "Время захвата",
    "cam follow t": "Время слежения камеры",
    "ch size": "Размер окна",
    "character": "Персонаж",
    "controlled t": "Реакция на управление",
    "damping t": "Вязкость позиции",
    "deadzone": "Мёртвая зона",
    "debug preview": "Debug Preview",
    "debug draw": "Debug Draw",
    "depth": "Глубина",
    "dbg bounds": "Границы персонажа",
    "dbg contact": "Контакт с поверхностью",
    "double": "Двойной импульс",
    "dive power": "Сила пике",
    "day horizon": "Дневной горизонт",
    "enter speed": "Скорость входа",
    "external t": "Реакция на внешнюю силу",
    "eye env": "Окружение глаз",
    "eyelids": "Веки",
    "follow hero": "Следовать за героем",
    "follow k": "Сила слежения",
    "full speed": "Скорость полной реакции",
    "feather bump": "Bump перьев",
    "glow delta": "Дельта свечения",
    "helper shapes": "Helper-геометрия",
    "gloss maps": "Карты глянца",
    "gloss uv": "UV глянца",
    "gloss": "Глянец",
    "grace t": "Задержка отпускания",
    "hard scale": "Масштаб Hard Zone",
    "hard bump": "Жёсткий Bump",
    "height k": "Масштаб высоты",
    "hold t": "Время удержания",
    "hysteresis k": "Сила гистерезиса",
    "h": "Высота",
    "in t": "Время входа",
    "jump 1 h": "Высота первого прыжка",
    "jump 1 curve": "Кривая первого прыжка",
    "jump 1 curve4": "Редактор первого прыжка",
    "jump 2 h": "Высота второго прыжка",
    "jump 2 curve": "Кривая второго прыжка",
    "jump 2 curve4": "Редактор второго прыжка",
    "jump up t": "Время подъёма прыжка",
    "jump window": "Окно второго прыжка",
    "air repeat": "Повторный подъём",
    "requires shift": "Требовать Shift",
    "jump visual t": "Время визуального прыжка",
    "jump power": "Сила прыжка",
    "lag t": "Компенсация отставания",
    "lift release t": "Возврат после подъёма",
    "left": "Влево",
    "legs": "Лапы",
    "meshes": "Meshes",
    "max lag": "Максимальное отставание",
    "max step": "Максимальный шаг",
    "normal uv": "UV нормалей",
    "color b": "Цвет B",
    "edge high": "Верхний порог края",
    "order": "Порядок",
    "pitch max v": "Максимальная скорость наклона",
    "pressure k": "Масштаб давления",
    "progress speed": "Скорость прогресса",
    "pull out t": "Время выхода из коллизии",
    "radius k": "Масштаб радиуса",
    "radius limits": "Ограничения радиуса",
    "response": "Отклик поля",
    "response t": "Время реакции",
    "relief": "Рельеф",
    "right": "Вправо",
    "sat": "Насыщенность",
    "spec": "Блик",
    "sphere r": "Радиус сферы",
    "return t": "Время возврата",
    "return hold t": "Задержка возврата",
    "smooth t": "Время сглаживания",
    "softness k": "Масштаб мягкости",
    "speed delta": "Дельта скорости",
    "support k": "Сила поддержки",
    "subsur contrast": "Контраст Subsurface",
    "subsur maps": "Карты Subsurface",
    "subsur": "Subsurface",
    "release t": "Время отпускания",
    "y deadzone": "Мёртвая зона Y",
    "y max": "Максимальное смещение Y",
    "yaw max v": "Максимальная скорость поворота",
    "uv1 bump": "Bump UV1",
    "uv2 subsur": "Subsurface UV2",
    "tongue": "Язык",
    "offset up": "Сдвиг вверх",
    "offset down": "Сдвиг вниз",
    "trail length": "Длина шлейфа",
    "travel speed": "Скорость прохождения",
    "activation speed": "Скорость активации",
    "rise time": "Время нарастания",
    "fall time": "Время спада",
    "current speed": "Текущая скорость",
};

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
    length: "Длина",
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
    brightness: "Яркость",
    glow: "Свечение",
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
    offset: "Сдвиг",
    up: "Вверх",
    down: "Вниз",
    delta: "Дельта",
    trail: "Шлейф",
    fade: "Затухание",
    twinkle: "Мерцание",
    rise: "Нарастание",
    fall: "Спад",
    direction: "Направление",
    current: "Текущая",
    share: "Доля",
    spread: "Разброс",
    segments: "Сегменты",
    history: "История",
    wave: "Волна",
    amplitude: "Амплитуда",
    frequency: "Частота",
};

function normalizeFieldName(value: string) {
    return value
        .replace(/\([^)]*\)/g, "")
        .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_");
}

export function isStandardConfigFieldName(value: string) {
    const normalized = normalizeFieldName(value);
    return FIELD_STANDARD_TERMS.has(normalized)
        || /(?:^|_)curve4?$/.test(normalized)
        || normalized === "ramp"
        || normalized === "preset"
        || normalized === "preview"
        || normalized === "status"
        || normalized === "loaded"
        || normalized === "fps"
        || normalized === "frame_ms";
}

function getDescriptionAliases(name: string) {
    return name
        .split(/\s*(?:\/|,|\bor\b)\s*/i)
        .map(normalizeFieldName)
        .filter(Boolean);
}

// Перевод "всё или ничего": частично известные имена остаются без изменений,
// чтобы не возникали гибриды вроде "Current Скорость".
function translateFieldName(name: string): string | null {
    const normalized = normalizeFieldName(name);
    if (!normalized || FIELD_STANDARD_TERMS.has(normalized)) return null;
    const phrase = FIELD_PHRASES_RU[normalized.replace(/_/g, " ")];
    if (phrase) return phrase;
    const gradientKey = normalized.match(/^key_(\d+)_(color|position)$/);
    if (gradientKey) {
        return `Ключ ${gradientKey[1]}: ${gradientKey[2] === "color" ? "цвет" : "позиция"}`;
    }
    const words = normalized.split("_").filter(Boolean);
    if (words.length === 0 || !words.every((word) => FIELD_WORDS_RU[word])) return null;
    const joined = words.map((word) => FIELD_WORDS_RU[word]).join(" ").toLowerCase();
    return joined.charAt(0).toUpperCase() + joined.slice(1);
}

function isHelperElement(el: HTMLElement) {
    return HELPER_CLASSES.some((className) => el.classList.contains(className));
}

function isConfigFieldRow(rowEl: HTMLElement) {
    if (rowEl.classList.contains(SECTION_ROW_CLASS) || isHelperElement(rowEl)) return false;
    if (rowEl.closest(".tp-desc-inline-folder, .tp-section-inline-folder")) return false;
    const valueEl = rowEl.querySelector(":scope > .tp-lblv_v");
    if (!valueEl || valueEl.querySelector(":scope > .tp-btnv, :scope > .tp-mllv, :scope > .tp-section-blade, :scope > .tp-desc-module")) return false;
    if (valueEl.querySelector("input[readonly]")) return false;
    return !!valueEl.querySelector(":scope > .tp-sldtxtv, :scope > .tp-ckbv, :scope > .tp-lstv, :scope > .tp-colv, :scope > .tp-pndtxtv, :scope > .tp-cbzv, :scope > .tp-txtv, :scope > .tp-rsltxtv, :scope > .tp-sglv");
}

/** Одноразово оформляет понятные подписи без popup и без наблюдения за DOM. */
export function enhanceTweakpanePaneFieldLabels(pane: { element?: HTMLElement }) {
    if (typeof document === "undefined" || !(pane?.element instanceof HTMLElement)) return;
    enhanceTweakpaneCategoryTitles(pane.element);
    pane.element.querySelectorAll<HTMLElement>(".tp-lblv").forEach((rowEl) => {
        if (!isConfigFieldRow(rowEl) || rowEl.dataset.tpFieldHelpBound === "true") return;
        const labelEl = rowEl.querySelector(":scope > .tp-lblv_l") as HTMLElement | null;
        const technicalName = rowEl.dataset.tpFieldHelpKey ?? (labelEl?.textContent ?? "").trim();
        if (!labelEl || !technicalName) return;
        rowEl.dataset.tpFieldHelpKey = technicalName;
        if (isStandardConfigFieldName(technicalName)) {
            rowEl.dataset.tpFieldHelpStatus = "standard";
            return;
        }
        const translated = translateFieldName(technicalName);
        rowEl.dataset.tpFieldHelpStatus = translated ? "label-only" : "missing";
        if (translated && !isSameLabel(technicalName, translated)) {
            renderHelpLabel(labelEl, technicalName, translated);
        }
    });
}

// Поля смысловой области: от section blade до следующего blade или вложенной Folder.
// Без scope — только поля до первого section blade (они принадлежат самой Folder).
function collectScopeRows(contentEl: HTMLElement, scopeStartEl: HTMLElement | null) {
    const rows: HTMLElement[] = [];
    let started = scopeStartEl === null;
    for (const child of Array.from(contentEl.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (!started) {
            if (child === scopeStartEl || child.contains(scopeStartEl as Node)) started = true;
            continue;
        }
        if (isHelperElement(child)) continue;
        if (child.classList.contains(SECTION_ROW_CLASS)) break;
        if (child.classList.contains("tp-fldv")) {
            if (scopeStartEl) break;
            continue;
        }
        if (!child.classList.contains("tp-lblv") || !isConfigFieldRow(child)) continue;
        if (child.dataset.tpFieldHelpBound === "true") continue;
        rows.push(child);
    }
    return rows;
}

export function addConfigFieldHelpFromDescriptions({
    folder,
    title,
    items,
    scopeStartEl = null,
}: ConfigFieldHelpRequest) {
    if (typeof document === "undefined") return null;
    const folderEl = getFolderElement(folder);
    if (!folderEl) return null;
    const contentEl = folderEl.querySelector(":scope > .tp-fldv_c") as HTMLElement | null;
    if (!contentEl) return null;

    const descriptions = new Map<string, ConfigFieldHelpDescription>();
    const aliasCounts = new Map<ConfigFieldHelpDescription, number>();
    items.forEach((item) => {
        const aliases = getDescriptionAliases(item.name);
        aliasCounts.set(item, aliases.length);
        aliases.forEach((alias) => descriptions.set(alias, item));
        // Поле может само называться "a / b": полное имя тоже является ключом.
        const fullName = normalizeFieldName(item.name);
        if (fullName && !descriptions.has(fullName)) descriptions.set(fullName, item);
    });

    const scopes: Array<{ startEl: HTMLElement | null; title: string }> = scopeStartEl
        ? [{ startEl: scopeStartEl, title }]
        : [
            { startEl: null, title },
            ...Array.from(contentEl.children)
                .filter((child): child is HTMLElement => child instanceof HTMLElement && child.classList.contains(SECTION_ROW_CLASS))
                .map((sectionEl) => ({
                    startEl: sectionEl,
                    title: `Описание: ${(sectionEl.querySelector(".tp-section-blade-title")?.textContent ?? "раздел").trim()}`,
                })),
        ];

    const overlays: ConfigFieldHelpOverlay[] = [];
    scopes.forEach((scope) => {
        const fields: ConfigFieldHelpItem[] = [];
        collectScopeRows(contentEl, scope.startEl).forEach((rowEl) => {
            const labelEl = rowEl.querySelector(":scope > .tp-lblv_l") as HTMLElement | null;
            const technicalName = rowEl.dataset.tpFieldHelpKey ?? (labelEl?.textContent ?? "").trim();
            if (!labelEl || !technicalName) return;
            const normalizedName = normalizeFieldName(technicalName);
            const item = descriptions.get(normalizedName);
            // Явный label применим при точном совпадении имени или когда item описывает одно поле.
            const exactMatch = item ? normalizeFieldName(item.name) === normalizedName : false;
            const explicitLabel = item?.label && (exactMatch || (aliasCounts.get(item) ?? 1) === 1)
                ? item.label
                : null;
            const label = explicitLabel ?? translateFieldName(technicalName) ?? technicalName;
            const isStandard = isStandardConfigFieldName(normalizedName);
            if (!item || item.fieldHelp === false || (isStandard && item.fieldHelp !== true)) {
                // Стандартное или неописанное поле: только явное/словарное переименование, без popup.
                rowEl.dataset.tpFieldHelpBound = "true";
                rowEl.dataset.tpFieldHelpStatus = isStandard
                    ? "standard"
                    : item?.fieldHelp === false
                        ? "info-only"
                        : !isSameLabel(technicalName, label)
                            ? "label-only"
                            : "missing";
                rowEl.dataset.tpFieldHelpKey = technicalName;
                if (!isSameLabel(technicalName, label)) renderHelpLabel(labelEl, technicalName, label);
                return;
            }
            rowEl.dataset.tpFieldHelpStatus = "described";
            rowEl.dataset.tpFieldHelpKey = technicalName;
            fields.push({
                api: { element: rowEl },
                name: technicalName,
                label,
                desc: item.desc,
                bullets: item.bullets,
            });
        });
        if (fields.length > 0) {
            overlays.push(addConfigFieldHelpOverlay({ folder, title: scope.title, fields }));
        }
    });
    return overlays[0] ?? null;
}

const PENDING_FIELD_HELP: ConfigFieldHelpRequest[] = [];
let fieldHelpFlushScheduled = false;

// Отложенная привязка после синхронной сборки GUI. Секции забирают свои поля первыми,
// затем общий popup папки получает только "ничейные" поля.
export function scheduleConfigFieldHelp(request: ConfigFieldHelpRequest) {
    if (typeof document === "undefined") return;
    PENDING_FIELD_HELP.push(request);
    if (fieldHelpFlushScheduled) return;
    fieldHelpFlushScheduled = true;
    queueMicrotask(() => {
        fieldHelpFlushScheduled = false;
        const batch = PENDING_FIELD_HELP.splice(0);
        batch.filter((pending) => pending.scopeStartEl).forEach(addConfigFieldHelpFromDescriptions);
        batch.filter((pending) => !pending.scopeStartEl).forEach(addConfigFieldHelpFromDescriptions);
    });
}
