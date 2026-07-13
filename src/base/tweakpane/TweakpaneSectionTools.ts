import { FolderApi } from "tweakpane";

import {
    addConfigDebugScope,
    addConfigDescriptionList,
    addLabeledSectionBlade,
    ConfigDescriptionItem,
    createDebugSwatch,
    DebugLegendItem,
    getVisibleDebugLegendItems,
    MonitorListItem,
    refreshTweakpaneBindings,
    resetConfigInPlace,
} from "./TweakpaneTools";

export type ConfigSectionInfo = {
    items: ConfigDescriptionItem[];
    model?: Record<string, any>;
    monitors?: MonitorListItem[];
    title?: string;
    expanded?: boolean;
};

export type ConfigSectionDebug = {
    model: Record<string, any>;
    key: string;
    title?: string;
    tooltip?: string;
    legend?: readonly DebugLegendItem[];
    showLegendPanel?: boolean;
    onChange?: (enabled: boolean) => void;
};

export type ConfigSectionReset = {
    target: Record<string, any>;
    getDefaults: () => Record<string, any>;
    title?: string;
    tooltip?: string;
    onReset?: (defaults: Record<string, any>) => void;
};

export type ConfigSectionExplicitAction = {
    title: string;
    tooltip: string;
    onClick: () => void;
    active?: () => boolean;
};

const SECTION_STYLE_ID = "tp-config-section-style";
const SECTION_INLINE_FOLDER_CLASS = "tp-section-inline-folder";
const SECTION_DEBUG_ACTIVE_CLASS = "tp-section-debug-active";

function ensureSectionStyle() {
    if (typeof document === "undefined" || document.getElementById(SECTION_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = SECTION_STYLE_ID;
    style.textContent = `
.tp-section-panel-hide-label.tp-lblv {
    display: block;
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
}
.tp-section-panel-hide-label .tp-lblv_l {
    display: none !important;
}
.tp-section-panel-hide-label.tp-lblv > .tp-lblv_v {
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
    flex: 1 1 auto !important;
}
.tp-section-actions {
    order: 3;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: 0 0 auto;
    text-transform: none;
}
.tp-section-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    box-sizing: border-box;
    padding: 0 4px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.78));
    font: inherit;
    font-size: 10px;
    line-height: 18px;
    cursor: pointer;
    opacity: 0.78;
}
.tp-section-action:hover,
.tp-section-action:focus-visible,
.tp-section-action-active {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: var(--tp-button-foreground-color, rgba(255, 255, 255, 0.95));
    opacity: 1;
    outline: none;
}
.tp-section-debug-toggle.tp-section-action-active {
    color: #30e3ff;
}
.tp-section-header-legend {
    gap: 2px;
    max-width: 118px;
    padding-left: 4px;
    padding-right: 4px;
    overflow: hidden;
    white-space: nowrap;
}
.tp-section-header-legend .tp-debug-swatch {
    width: 8px;
    height: 8px;
    flex-basis: 8px;
}
.tp-section-header-legend .tp-debug-swatch[data-shape="line"] {
    height: 3px;
    margin-top: 2px;
    margin-bottom: 2px;
}
.tp-section-panel-host {
    width: 100%;
    box-sizing: border-box;
    padding: 2px 0 4px;
}
.tp-section-inline-folder > .tp-fldv_b,
.tp-section-inline-folder > .tp-fldv_i {
    display: none !important;
}
.tp-section-inline-folder > .tp-fldv_c {
    padding-left: 0 !important;
}
.tp-section-inline-folder:not(.tp-section-debug-active) .tp-desc-legend {
    display: none;
}
`;
    document.head.appendChild(style);
}

function addSectionActionButton({
    actionsEl,
    title,
    tooltip,
    className = "",
    onClick,
}: {
    actionsEl: HTMLElement;
    title: string;
    tooltip: string;
    className?: string;
    onClick: () => void;
}) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `tp-section-action ${className}`.trim();
    button.textContent = title;
    button.title = tooltip;
    button.setAttribute("aria-label", tooltip);
    button.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    button.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onClick();
    });
    actionsEl.appendChild(button);
    return button;
}

