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
    folder.on("fold", (event: any) => {
        if (event?.expanded === false) hide();
    });

    return { hide, toggle };
}