function createSectionLegendPanel(folder: FolderApi) {
    const api = (folder as any).addBlade({
        view: "text",
        label: "",
        value: "",
        parse: (v: any) => String(v ?? ""),
    } as any);
    if (typeof document === "undefined") return null;

    const rootEl = (api as any)?.element as HTMLElement | undefined;
    const valueHost = rootEl?.querySelector(".tp-lblv_v") as HTMLElement | null;
    if (!rootEl || !valueHost) return null;

    rootEl.classList.add("tp-section-panel-hide-label");
    rootEl.style.display = "none";
    valueHost.innerHTML = "";
    const host = document.createElement("div");
    host.className = "tp-section-panel-host";
    const body = document.createElement("div");
    body.className = "tp-debug-legend-panel";
    host.appendChild(body);
    valueHost.appendChild(host);

    let items: readonly DebugLegendItem[] = [];
    const render = () => {
        body.innerHTML = "";
        items.forEach((item) => {
            const row = document.createElement("div");
            row.className = "tp-debug-legend-row";
            const label = document.createElement("span");
            label.className = "tp-debug-legend-label";
            label.textContent = item.label;
            const description = document.createElement("span");
            description.className = "tp-debug-legend-description";
            description.textContent = item.description;
            row.appendChild(createDebugSwatch(item));
            row.appendChild(label);
            row.appendChild(description);
            body.appendChild(row);
        });
    };

    return {
        setItems(nextItems: readonly DebugLegendItem[]) {
            items = nextItems;
            if (rootEl.style.display !== "none") render();
        },
        setVisible(visible: boolean) {
            if (visible) render();
            rootEl.style.display = visible ? "" : "none";
        },
    };
}

export function addConfigSectionBlade({
    folder,
    title,
    accent,
    tooltip,
    info,
    debug,
    reset,
    explicitActions = [],
}: {
    folder: FolderApi;
    title: string;
    accent?: string;
    tooltip?: string;
    info?: ConfigSectionInfo;
    debug?: ConfigSectionDebug;
    reset?: ConfigSectionReset;
    explicitActions?: ConfigSectionExplicitAction[];
}) {
    ensureSectionStyle();
    const api = addLabeledSectionBlade({ folder, title, accent, tooltip });
    if (typeof document === "undefined") {
        return { api, infoFolder: null, refresh: () => undefined };
    }
    const rootEl = (api as any)?.element as HTMLElement | undefined;
    const sectionEl = rootEl?.querySelector(".tp-section-blade") as HTMLElement | null;
    const actionsEl = document.createElement("span");
    actionsEl.className = "tp-section-actions";
    sectionEl?.appendChild(actionsEl);

    const infoFolder = info
        ? addConfigDescriptionList({
            folder,
            ...info,
            attachToFolderHeader: false,
            lazyMonitors: true,
            // Popup описаний принадлежит только полям этой секции, а не всей Folder.
            fieldHelpScopeEl: rootEl ?? null,
            fieldHelpTitle: `Описание: ${title}`,
        })
        : null;
    const infoRootEl = infoFolder?.element instanceof HTMLElement
        ? infoFolder.element
        : null;
    infoRootEl?.classList.add(SECTION_INLINE_FOLDER_CLASS);
    const legendPanel = debug?.showLegendPanel === false
        ? null
        : debug ? createSectionLegendPanel(folder) : null;

    if (!rootEl || !sectionEl) {
        return { api, infoFolder, refresh: () => undefined };
    }

    const explicitActionButtons: Array<{
        button: HTMLButtonElement;
        active?: () => boolean;
    }> = [];
    let infoButton: HTMLButtonElement | null = null;
    if (infoFolder) {
        infoButton = addSectionActionButton({
            actionsEl,
            title: info?.title ?? "ⓘ",
            tooltip: "Description",
            onClick: () => {
                infoFolder.expanded = !infoFolder.expanded;
                syncSectionView();
            },
        });
        infoFolder.on("fold", syncSectionView);
    }

    let debugButton: HTMLButtonElement | null = null;
    let legendButton: HTMLButtonElement | null = null;
    let legendOpen = false;
    let debugScope: ReturnType<typeof addConfigDebugScope> = null;
    if (debug) {
        debugButton = addSectionActionButton({
            actionsEl,
            title: debug.title ?? "D",
            tooltip: debug.tooltip ?? "Debug preview",
            className: "tp-section-debug-toggle",
            onClick: () => debugScope?.setEnabled(debug.model[debug.key] !== true),
        });
        legendButton = addSectionActionButton({
            actionsEl,
            title: "",
            tooltip: "Debug color legend",
            className: "tp-section-header-legend",
            onClick: () => {
                if (!legendPanel) return;
                legendOpen = !legendOpen;
                syncSectionView();
            },
        });
        debugScope = addConfigDebugScope({
            folder,
            sourceEl: rootEl,
            model: debug.model,
            key: debug.key,
            title: debug.title,
            tooltip: debug.tooltip,
            legend: debug.legend,
            showLegendPanel: debug.showLegendPanel,
            onChange: debug.onChange,
            syncView: syncSectionView,
        });
    }

    if (reset) {
        addSectionActionButton({
            actionsEl,
            title: reset.title ?? "↺",
            tooltip: reset.tooltip ?? "Reset section to defaults",
            onClick: () => {
                const defaults = reset.getDefaults();
                resetConfigInPlace(reset.target, defaults);
                reset.onReset?.(defaults);
                refreshTweakpaneBindings(folder);
                debugScope?.sync();
                syncSectionView();
            },
        });
    }

    explicitActions.forEach((action) => {
        const button = addSectionActionButton({
            actionsEl,
            title: action.title,
            tooltip: action.tooltip,
            onClick: () => {
                action.onClick();
                syncSectionView();
            },
        });
        explicitActionButtons.push({ button, active: action.active });
    });

    function syncSectionView() {
        if (infoButton && infoFolder) {
            const expanded = infoFolder.expanded === true;
            infoButton.classList.toggle("tp-section-action-active", expanded);
            infoButton.setAttribute("aria-pressed", expanded ? "true" : "false");
        }

        if (debug && debugButton && legendButton) {
            const enabled = debug.model[debug.key] === true;
            const visibleItems = enabled
                ? getVisibleDebugLegendItems(debug.legend ?? [])
                : [];
            if (!enabled || visibleItems.length === 0 || !legendPanel) legendOpen = false;
            debugButton.classList.toggle("tp-section-action-active", enabled);
            debugButton.setAttribute("aria-pressed", enabled ? "true" : "false");
            infoRootEl?.classList.toggle(SECTION_DEBUG_ACTIVE_CLASS, enabled);

            legendButton.innerHTML = "";
            visibleItems.slice(0, 10).forEach((item) => {
                legendButton!.appendChild(createDebugSwatch(item));
            });
            if (visibleItems.length > 10) {
                const more = document.createElement("span");
                more.className = "tp-debug-header-more";
                more.textContent = `+${visibleItems.length - 10}`;
                legendButton.appendChild(more);
            }
            legendButton.style.display = visibleItems.length > 0 && !!legendPanel ? "inline-flex" : "none";
            legendButton.classList.toggle("tp-section-action-active", legendOpen);
            legendButton.setAttribute("aria-pressed", legendOpen ? "true" : "false");
            legendPanel?.setItems(visibleItems);
            legendPanel?.setVisible(enabled && legendOpen && visibleItems.length > 0);
        }

        explicitActionButtons.forEach(({ button, active }) => {
            const isActive = active?.() === true;
            button.classList.toggle("tp-section-action-active", isActive);
            if (active) button.setAttribute("aria-pressed", isActive ? "true" : "false");
        });

    }

    syncSectionView();
    return { api, infoFolder, refresh: syncSectionView };
}
