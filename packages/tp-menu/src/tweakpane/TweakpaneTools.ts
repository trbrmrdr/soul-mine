import { FolderApi, InputBindingApi, Pane } from "tweakpane";
import {
    Curve4,
    CurvePresetName,
    CURVE_PRESETS,
    cloneCurve,
    curveFromUnknown,
} from "./MotionCurve";
import { enhanceTweakpanePaneFieldLabels, isStandardConfigFieldName, scheduleConfigFieldHelp } from "./TweakpaneFieldHelp";
import {
    addTweakpanePaneHeaderAction,
    disposeTweakpanePaneHeaderActions,
} from "./TweakpanePaneHeaderActions";
import { registerTweakpaneSerializableValue } from "./TweakpaneFolderClipboard";

export {
    addTweakpanePaneHeaderAction,
    disposeTweakpanePaneHeaderActions,
} from "./TweakpanePaneHeaderActions";
export type {
    TweakpanePaneHeaderActionHandle,
    TweakpanePaneHeaderActionMarker,
    TweakpanePaneHeaderActionOptions,
    TweakpanePaneHeaderActionPlacement,
    TweakpanePaneHeaderActionTone,
} from "./TweakpanePaneHeaderActions";

export { registerTweakpaneProjectSaveOwner } from "./TweakpaneFolderClipboard";
export type { TweakpaneProjectSaveOwnerOptions } from "./TweakpaneFolderClipboard";
export { registerTweakpaneEditableGizmo } from "./TweakpaneEditableGizmo";
export type {
    TweakpaneEditableGizmoHandle,
    TweakpaneEditableGizmoRegistration,
} from "./TweakpaneEditableGizmo";

export { addConfigFieldHelpFromDescriptions, addConfigFieldHelpOverlay } from "./TweakpaneFieldHelp";
export type {
    ConfigFieldHelpItem,
    ConfigFieldHelpMeta,
    ConfigFieldHelpOverlay,
} from "./TweakpaneFieldHelp";

const registeredTweakpanePanes = new Set<Pane>();

export function registerTweakpanePane(pane: Pane) {
    registeredTweakpanePanes.add(pane);
    scheduleTweakpaneFieldLabelEnhancement(pane);
    scheduleTweakpaneContractAudit(pane);
}

export function unregisterTweakpanePane(pane: Pane | null | undefined) {
    if (pane) {
        registeredTweakpanePanes.delete(pane);
        disposeTweakpanePaneHeaderActions(pane);
    }
}

/**
 * Закрепляет порядок уже созданных соседних Folder через публичный rack API.
 * Полезно для composition GUI, где владельцы достраивают свои Folder независимо,
 * а итоговый порядок должен определять host после завершения всей сборки.
 */
export function placeTweakpaneFoldersInOrder(
    parent: FolderApi,
    folders: readonly (FolderApi | null | undefined)[],
    startIndex = 0,
) {
    const ordered = folders.filter(
        (folder, index, items): folder is FolderApi => (
            !!folder
            && items.indexOf(folder) === index
            && parent.children.indexOf(folder) >= 0
        ),
    );
    if (ordered.length === 0) return false;

    for (const folder of ordered) parent.remove(folder);
    const insertionStart = Math.max(0, Math.min(startIndex, parent.children.length));
    let index = insertionStart;
    for (const folder of ordered) {
        parent.add(folder, index);
        index += 1;
    }

    return ordered.every((folder, offset) => (
        parent.children.indexOf(folder) === insertionStart + offset
    ));
}

export type Curve4Like = Curve4;

export type CustomBezierControl = {
    sync: () => void;
};

type CustomBezierOptions = {
    folder: FolderApi;
    model: Record<string, any>;
    curveKey: string;
    presetKey: string;
    labelPreset?: string;
    labelCurve?: string;
    curveOptions?: Record<string, CurvePresetName>;
    onChange: () => void;
};

export type DebugLegendShape = "line" | "point" | "area" | "volume" | "frustum";

export type DebugLegendChannel = {
    isEnabled: () => boolean;
    setEnabled: (enabled: boolean) => void;
};

export type DebugLegendItem = {
    id: string;
    label: string;
    description: string;
    color: string | (() => string);
    shape?: DebugLegendShape;
    visible?: () => boolean;
    channel?: DebugLegendChannel;
};

export type ConfigDescriptionItem = {
    name: string;
    label?: string;
    desc: string;
    bullets?: readonly string[];
    /** false: оставить item только в общем Info, без клика по полю. */
    fieldHelp?: boolean;
    /** false: использовать item только как подсказку конкретного поля. */
    showInInfo?: boolean;
    legend?: readonly DebugLegendItem[];
};

export type MonitorListItem = {
    key: string;
    label?: string;
    format?: (value: any) => string;
    view?: "graph";
    min?: number;
    max?: number;
};

const DESC_MODULE_STYLE_ID = "tp-desc-module-style";
const DESC_INLINE_PARENT_CLASS = "tp-desc-parent-inline";
const DESC_INLINE_TOGGLE_CLASS = "tp-desc-inline-toggle";
const DESC_INLINE_TOGGLE_ACTIVE_CLASS = "tp-desc-inline-toggle-active";
const DESC_INLINE_FOLDER_CLASS = "tp-desc-inline-folder";
const INLINE_DRAWER_PARENT_CLASS = "tp-inline-drawer-parent";
const INLINE_DRAWER_TOGGLE_CLASS = "tp-inline-drawer-toggle";
const INLINE_DRAWER_TOGGLE_ACTIVE_CLASS = "tp-inline-drawer-toggle-active";
const FOLDER_TOGGLE_PARENT_CLASS = "tp-canonical-folder-toggle-parent";
const FOLDER_TOGGLE_CLASS = "tp-canonical-folder-toggle";
const FOLDER_TOGGLE_ACTIVE_CLASS = "tp-canonical-folder-toggle-active";
const INLINE_DRAWER_PANEL_CLASS = "tp-inline-drawer-panel";
const INLINE_SERVICE_FOLDER_CLASS = "tp-inline-service-folder";
const FOLDER_HEADER_TOOL_CLASS = "tp-folder-header-tool";
const DEBUG_INLINE_PARENT_CLASS = "tp-debug-parent-inline";
const DEBUG_AGGREGATION_SUPPRESSED_CLASS = "tp-debug-aggregation-suppressed";
const DEBUG_INLINE_TOGGLE_CLASS = "tp-debug-inline-toggle";
const DEBUG_INLINE_TOGGLE_ACTIVE_CLASS = "tp-debug-inline-toggle-active";
const DEBUG_INLINE_TOGGLE_MIXED_CLASS = "tp-debug-inline-toggle-mixed";
const DEBUG_OWN_ACTIVE_CLASS = "tp-debug-own-active";
const RESET_INLINE_PARENT_CLASS = "tp-reset-parent-inline";
const RESET_INLINE_TOGGLE_CLASS = "tp-reset-inline-toggle";
const DELETE_INLINE_TOGGLE_CLASS = "tp-delete-inline-toggle";
const MOVE_UP_INLINE_TOGGLE_CLASS = "tp-move-up-inline-toggle";
const MOVE_DOWN_INLINE_TOGGLE_CLASS = "tp-move-down-inline-toggle";
const LINKED_FOLDER_CLASS = "tp-linked-folder";
const LINKED_FOLDER_FLASH_CLASS = "tp-linked-folder-flash";
const FOLDER_HEADER_ACTION_CLASS = "tp-folder-header-action";
const FOLDER_LINK_CLASS = "tp-folder-link";
const FOLDER_NAVIGATION_COMPACT_CLASS = "tp-folder-navigation-compact";
const FOLDER_CAPABILITY_ACTION_CLASS = "tp-folder-capability-action";
const LINKED_NUMBER_CLASS = "tp-linked-number";
const LINKED_NUMBER_ACTIVE_CLASS = "tp-linked-number-active";
const LINKED_NUMBER_FLASH_CLASS = "tp-linked-number-flash";
const NUMBER_LINK_TOOLS_CLASS = "tp-number-link-tools";
const INTERVAL_ENDPOINT_REFERENCES = new WeakMap<object, Set<InputBindingApi<unknown, number>>>();
const DEBUG_LEGEND_ACTIVE_CLASS = "tp-debug-legend-active";
const DEBUG_HEADER_LEGEND_CLASS = "tp-debug-header-legend";
const DEBUG_HEADER_LEGEND_OPEN_CLASS = "tp-debug-header-legend-open";
const DEBUG_LEGEND_HOST_CLASS = "tp-debug-legend-host";
const ENABLE_INLINE_PARENT_CLASS = "tp-enable-parent-inline";
const ENABLE_INLINE_TOGGLE_CLASS = "tp-enable-inline-toggle";
const ENABLE_INLINE_TOGGLE_ACTIVE_CLASS = "tp-enable-inline-toggle-active";
const ENABLE_INLINE_TOGGLE_MIXED_CLASS = "tp-enable-inline-toggle-mixed";
const ENABLE_INLINE_TOGGLE_AGGREGATE_CLASS = "tp-enable-inline-toggle-aggregate";
const ENABLE_FOLDER_ACTIVE_CLASS = "tp-enable-folder-active";
const ENABLE_FOLDER_MIXED_CLASS = "tp-enable-folder-mixed";
const ENABLE_SOURCE_BINDING_CLASS = "tp-enable-source-binding";
const ENABLE_AGGREGATION_SUPPRESSED_CLASS = "tp-enable-aggregation-suppressed";
const INLINE_CAPABILITY_SERVICE_ORDER = 10;
const INLINE_DESCRIPTION_SERVICE_ORDER = 20;
const INLINE_DRAWER_CONTROLS = new WeakMap<object, TweakpaneInlineFolderDrawerControl>();
const FOLDER_TOGGLE_CONTROLS = new WeakMap<object, TweakpaneCanonicalFolderToggleControl>();
const FOLDER_TOGGLE_CONTROLS_BY_TARGET = new WeakMap<object, TweakpaneCanonicalFolderToggleControl>();
let inlineDrawerId = 0;

function ensureDescModuleStyle() {
    if (typeof document === "undefined") return;
    const existingStyleEl = document.getElementById(DESC_MODULE_STYLE_ID);
    const existingStyle = existingStyleEl instanceof HTMLStyleElement
        ? existingStyleEl
        : null;
    const style = existingStyle
        ? existingStyle
        : document.createElement("style");
    if (!existingStyle) style.id = DESC_MODULE_STYLE_ID;
    const css = `
.tp-desc-module {
    width: 100%;
    box-sizing: border-box;
}
.tp-desc-body {
    width: 100%;
    box-sizing: border-box;
    padding: 5px 7px;
    border-radius: 4px;
    background: var(--tp-monitor-background-color, rgba(0, 0, 0, 0.2));
    color: var(--tp-menu-help-foreground-color, var(--tp-container-foreground-color, rgba(187, 188, 196, 0.95)));
    font-size: 11px;
    line-height: 1.4;
    overflow: hidden;
}
.tp-desc-row {
    width: 100%;
    box-sizing: border-box;
    white-space: normal;
    word-break: break-word;
    overflow-wrap: anywhere;
    margin: 0 0 4px 0;
}
.tp-desc-row:last-child {
    margin-bottom: 0;
}
.tp-desc-name {
    font-weight: 800;
    color: var(--tp-menu-help-foreground-color, var(--tp-label-foreground-color, #4a4a4a));
}
.tp-desc-legend {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px;
    margin-right: 5px;
    vertical-align: middle;
}
.tp-debug-parent-inline:not(.tp-debug-own-active) > .tp-fldv_c > .tp-desc-inline-folder .tp-desc-legend {
    display: none;
}
.tp-debug-swatch {
    display: inline-block;
    width: 9px;
    height: 9px;
    flex: 0 0 9px;
    box-sizing: border-box;
    border: 1px solid color-mix(in srgb, var(--tp-label-foreground-color, #fff) 58%, transparent);
    border-radius: 2px;
    background: var(--tp-debug-color, #fff);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18);
}
.tp-debug-swatch[data-shape="point"] {
    border-radius: 999px;
}
.tp-debug-swatch[data-shape="line"] {
    height: 3px;
    margin-top: 3px;
    margin-bottom: 3px;
    border-radius: 999px;
}
.tp-debug-swatch[data-shape="volume"],
.tp-debug-swatch[data-shape="frustum"] {
    border-radius: 1px 5px 1px 5px;
}
.tp-desc-sep,
.tp-desc-text {
    font-weight: 400;
}
.tp-desc-key {
    font-size: 9px;
    font-weight: 500;
    opacity: 0.72;
}
.tp-desc-bullets {
    margin: 3px 0 0;
    padding-left: 16px;
    font-weight: 400;
}
.tp-desc-bullets li {
    margin: 2px 0;
}
.tp-desc-hide-label.tp-lblv {
    display: block;
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
}
.tp-desc-hide-label .tp-lblv_l {
    display: none !important;
}
.tp-desc-hide-label.tp-lblv > .tp-lblv_v {
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
    flex: 1 1 auto !important;
}
.tp-desc-parent-inline {
    position: relative;
}
.tp-enable-parent-inline,
.tp-inline-drawer-parent {
    position: relative;
}
.tp-desc-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 42px;
}
.tp-debug-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 42px;
}
.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 42px;
}
.tp-desc-parent-inline.tp-debug-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 66px;
}
.tp-desc-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t,
.tp-debug-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 66px;
}
.tp-desc-parent-inline.tp-debug-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: 90px;
}
.tp-desc-inline-toggle {
    position: absolute;
    top: 3px;
    right: 18px;
    z-index: 2;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 11px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    opacity: 0.78;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
}
.tp-debug-inline-toggle {
    position: absolute;
    top: 3px;
    right: 40px;
    z-index: 2;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 11px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    opacity: 0.78;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
}
.tp-reset-inline-toggle,
.tp-delete-inline-toggle,
.tp-move-up-inline-toggle,
.tp-move-down-inline-toggle {
    position: absolute;
    top: 3px;
    right: 62px;
    z-index: 2;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 12px;
    font-weight: 700;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    opacity: 0.78;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease;
}
.tp-delete-inline-toggle {
    color: color-mix(in srgb, #ff6b7d 82%, var(--tp-label-foreground-color, #ffffff));
}
.tp-move-up-inline-toggle,
.tp-move-down-inline-toggle {
    font-size: 10px;
}
.tp-enable-inline-toggle {
    position: absolute;
    top: 3px;
    left: 3px;
    z-index: 3;
    width: 20px;
    height: 18px;
    padding: 0;
    border: 1px solid color-mix(in srgb, currentColor 38%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, currentColor 6%, transparent);
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.75));
    font-size: 12px;
    font-weight: 800;
    line-height: 16px;
    text-align: center;
    cursor: pointer;
    opacity: 0.88;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease,
        box-shadow 0.15s ease;
}
.tp-enable-inline-toggle-aggregate {
    border-style: dashed;
    background: transparent;
}
.tp-inline-drawer-toggle,
.tp-canonical-folder-toggle {
    position: absolute;
    top: 3px;
    left: 27px;
    z-index: 3;
    width: 20px;
    height: 18px;
    padding: 0;
    border: 1px solid color-mix(in srgb, var(--tp-folder-accent, currentColor) 42%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, var(--tp-folder-accent, currentColor) 12%, transparent);
    color: var(--tp-folder-accent, var(--tp-label-foreground-color, rgba(187, 188, 196, 0.78)));
    font-size: 11px;
    font-weight: 900;
    line-height: 16px;
    text-align: center;
    cursor: pointer;
    opacity: 0.88;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        color 0.15s ease,
        box-shadow 0.15s ease;
}
.tp-enable-source-binding {
    display: none !important;
}
.tp-enable-folder-active > .tp-fldv_b {
    background: color-mix(in srgb, #2dd4a7 12%, var(--tp-container-background-color, transparent));
    box-shadow: inset 2px 0 0 color-mix(in srgb, #2dd4a7 78%, transparent);
}
.tp-enable-folder-mixed > .tp-fldv_b {
    background: color-mix(in srgb, #ffc857 10%, var(--tp-container-background-color, transparent));
    box-shadow: inset 2px 0 0 color-mix(in srgb, #ffc857 72%, transparent);
}
.tp-debug-parent-inline:not(.tp-desc-parent-inline) > .tp-debug-inline-toggle {
    right: 18px;
}
.tp-reset-parent-inline:not(.tp-desc-parent-inline):not(.tp-debug-parent-inline) > .tp-reset-inline-toggle {
    right: 18px;
}
.tp-reset-parent-inline.tp-desc-parent-inline:not(.tp-debug-parent-inline) > .tp-reset-inline-toggle,
.tp-reset-parent-inline.tp-debug-parent-inline:not(.tp-desc-parent-inline) > .tp-reset-inline-toggle {
    right: 40px;
}
.tp-desc-inline-toggle:hover,
.tp-desc-inline-toggle:focus-visible,
.tp-debug-inline-toggle:hover,
.tp-debug-inline-toggle:focus-visible,
.tp-reset-inline-toggle:hover,
.tp-reset-inline-toggle:focus-visible,
.tp-delete-inline-toggle:hover,
.tp-delete-inline-toggle:focus-visible,
.tp-move-up-inline-toggle:hover,
.tp-move-up-inline-toggle:focus-visible,
.tp-move-down-inline-toggle:hover,
.tp-move-down-inline-toggle:focus-visible,
.tp-project-reset-toggle:hover,
.tp-project-reset-toggle:focus-visible {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: var(--tp-button-foreground-color, rgba(255, 255, 255, 0.95));
    opacity: 1;
    outline: none;
}
.tp-delete-inline-toggle:disabled,
.tp-move-up-inline-toggle:disabled,
.tp-move-down-inline-toggle:disabled {
    cursor: not-allowed;
    opacity: 0.3;
    box-shadow: none;
}
.tp-enable-inline-toggle:hover,
.tp-enable-inline-toggle:focus-visible,
.tp-inline-drawer-toggle:hover,
.tp-inline-drawer-toggle:focus-visible,
.tp-canonical-folder-toggle:hover,
.tp-canonical-folder-toggle:focus-visible {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: var(--tp-button-foreground-color, rgba(255, 255, 255, 0.95));
    opacity: 1;
    outline: none;
}
.tp-inline-drawer-toggle-active,
.tp-canonical-folder-toggle-active {
    background: color-mix(in srgb, var(--tp-folder-accent, #30e3ff) 22%, transparent);
    color: var(--tp-folder-accent, #30e3ff);
    box-shadow: inset 0 -2px 0 currentColor;
    opacity: 1;
}
.tp-inline-drawer-toggle:disabled {
    cursor: not-allowed;
    opacity: 0.38;
    box-shadow: none;
}
.tp-enable-inline-toggle-active {
    background: color-mix(in srgb, #2dd4a7 18%, transparent);
    color: #20c997;
    box-shadow: inset 0 -2px 0 currentColor;
    opacity: 1;
}
.tp-enable-inline-toggle-mixed {
    background: color-mix(in srgb, #ffc857 16%, transparent);
    color: #e3a72f;
    box-shadow: inset 0 -2px 0 currentColor;
    opacity: 1;
}
.tp-desc-inline-toggle-active {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: var(--tp-button-foreground-color, rgba(255, 255, 255, 0.95));
    opacity: 1;
}
.tp-debug-inline-toggle-active {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: #30e3ff;
    opacity: 1;
}
.tp-debug-inline-toggle-mixed {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    color: #ffc857;
    opacity: 1;
    box-shadow: inset 0 -2px 0 currentColor;
}
.tp-debug-header-legend {
    position: absolute;
    top: 3px;
    right: 18px;
    z-index: 2;
    display: none;
    align-items: center;
    gap: 2px;
    height: 18px;
    padding: 0 4px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
    opacity: 0.82;
    white-space: nowrap;
}
.tp-debug-legend-active > .tp-debug-header-legend {
    display: inline-flex;
}
.tp-debug-parent-inline.tp-desc-parent-inline > .tp-debug-header-legend {
    right: 40px;
}
.tp-debug-legend-active.tp-debug-parent-inline:not(.tp-desc-parent-inline) > .tp-debug-inline-toggle {
    right: calc(22px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-legend-active.tp-debug-parent-inline.tp-desc-parent-inline > .tp-debug-inline-toggle {
    right: calc(44px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-legend-active.tp-reset-parent-inline.tp-debug-parent-inline:not(.tp-desc-parent-inline) > .tp-reset-inline-toggle {
    right: calc(44px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-legend-active.tp-reset-parent-inline.tp-debug-parent-inline.tp-desc-parent-inline > .tp-reset-inline-toggle {
    right: calc(66px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-header-legend:hover,
.tp-debug-header-legend:focus-visible,
.tp-debug-header-legend-open {
    background: var(--tp-button-background-color, rgba(255, 255, 255, 0.08));
    opacity: 1;
    outline: none;
}
.tp-debug-header-legend .tp-debug-swatch {
    width: 8px;
    height: 8px;
    flex-basis: 8px;
    border-width: 1px;
}
.tp-debug-header-legend .tp-debug-swatch[data-shape="line"] {
    height: 3px;
    margin-top: 2px;
    margin-bottom: 2px;
}
.tp-debug-header-more {
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.85));
    font-size: 8px;
    font-weight: 800;
    line-height: 10px;
}
.tp-debug-legend-active.tp-debug-parent-inline:not(.tp-desc-parent-inline):not(.tp-reset-parent-inline) > .tp-fldv_b > .tp-fldv_t {
    padding-right: calc(42px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-legend-active.tp-debug-parent-inline.tp-desc-parent-inline:not(.tp-reset-parent-inline) > .tp-fldv_b > .tp-fldv_t,
.tp-debug-legend-active.tp-debug-parent-inline.tp-reset-parent-inline:not(.tp-desc-parent-inline) > .tp-fldv_b > .tp-fldv_t {
    padding-right: calc(66px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-legend-active.tp-debug-parent-inline.tp-desc-parent-inline.tp-reset-parent-inline > .tp-fldv_b > .tp-fldv_t {
    padding-right: calc(90px + var(--tp-debug-legend-width, 0px));
}
.tp-debug-legend-hide-label.tp-lblv,
.tp-section-blade-hide-label.tp-lblv {
    display: block;
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
}
.tp-debug-legend-hide-label .tp-lblv_l,
.tp-section-blade-hide-label .tp-lblv_l {
    display: none !important;
}
.tp-debug-legend-hide-label.tp-lblv > .tp-lblv_v,
.tp-section-blade-hide-label.tp-lblv > .tp-lblv_v {
    width: 100% !important;
    min-width: 0 !important;
    max-width: 100% !important;
    flex: 1 1 auto !important;
}
.tp-debug-legend-host {
    width: 100%;
    box-sizing: border-box;
    padding: 4px 0;
}
.tp-debug-legend-panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 3px;
    width: 100%;
    box-sizing: border-box;
    padding: 5px 6px;
    border-radius: 4px;
    background: var(--tp-monitor-background-color, rgba(0, 0, 0, 0.2));
}
.tp-debug-legend-row {
    display: grid;
    grid-template-columns: 11px minmax(54px, auto) minmax(0, 1fr);
    align-items: center;
    gap: 5px;
    color: var(--tp-monitor-foreground-color, rgba(187, 188, 196, 0.85));
    font-size: 10px;
    line-height: 1.2;
}
.tp-debug-legend-row-action {
    width: 100%;
    margin: 0;
    padding: 2px 3px;
    border: 0;
    border-radius: 3px;
    background: transparent;
    font: inherit;
    text-align: left;
    cursor: pointer;
}
.tp-debug-legend-row-action:hover,
.tp-debug-legend-row-action:focus-visible {
    background: color-mix(in srgb, var(--tp-label-foreground-color, #ffffff) 9%, transparent);
    outline: none;
}
.tp-debug-legend-row-action[aria-pressed="false"] .tp-debug-legend-label,
.tp-debug-legend-row-action[aria-pressed="false"] .tp-debug-legend-description {
    opacity: 0.48;
}
.tp-debug-swatch-channel-disabled {
    filter: grayscale(1);
    opacity: 0.28;
}
.tp-debug-legend-label {
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.92));
    font-weight: 800;
}
.tp-debug-legend-description {
    min-width: 0;
    overflow-wrap: anywhere;
}
.tp-section-blade {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    box-sizing: border-box;
    margin: 2px 0;
    color: var(--tp-section-accent, var(--tp-label-foreground-color, rgba(187, 188, 196, 0.9)));
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.025em;
    line-height: 1.2;
    text-transform: uppercase;
}
.tp-section-blade::before,
.tp-section-blade::after {
    content: "";
    height: 1px;
    flex: 1 1 auto;
    background: color-mix(in srgb, var(--tp-section-accent, #8fb8d8) 52%, transparent);
}
.tp-section-blade::before {
    order: 0;
}
.tp-section-blade::after {
    order: 2;
}
.tp-section-blade-title {
    order: 1;
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.tp-desc-inline-folder > .tp-fldv_b,
.tp-desc-inline-folder > .tp-fldv_i,
.tp-inline-service-folder > .tp-fldv_b,
.tp-inline-service-folder > .tp-fldv_i,
.tp-inline-service-folder > .tp-folder-header-tool {
    display: none !important;
}
.tp-desc-inline-folder > .tp-fldv_c,
.tp-inline-service-folder > .tp-fldv_c {
    padding-left: 0 !important;
}
.tp-inline-drawer-panel.tp-fldv-expanded > .tp-fldv_c {
    box-sizing: border-box;
    margin-bottom: var(--cnt-v-p, 4px);
    padding-bottom: calc(var(--cnt-v-p, 4px) + 5px) !important;
    border-bottom: 1px solid color-mix(
        in srgb,
        var(--tp-folder-accent, var(--tp-label-foreground-color, #8fb8d8)) 44%,
        transparent
    );
}
.tp-folder-navigation-compact.tp-lblv {
    min-height: 18px;
    padding-top: 1px;
    padding-bottom: 1px;
}
.tp-folder-navigation-compact .tp-lblv_v {
    display: flex;
    min-width: 0;
    justify-content: flex-start;
}
.tp-folder-navigation-compact .tp-btnv_b {
    width: auto;
    max-width: 100%;
    min-height: 18px;
    height: 18px;
    padding: 0 6px;
    overflow: hidden;
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0.82;
}
.tp-linked-folder {
    --tp-folder-accent: #8fb8d8;
}
.tp-linked-folder > .tp-fldv_i {
    color: var(--tp-folder-accent) !important;
}
.tp-linked-folder > .tp-fldv_b > .tp-fldv_t {
    color: var(--tp-folder-accent);
    font-weight: 750;
}
.tp-folder-header-action {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 17px;
    height: 17px;
    margin-left: 6px;
    border-radius: 999px;
    color: var(--tp-folder-accent);
    background: color-mix(in srgb, var(--tp-folder-accent) 14%, transparent);
    font-size: 11px;
    font-weight: 900;
    line-height: 17px;
    vertical-align: middle;
    cursor: pointer;
    opacity: 0.82;
    transition:
        opacity 0.15s ease,
        background-color 0.15s ease,
        box-shadow 0.15s ease;
}
.tp-folder-header-action + .tp-folder-header-action {
    margin-left: 3px;
}
.tp-folder-capability-action {
    border: 1px solid color-mix(in srgb, var(--tp-folder-accent) 42%, transparent);
    background: color-mix(in srgb, var(--tp-folder-accent) 20%, transparent);
    opacity: 0.94;
}
.tp-folder-header-action:hover,
.tp-folder-header-action:focus-visible {
    opacity: 1;
    background: color-mix(in srgb, var(--tp-folder-accent) 26%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--tp-folder-accent) 48%, transparent);
    outline: none;
}
.tp-linked-number .tp-lblv_l {
    display: flex;
    align-items: center;
    min-width: 0;
}
.tp-number-link-tools {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 1px;
    margin-left: 4px;
}
.tp-number-link-action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    padding: 0;
    border: 0;
    border-radius: 999px;
    color: var(--tp-label-foreground-color, rgba(187, 188, 196, 0.72));
    background: transparent;
    font: 800 9px/14px monospace;
    cursor: pointer;
    opacity: 0.62;
}
.tp-number-link-action.tp-interval-endpoint-source {
    width: 30px;
    padding: 0 2px;
    font-size: 8px;
}
.tp-number-link-action:hover,
.tp-number-link-action:focus-visible {
    color: var(--tp-folder-accent, #8fb8d8);
    background: color-mix(in srgb, var(--tp-folder-accent, #8fb8d8) 18%, transparent);
    opacity: 1;
    outline: none;
}
.tp-linked-number-active .tp-number-link-reset {
    color: var(--tp-folder-accent, #8fb8d8);
    opacity: 1;
}
.tp-linked-number-flash {
    animation: tp-linked-number-pulse 0.9s ease-out;
}
@keyframes tp-linked-number-pulse {
    0% { box-shadow: inset 0 0 0 1px var(--tp-folder-accent, #8fb8d8); }
    45% { box-shadow: inset 0 0 0 1px var(--tp-folder-accent, #8fb8d8), 0 0 12px color-mix(in srgb, var(--tp-folder-accent, #8fb8d8) 48%, transparent); }
    100% { box-shadow: inset 0 0 0 0 transparent; }
}
.tp-linked-folder-flash > .tp-fldv_b {
    animation: tp-linked-folder-pulse 0.9s ease-out;
}
@keyframes tp-linked-folder-pulse {
    0% { box-shadow: inset 0 0 0 1px var(--tp-folder-accent), 0 0 0 rgba(0, 0, 0, 0); }
    45% { box-shadow: inset 0 0 0 1px var(--tp-folder-accent), 0 0 14px color-mix(in srgb, var(--tp-folder-accent) 55%, transparent); }
    100% { box-shadow: inset 0 0 0 0 transparent, 0 0 0 rgba(0, 0, 0, 0); }
}
`;
    if (style.textContent !== css) style.textContent = css;
    if (!existingStyle) document.head.appendChild(style);
}

function getFolderRootElement(folder: FolderApi) {
    const rootEl = folder.element;
    return rootEl instanceof HTMLElement ? rootEl : null;
}

function layoutFolderHeaderTools(rootEl: HTMLElement | null) {
    if (!rootEl) return;
    const titleEl = rootEl.querySelector<HTMLElement>(":scope > .tp-fldv_b > .tp-fldv_t");
    if (rootEl.classList.contains(INLINE_SERVICE_FOLDER_CLASS)) {
        if (titleEl) {
            titleEl.style.paddingLeft = "";
            titleEl.style.paddingRight = "";
        }
        return;
    }
    const directButton = (className: string) => findDirectChildByClass<HTMLElement>(rootEl, className);
    const enableControl = directButton(ENABLE_INLINE_TOGGLE_CLASS);
    const folderToggleControl = directButton(FOLDER_TOGGLE_CLASS);
    const drawerControl = directButton(INLINE_DRAWER_TOGGLE_CLASS);
    const capabilityControl = folderToggleControl ?? drawerControl;
    const leftControls = [enableControl, capabilityControl]
        .filter((item): item is HTMLElement => item != null && item.style.display !== "none");
    const descriptionControl = directButton(DESC_INLINE_TOGGLE_CLASS);
    const resetControl = directButton(RESET_INLINE_TOGGLE_CLASS);
    const deleteControl = directButton(DELETE_INLINE_TOGGLE_CLASS);
    const moveUpControl = directButton(MOVE_UP_INLINE_TOGGLE_CLASS);
    const moveDownControl = directButton(MOVE_DOWN_INLINE_TOGGLE_CLASS);
    const legendControl = rootEl.classList.contains(DEBUG_LEGEND_ACTIVE_CLASS)
        ? directButton(DEBUG_HEADER_LEGEND_CLASS)
        : null;
    const debugControl = directButton(DEBUG_INLINE_TOGGLE_CLASS);
    // Абсолютные controls раскладываются от правого края, поэтому визуальный
    // порядок обратен массиву: canonical debug Folder показывает
    // [legend][D][↺][ⓘ][↑][↓][×], а owner root с opener —
    // [⏻][▦] ... [ⓘ][↺][↑][↓][×]. Отсутствующие capabilities места не занимают.
    const controls = (folderToggleControl
        ? [deleteControl, moveDownControl, moveUpControl, resetControl, descriptionControl, debugControl, legendControl]
        : [deleteControl, moveDownControl, moveUpControl, descriptionControl, resetControl, debugControl, legendControl]
    ).filter((item): item is HTMLElement => item != null && item.style.display !== "none");

    let right = 18;
    controls.forEach((control) => {
        control.style.right = `${right}px`;
        const explicitWidth = Number.parseFloat(control.style.width);
        const width = Number.isFinite(explicitWidth) && explicitWidth > 0 ? explicitWidth : 18;
        right += width + 4;
    });

    if (titleEl) {
        let left = 3;
        leftControls.forEach((control) => {
            control.style.left = `${left}px`;
            const explicitWidth = Number.parseFloat(control.style.width);
            const width = Number.isFinite(explicitWidth) && explicitWidth > 0
                ? explicitWidth
                : control === enableControl || control === capabilityControl
                    ? 20
                    : 18;
            left += width + 4;
        });
        titleEl.style.paddingLeft = leftControls.length > 0 ? `${left + 1}px` : "";
        titleEl.style.paddingRight = controls.length > 0 ? `${right + 4}px` : "";
    }
}

function placeInlineServiceFolder({
    owner,
    service,
    order,
}: {
    owner: FolderApi;
    service: FolderApi;
    order: number;
}) {
    const ownerRootEl = getFolderRootElement(owner);
    const serviceRootEl = getFolderRootElement(service);
    const contentEl = ownerRootEl ? getDirectFolderContent(ownerRootEl) : null;
    if (!contentEl || !serviceRootEl || serviceRootEl.parentElement !== contentEl) return false;

    serviceRootEl.classList.add(INLINE_SERVICE_FOLDER_CLASS);
    serviceRootEl.dataset.tpInlineServiceOrder = String(order);
    layoutFolderHeaderTools(serviceRootEl);

    const serviceElements = Array.from(contentEl.children)
        .filter((child): child is HTMLElement => {
            return child instanceof HTMLElement && child.classList.contains(INLINE_SERVICE_FOLDER_CLASS);
        })
        .sort((a, b) => {
            const aOrder = Number(a.dataset.tpInlineServiceOrder ?? 100);
            const bOrder = Number(b.dataset.tpInlineServiceOrder ?? 100);
            return aOrder - bOrder;
        });
    const firstRegularElement = Array.from(contentEl.children).find((child) => {
        return !(child instanceof HTMLElement && child.classList.contains(INLINE_SERVICE_FOLDER_CLASS));
    }) ?? null;
    serviceElements.forEach((element) => contentEl.insertBefore(element, firstRegularElement));
    const canonicalTarget = FOLDER_TOGGLE_CONTROLS.get(owner as any)?.target;
    if (canonicalTarget) {
        // Header-owned service folders may be added after the canonical chunk
        // helper. They must never displace the hidden normal Folder from the
        // first physical/rack position below the owner header.
        placeTweakpaneFoldersInOrder(owner, [canonicalTarget], 0);
    }
    return true;
}

function placeFolderControlFirst(folder: FolderApi, controlEl: HTMLElement) {
    const folderRootEl = getFolderRootElement(folder);
    const contentEl = folderRootEl ? getDirectFolderContent(folderRootEl) : null;
    if (!contentEl || controlEl.parentElement !== contentEl) return false;

    const firstRegularControl = Array.from(contentEl.children).find((child) => {
        return child !== controlEl
            && !(child instanceof HTMLElement && child.classList.contains(INLINE_SERVICE_FOLDER_CLASS));
    }) ?? null;
    if (firstRegularControl) contentEl.insertBefore(controlEl, firstRegularControl);
    return true;
}

export function refreshTweakpaneBindings(folder: FolderApi) {
    const folderElement = getFolderRootElement(folder);
    const refreshAll = () => {
        for (const pane of registeredTweakpanePanes) {
            if (folderElement && pane.element.contains(folderElement)) {
                pane.refresh();
                break;
            }
        }

        // Tweakpane 3 can leave the active nested text editor stale after Pane.refresh().
        // Refresh each public binding as well, including isolated/test folders.
        const refreshChildren = (container: any) => {
            (container?.children ?? []).forEach((child: any) => {
                child?.refresh?.();
                if (child?.children) refreshChildren(child);
            });
        };
        refreshChildren(folder);
    };

    refreshAll();
    if (typeof requestAnimationFrame === "function") {
        // A focused number editor commits on blur at the end of the pointer event.
        // Read bindings again after that commit so the reset remains authoritative.
        requestAnimationFrame(refreshAll);
    }
}

function getFolderHeaderButton(folder: FolderApi) {
    const buttonEl = (folder as any)?.controller_?.view?.buttonElement;
    return buttonEl instanceof HTMLButtonElement ? buttonEl : null;
}

function getFolderTitleElement(folder: FolderApi) {
    const titleEl = (folder as any)?.controller_?.view?.titleElement;
    return titleEl instanceof HTMLElement ? titleEl : null;
}

export function addProjectResetButton({
    pane,
    onReset,
    title = "↺",
    tooltip = "Сбросить настройки проекта к дефолту",
}: {
    pane: Pane;
    onReset: () => void;
    title?: string;
    tooltip?: string;
}) {
    ensureDescModuleStyle();
    return addTweakpanePaneHeaderAction({
        pane,
        id: "project-reset",
        label: title,
        tooltip,
        order: 100,
        wide: false,
        onClick: onReset,
    }) !== null;
}

function resolveDebugLegendColor(item: DebugLegendItem) {
    try {
        const value = typeof item.color === "function" ? item.color() : item.color;
        return typeof value === "string" && value.trim() ? value : "#ffffff";
    } catch (_) {
        return "#ffffff";
    }
}

export function isDebugLegendItemEnabled(item: DebugLegendItem) {
    try {
        return item.channel?.isEnabled() !== false;
    } catch (_) {
        return true;
    }
}

export function getVisibleDebugLegendItems(items: readonly DebugLegendItem[]) {
    return items.filter((item) => {
        try {
            return item.visible?.() !== false;
        } catch (_) {
            return true;
        }
    });
}

export function createDebugSwatch(item: DebugLegendItem) {
    const swatch = document.createElement("span");
    swatch.className = "tp-debug-swatch";
    swatch.classList.toggle("tp-debug-swatch-channel-disabled", !isDebugLegendItemEnabled(item));
    swatch.style.setProperty("--tp-debug-color", resolveDebugLegendColor(item));
    swatch.dataset.shape = item.shape ?? "area";
    swatch.title = `${item.label}: ${item.description}`;
    swatch.setAttribute("aria-label", swatch.title);
    return swatch;
}

export function createDebugLegendRow(item: DebugLegendItem, onChannelChange?: () => void) {
    const row = document.createElement(item.channel ? "button" : "div");
    row.className = "tp-debug-legend-row";
    row.dataset.debugLegendId = item.id;
    if (row instanceof HTMLButtonElement) {
        row.type = "button";
        row.classList.add("tp-debug-legend-row-action");
        row.setAttribute("aria-pressed", isDebugLegendItemEnabled(item) ? "true" : "false");
        row.setAttribute("aria-label", `${item.label}: ${item.description}`);
        row.title = `${item.label}: ${item.description}`;
        row.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            try {
                item.channel?.setEnabled(!isDebugLegendItemEnabled(item));
            } catch (_) {
                return;
            }
            onChannelChange?.();
        });
    }

    const label = document.createElement("span");
    label.className = "tp-debug-legend-label";
    label.textContent = item.label;
    const description = document.createElement("span");
    description.className = "tp-debug-legend-description";
    description.textContent = item.description;
    row.appendChild(createDebugSwatch(item));
    row.appendChild(label);
    row.appendChild(description);
    return row;
}

type DebugToggleState = "off" | "mixed" | "on";

type DebugToggleBindingState = {
    model: Record<string, any>;
    key: string;
    available: boolean;
    unavailableReason: string;
    projections: Set<DebugToggleBinding>;
};

type DebugToggleBinding = {
    folder: FolderApi;
    sourceEl: HTMLElement;
    scope: "folder" | "section";
    model: Record<string, any>;
    key: string;
    state: DebugToggleBindingState;
    title: string;
    tooltip: string;
    legend: readonly DebugLegendItem[];
    showLegendPanel: boolean;
    alwaysShowLegend: boolean;
    propagateToAncestors: boolean;
    onChange?: (enabled: boolean) => void;
    syncView?: () => void;
};

export type ConfigDebugToggleControl = {
    readonly element: HTMLButtonElement;
    getAvailability: () => { available: boolean; reason: string };
    setAvailability: (available: boolean, reason?: string) => void;
    sync: () => void;
};

export type ConfigDebugSyncReason = "availability" | "change" | "register";

export type ConfigDebugMasterEntry = {
    id: string;
    enabled: boolean;
};

type DebugLegendPanelControl = {
    setItems: (items: readonly DebugLegendItem[]) => void;
    setVisible: (visible: boolean) => void;
};

type DebugHierarchyNode = {
    rootEl: HTMLElement;
    parent: DebugHierarchyNode | null;
    children: Set<DebugHierarchyNode>;
    own: DebugToggleBinding[];
    toggleEl: HTMLButtonElement | null;
    headerLegendEl: HTMLButtonElement | null;
    legendPanel: DebugLegendPanelControl | null;
    legendOpen: boolean;
};

const DEBUG_HIERARCHY_NODES = new WeakMap<HTMLElement, DebugHierarchyNode>();
const DEBUG_HIERARCHY_NODE_SET = new Set<DebugHierarchyNode>();
const DEBUG_TOGGLE_BINDINGS = new Set<DebugToggleBinding>();
const DEBUG_TOGGLE_BINDING_STATES = new WeakMap<object, Map<string, DebugToggleBindingState>>();
const DEBUG_CHANGE_SYNC_FOLDERS = new WeakSet<object>();
const DEBUG_SYNC_LISTENERS = new Set<(reason: ConfigDebugSyncReason) => void>();

function getDirectFolderContent(rootEl: HTMLElement) {
    const contentEl = Array.from(rootEl.children).find((child) => {
        return child instanceof HTMLElement && child.classList.contains("tp-fldv_c");
    });
    return contentEl instanceof HTMLElement ? contentEl : null;
}

function getParentFolderRoot(rootEl: HTMLElement) {
    let current = rootEl.parentElement;
    while (current) {
        if (current.classList.contains("tp-fldv")) return current;
        current = current.parentElement;
    }
    return null;
}

function findDirectChildByClass<T extends HTMLElement>(rootEl: HTMLElement, className: string) {
    const child = Array.from(rootEl.children).find((item) => {
        return item instanceof HTMLElement && item.classList.contains(className);
    });
    return child instanceof HTMLElement ? child as T : null;
}

function createDebugLegendPanel(rootEl: HTMLElement): DebugLegendPanelControl | null {
    if (typeof document === "undefined") return null;

    const contentEl = getDirectFolderContent(rootEl);
    if (!contentEl) return null;

    findDirectChildByClass<HTMLElement>(contentEl, DEBUG_LEGEND_HOST_CLASS)?.remove();

    const hostEl = document.createElement("div");
    hostEl.className = DEBUG_LEGEND_HOST_CLASS;
    const body = document.createElement("div");
    body.className = "tp-debug-legend-panel";
    hostEl.appendChild(body);
    contentEl.insertBefore(hostEl, contentEl.firstChild);
    hostEl.style.display = "none";

    let items: readonly DebugLegendItem[] = [];
    const render = () => {
        body.innerHTML = "";
        items.forEach((item) => {
            body.appendChild(createDebugLegendRow(item, () => {
                render();
                syncAllDebugHierarchyNodes();
            }));
        });
    };

    return {
        setItems(nextItems) {
            items = nextItems;
            if (hostEl.style.display !== "none") render();
        },
        setVisible(visible) {
            if (visible) {
                contentEl.insertBefore(hostEl, contentEl.firstChild);
                render();
            }
            hostEl.style.display = visible ? "" : "none";
        },
    };
}

function ensureDebugHierarchyNode(rootEl: HTMLElement): DebugHierarchyNode {
    const existing = DEBUG_HIERARCHY_NODES.get(rootEl);
    if (existing) return existing;

    const parentRootEl = getParentFolderRoot(rootEl);
    const parent = parentRootEl ? ensureDebugHierarchyNode(parentRootEl) : null;
    const node: DebugHierarchyNode = {
        rootEl,
        parent,
        children: new Set(),
        own: [],
        toggleEl: null,
        headerLegendEl: null,
        legendPanel: null,
        legendOpen: false,
    };
    DEBUG_HIERARCHY_NODES.set(rootEl, node);
    DEBUG_HIERARCHY_NODE_SET.add(node);
    parent?.children.add(node);
    return node;
}

function getDebugToggleBindingState(model: Record<string, any>, key: string) {
    let states = DEBUG_TOGGLE_BINDING_STATES.get(model);
    if (!states) {
        states = new Map<string, DebugToggleBindingState>();
        DEBUG_TOGGLE_BINDING_STATES.set(model, states);
    }
    let state = states.get(key);
    if (!state) {
        state = {
            model,
            key,
            available: true,
            unavailableReason: "",
            projections: new Set(),
        };
        states.set(key, state);
    }
    return state;
}

function unregisterDebugBinding(binding: DebugToggleBinding) {
    DEBUG_TOGGLE_BINDINGS.delete(binding);
    binding.state.projections.delete(binding);
    if (binding.state.projections.size > 0) return;
    const states = DEBUG_TOGGLE_BINDING_STATES.get(binding.state.model);
    if (states?.get(binding.state.key) === binding.state) {
        states.delete(binding.state.key);
        if (states.size === 0) DEBUG_TOGGLE_BINDING_STATES.delete(binding.state.model);
    }
}

function getUniqueDebugBindings(bindings: readonly DebugToggleBinding[]) {
    const states = new Set<DebugToggleBindingState>();
    return bindings.filter((binding) => {
        if (states.has(binding.state)) return false;
        states.add(binding.state);
        return true;
    });
}

function isDebugBindingAvailable(binding: DebugToggleBinding) {
    return binding.state.available;
}

function isDebugBindingRequested(binding: DebugToggleBinding) {
    return binding.state.model[binding.state.key] === true;
}

function setDebugBindingAvailability(
    binding: DebugToggleBinding,
    available: boolean,
    reason = "",
) {
    const state = binding.state;
    const nextAvailable = available === true;
    const nextReason = nextAvailable ? "" : reason.trim();
    if (state.available === nextAvailable && state.unavailableReason === nextReason) return;
    state.available = nextAvailable;
    state.unavailableReason = nextReason;
    // Availability is an effective-visibility gate only. Keep the requested
    // config value intact so a selected D resumes when its runtime returns.
    syncAllDebugHierarchyNodes("availability");
}

function pruneDebugHierarchyChildren(node: DebugHierarchyNode) {
    node.children.forEach((child) => {
        if (getParentFolderRoot(child.rootEl) === node.rootEl) return;
        node.children.delete(child);
        child.parent = null;
    });
}

function collectDebugBindings(node: DebugHierarchyNode, out: DebugToggleBinding[] = [], isRoot = true) {
    pruneDebugHierarchyChildren(node);
    node.own = node.own.filter((binding) => {
        if (binding.sourceEl.isConnected) return true;
        unregisterDebugBinding(binding);
        return false;
    });
    node.own.forEach((binding) => {
        if (isRoot || binding.propagateToAncestors) out.push(binding);
    });
    // Suppression hides only this node's aggregate header tool. Descendants
    // remain part of higher ancestor/root traversal and the global D master.
    node.children.forEach((child) => collectDebugBindings(child, out, false));
    return out;
}

type ConfigDebugMasterRecord = ConfigDebugMasterEntry & {
    binding: DebugToggleBinding;
};

function encodeDebugIdentityPart(value: string) {
    const normalized = value.trim().replace(/\s+/g, " ") || "unnamed";
    return encodeURIComponent(normalized);
}

function readDebugFolderIdentity(rootEl: HTMLElement) {
    const path: string[] = [];
    let current: HTMLElement | null = rootEl;
    while (current) {
        const titleEl = current.querySelector<HTMLElement>(":scope > .tp-fldv_b > .tp-fldv_t");
        const title = titleEl?.dataset.tpCategoryKey
            ?? titleEl?.textContent
            ?? "folder";
        path.push(encodeDebugIdentityPart(title));
        current = getParentFolderRoot(current);
    }
    return path.reverse().join("/");
}

function getDebugBindingIdentity(binding: DebugToggleBinding) {
    const folderRoot = binding.sourceEl.classList.contains("tp-fldv")
        ? binding.sourceEl
        : binding.sourceEl.closest<HTMLElement>(".tp-fldv");
    const folderPath = folderRoot ? readDebugFolderIdentity(folderRoot) : "folder";
    const sectionTitle = binding.scope === "section"
        ? binding.sourceEl.querySelector<HTMLElement>(".tp-section-blade-title")?.textContent ?? "section"
        : "folder";
    return [
        folderPath,
        binding.scope,
        encodeDebugIdentityPart(sectionTitle),
        encodeDebugIdentityPart(binding.key),
    ].join("|");
}

function getConfigDebugMasterRecords(pane: Pane): ConfigDebugMasterRecord[] {
    const paneEl = pane.element;
    const occurrences = new Map<string, number>();
    const records: ConfigDebugMasterRecord[] = [];
    const seenStates = new Set<DebugToggleBindingState>();

    DEBUG_TOGGLE_BINDINGS.forEach((binding) => {
        if (!binding.sourceEl.isConnected) {
            unregisterDebugBinding(binding);
            return;
        }
        if (!(paneEl instanceof HTMLElement) || !paneEl.contains(binding.sourceEl)) return;
        if (!binding.state.available || seenStates.has(binding.state)) return;
        seenStates.add(binding.state);

        const baseId = getDebugBindingIdentity(binding);
        const occurrence = occurrences.get(baseId) ?? 0;
        occurrences.set(baseId, occurrence + 1);
        records.push({
            binding,
            enabled: isDebugBindingRequested(binding),
            id: `${baseId}#${occurrence}`,
        });
    });

    return records;
}

function notifyConfigDebugToggles(reason: ConfigDebugSyncReason) {
    DEBUG_SYNC_LISTENERS.forEach((listener) => {
        try {
            listener(reason);
        } catch (_) {
            // A header observer must not break a project's debug callback.
        }
    });
}

function getDebugToggleState(bindings: readonly DebugToggleBinding[]): DebugToggleState {
    const effectiveBindings = getUniqueDebugBindings(bindings).filter(isDebugBindingAvailable);
    if (effectiveBindings.length === 0) return "off";
    const enabledCount = effectiveBindings.reduce((count, binding) => {
        return count + (isDebugBindingRequested(binding) ? 1 : 0);
    }, 0);
    if (enabledCount === 0) return "off";
    return enabledCount === effectiveBindings.length ? "on" : "mixed";
}

function collectActiveDebugLegendItems(
    bindings: readonly DebugToggleBinding[],
    panelOnly = false,
) {
    const seen = new Set<string>();
    const items: DebugLegendItem[] = [];
    getUniqueDebugBindings(bindings).forEach((binding) => {
        const selected = isDebugBindingRequested(binding);
        if ((!binding.state.available || !selected) && !binding.alwaysShowLegend) return;
        if (panelOnly && (binding.scope !== "folder" || !binding.showLegendPanel)) return;
        getVisibleDebugLegendItems(binding.legend).forEach((item) => {
            const color = resolveDebugLegendColor(item);
            const identity = [item.id, item.label, item.shape ?? "area", color].join("\u0000");
            if (seen.has(identity)) return;
            seen.add(identity);
            items.push(item);
        });
    });
    return items;
}

function collectDebugLegendBindings(
    node: DebugHierarchyNode,
    bindings: readonly DebugToggleBinding[],
) {
    const ownStates = new Set(node.own.map((binding) => binding.state));
    return bindings.filter((binding) => {
        // An unavailable authored projection keeps its own legend visible/disabled
        // so the local header can explain why the authored source is absent.
        // Ancestor aggregates, however, describe only sources that can
        // participate in their D state and cascade.
        return binding.state.available || ownStates.has(binding.state);
    });
}

function syncDebugHierarchyNode(node: DebugHierarchyNode) {
    const toggleEl = node.toggleEl;
    const headerLegendEl = node.headerLegendEl;
    if (!toggleEl || !headerLegendEl) return;

    const bindings = getUniqueDebugBindings(collectDebugBindings(node));
    const availableBindings = bindings.filter(isDebugBindingAvailable);
    const state = getDebugToggleState(availableBindings);
    const enabledCount = availableBindings.reduce((count, binding) => {
        return count + (isDebugBindingRequested(binding) ? 1 : 0);
    }, 0);
    const folderOwn = node.own.find((binding) => binding.scope === "folder") ?? null;
    const ownEnabled = folderOwn
        ? folderOwn.state.available && isDebugBindingRequested(folderOwn)
        : false;
    const legendBindings = collectDebugLegendBindings(node, bindings);
    const visibleItems = collectActiveDebugLegendItems(legendBindings);
    const panelItems = collectActiveDebugLegendItems(legendBindings, true);
    const hasDebug = bindings.length > 0;
    const canToggle = availableBindings.length > 0;
    const exposesHeaderTools = !node.rootEl.classList.contains(INLINE_SERVICE_FOLDER_CLASS)
        && !node.rootEl.classList.contains(DEBUG_AGGREGATION_SUPPRESSED_CLASS);
    const hasVisibleLegend = exposesHeaderTools && hasDebug && visibleItems.length > 0;
    const canOpenLegend = exposesHeaderTools && panelItems.length > 0;
    const legendInteractionAvailable = canOpenLegend && (
        folderOwn?.alwaysShowLegend !== true || folderOwn.state.available
    );
    const aggregateKeepsLegendVisible = folderOwn === null
        && legendBindings.some((binding) => binding.alwaysShowLegend);

    node.rootEl.classList.toggle(DEBUG_INLINE_PARENT_CLASS, exposesHeaderTools && hasDebug);
    node.rootEl.classList.toggle(DEBUG_OWN_ACTIVE_CLASS, exposesHeaderTools && ownEnabled);
    toggleEl.style.display = exposesHeaderTools && hasDebug ? "" : "none";
    toggleEl.disabled = !canToggle;
    toggleEl.tabIndex = exposesHeaderTools && hasDebug && canToggle ? 0 : -1;
    toggleEl.setAttribute("aria-hidden", exposesHeaderTools && hasDebug ? "false" : "true");
    toggleEl.setAttribute("aria-disabled", canToggle ? "false" : "true");
    toggleEl.textContent = folderOwn?.title ?? "D";
    toggleEl.classList.toggle(DEBUG_INLINE_TOGGLE_ACTIVE_CLASS, state === "on");
    toggleEl.classList.toggle(DEBUG_INLINE_TOGGLE_MIXED_CLASS, state === "mixed");
    toggleEl.setAttribute("aria-pressed", state === "mixed" ? "mixed" : state === "on" ? "true" : "false");
    const unavailableReasons = bindings
        .filter((binding) => !binding.state.available && binding.state.unavailableReason)
        .map((binding) => binding.state.unavailableReason);
    const scopeLabel = !canToggle && unavailableReasons.length > 0
        ? [...new Set(unavailableReasons)].join(" · ")
        : folderOwn?.tooltip ?? "Debug preview for nested groups";
    const stateLabel = state === "mixed" ? "частично включено" : state === "on" ? "включено" : "выключено";
    toggleEl.title = !canToggle && unavailableReasons.length > 0
        ? scopeLabel
        : `${scopeLabel} (${enabledCount}/${availableBindings.length}, ${stateLabel})`;
    toggleEl.setAttribute("aria-label", toggleEl.title);

    headerLegendEl.innerHTML = "";
    visibleItems.slice(0, 10).forEach((item) => {
        headerLegendEl.appendChild(createDebugSwatch(item));
    });
    if (visibleItems.length > 10) {
        const more = document.createElement("span");
        more.className = "tp-debug-header-more";
        more.textContent = `+${visibleItems.length - 10}`;
        headerLegendEl.appendChild(more);
    }

    const headerLegendWidth = visibleItems.length > 0
        ? Math.min(visibleItems.length, 10) * 10 + (visibleItems.length > 10 ? 16 : 0) + 8
        : 0;
    node.rootEl.style.setProperty("--tp-debug-legend-width", `${headerLegendWidth}px`);
    headerLegendEl.style.width = `${headerLegendWidth}px`;
    if (!hasVisibleLegend || !legendInteractionAvailable) node.legendOpen = false;
    node.rootEl.classList.toggle(DEBUG_LEGEND_ACTIVE_CLASS, hasVisibleLegend);
    headerLegendEl.disabled = !legendInteractionAvailable;
    headerLegendEl.classList.toggle(
        "tp-section-header-legend-muted",
        (folderOwn?.alwaysShowLegend === true && !ownEnabled)
            || (aggregateKeepsLegendVisible && state === "off"),
    );
    headerLegendEl.setAttribute("aria-disabled", legendInteractionAvailable ? "false" : "true");
    headerLegendEl.classList.toggle(
        DEBUG_HEADER_LEGEND_OPEN_CLASS,
        hasVisibleLegend && node.legendOpen,
    );
    headerLegendEl.setAttribute(
        "aria-pressed",
        hasVisibleLegend && node.legendOpen ? "true" : "false",
    );
    headerLegendEl.setAttribute(
        "aria-label",
        hasVisibleLegend
            ? `Debug color legend: ${visibleItems.map((item) => item.label).join(", ")}`
            : "Debug color legend",
    );
    const legendUnavailableReason = folderOwn?.alwaysShowLegend === true
        && !folderOwn.state.available
        ? folderOwn.state.unavailableReason
        : "";
    headerLegendEl.title = legendUnavailableReason
        ? `Debug color legend · ${legendUnavailableReason}`
        : canOpenLegend ? "Debug color legend" : "Debug colors";
    node.legendPanel?.setItems(panelItems);
    node.legendPanel?.setVisible(hasVisibleLegend && canOpenLegend && node.legendOpen);
    layoutFolderHeaderTools(node.rootEl);
}

function syncDebugHierarchySubtree(node: DebugHierarchyNode) {
    syncDebugHierarchyNode(node);
    pruneDebugHierarchyChildren(node);
    node.children.forEach((child) => syncDebugHierarchySubtree(child));
}

function syncDebugHierarchyAncestors(node: DebugHierarchyNode | null) {
    let current = node;
    while (current) {
        syncDebugHierarchyNode(current);
        current = current.parent;
    }
}

function syncAllDebugHierarchyNodes(reason: ConfigDebugSyncReason = "change") {
    DEBUG_TOGGLE_BINDINGS.forEach((binding) => {
        if (!binding.sourceEl.isConnected) {
            unregisterDebugBinding(binding);
            return;
        }
        binding.syncView?.();
    });
    DEBUG_HIERARCHY_NODE_SET.forEach((node) => {
        if (!node.rootEl.isConnected) {
            DEBUG_HIERARCHY_NODE_SET.delete(node);
            return;
        }
        syncDebugHierarchyNode(node);
    });
    notifyConfigDebugToggles(reason);
}

export function syncConfigDebugToggles() {
    syncAllDebugHierarchyNodes();
}

export function subscribeConfigDebugToggles(
    listener: (reason: ConfigDebugSyncReason) => void,
) {
    DEBUG_SYNC_LISTENERS.add(listener);
    return () => DEBUG_SYNC_LISTENERS.delete(listener);
}

export function getConfigDebugMasterEntries(pane: Pane): ConfigDebugMasterEntry[] {
    return getConfigDebugMasterRecords(pane).map(({ id, enabled }) => ({ id, enabled }));
}

function setDebugBindingsState(
    bindings: readonly DebugToggleBinding[],
    getEnabled: (binding: DebugToggleBinding) => boolean,
) {
    const availableBindings = getUniqueDebugBindings(bindings).filter(isDebugBindingAvailable);
    if (availableBindings.length === 0) return;
    const records: Array<{ binding: DebugToggleBinding; enabled: boolean }> = [];

    availableBindings.forEach((binding) => {
        const enabled = getEnabled(binding);
        records.push({ binding, enabled });
    });

    const changed = records.filter(({ binding, enabled }) => {
        return binding.state.model[binding.state.key] !== enabled;
    });

    changed.forEach(({ binding, enabled }) => {
        binding.state.model[binding.state.key] = enabled;
    });
    changed.forEach(({ binding, enabled }) => {
        const callbackProjection = Array.from(binding.state.projections).find((projection) => {
            return projection.sourceEl.isConnected && typeof projection.onChange === "function";
        });
        callbackProjection?.onChange?.(enabled);
    });

    const refreshed = new Set<FolderApi>();
    changed.forEach(({ binding }) => {
        binding.state.projections.forEach((projection) => {
            if (!projection.sourceEl.isConnected || refreshed.has(projection.folder)) return;
            refreshed.add(projection.folder);
            try {
                (projection.folder as any)?.refresh?.();
            } catch (_) {
                // noop
            }
        });
    });

    syncAllDebugHierarchyNodes();
}

function setDebugBindingsEnabled(bindings: readonly DebugToggleBinding[], enabled: boolean) {
    setDebugBindingsState(bindings, () => enabled);
}

export function applyConfigDebugMasterEntries(
    pane: Pane,
    enabledIds: ReadonlySet<string> | null,
) {
    const records = getConfigDebugMasterRecords(pane);
    const enabledByBinding = new Map<DebugToggleBinding, boolean>();
    records.forEach(({ binding, id }) => {
        enabledByBinding.set(binding, enabledIds?.has(id) === true);
    });
    setDebugBindingsState(
        records.map(({ binding }) => binding),
        (binding) => enabledByBinding.get(binding) === true,
    );
}

function setDebugHierarchyEnabled(node: DebugHierarchyNode) {
    const bindings = getUniqueDebugBindings(collectDebugBindings(node))
        .filter(isDebugBindingAvailable);
    if (bindings.length === 0) return;
    setDebugBindingsEnabled(bindings, getDebugToggleState(bindings) === "off");
    syncDebugHierarchySubtree(node);
    syncDebugHierarchyAncestors(node.parent);
}

function registerDebugBinding(node: DebugHierarchyNode, binding: DebugToggleBinding) {
    const isNewBindingState = binding.state.projections.size === 0;
    node.own.push(binding);
    DEBUG_TOGGLE_BINDINGS.add(binding);
    binding.state.projections.add(binding);
    activateDebugHierarchy(node);
    if (isNewBindingState) notifyConfigDebugToggles("register");
    return binding;
}

function ensureDebugFolderChangeSync(folder: FolderApi) {
    if (DEBUG_CHANGE_SYNC_FOLDERS.has(folder as any)) return;
    DEBUG_CHANGE_SYNC_FOLDERS.add(folder as any);
    try {
        (folder as any)?.on?.("change", () => syncAllDebugHierarchyNodes());
    } catch (_) {
        // noop
    }
}

function ensureDebugHierarchyControls(node: DebugHierarchyNode) {
    if (node.toggleEl && node.headerLegendEl) return;

    const rootEl = node.rootEl;
    findDirectChildByClass<HTMLButtonElement>(rootEl, DEBUG_INLINE_TOGGLE_CLASS)?.remove();
    findDirectChildByClass<HTMLButtonElement>(rootEl, DEBUG_HEADER_LEGEND_CLASS)?.remove();

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${DEBUG_INLINE_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = "D";

    const headerLegendEl = document.createElement("button");
    headerLegendEl.type = "button";
    headerLegendEl.className = `${DEBUG_HEADER_LEGEND_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    headerLegendEl.title = "Debug color legend";
    headerLegendEl.setAttribute("aria-label", "Debug color legend");
    headerLegendEl.setAttribute("aria-pressed", "false");

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };
    const toggleDebug = () => setDebugHierarchyEnabled(node);
    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        toggleDebug();
    });
    toggleEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        toggleDebug();
    });

    const toggleLegend = () => {
        if (headerLegendEl.disabled) return;
        const bindings = getUniqueDebugBindings(collectDebugBindings(node));
        const panelItems = collectActiveDebugLegendItems(
            collectDebugLegendBindings(node, bindings),
            true,
        );
        if (panelItems.length === 0) return;
        node.legendOpen = !node.legendOpen;
        syncDebugHierarchyNode(node);
    };
    headerLegendEl.addEventListener("mousedown", stopHeaderToggle);
    headerLegendEl.addEventListener("dblclick", stopHeaderToggle);
    headerLegendEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        toggleLegend();
    });
    headerLegendEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        toggleLegend();
    });

    node.toggleEl = toggleEl;
    node.headerLegendEl = headerLegendEl;
    node.legendPanel = createDebugLegendPanel(rootEl);
    rootEl.appendChild(toggleEl);
    rootEl.appendChild(headerLegendEl);
    layoutFolderHeaderTools(rootEl);
}

function activateDebugHierarchy(node: DebugHierarchyNode) {
    let current: DebugHierarchyNode | null = node;
    while (current) {
        if (!current.rootEl.classList.contains(INLINE_SERVICE_FOLDER_CLASS)) {
            ensureDebugHierarchyControls(current);
        }
        current = current.parent;
    }
    syncDebugHierarchySubtree(node);
    syncDebugHierarchyAncestors(node.parent);
}

function createSectionBlade({
    folder,
    title,
    accent,
    tooltip,
}: {
    folder: FolderApi;
    title: string;
    accent?: string;
    tooltip?: string;
}) {
    ensureDescModuleStyle();
    const api = (folder as any).addBlade({
        view: "text",
        label: "",
        value: "",
        parse: (v: any) => String(v ?? ""),
    } as any);
    if (typeof document === "undefined") {
        return { api, rootEl: null, sectionEl: null };
    }

    const rootEl = (api as any)?.element as HTMLElement | undefined;
    const valueHost = rootEl?.querySelector(".tp-lblv_v") as HTMLElement | null;
    if (!rootEl || !valueHost) {
        return { api, rootEl: null, sectionEl: null };
    }

    rootEl.classList.add("tp-section-blade-hide-label");
    valueHost.innerHTML = "";
    const section = document.createElement("div");
    section.className = "tp-section-blade";
    if (accent) section.style.setProperty("--tp-section-accent", accent);
    if (tooltip) section.title = tooltip;
    const label = document.createElement("span");
    label.className = "tp-section-blade-title";
    label.textContent = title;
    section.appendChild(label);
    valueHost.appendChild(section);
    return { api, rootEl, sectionEl: section };
}

export function addLabeledSectionBlade(options: {
    folder: FolderApi;
    title: string;
    accent?: string;
    tooltip?: string;
}) {
    return createSectionBlade(options).api;
}

export function decorateTweakpaneFolder(folder: FolderApi, accent: string) {
    ensureDescModuleStyle();
    const rootEl = getFolderRootElement(folder);
    if (!rootEl) return false;
    rootEl.classList.add(LINKED_FOLDER_CLASS);
    rootEl.style.setProperty("--tp-folder-accent", accent);
    return true;
}

function revealTweakpaneFolder(target: FolderApi, targetAncestors: readonly FolderApi[]) {
    const targetRootEl = getFolderRootElement(target);
    if (!targetRootEl) return false;

    ensureTweakpaneCanonicalFoldersVisible([...targetAncestors, target]);
    targetAncestors.forEach((ancestor) => {
        ancestor.expanded = true;
    });
    target.expanded = true;
    const scroll = () => {
        const scrollRoot = targetRootEl.closest(".tp-rotv") as HTMLElement | null;
        if (scrollRoot) {
            const targetRect = targetRootEl.getBoundingClientRect();
            const rootRect = scrollRoot.getBoundingClientRect();
            const wanted = scrollRoot.scrollTop
                + targetRect.top - rootRect.top
                - Math.max(0, (scrollRoot.clientHeight - targetRect.height) * 0.5);
            scrollRoot.scrollTo({ top: Math.max(0, wanted), behavior: "auto" });
        } else {
            targetRootEl.scrollIntoView({ behavior: "auto", block: "center" });
        }
        targetRootEl.classList.remove(LINKED_FOLDER_FLASH_CLASS);
        void targetRootEl.offsetWidth;
        targetRootEl.classList.add(LINKED_FOLDER_FLASH_CLASS);
        window.setTimeout(() => targetRootEl.classList.remove(LINKED_FOLDER_FLASH_CLASS), 950);
    };
    if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => requestAnimationFrame(scroll));
    } else {
        scroll();
    }
    return true;
}

export type TweakpaneFolderHeaderActionHandle = {
    readonly element: HTMLElement;
    dispose(): void;
};

function addTweakpaneFolderHeaderAction({
    folder,
    id,
    label,
    tooltip,
    onActivate,
    capability = false,
}: {
    folder: FolderApi;
    id: string;
    label: string;
    tooltip: string;
    onActivate: () => void;
    capability?: boolean;
}): TweakpaneFolderHeaderActionHandle | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") return null;

    const titleEl = getFolderTitleElement(folder);
    const actionId = id.trim();
    if (!titleEl || !actionId) return null;

    const existing = Array.from(titleEl.children).find((child) => {
        return child instanceof HTMLElement
            && child.classList.contains(FOLDER_HEADER_ACTION_CLASS)
            && child.dataset.tpFolderActionId === actionId;
    });
    existing?.remove();

    const actionEl = document.createElement("span");
    actionEl.classList.add(FOLDER_HEADER_ACTION_CLASS, FOLDER_HEADER_TOOL_CLASS);
    if (capability) actionEl.classList.add(FOLDER_CAPABILITY_ACTION_CLASS);
    actionEl.dataset.tpFolderActionId = actionId;
    actionEl.textContent = label;
    actionEl.title = tooltip;
    actionEl.setAttribute("role", "button");
    actionEl.setAttribute("aria-label", tooltip);
    actionEl.tabIndex = 0;

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };
    const activate = () => onActivate();

    actionEl.addEventListener("pointerdown", stopHeaderToggle);
    actionEl.addEventListener("mousedown", stopHeaderToggle);
    actionEl.addEventListener("dblclick", stopHeaderToggle);
    actionEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        activate();
    });
    actionEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        activate();
    });

    titleEl.appendChild(actionEl);
    let disposed = false;
    return {
        element: actionEl,
        dispose: () => {
            if (disposed) return;
            disposed = true;
            actionEl.remove();
        },
    };
}

/**
 * Регистрирует компактную capability-команду в заголовке Folder без config,
 * binding или mirror-runtime. Подходит для внешнего document/map owner-а:
 * callback только открывает уже существующий target.
 */
export function addTweakpaneFolderCapabilityAction({
    folder,
    id,
    label,
    tooltip,
    onActivate,
}: {
    folder: FolderApi;
    id: string;
    label: string;
    tooltip: string;
    onActivate: () => void;
}) {
    return addTweakpaneFolderHeaderAction({
        folder,
        id,
        label,
        tooltip,
        onActivate,
        capability: true,
    });
}

const TEXT_ROW_CLASS = "tp-menu-text-row";
let textRowStyleInjected = false;
function ensureTextRowStyle() {
    if (textRowStyleInjected || typeof document === "undefined") return;
    textRowStyleInjected = true;
    const style = document.createElement("style");
    style.id = "tp-menu-text-row-style";
    style.textContent = `
.${TEXT_ROW_CLASS}{display:block;padding:2px 6px 4px;margin:1px 0;color:var(--tp-label-foreground-color,var(--tp-container-foreground-color,#c8d2dc));}
.${TEXT_ROW_CLASS} .${TEXT_ROW_CLASS}-label{font-size:10px;opacity:.62;line-height:1.2;}
.${TEXT_ROW_CLASS} .${TEXT_ROW_CLASS}-value{font-size:11px;line-height:1.35;white-space:normal;word-break:break-word;color:var(--tp-input-foreground-color,inherit);}
.${TEXT_ROW_CLASS}-blade.tp-lblv{display:block;width:100%!important;min-width:0!important;max-width:100%!important;}
.${TEXT_ROW_CLASS}-blade.tp-lblv>.tp-lblv_l{display:none!important;}
.${TEXT_ROW_CLASS}-blade.tp-lblv>.tp-lblv_v{width:100%!important;min-width:0!important;max-width:100%!important;}
.tp-menu-action-row.tp-lblv>.tp-lblv_l{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.tp-menu-action-row.tp-lblv>.tp-lblv_v{display:flex;align-items:center;justify-content:flex-end;gap:3px;min-width:0;}
.tp-menu-action-row__button{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;box-sizing:border-box;padding:0 6px;border:0;border-radius:4px;background:var(--tp-button-background-color,rgba(255,255,255,.08));color:var(--tp-button-foreground-color,var(--tp-input-foreground-color,inherit));font:inherit;font-size:10px;line-height:20px;cursor:pointer;white-space:nowrap;}
.tp-menu-action-row__button:hover,.tp-menu-action-row__button:focus-visible,.tp-menu-action-row__button.is-active{background:var(--tp-button-background-color,rgba(255,255,255,.16));color:var(--tp-button-foreground-color,#fff);outline:none;}
.tp-menu-action-row__button.is-active{box-shadow:inset 0 0 0 1px var(--tp-container-foreground-color,rgba(255,255,255,.45));}
.tp-menu-action-row__button:disabled{cursor:default;opacity:.35;box-shadow:none;}
`;
    document.head.appendChild(style);
}

export type TweakpaneTextRowControl = {
    readonly element: HTMLDivElement;
    refresh(): void;
    dispose(): void;
};

export type TweakpaneActionRowAction = Readonly<{
    title: string;
    tooltip?: string | (() => string);
    onActivate: () => void;
    active?: () => boolean;
    available?: () => boolean;
    unavailableReason?: string | (() => string);
}>;

export type TweakpaneActionRowControl = {
    readonly element: HTMLElement;
    refresh(): void;
    dispose(): void;
};

/**
 * Canonical compact action row: native Tweakpane label on the left, a bounded
 * group of project actions on the right. This is an ordinary control row, not
 * a Section Blade, and therefore does not imply Info/Debug/Reset ownership.
 */
export function addTweakpaneActionRow({
    folder,
    label,
    actions,
}: {
    folder: FolderApi;
    label: string;
    actions: readonly TweakpaneActionRowAction[];
}): TweakpaneActionRowControl | null {
    if (typeof document === "undefined") return null;
    ensureTextRowStyle();
    const api = (folder as any).addBlade({
        view: "text",
        label,
        value: "",
        parse: (value: unknown) => String(value ?? ""),
    } as any);
    const rootEl = api?.element instanceof HTMLElement ? api.element : null;
    const valueHost = rootEl?.querySelector(":scope > .tp-lblv_v") as HTMLElement | null;
    if (!rootEl || !valueHost) {
        try {
            (folder as any).remove(api);
        } catch (_) {
            rootEl?.remove();
        }
        return null;
    }

    rootEl.classList.add("tp-menu-action-row");
    valueHost.innerHTML = "";
    const buttons = actions.map((action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tp-menu-action-row__button";
        button.textContent = action.title;
        button.addEventListener("pointerdown", (event) => event.stopPropagation());
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (action.available?.() === false) return;
            action.onActivate();
        });
        valueHost.append(button);
        return button;
    });
    const resolveCopy = (value: string | (() => string) | undefined): string => (
        typeof value === "function" ? value() : value ?? ""
    );
    const refresh = (): void => {
        actions.forEach((action, index) => {
            const button = buttons[index];
            if (!button) return;
            const available = action.available?.() ?? true;
            const active = action.active?.() ?? false;
            const tooltip = available
                ? resolveCopy(action.tooltip)
                : resolveCopy(action.unavailableReason) || resolveCopy(action.tooltip);
            button.disabled = !available;
            button.classList.toggle("is-active", active);
            if (action.active !== undefined) button.setAttribute("aria-pressed", String(active));
            else button.removeAttribute("aria-pressed");
            if (tooltip) {
                button.title = tooltip;
                button.setAttribute("aria-label", tooltip);
            } else {
                button.removeAttribute("title");
                button.removeAttribute("aria-label");
            }
        });
    };
    refresh();
    return {
        element: rootEl,
        refresh,
        dispose: () => {
            try {
                (folder as any).remove(api);
            } catch (_) {
                rootEl.remove();
            }
        },
    };
}

/**
 * Полноширинная read-only текстовая строка внутри Folder: подпись мелко сверху,
 * значение занимает всю ширину и переносится. Для стадий Representation и других
 * длинных статусов, которые не читаются в узкой правой monitor-колонке.
 */
export function addTweakpaneTextRow({
    folder,
    label,
    getValue,
    color,
    preserveRackOrder = false,
}: {
    folder: FolderApi;
    label: string;
    getValue: () => string;
    color?: string;
    /** Use an owned Tweakpane blade so later controls cannot move the row to the Folder tail. */
    preserveRackOrder?: boolean;
}): TweakpaneTextRowControl | null {
    if (typeof document === "undefined") return null;
    ensureTextRowStyle();
    let rackApi: any = null;
    let rackRootEl: HTMLElement | null = null;
    let contentEl: HTMLElement | null = null;
    if (preserveRackOrder) {
        rackApi = (folder as any).addBlade({
            view: "text",
            label: "",
            value: "",
            parse: (value: unknown) => String(value ?? ""),
        } as any);
        rackRootEl = rackApi?.element instanceof HTMLElement ? rackApi.element : null;
        contentEl = rackRootEl?.querySelector(":scope > .tp-lblv_v") as HTMLElement | null;
        if (rackRootEl && contentEl) {
            rackRootEl.classList.add(`${TEXT_ROW_CLASS}-blade`);
            contentEl.innerHTML = "";
        }
    } else {
        const rootEl = getFolderRootElement(folder);
        contentEl = rootEl ? getDirectFolderContent(rootEl) : null;
    }
    if (!contentEl) {
        if (rackApi) {
            try {
                (folder as any).remove(rackApi);
            } catch (_) {
                rackRootEl?.remove();
            }
        }
        return null;
    }
    const element = document.createElement("div");
    element.className = TEXT_ROW_CLASS;
    const labelEl = document.createElement("div");
    labelEl.className = `${TEXT_ROW_CLASS}-label`;
    labelEl.textContent = label;
    if (color) labelEl.style.color = color;
    const valueEl = document.createElement("div");
    valueEl.className = `${TEXT_ROW_CLASS}-value`;
    element.append(labelEl, valueEl);
    contentEl.appendChild(element);
    const refresh = () => {
        valueEl.textContent = getValue();
    };
    refresh();
    return {
        element,
        refresh,
        dispose: () => {
            element.remove();
            if (!rackApi) return;
            try {
                (folder as any).remove(rackApi);
            } catch (_) {
                rackRootEl?.remove();
            }
        },
    };
}

export type TweakpaneInlineFolderDrawerControl = {
    readonly element: HTMLButtonElement;
    readonly panel: FolderApi;
    setExpanded(expanded: boolean): void;
    setAvailability(available: boolean, reason?: string): void;
    sync(): void;
    dispose(): void;
};

export type TweakpaneCanonicalFolderToggleControl = {
    readonly element: HTMLButtonElement;
    readonly target: FolderApi;
    setVisible(visible: boolean): void;
    /** Compatibility alias: the canonical toggle controls visibility, not fold navigation. */
    setExpanded(visible: boolean): void;
    sync(): void;
    dispose(): void;
};

/**
 * Делает видимыми только Folder, зарегистрированные canonical `▦` helper-ом.
 * Generic `hidden` не трогается: mode/capability Folder остаются во владении своих
 * runtime-систем.
 */
export function ensureTweakpaneCanonicalFoldersVisible(
    folders: readonly (FolderApi | null | undefined)[],
) {
    let changed = false;
    folders.forEach((candidate) => {
        if (!candidate) return;
        const control = FOLDER_TOGGLE_CONTROLS_BY_TARGET.get(candidate as any);
        if (!control) return;
        if (candidate.hidden === true) changed = true;
        control.setVisible(true);
    });
    return changed;
}

/**
 * Добавляет owner-кнопку `▦`, которая показывает и полностью скрывает одну уже
 * созданную normal Folder. Target остаётся первым direct child владельца, не
 * пересоздаётся и не используется как navigation/focus action.
 */
export function addTweakpaneCanonicalFolderToggle({
    folder,
    target,
    label = "▦",
    tooltip = "Показать или скрыть связанные настройки",
}: {
    folder: FolderApi;
    target: FolderApi;
    /** @deprecated Visibility toggle intentionally ignores the ancestor chain. */
    targetAncestors?: readonly FolderApi[];
    label?: string;
    tooltip?: string;
}): TweakpaneCanonicalFolderToggleControl | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") return null;

    const ownerRootEl = getFolderRootElement(folder);
    const targetRootEl = getFolderRootElement(target);
    if (!ownerRootEl || !targetRootEl || !getFolderHeaderButton(folder)) return null;
    const paneScrollRoots = Array.from(new Set([
        ownerRootEl.closest(".tp-menu-resizable, .soulmine-tp-resizable") as HTMLElement | null,
        ownerRootEl.closest(".tp-rotv") as HTMLElement | null,
    ].filter((root): root is HTMLElement => root != null)));

    FOLDER_TOGGLE_CONTROLS.get(folder as any)?.dispose();
    findDirectChildByClass<HTMLButtonElement>(ownerRootEl, FOLDER_TOGGLE_CLASS)?.remove();
    ownerRootEl.classList.add(FOLDER_TOGGLE_PARENT_CLASS);
    ownerRootEl.classList.add(DEBUG_AGGREGATION_SUPPRESSED_CLASS);

    // Одна и та же normal Folder создаётся заранее, остаётся первым child owner-а
    // и до явного клика вообще не занимает места в Pane.
    placeTweakpaneFoldersInOrder(folder, [target], 0);
    target.hidden = true;

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${FOLDER_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = label;
    toggleEl.title = tooltip;
    toggleEl.setAttribute("aria-label", tooltip);

    let disposed = false;
    let scrollPinRevision = 0;
    let pinnedScrollStates: Array<{
        root: HTMLElement;
        scrollTop: number;
        scrollLeft: number;
        overflowAnchor: string;
    }> | null = null;
    const restorePinnedScroll = () => {
        pinnedScrollStates?.forEach(({ root, scrollTop, scrollLeft }) => {
            root.scrollLeft = scrollLeft;
            root.scrollTop = scrollTop;
        });
    };
    const releasePinnedScroll = () => {
        if (!pinnedScrollStates) return;
        restorePinnedScroll();
        pinnedScrollStates.forEach(({ root, overflowAnchor }) => {
            root.style.overflowAnchor = overflowAnchor;
        });
        pinnedScrollStates = null;
    };
    const isVisible = () => target.hidden !== true;
    const sync = () => {
        if (disposed) return;
        const visible = isVisible();
        toggleEl.classList.toggle(FOLDER_TOGGLE_ACTIVE_CLASS, visible);
        toggleEl.setAttribute("aria-pressed", visible ? "true" : "false");
        layoutFolderHeaderTools(ownerRootEl);
    };
    const setVisible = (visible: boolean) => {
        if (disposed) return;
        const scrollPin = ++scrollPinRevision;
        releasePinnedScroll();
        pinnedScrollStates = paneScrollRoots.map((root) => ({
            root,
            scrollTop: root.scrollTop,
            scrollLeft: root.scrollLeft,
            overflowAnchor: root.style.overflowAnchor,
        }));
        pinnedScrollStates.forEach(({ root }) => {
            root.style.overflowAnchor = "none";
        });
        if (visible) {
            // Expand while display:none so Tweakpane does not animate a hidden
            // 0-height panel underneath the stationary owner header. The same
            // prebuilt Folder is then inserted fully expanded in one layout.
            target.expanded = true;
        }
        target.hidden = !visible;
        // Visibility changes must not become implicit navigation. Preserve both
        // The host resizable wrapper and Tweakpane's own scroll root through
        // the two layout frames that settle the hidden/display mutation.
        restorePinnedScroll();
        if (typeof requestAnimationFrame === "function") {
            requestAnimationFrame(() => {
                if (disposed || scrollPin !== scrollPinRevision) return;
                restorePinnedScroll();
                requestAnimationFrame(() => {
                    if (disposed || scrollPin !== scrollPinRevision) return;
                    releasePinnedScroll();
                });
            });
        } else {
            releasePinnedScroll();
        }
        sync();
    };
    const stopHeaderToggle = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
    };
    const toggle = (event: Event) => {
        stopHeaderToggle(event);
        setVisible(!isVisible());
    };
    toggleEl.addEventListener("pointerdown", stopHeaderToggle);
    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", toggle);
    toggleEl.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        toggle(event);
    });
    ownerRootEl.appendChild(toggleEl);

    const control: TweakpaneCanonicalFolderToggleControl = {
        element: toggleEl,
        target,
        setVisible,
        setExpanded: setVisible,
        sync,
        dispose() {
            if (disposed) return;
            disposed = true;
            scrollPinRevision += 1;
            releasePinnedScroll();
            target.hidden = false;
            toggleEl.remove();
            ownerRootEl.classList.remove(FOLDER_TOGGLE_PARENT_CLASS);
            ownerRootEl.classList.remove(DEBUG_AGGREGATION_SUPPRESSED_CLASS);
            if (FOLDER_TOGGLE_CONTROLS.get(folder as any) === control) {
                FOLDER_TOGGLE_CONTROLS.delete(folder as any);
            }
            if (FOLDER_TOGGLE_CONTROLS_BY_TARGET.get(target as any) === control) {
                FOLDER_TOGGLE_CONTROLS_BY_TARGET.delete(target as any);
            }
            layoutFolderHeaderTools(ownerRootEl);
            syncAllDebugHierarchyNodes();
        },
    };
    FOLDER_TOGGLE_CONTROLS.set(folder as any, control);
    FOLDER_TOGGLE_CONTROLS_BY_TARGET.set(target as any, control);
    sync();
    syncAllDebugHierarchyNodes();
    return control;
}

/**
 * Монтирует capability владельца как скрытую верхнюю Folder-панель. Кнопка
 * остаётся слева сразу после Enable и только раскрывает локальную панель;
 * навигационную ссылку внутрь неё при необходимости добавляет сам builder. Временная
 * недоступность capability задаётся через setAvailability(), не скрытием кнопки.
 */
export function addTweakpaneInlineFolderDrawer({
    folder,
    panelFolder,
    buildPanel,
    panelTitle = "Details",
    label = "▦",
    tooltip = "Показать связанные настройки",
    expanded = false,
    available = true,
    unavailableReason = "Capability недоступна",
    serviceOrder = INLINE_CAPABILITY_SERVICE_ORDER,
}: {
    folder: FolderApi;
    panelFolder?: FolderApi;
    buildPanel?: (panel: FolderApi) => void;
    panelTitle?: string;
    label?: string;
    tooltip?: string;
    expanded?: boolean;
    available?: boolean;
    unavailableReason?: string;
    serviceOrder?: number;
}): TweakpaneInlineFolderDrawerControl | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") return null;

    const ownerRootEl = getFolderRootElement(folder);
    if (!ownerRootEl || !getFolderHeaderButton(folder)) return null;

    INLINE_DRAWER_CONTROLS.get(folder as any)?.dispose();

    const ownsPanel = panelFolder == null;
    const panel = panelFolder ?? folder.addFolder({
        title: panelTitle,
        expanded,
        index: 0,
    } as any);
    const panelRootEl = getFolderRootElement(panel);
    const contentEl = getDirectFolderContent(ownerRootEl);
    if (!panelRootEl || !contentEl || panelRootEl.parentElement !== contentEl) {
        if (ownsPanel) panel.dispose();
        return null;
    }

    panel.title = panelTitle;
    panel.expanded = expanded;
    panelRootEl.classList.add(INLINE_DRAWER_PANEL_CLASS);
    panelRootEl.id = panelRootEl.id || `tp-inline-drawer-${++inlineDrawerId}`;
    placeInlineServiceFolder({ owner: folder, service: panel, order: serviceOrder });
    buildPanel?.(panel);
    // Builder может добавить Description или другую service-панель. Повторная
    // раскладка гарантирует служебный порядок независимо от места вызова.
    placeInlineServiceFolder({ owner: folder, service: panel, order: serviceOrder });

    ownerRootEl.classList.add(INLINE_DRAWER_PARENT_CLASS);
    findDirectChildByClass<HTMLButtonElement>(ownerRootEl, INLINE_DRAWER_TOGGLE_CLASS)?.remove();

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${INLINE_DRAWER_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = label;
    toggleEl.setAttribute("aria-controls", panelRootEl.id);

    let disposed = false;
    let capabilityAvailable = available === true;
    let capabilityUnavailableReason = unavailableReason.trim() || "Capability недоступна";
    const sync = () => {
        if (disposed) return;
        if (!capabilityAvailable && panel.expanded === true) panel.expanded = false;
        const isExpanded = panel.expanded === true;
        const resolvedTooltip = capabilityAvailable
            ? tooltip
            : `${tooltip} · ${capabilityUnavailableReason}`;
        toggleEl.disabled = !capabilityAvailable;
        toggleEl.title = resolvedTooltip;
        toggleEl.setAttribute("aria-label", resolvedTooltip);
        toggleEl.setAttribute("aria-disabled", capabilityAvailable ? "false" : "true");
        toggleEl.classList.toggle(INLINE_DRAWER_TOGGLE_ACTIVE_CLASS, isExpanded);
        toggleEl.setAttribute("aria-pressed", isExpanded ? "true" : "false");
        placeInlineServiceFolder({ owner: folder, service: panel, order: serviceOrder });
        layoutFolderHeaderTools(ownerRootEl);
    };
    const setExpanded = (nextExpanded: boolean) => {
        if (disposed) return;
        if (nextExpanded && !capabilityAvailable) return;
        if (nextExpanded && folder.expanded !== true) folder.expanded = true;
        panel.expanded = nextExpanded;
        sync();
    };
    const stopHeaderToggle = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
    };
    const toggle = (event: Event) => {
        stopHeaderToggle(event);
        setExpanded(panel.expanded !== true);
    };
    toggleEl.addEventListener("pointerdown", stopHeaderToggle);
    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", toggle);
    toggleEl.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        toggle(event);
    });
    panel.on("fold", sync);
    ownerRootEl.appendChild(toggleEl);

    const control: TweakpaneInlineFolderDrawerControl = {
        element: toggleEl,
        panel,
        setExpanded,
        setAvailability(nextAvailable, reason = capabilityUnavailableReason) {
            if (disposed) return;
            capabilityAvailable = nextAvailable === true;
            capabilityUnavailableReason = reason.trim() || "Capability недоступна";
            sync();
        },
        sync,
        dispose() {
            if (disposed) return;
            disposed = true;
            toggleEl.remove();
            ownerRootEl.classList.remove(INLINE_DRAWER_PARENT_CLASS);
            if (ownsPanel) {
                panel.dispose();
            } else {
                panelRootEl.classList.remove(INLINE_DRAWER_PANEL_CLASS);
                panelRootEl.classList.remove(INLINE_SERVICE_FOLDER_CLASS);
                delete panelRootEl.dataset.tpInlineServiceOrder;
                layoutFolderHeaderTools(panelRootEl);
            }
            if (INLINE_DRAWER_CONTROLS.get(folder as any) === control) {
                INLINE_DRAWER_CONTROLS.delete(folder as any);
            }
            layoutFolderHeaderTools(ownerRootEl);
        },
    };
    INLINE_DRAWER_CONTROLS.set(folder as any, control);
    sync();
    return control;
}

export function addTweakpaneFolderLink({
    folder,
    target,
    targetAncestors = [],
    beforeReveal,
    title = "↗",
    tooltip = "Open linked settings",
    linkId = "linked-settings",
    capability = false,
}: {
    folder: FolderApi;
    target: FolderApi;
    targetAncestors?: FolderApi[];
    beforeReveal?: () => void;
    title?: string;
    tooltip?: string;
    linkId?: string;
    capability?: boolean;
}) {
    if (!getFolderRootElement(target)) return null;
    const handle = addTweakpaneFolderHeaderAction({
        folder,
        id: linkId,
        label: title,
        tooltip,
        capability,
        onActivate: () => {
            beforeReveal?.();
            revealTweakpaneFolder(target, targetAncestors);
        },
    });
    handle?.element.classList.add(FOLDER_LINK_CLASS);
    return handle;
}

/** Компактная строка перехода к канонической настройке или owner-источнику. */
export function addTweakpaneCompactNavigationButton({
    folder,
    title,
    onActivate,
    placement = "default",
}: {
    folder: FolderApi;
    title: string;
    onActivate: () => void;
    placement?: "default" | "first";
}) {
    const button = folder.addButton({ title });
    if (button.element instanceof HTMLElement) {
        button.element.classList.add(FOLDER_NAVIGATION_COMPACT_CLASS);
    }
    if (placement === "first" && button.element instanceof HTMLElement) {
        placeFolderControlFirst(folder, button.element);
    }
    button.on("click", onActivate);
    return button;
}

/**
 * Обычная навигационная строка внутри раскрытого service drawer. В отличие от
 * header-link она остаётся частью содержимого и не подменяет capability-toggle.
 */
export function addTweakpaneFolderNavigationButton({
    folder,
    target,
    targetAncestors = [],
    beforeReveal,
    title = "Открыть связанные настройки ↗",
    placement = "default",
    compact = false,
}: {
    folder: FolderApi;
    target: FolderApi;
    targetAncestors?: FolderApi[];
    beforeReveal?: () => void;
    title?: string;
    placement?: "default" | "first";
    compact?: boolean;
}) {
    if (compact) {
        return addTweakpaneCompactNavigationButton({
            folder,
            title,
            placement,
            onActivate: () => {
                beforeReveal?.();
                revealTweakpaneFolder(target, targetAncestors);
            },
        });
    }
    const button = folder.addButton({ title });
    if (placement === "first") {
        const buttonEl = button.element;
        if (buttonEl instanceof HTMLElement) placeFolderControlFirst(folder, buttonEl);
    }
    button.on("click", () => {
        beforeReveal?.();
        revealTweakpaneFolder(target, targetAncestors);
    });
    return button;
}

export function linkTweakpaneFolders({
    canonical,
    canonicalAncestors = [],
    mirror,
    mirrorAncestors = [],
    accent,
    canonicalTooltip = "Open linked controls",
    mirrorTooltip = "Open original settings",
}: {
    canonical: FolderApi;
    canonicalAncestors?: FolderApi[];
    mirror: FolderApi;
    mirrorAncestors?: FolderApi[];
    accent: string;
    canonicalTooltip?: string;
    mirrorTooltip?: string;
}) {
    decorateTweakpaneFolder(canonical, accent);
    decorateTweakpaneFolder(mirror, accent);

    const canonicalLinked = addTweakpaneFolderLink({
        folder: canonical,
        target: mirror,
        targetAncestors: mirrorAncestors,
        tooltip: canonicalTooltip,
    });
    const mirrorLinked = addTweakpaneFolderLink({
        folder: mirror,
        target: canonical,
        targetAncestors: canonicalAncestors,
        tooltip: mirrorTooltip,
    });
    return canonicalLinked !== null && mirrorLinked !== null;
}

export type LinkedNumberBindingControl = {
    syncFromSource: () => void;
    restoreLink: () => void;
    isLinked: () => boolean;
};

function revealTweakpaneBinding<ExternalValue>(
    binding: InputBindingApi<unknown, ExternalValue>,
    ancestors: readonly FolderApi[],
) {
    const targetEl = binding.element;
    if (!(targetEl instanceof HTMLElement)) return false;

    ancestors.forEach((ancestor) => {
        ancestor.expanded = true;
    });
    const scroll = () => {
        const scrollRoot = targetEl.closest(".tp-rotv") as HTMLElement | null;
        if (scrollRoot) {
            const targetRect = targetEl.getBoundingClientRect();
            const rootRect = scrollRoot.getBoundingClientRect();
            const wanted = scrollRoot.scrollTop
                + targetRect.top - rootRect.top
                - Math.max(0, (scrollRoot.clientHeight - targetRect.height) * 0.5);
            scrollRoot.scrollTo({ top: Math.max(0, wanted), behavior: "auto" });
        } else {
            targetEl.scrollIntoView({ behavior: "auto", block: "center" });
        }
        targetEl.classList.remove(LINKED_NUMBER_FLASH_CLASS);
        void targetEl.offsetWidth;
        targetEl.classList.add(LINKED_NUMBER_FLASH_CLASS);
        window.setTimeout(() => targetEl.classList.remove(LINKED_NUMBER_FLASH_CLASS), 950);
    };
    if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => requestAnimationFrame(scroll));
    } else {
        scroll();
    }
    return true;
}

/**
 * Показывает одно числовое значение во второй группе и оставляет переход к
 * каноническому полю. Оба input редактируют одну модель без копии в config и
 * без покадровой синхронизации.
 */
export function linkTweakpaneNumberReference({
    referenceBinding,
    sourceBinding,
    sourceAncestors = [],
    sourceTooltip = "Open source setting",
    onChange,
}: {
    referenceBinding: InputBindingApi<unknown, number>;
    sourceBinding: InputBindingApi<unknown, number>;
    sourceAncestors?: FolderApi[];
    sourceTooltip?: string;
    onChange?: () => void;
}) {
    ensureDescModuleStyle();
    const referenceEl = referenceBinding.element;

    sourceBinding.on("change", () => {
        referenceBinding.refresh();
        onChange?.();
    });
    referenceBinding.on("change", () => {
        sourceBinding.refresh();
        onChange?.();
    });

    if (typeof document !== "undefined" && referenceEl instanceof HTMLElement) {
        referenceEl.classList.add(LINKED_NUMBER_CLASS, LINKED_NUMBER_ACTIVE_CLASS);
        const labelEl = referenceEl.querySelector<HTMLElement>(".tp-lblv_l");
        if (labelEl) {
            labelEl.querySelector(`.${NUMBER_LINK_TOOLS_CLASS}`)?.remove();
            const toolsEl = document.createElement("span");
            toolsEl.className = NUMBER_LINK_TOOLS_CLASS;
            const sourceButton = document.createElement("button");
            sourceButton.type = "button";
            sourceButton.className = "tp-number-link-action tp-number-link-source";
            sourceButton.title = sourceTooltip;
            sourceButton.setAttribute("aria-label", sourceTooltip);
            sourceButton.textContent = "↗";
            const stop = (event: Event) => {
                event.preventDefault();
                event.stopPropagation();
            };
            sourceButton.addEventListener("pointerdown", stop);
            sourceButton.addEventListener("click", (event) => {
                stop(event);
                revealTweakpaneBinding(sourceBinding, sourceAncestors);
            });
            toolsEl.appendChild(sourceButton);
            labelEl.appendChild(toolsEl);
        }
    }

    referenceBinding.refresh();
    sourceBinding.refresh();
}

export type TweakpaneIntervalValue = {
    min: number;
    max: number;
};

export type TweakpaneIntervalEndpointReferenceControl = {
    refresh: () => void;
};

/**
 * Projects one endpoint of a canonical interval into another folder. The
 * numeric projection edits the same interval object, shows which endpoint it
 * owns and links back to the canonical interval without mirror config or
 * polling.
 */
export function linkTweakpaneIntervalEndpointReference({
    referenceBinding,
    sourceBinding,
    rangeModel,
    endpoint,
    sourceAncestors = [],
    sourceTooltip = "Open source interval",
    onChange,
}: {
    referenceBinding: InputBindingApi<unknown, number>;
    sourceBinding: InputBindingApi<unknown, TweakpaneIntervalValue>;
    rangeModel: TweakpaneIntervalValue;
    endpoint: keyof TweakpaneIntervalValue;
    sourceAncestors?: FolderApi[];
    sourceTooltip?: string;
    onChange?: () => void;
}): TweakpaneIntervalEndpointReferenceControl {
    ensureDescModuleStyle();
    const referenceEl = referenceBinding.element;
    const otherEndpoint = endpoint === "min" ? "max" : "min";
    let references = INTERVAL_ENDPOINT_REFERENCES.get(sourceBinding);
    const registerSourceRefresh = references == null;
    if (!references) {
        references = new Set();
        INTERVAL_ENDPOINT_REFERENCES.set(sourceBinding, references);
    }
    references.add(referenceBinding);
    const refreshReferences = () => {
        references?.forEach((binding) => binding.refresh());
    };

    const refresh = () => {
        refreshReferences();
        sourceBinding.refresh();
    };

    if (registerSourceRefresh) {
        sourceBinding.on("change", refreshReferences);
    }
    referenceBinding.on("change", () => {
        const value = Number(rangeModel[endpoint]);
        const otherValue = Number(rangeModel[otherEndpoint]);
        if (Number.isFinite(value) && Number.isFinite(otherValue)) {
            rangeModel[endpoint] = endpoint === "min"
                ? Math.min(value, otherValue)
                : Math.max(value, otherValue);
        }
        onChange?.();
        refresh();
    });

    if (typeof document !== "undefined" && referenceEl instanceof HTMLElement) {
        referenceEl.classList.add(LINKED_NUMBER_CLASS, LINKED_NUMBER_ACTIVE_CLASS);
        const labelEl = referenceEl.querySelector<HTMLElement>(".tp-lblv_l");
        if (labelEl) {
            labelEl.querySelector(`.${NUMBER_LINK_TOOLS_CLASS}`)?.remove();
            const toolsEl = document.createElement("span");
            toolsEl.className = NUMBER_LINK_TOOLS_CLASS;
            const sourceButton = document.createElement("button");
            sourceButton.type = "button";
            sourceButton.className = "tp-number-link-action tp-number-link-source tp-interval-endpoint-source";
            sourceButton.title = sourceTooltip;
            sourceButton.setAttribute("aria-label", sourceTooltip);
            sourceButton.textContent = `${endpoint}↗`;
            const stop = (event: Event) => {
                event.preventDefault();
                event.stopPropagation();
            };
            sourceButton.addEventListener("pointerdown", stop);
            sourceButton.addEventListener("click", (event) => {
                stop(event);
                revealTweakpaneBinding(sourceBinding, sourceAncestors);
            });
            toolsEl.appendChild(sourceButton);
            labelEl.appendChild(toolsEl);
        }
    }

    refresh();
    return { refresh };
}

/**
 * Keeps an ordinary numeric input optionally synchronized with another input.
 * Manual target edits detach the link; restoreLink (or the inline reset button)
 * copies the source again. This helper is event-driven and adds no update loop.
 */
export function linkTweakpaneNumberBindings({
    targetBinding,
    targetModel,
    targetKey,
    sourceBinding,
    sourceModel,
    sourceKey,
    linkModel,
    linkKey,
    sourceAncestors = [],
    sourceTooltip = "Open source setting",
    restoreTooltip = "Restore synchronization with source",
    onChange,
}: {
    targetBinding: InputBindingApi<unknown, number>;
    targetModel: Record<string, any>;
    targetKey: string;
    sourceBinding: InputBindingApi<unknown, number>;
    sourceModel: Record<string, any>;
    sourceKey: string;
    linkModel: Record<string, any>;
    linkKey: string;
    sourceAncestors?: FolderApi[];
    sourceTooltip?: string;
    restoreTooltip?: string;
    onChange?: () => void;
}): LinkedNumberBindingControl {
    ensureDescModuleStyle();
    const isLinked = () => linkModel[linkKey] === true;
    const targetEl = targetBinding.element;
    let restoreButton: HTMLButtonElement | null = null;

    const refreshState = () => {
        if (!(targetEl instanceof HTMLElement)) return;
        targetEl.classList.toggle(LINKED_NUMBER_ACTIVE_CLASS, isLinked());
        restoreButton?.setAttribute("aria-pressed", isLinked() ? "true" : "false");
    };
    const syncFromSource = () => {
        if (!isLinked()) {
            refreshState();
            return;
        }
        const sourceValue = Number(sourceModel[sourceKey]);
        if (!Number.isFinite(sourceValue)) return;
        targetModel[targetKey] = sourceValue;
        targetBinding.refresh();
        refreshState();
    };
    const restoreLink = () => {
        linkModel[linkKey] = true;
        syncFromSource();
        onChange?.();
    };

    sourceBinding.on("change", () => {
        syncFromSource();
        onChange?.();
    });
    targetBinding.on("change", () => {
        if (isLinked()) linkModel[linkKey] = false;
        refreshState();
        onChange?.();
    });

    if (typeof document !== "undefined" && targetEl instanceof HTMLElement) {
        targetEl.classList.add(LINKED_NUMBER_CLASS);
        const labelEl = targetEl.querySelector<HTMLElement>(".tp-lblv_l");
        if (labelEl) {
            labelEl.querySelector(`.${NUMBER_LINK_TOOLS_CLASS}`)?.remove();
            const toolsEl = document.createElement("span");
            toolsEl.className = NUMBER_LINK_TOOLS_CLASS;

            const createAction = (title: string, text: string, className: string, action: () => void) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = `tp-number-link-action ${className}`;
                button.title = title;
                button.setAttribute("aria-label", title);
                button.textContent = text;
                const stop = (event: Event) => {
                    event.preventDefault();
                    event.stopPropagation();
                };
                button.addEventListener("pointerdown", stop);
                button.addEventListener("click", (event) => {
                    stop(event);
                    action();
                });
                return button;
            };

            toolsEl.appendChild(createAction(
                sourceTooltip,
                "↗",
                "tp-number-link-source",
                () => revealTweakpaneBinding(sourceBinding, sourceAncestors),
            ));
            restoreButton = createAction(
                restoreTooltip,
                "↺",
                "tp-number-link-reset",
                restoreLink,
            );
            toolsEl.appendChild(restoreButton);
            labelEl.appendChild(toolsEl);
        }
    }

    syncFromSource();
    refreshState();
    return { syncFromSource, restoreLink, isLinked };
}

function isResettableObject(value: any) {
    return value != null
        && typeof value === "object"
        && !Array.isArray(value)
        && typeof value.clone !== "function";
}

function resetConfigValueInPlace(currentValue: any, nextValue: any): any {
    if (Array.isArray(nextValue)) {
        if (!Array.isArray(currentValue)) return cloneConfigValue(nextValue);
        for (let index = 0; index < nextValue.length; index += 1) {
            currentValue[index] = resetConfigValueInPlace(currentValue[index], nextValue[index]);
        }
        currentValue.length = nextValue.length;
        return currentValue;
    }

    if (isResettableObject(nextValue)) {
        if (!isResettableObject(currentValue)) return cloneConfigValue(nextValue);
        resetConfigInPlace(currentValue, nextValue);
        return currentValue;
    }

    if (
        currentValue != null
        && nextValue != null
        && typeof currentValue === "object"
        && typeof nextValue === "object"
        && typeof currentValue.copy === "function"
    ) {
        try {
            currentValue.copy(nextValue);
            return currentValue;
        } catch (_) {
            // Fall through to a cloned replacement for non-compatible objects.
        }
    }

    return cloneConfigValue(nextValue);
}

function cloneConfigValue(value: any): any {
    if (Array.isArray(value)) {
        return value.map((item) => cloneConfigValue(item));
    }
    if (value && typeof value.clone === "function") {
        try {
            return value.clone();
        } catch (_) {
            // noop
        }
    }
    if (isResettableObject(value)) {
        const out: Record<string, any> = {};
        Object.keys(value).forEach((key) => {
            out[key] = cloneConfigValue(value[key]);
        });
        return out;
    }
    return value;
}

export function resetConfigInPlace(target: Record<string, any>, defaults: Record<string, any>) {
    Object.keys(defaults).forEach((key) => {
        target[key] = resetConfigValueInPlace(target[key], defaults[key]);
    });
}

function attachInlineDescriptionToggle({
    folder,
    infoFolder,
    title,
}: {
    folder: FolderApi;
    infoFolder: FolderApi;
    title: string;
}) {
    if (typeof document === "undefined") return false;

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    const infoRootEl = getFolderRootElement(infoFolder);
    if (!parentRootEl || !parentButtonEl || !infoRootEl) {
        return false;
    }

    parentRootEl.classList.add(DESC_INLINE_PARENT_CLASS);
    infoRootEl.classList.add(DESC_INLINE_FOLDER_CLASS);
    placeInlineServiceFolder({
        owner: folder,
        service: infoFolder,
        order: INLINE_DESCRIPTION_SERVICE_ORDER,
    });

    const existingToggle = Array.from(parentRootEl.children).find((child) => {
        return child instanceof HTMLButtonElement && child.classList.contains(DESC_INLINE_TOGGLE_CLASS);
    }) as HTMLButtonElement | undefined;
    if (existingToggle) {
        existingToggle.remove();
    }

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${DESC_INLINE_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = title;
    toggleEl.title = "Description";
    toggleEl.setAttribute("aria-label", "Description");

    const syncToggleState = () => {
        const expanded = infoFolder.expanded === true;
        toggleEl.classList.toggle(DESC_INLINE_TOGGLE_ACTIVE_CLASS, expanded);
        toggleEl.setAttribute("aria-pressed", expanded ? "true" : "false");
    };

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };

    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        infoFolder.expanded = !infoFolder.expanded;
        syncToggleState();
    });
    toggleEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        infoFolder.expanded = !infoFolder.expanded;
        syncToggleState();
    });

    infoFolder.on("fold", () => {
        syncToggleState();
    });

    syncToggleState();
    parentRootEl.appendChild(toggleEl);
    layoutFolderHeaderTools(parentRootEl);
    return true;
}

export function addConfigResetButton({
    folder,
    target,
    getDefaults,
    title = "↺",
    tooltip = "Reset group to defaults",
    onReset,
}: {
    folder: FolderApi;
    target: Record<string, any>;
    getDefaults: () => Record<string, any>;
    title?: string;
    tooltip?: string;
    onReset?: (defaults: Record<string, any>) => void;
}) {
    ensureDescModuleStyle();
    if (typeof document === "undefined") {
        return false;
    }

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    if (!parentRootEl || !parentButtonEl) {
        return false;
    }

    parentRootEl.classList.add(RESET_INLINE_PARENT_CLASS);

    const existingToggle = Array.from(parentRootEl.children).find((child) => {
        return child instanceof HTMLButtonElement && child.classList.contains(RESET_INLINE_TOGGLE_CLASS);
    }) as HTMLButtonElement | undefined;
    if (existingToggle) {
        existingToggle.remove();
    }

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${RESET_INLINE_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = title;
    toggleEl.title = tooltip;
    toggleEl.setAttribute("aria-label", tooltip);

    const reset = () => {
        // The header button prevents its mousedown default so it does not fold the
        // folder. Commit and release any focused number/text editor explicitly;
        // otherwise Tweakpane can repaint the old editor value after the reset.
        const activeElement = document.activeElement;
        if (activeElement instanceof HTMLElement && activeElement !== toggleEl) {
            activeElement.blur();
        }
        const defaults = getDefaults();
        resetConfigInPlace(target, defaults);
        onReset?.(defaults);
        refreshTweakpaneBindings(folder);
        syncAllDebugHierarchyNodes();
        syncConfigEnableToggles();
    };

    const stopHeaderToggle = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
    };

    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", (ev) => {
        stopHeaderToggle(ev);
        reset();
    });
    toggleEl.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter" && ev.key !== " ") return;
        stopHeaderToggle(ev);
        reset();
    });

    parentRootEl.appendChild(toggleEl);
    layoutFolderHeaderTools(parentRootEl);
    return true;
}

export type ConfigDeleteButtonHandle = {
    readonly element: HTMLButtonElement;
    /** Перечитать canDelete/tooltip без пересоздания Folder. */
    sync: () => void;
    /** Делает pending callback инертным и снимает все локальные listeners. */
    dispose: () => void;
};

const CONFIG_DELETE_CONTROLS = new WeakMap<object, ConfigDeleteButtonHandle>();

/**
 * Независимое удаление owner-а из header Folder. Package изолирует DOM Tweakpane
 * и откладывает callback за пределы текущего pointer/click event: consumer может
 * безопасно удалить canonical owner и вслед за ним dispose-ить саму Folder.
 */
export function addConfigDeleteButton({
    folder,
    canDelete,
    title = "×",
    tooltip = "Удалить",
    disabledTooltip = "Удаление недоступно",
    confirm,
    onDelete,
}: {
    folder: FolderApi;
    canDelete: boolean | (() => boolean);
    title?: string;
    tooltip?: string;
    disabledTooltip?: string;
    confirm: () => boolean | Promise<boolean>;
    onDelete: () => void | Promise<void>;
}): ConfigDeleteButtonHandle | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") return null;

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    if (!parentRootEl || !parentButtonEl) return null;

    CONFIG_DELETE_CONTROLS.get(folder as object)?.dispose();
    findDirectChildByClass<HTMLButtonElement>(parentRootEl, DELETE_INLINE_TOGGLE_CLASS)?.remove();

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${DELETE_INLINE_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = title;

    let disposed = false;
    let scheduled = false;
    let pending = false;
    const readCanDelete = (): boolean => {
        if (pending || disposed) return false;
        try {
            return typeof canDelete === "function" ? canDelete() === true : canDelete === true;
        } catch (_) {
            return false;
        }
    };
    const sync = (): void => {
        if (disposed) return;
        const available = readCanDelete();
        toggleEl.disabled = !available;
        toggleEl.title = available ? tooltip : disabledTooltip;
        toggleEl.setAttribute("aria-label", toggleEl.title);
        toggleEl.setAttribute("aria-disabled", available ? "false" : "true");
        layoutFolderHeaderTools(parentRootEl);
    };
    const stopHeaderToggle = (event: Event): void => {
        event.preventDefault();
        event.stopPropagation();
    };
    const executeDelete = async (): Promise<void> => {
        if (!readCanDelete()) {
            sync();
            return;
        }
        pending = true;
        sync();
        try {
            const accepted = await confirm();
            if (!accepted || disposed) return;
            await onDelete();
        } catch (error) {
            console.error("[TP-menu] Folder delete action failed", error);
        } finally {
            pending = false;
            if (!disposed) sync();
        }
    };
    const scheduleDelete = (event: Event): void => {
        stopHeaderToggle(event);
        if (scheduled || pending || !readCanDelete()) return;
        scheduled = true;
        queueMicrotask(() => {
            scheduled = false;
            if (!disposed) void executeDelete();
        });
    };
    const onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== "Enter" && event.key !== " ") return;
        scheduleDelete(event);
    };

    toggleEl.addEventListener("pointerdown", stopHeaderToggle);
    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", scheduleDelete);
    toggleEl.addEventListener("keydown", onKeyDown);
    parentRootEl.appendChild(toggleEl);

    const handle: ConfigDeleteButtonHandle = {
        element: toggleEl,
        sync,
        dispose: () => {
            if (disposed) return;
            disposed = true;
            toggleEl.removeEventListener("pointerdown", stopHeaderToggle);
            toggleEl.removeEventListener("mousedown", stopHeaderToggle);
            toggleEl.removeEventListener("dblclick", stopHeaderToggle);
            toggleEl.removeEventListener("click", scheduleDelete);
            toggleEl.removeEventListener("keydown", onKeyDown);
            toggleEl.remove();
            if (CONFIG_DELETE_CONTROLS.get(folder as object) === handle) {
                CONFIG_DELETE_CONTROLS.delete(folder as object);
            }
            layoutFolderHeaderTools(parentRootEl);
        },
    };
    CONFIG_DELETE_CONTROLS.set(folder as object, handle);
    sync();
    return handle;
}

export type ConfigMoveButtonsHandle = {
    readonly upElement: HTMLButtonElement;
    readonly downElement: HTMLButtonElement;
    /** Перечитать доступность обеих операций без пересоздания Folder. */
    sync: () => void;
    /** Делает отложенный callback инертным и снимает локальные listeners. */
    dispose: () => void;
};

const CONFIG_MOVE_CONTROLS = new WeakMap<object, ConfigMoveButtonsHandle>();

/**
 * Канонические header-кнопки порядка owner-а. Они предназначены только для
 * коллекции с реальной семантикой порядка (например, composition Z-order).
 * Callback откладывается за пределы pointer/click event, поэтому consumer
 * может безопасно перестроить или удалить текущую Folder.
 */
export function addConfigMoveButtons({
    folder,
    canMoveUp,
    canMoveDown,
    upTooltip = "Переместить выше",
    downTooltip = "Переместить ниже",
    disabledUpTooltip = "Уже наверху",
    disabledDownTooltip = "Уже внизу",
    onMove,
}: {
    folder: FolderApi;
    canMoveUp: boolean | (() => boolean);
    canMoveDown: boolean | (() => boolean);
    upTooltip?: string;
    downTooltip?: string;
    disabledUpTooltip?: string;
    disabledDownTooltip?: string;
    onMove: (direction: "up" | "down") => void | Promise<void>;
}): ConfigMoveButtonsHandle | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") return null;

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    if (!parentRootEl || !parentButtonEl) return null;

    CONFIG_MOVE_CONTROLS.get(folder as object)?.dispose();
    findDirectChildByClass<HTMLButtonElement>(parentRootEl, MOVE_UP_INLINE_TOGGLE_CLASS)?.remove();
    findDirectChildByClass<HTMLButtonElement>(parentRootEl, MOVE_DOWN_INLINE_TOGGLE_CLASS)?.remove();

    const createButton = (direction: "up" | "down"): HTMLButtonElement => {
        const element = document.createElement("button");
        element.type = "button";
        element.className = `${direction === "up" ? MOVE_UP_INLINE_TOGGLE_CLASS : MOVE_DOWN_INLINE_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
        element.textContent = direction === "up" ? "↑" : "↓";
        return element;
    };
    const upElement = createButton("up");
    const downElement = createButton("down");

    let disposed = false;
    let scheduled = false;
    let pending = false;
    const readAvailable = (direction: "up" | "down"): boolean => {
        if (pending || disposed) return false;
        const source = direction === "up" ? canMoveUp : canMoveDown;
        try {
            return typeof source === "function" ? source() === true : source === true;
        } catch (_) {
            return false;
        }
    };
    const syncButton = (
        element: HTMLButtonElement,
        direction: "up" | "down",
        tooltip: string,
        disabledTooltip: string,
    ): void => {
        const available = readAvailable(direction);
        element.disabled = !available;
        element.title = available ? tooltip : disabledTooltip;
        element.setAttribute("aria-label", element.title);
        element.setAttribute("aria-disabled", available ? "false" : "true");
    };
    const sync = (): void => {
        if (disposed) return;
        syncButton(upElement, "up", upTooltip, disabledUpTooltip);
        syncButton(downElement, "down", downTooltip, disabledDownTooltip);
        layoutFolderHeaderTools(parentRootEl);
    };
    const stopHeaderToggle = (event: Event): void => {
        event.preventDefault();
        event.stopPropagation();
    };
    const executeMove = async (direction: "up" | "down"): Promise<void> => {
        if (!readAvailable(direction)) {
            sync();
            return;
        }
        pending = true;
        sync();
        try {
            await onMove(direction);
        } catch (error) {
            console.error("[TP-menu] Folder move action failed", error);
        } finally {
            pending = false;
            if (!disposed) sync();
        }
    };
    const scheduleMove = (direction: "up" | "down", event: Event): void => {
        stopHeaderToggle(event);
        if (scheduled || pending || !readAvailable(direction)) return;
        scheduled = true;
        queueMicrotask(() => {
            scheduled = false;
            if (!disposed) void executeMove(direction);
        });
    };
    const onUpClick = (event: Event): void => scheduleMove("up", event);
    const onDownClick = (event: Event): void => scheduleMove("down", event);
    const onUpKeyDown = (event: KeyboardEvent): void => {
        if (event.key === "Enter" || event.key === " ") scheduleMove("up", event);
    };
    const onDownKeyDown = (event: KeyboardEvent): void => {
        if (event.key === "Enter" || event.key === " ") scheduleMove("down", event);
    };
    const install = (
        element: HTMLButtonElement,
        onClick: (event: Event) => void,
        onKeyDown: (event: KeyboardEvent) => void,
    ): void => {
        element.addEventListener("pointerdown", stopHeaderToggle);
        element.addEventListener("mousedown", stopHeaderToggle);
        element.addEventListener("dblclick", stopHeaderToggle);
        element.addEventListener("click", onClick);
        element.addEventListener("keydown", onKeyDown);
        parentRootEl.appendChild(element);
    };
    install(upElement, onUpClick, onUpKeyDown);
    install(downElement, onDownClick, onDownKeyDown);

    const handle: ConfigMoveButtonsHandle = {
        upElement,
        downElement,
        sync,
        dispose: () => {
            if (disposed) return;
            disposed = true;
            upElement.removeEventListener("pointerdown", stopHeaderToggle);
            upElement.removeEventListener("mousedown", stopHeaderToggle);
            upElement.removeEventListener("dblclick", stopHeaderToggle);
            upElement.removeEventListener("click", onUpClick);
            upElement.removeEventListener("keydown", onUpKeyDown);
            downElement.removeEventListener("pointerdown", stopHeaderToggle);
            downElement.removeEventListener("mousedown", stopHeaderToggle);
            downElement.removeEventListener("dblclick", stopHeaderToggle);
            downElement.removeEventListener("click", onDownClick);
            downElement.removeEventListener("keydown", onDownKeyDown);
            upElement.remove();
            downElement.remove();
            if (CONFIG_MOVE_CONTROLS.get(folder as object) === handle) {
                CONFIG_MOVE_CONTROLS.delete(folder as object);
            }
            layoutFolderHeaderTools(parentRootEl);
        },
    };
    CONFIG_MOVE_CONTROLS.set(folder as object, handle);
    sync();
    return handle;
}

export function addConfigDebugToggle({
    folder,
    model,
    key,
    title = "D",
    tooltip = "Debug preview",
    legend = [],
    showLegendPanel = true,
    alwaysShowLegend = false,
    propagateToAncestors = true,
    onChange,
}: {
    folder: FolderApi;
    model: Record<string, any>;
    key: string;
    title?: string;
    tooltip?: string;
    legend?: readonly DebugLegendItem[];
    showLegendPanel?: boolean;
    /** Keeps an authored projection legend visible/muted when requested D is Off. */
    alwaysShowLegend?: boolean;
    propagateToAncestors?: boolean;
    onChange?: (enabled: boolean) => void;
}): ConfigDebugToggleControl | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") {
        return null;
    }

    const parentRootEl = getFolderRootElement(folder);
    const parentButtonEl = getFolderHeaderButton(folder);
    if (!parentRootEl || !parentButtonEl) {
        return null;
    }

    const node = ensureDebugHierarchyNode(parentRootEl);
    node.own = node.own.filter((binding) => {
        const keep = binding.scope !== "folder";
        if (!keep) unregisterDebugBinding(binding);
        return keep;
    });
    const state = getDebugToggleBindingState(model, key);
    const binding = registerDebugBinding(node, {
        folder,
        sourceEl: parentRootEl,
        scope: "folder",
        model,
        key,
        state,
        title,
        tooltip,
        legend,
        showLegendPanel,
        alwaysShowLegend,
        propagateToAncestors,
        onChange,
    });

    ensureDebugFolderChangeSync(folder);
    const element = node.toggleEl;
    if (!element) return null;
    return {
        element,
        getAvailability() {
            return {
                available: binding.state.available,
                reason: binding.state.unavailableReason,
            };
        },
        setAvailability(available, reason = "") {
            setDebugBindingAvailability(binding, available, reason);
        },
        sync() {
            syncDebugHierarchyNode(node);
            syncDebugHierarchyAncestors(node.parent);
        },
    };
}

export function addConfigDebugScope({
    folder,
    sourceEl,
    model,
    key,
    title = "D",
    tooltip = "Debug preview",
    legend = [],
    showLegendPanel = true,
    propagateToAncestors = true,
    available,
    unavailableReason = "",
    onChange,
    syncView,
}: {
    folder: FolderApi;
    sourceEl: HTMLElement;
    model: Record<string, any>;
    key: string;
    title?: string;
    tooltip?: string;
    legend?: readonly DebugLegendItem[];
    showLegendPanel?: boolean;
    propagateToAncestors?: boolean;
    available?: boolean;
    unavailableReason?: string;
    onChange?: (enabled: boolean) => void;
    syncView?: () => void;
}) {
    const parentRootEl = getFolderRootElement(folder);
    if (!parentRootEl || typeof document === "undefined") return null;

    const node = ensureDebugHierarchyNode(parentRootEl);
    const state = getDebugToggleBindingState(model, key);
    const hasExistingProjection = state.projections.size > 0;
    const nextAvailable = available === true;
    const nextUnavailableReason = nextAvailable ? "" : unavailableReason.trim();
    const availabilityChanged = available !== undefined && (
        state.available !== nextAvailable
        || state.unavailableReason !== nextUnavailableReason
    );
    if (available !== undefined) {
        state.available = nextAvailable;
        state.unavailableReason = nextUnavailableReason;
    }
    const binding = registerDebugBinding(node, {
        folder,
        sourceEl,
        scope: "section",
        model,
        key,
        state,
        title,
        tooltip,
        legend,
        showLegendPanel,
        alwaysShowLegend: false,
        propagateToAncestors,
        onChange,
        syncView,
    });
    if (availabilityChanged && hasExistingProjection) {
        syncAllDebugHierarchyNodes("availability");
    }
    ensureDebugFolderChangeSync(folder);

    return {
        getAvailability() {
            return {
                available: binding.state.available,
                reason: binding.state.unavailableReason,
            };
        },
        setEnabled(enabled: boolean) {
            setDebugBindingsEnabled([binding], enabled);
        },
        setAvailability(available: boolean, reason = "") {
            setDebugBindingAvailability(binding, available, reason);
        },
        sync() {
            syncAllDebugHierarchyNodes();
        },
    };
}

export type ConfigEnableState = "off" | "mixed" | "on";

export type ConfigEnableContract = {
    getEnabled: () => boolean;
    getState?: () => ConfigEnableState;
    getCount?: () => { enabled: number; total: number };
    setEnabled: (enabled: boolean) => void;
};

export type ConfigEnableControl = {
    readonly element: HTMLButtonElement;
    sync: () => void;
};

type ConfigEnableSourceBinding = {
    readonly element: HTMLElement;
};

type EnableToggleBinding = ConfigEnableContract & {
    folder: FolderApi;
    sourceEl: HTMLElement;
    tooltip: string;
};

type EnableHierarchyNode = {
    rootEl: HTMLElement;
    parent: EnableHierarchyNode | null;
    children: Set<EnableHierarchyNode>;
    own: EnableToggleBinding[];
    toggleEl: HTMLButtonElement | null;
    restoreSnapshot: Set<EnableToggleBinding>;
};

const ENABLE_HIERARCHY_NODES = new WeakMap<HTMLElement, EnableHierarchyNode>();
const ENABLE_HIERARCHY_NODE_SET = new Set<EnableHierarchyNode>();
const ENABLE_CHANGE_SYNC_FOLDERS = new WeakSet<object>();
const ENABLE_SYNC_LISTENERS = new Set<() => void>();
const ENABLE_PROMOTED_TARGETS = new WeakMap<HTMLElement, HTMLButtonElement>();

export function resolveConfigEnableTargetElement(element: HTMLElement) {
    return ENABLE_PROMOTED_TARGETS.get(element) ?? element;
}

function ensureEnableHierarchyNode(rootEl: HTMLElement): EnableHierarchyNode {
    const existing = ENABLE_HIERARCHY_NODES.get(rootEl);
    if (existing) return existing;

    const parentRootEl = getParentFolderRoot(rootEl);
    const parent = parentRootEl ? ensureEnableHierarchyNode(parentRootEl) : null;
    const node: EnableHierarchyNode = {
        rootEl,
        parent,
        children: new Set(),
        own: [],
        toggleEl: null,
        restoreSnapshot: new Set(),
    };
    ENABLE_HIERARCHY_NODES.set(rootEl, node);
    ENABLE_HIERARCHY_NODE_SET.add(node);
    parent?.children.add(node);
    return node;
}

function pruneEnableHierarchyChildren(node: EnableHierarchyNode) {
    node.children.forEach((child) => {
        if (getParentFolderRoot(child.rootEl) === node.rootEl) return;
        node.children.delete(child);
        child.parent = null;
    });
}

function isEnableBindingConnected(binding: EnableToggleBinding) {
    return binding.sourceEl.isConnected;
}

function readEnableBinding(binding: EnableToggleBinding) {
    try {
        return binding.getEnabled() === true;
    } catch (_) {
        return false;
    }
}

function readEnableBindingState(binding: EnableToggleBinding): ConfigEnableState {
    try {
        const state = binding.getState?.();
        if (state === "off" || state === "mixed" || state === "on") return state;
    } catch (_) {
        // Fall back to the boolean contract.
    }
    return readEnableBinding(binding) ? "on" : "off";
}

// A folder with its own master contract represents one runtime system. Its
// optional child features do not make the master header permanently "mixed".
// Organizational folders without a master aggregate their nearest children.
function collectEffectiveEnableBindings(
    node: EnableHierarchyNode,
    out: EnableToggleBinding[] = [],
) {
    pruneEnableHierarchyChildren(node);
    node.own = node.own.filter(isEnableBindingConnected);
    if (node.own.length > 0) {
        node.own.forEach((binding) => out.push(binding));
        return out;
    }
    // Capability folders may contain independently switchable subfeatures but
    // must not turn those controls into a second production/aggregate Enable.
    if (node.rootEl.classList.contains(ENABLE_AGGREGATION_SUPPRESSED_CLASS)) return out;
    node.children.forEach((child) => collectEffectiveEnableBindings(child, out));
    return out;
}

function getEnableState(bindings: readonly EnableToggleBinding[]): ConfigEnableState {
    if (bindings.length === 0) return "off";
    const states = bindings.map(readEnableBindingState);
    if (states.some((state) => state === "mixed")) return "mixed";
    const enabledCount = states.reduce((count, state) => count + (state === "on" ? 1 : 0), 0);
    if (enabledCount === 0) return "off";
    return enabledCount === bindings.length ? "on" : "mixed";
}

function syncEnableHierarchyNode(node: EnableHierarchyNode) {
    const toggleEl = node.toggleEl;
    if (!toggleEl) return;

    const bindings = collectEffectiveEnableBindings(node);
    const state = getEnableState(bindings);
    const ownCount = node.own.length === 1 ? node.own[0].getCount?.() : null;
    const enabledCount = ownCount?.enabled
        ?? bindings.reduce((count, binding) => count + (readEnableBindingState(binding) !== "off" ? 1 : 0), 0);
    const totalCount = ownCount?.total ?? bindings.length;
    const hasOwnMaster = node.own.length > 0;
    const hasEffectiveState = bindings.length > 0;
    const isAggregate = !hasOwnMaster && bindings.length >= 2;
    const exposesHeaderTools = !node.rootEl.classList.contains(INLINE_SERVICE_FOLDER_CLASS);
    const hasVisibleToggle = exposesHeaderTools && (hasOwnMaster || isAggregate);
    const ownTooltip = node.own[0]?.tooltip;

    // A single descendant master already has its canonical control. Its parent
    // keeps passive state highlighting, but does not expose a duplicate action.
    node.rootEl.classList.toggle(ENABLE_INLINE_PARENT_CLASS, hasVisibleToggle);
    node.rootEl.classList.toggle(ENABLE_FOLDER_ACTIVE_CLASS, hasEffectiveState && state === "on");
    node.rootEl.classList.toggle(ENABLE_FOLDER_MIXED_CLASS, hasEffectiveState && state === "mixed");
    toggleEl.style.display = hasVisibleToggle ? "" : "none";
    toggleEl.tabIndex = hasVisibleToggle ? 0 : -1;
    toggleEl.setAttribute("aria-hidden", hasVisibleToggle ? "false" : "true");
    toggleEl.classList.toggle(ENABLE_INLINE_TOGGLE_ACTIVE_CLASS, state === "on");
    toggleEl.classList.toggle(ENABLE_INLINE_TOGGLE_MIXED_CLASS, state === "mixed");
    toggleEl.classList.toggle(ENABLE_INLINE_TOGGLE_AGGREGATE_CLASS, isAggregate);
    toggleEl.dataset.tpEnableRole = hasOwnMaster
        ? "owner"
        : isAggregate
            ? "aggregate"
            : hasEffectiveState
                ? "passive"
                : "none";
    toggleEl.dataset.tpEnableEffectiveCount = String(bindings.length);
    toggleEl.setAttribute("aria-pressed", state === "mixed" ? "mixed" : state === "on" ? "true" : "false");
    const stateLabel = state === "mixed" ? "частично включено" : state === "on" ? "включено" : "выключено";
    toggleEl.title = `${ownTooltip ?? "Вложенные системы"} (${enabledCount}/${totalCount}, ${stateLabel})`;
    toggleEl.setAttribute("aria-label", toggleEl.title);
    layoutFolderHeaderTools(node.rootEl);
}

function syncEnableHierarchySubtree(node: EnableHierarchyNode) {
    syncEnableHierarchyNode(node);
    pruneEnableHierarchyChildren(node);
    node.children.forEach((child) => syncEnableHierarchySubtree(child));
}

function syncEnableHierarchyAncestors(node: EnableHierarchyNode | null) {
    let current = node;
    while (current) {
        syncEnableHierarchyNode(current);
        current = current.parent;
    }
}

export function syncConfigEnableToggles() {
    ENABLE_HIERARCHY_NODE_SET.forEach((node) => {
        if (!node.rootEl.isConnected) {
            ENABLE_HIERARCHY_NODE_SET.delete(node);
            return;
        }
        syncEnableHierarchyNode(node);
    });
    ENABLE_SYNC_LISTENERS.forEach((listener) => listener());
}

export function subscribeConfigEnableToggles(listener: () => void) {
    ENABLE_SYNC_LISTENERS.add(listener);
    return () => ENABLE_SYNC_LISTENERS.delete(listener);
}

function setEnableBindings(bindings: readonly EnableToggleBinding[], enabled: boolean) {
    const changed = bindings.filter((binding) => {
        const state = readEnableBindingState(binding);
        return enabled ? state === "off" : state !== "off";
    });
    changed.forEach((binding) => binding.setEnabled(enabled));
    const refreshed = new Set<FolderApi>();
    changed.forEach((binding) => {
        if (refreshed.has(binding.folder)) return;
        refreshed.add(binding.folder);
        try {
            (binding.folder as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    });
    syncConfigEnableToggles();
}

function toggleEnableHierarchy(node: EnableHierarchyNode) {
    const bindings = collectEffectiveEnableBindings(node);
    if (bindings.length === 0) return;
    const state = getEnableState(bindings);
    if (state !== "off") {
        node.restoreSnapshot = new Set(bindings.filter((binding) => readEnableBindingState(binding) !== "off"));
        setEnableBindings(bindings, false);
    } else {
        const restore = bindings.filter((binding) => node.restoreSnapshot.has(binding));
        setEnableBindings(restore.length > 0 ? restore : bindings, true);
    }
    syncEnableHierarchySubtree(node);
    syncEnableHierarchyAncestors(node.parent);
}

function ensureEnableFolderChangeSync(folder: FolderApi) {
    if (ENABLE_CHANGE_SYNC_FOLDERS.has(folder as any)) return;
    ENABLE_CHANGE_SYNC_FOLDERS.add(folder as any);
    try {
        (folder as any)?.on?.("change", () => syncConfigEnableToggles());
    } catch (_) {
        // noop
    }
}

function ensureEnableHierarchyControl(node: EnableHierarchyNode) {
    if (node.toggleEl) return;
    const rootEl = node.rootEl;
    findDirectChildByClass<HTMLButtonElement>(rootEl, ENABLE_INLINE_TOGGLE_CLASS)?.remove();

    const toggleEl = document.createElement("button");
    toggleEl.type = "button";
    toggleEl.className = `${ENABLE_INLINE_TOGGLE_CLASS} ${FOLDER_HEADER_TOOL_CLASS}`;
    toggleEl.textContent = "⏻";
    const stopHeaderToggle = (event: Event) => {
        event.preventDefault();
        event.stopPropagation();
    };
    const toggle = (event: Event) => {
        stopHeaderToggle(event);
        toggleEnableHierarchy(node);
    };
    toggleEl.addEventListener("pointerdown", stopHeaderToggle);
    toggleEl.addEventListener("mousedown", stopHeaderToggle);
    toggleEl.addEventListener("dblclick", stopHeaderToggle);
    toggleEl.addEventListener("click", toggle);
    toggleEl.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        toggle(event);
    });
    node.toggleEl = toggleEl;
    rootEl.appendChild(toggleEl);
    layoutFolderHeaderTools(rootEl);
}

function activateEnableHierarchy(node: EnableHierarchyNode) {
    let current: EnableHierarchyNode | null = node;
    while (current) {
        const aggregationSuppressed = current.rootEl.classList.contains(
            ENABLE_AGGREGATION_SUPPRESSED_CLASS,
        );
        if (!current.rootEl.classList.contains(INLINE_SERVICE_FOLDER_CLASS)
            && (!aggregationSuppressed || current.own.length > 0)) {
            ensureEnableHierarchyControl(current);
        }
        current = current.parent;
    }
    syncEnableHierarchySubtree(node);
    syncEnableHierarchyAncestors(node.parent);
}

/**
 * Marks a capability/organizational Folder as an enable-hierarchy boundary.
 * Descendant feature toggles remain canonical in their own headers, but this
 * Folder and its ancestors do not expose an aggregate production Enable for
 * them. A real owner contract mounted directly on the Folder still wins.
 */
export function suppressConfigEnableAggregation(folder: FolderApi) {
    const rootEl = getFolderRootElement(folder);
    if (!rootEl) return false;
    rootEl.classList.add(ENABLE_AGGREGATION_SUPPRESSED_CLASS);
    rootEl.dataset.tpEnableAggregation = "suppressed";
    const node = ENABLE_HIERARCHY_NODES.get(rootEl);
    if (node && node.own.length === 0 && node.toggleEl) {
        node.toggleEl.remove();
        node.toggleEl = null;
        node.rootEl.classList.remove(
            ENABLE_INLINE_PARENT_CLASS,
            ENABLE_FOLDER_ACTIVE_CLASS,
            ENABLE_FOLDER_MIXED_CLASS,
        );
        syncEnableHierarchyAncestors(node.parent);
    }
    return true;
}

export function addConfigEnableToggle({
    folder,
    getEnabled,
    getState,
    getCount,
    setEnabled,
    tooltip = "Включает runtime-систему",
    sourceBinding,
}: {
    folder: FolderApi;
    getEnabled: () => boolean;
    getState?: () => ConfigEnableState;
    getCount?: () => { enabled: number; total: number };
    setEnabled: (enabled: boolean) => void;
    tooltip?: string;
    sourceBinding?: ConfigEnableSourceBinding;
}): ConfigEnableControl | null {
    ensureDescModuleStyle();
    if (typeof document === "undefined") return null;
    const rootEl = getFolderRootElement(folder);
    if (!rootEl || !getFolderHeaderButton(folder)) return null;

    const node = ensureEnableHierarchyNode(rootEl);
    node.own = [];
    const binding: EnableToggleBinding = {
        folder,
        sourceEl: rootEl,
        getEnabled,
        getState,
        getCount,
        setEnabled,
        tooltip,
    };
    node.own.push(binding);
    if (readEnableBinding(binding)) node.restoreSnapshot.add(binding);
    ensureEnableFolderChangeSync(folder);
    activateEnableHierarchy(node);
    const toggleEl = node.toggleEl;
    if (!toggleEl) return null;
    if (sourceBinding?.element instanceof HTMLElement) {
        sourceBinding.element.classList.add(ENABLE_SOURCE_BINDING_CLASS);
        sourceBinding.element.setAttribute("aria-hidden", "true");
        ENABLE_PROMOTED_TARGETS.set(sourceBinding.element, toggleEl);
    }
    return {
        element: toggleEl,
        sync: () => {
            syncEnableHierarchyNode(node);
            syncEnableHierarchyAncestors(node.parent);
        },
    };
}

export function addConfigEnableBinding({
    folder,
    model,
    key,
    onChange,
    tooltip,
    sourceBinding,
}: {
    folder: FolderApi;
    model: Record<string, any>;
    key: string;
    onChange: () => void;
    tooltip?: string;
    sourceBinding?: ConfigEnableSourceBinding;
}) {
    return addConfigEnableToggle({
        folder,
        getEnabled: () => model[key] === true,
        setEnabled: (enabled) => {
            model[key] = enabled;
            onChange();
        },
        tooltip,
        sourceBinding,
    });
}

type TweakpaneContractAuditEntry = {
    folder: string;
    issue: "enable" | "enable-duplicate" | "enable-single-aggregate" | "reset" | "field-help" | "service-header-tool";
    detail: string;
};

const scheduledContractAudits = new WeakSet<Pane>();
const scheduledFieldLabelEnhancements = new WeakSet<Pane>();

function scheduleTweakpaneFieldLabelEnhancement(pane: Pane) {
    if (typeof window === "undefined" || scheduledFieldLabelEnhancements.has(pane)) return;
    scheduledFieldLabelEnhancements.add(pane);
    const enhance = () => {
        if (registeredTweakpanePanes.has(pane)) enhanceTweakpanePaneFieldLabels(pane as any);
    };
    window.setTimeout(enhance, 0);
    window.setTimeout(enhance, 2000);
}

function isTweakpaneContractAuditEnabled() {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("tweakpaneAudit") === "1";
}

function getDirectFolderInputs(folderEl: HTMLElement) {
    const content = folderEl.querySelector(":scope > .tp-fldv_c") as HTMLElement | null;
    if (!content) return [] as HTMLElement[];
    return Array.from(content.children).filter((child): child is HTMLElement => (
        child instanceof HTMLElement
        && child.classList.contains("tp-lblv")
        && !child.classList.contains(ENABLE_SOURCE_BINDING_CLASS)
        && !child.classList.contains("tp-section-blade-hide-label")
        && !child.classList.contains("tp-desc-hide-label")
        && !child.querySelector(":scope > .tp-lblv_v input[readonly]")
        && !!child.querySelector(":scope > .tp-lblv_v > .tp-sldtxtv, :scope > .tp-lblv_v > .tp-ckbv, :scope > .tp-lblv_v > .tp-lstv, :scope > .tp-lblv_v > .tp-colv, :scope > .tp-lblv_v > .tp-pndtxtv, :scope > .tp-lblv_v > .tp-cbzv, :scope > .tp-lblv_v > .tp-txtv, :scope > .tp-lblv_v > .tp-rsltxtv, :scope > .tp-lblv_v > .tp-sglv, :scope > .tp-lblv_v > .tp-grlv")
    ));
}

function readTweakpaneLabel(inputEl: HTMLElement) {
    return (inputEl.querySelector(":scope > .tp-lblv_l")?.textContent ?? "").trim();
}

function getTweakpaneFolderPath(folderEl: HTMLElement) {
    const titles: string[] = [];
    let current: HTMLElement | null = folderEl;
    while (current) {
        const title = (current.querySelector(":scope > .tp-fldv_b > .tp-fldv_t")?.textContent ?? "").trim();
        if (title) titles.unshift(title);
        current = current.parentElement?.closest(".tp-fldv") as HTMLElement | null;
    }
    return titles.join(" → ") || "Unnamed";
}

function getTweakpaneSectionTitle(inputEl: HTMLElement) {
    let previous = inputEl.previousElementSibling;
    while (previous) {
        if (previous instanceof HTMLElement && previous.classList.contains("tp-section-blade-hide-label")) {
            return (previous.querySelector(".tp-section-blade-title")?.textContent ?? "").trim();
        }
        if (previous instanceof HTMLElement && previous.classList.contains("tp-fldv")) break;
        previous = previous.previousElementSibling;
    }
    return "";
}

export function auditTweakpanePaneContracts(pane: Pane) {
    if (typeof document === "undefined") return [] as TweakpaneContractAuditEntry[];
    const paneEl = (pane as any)?.element as HTMLElement | undefined;
    if (!(paneEl instanceof HTMLElement)) return [] as TweakpaneContractAuditEntry[];

    const entries: TweakpaneContractAuditEntry[] = [];
    paneEl.querySelectorAll<HTMLElement>(".tp-fldv").forEach((folderEl) => {
        if (folderEl.classList.contains(DESC_INLINE_FOLDER_CLASS)) return;
        const title = getTweakpaneFolderPath(folderEl);
        const directInputs = getDirectFolderInputs(folderEl);
        const labels = directInputs.map(readTweakpaneLabel).filter(Boolean);
        const hasEditableInputs = directInputs.some((inputEl) => !inputEl.querySelector(".tp-mllv"));
        const enableLabels = labels.filter((label) => /(^|\s|\()enabled?(\)|\s|$)/i.test(label));
        const headerEnable = findDirectChildByClass<HTMLButtonElement>(folderEl, ENABLE_INLINE_TOGGLE_CLASS);
        const enableRole = headerEnable?.dataset.tpEnableRole;
        const effectiveMasterCount = Number(headerEnable?.dataset.tpEnableEffectiveCount ?? "0");
        const headerEnableVisible = headerEnable != null && headerEnable.style.display !== "none";
        const visibleServiceHeaderTools = folderEl.classList.contains(INLINE_SERVICE_FOLDER_CLASS)
            ? Array.from(folderEl.children).filter((child) => (
                child instanceof HTMLElement
                && child.classList.contains(FOLDER_HEADER_TOOL_CLASS)
                && window.getComputedStyle(child).display !== "none"
            ))
            : [];

        if (enableLabels.length > 0) {
            entries.push({
                folder: title,
                issue: folderEl.classList.contains(ENABLE_INLINE_PARENT_CLASS) ? "enable-duplicate" : "enable",
                detail: enableLabels.join(", "),
            });
        }
        if (
            headerEnableVisible
            && (enableRole === "passive" || (enableRole === "aggregate" && effectiveMasterCount < 2))
        ) {
            entries.push({
                folder: title,
                issue: "enable-single-aggregate",
                detail: `${effectiveMasterCount} effective master`,
            });
        }
        if (visibleServiceHeaderTools.length > 0) {
            entries.push({
                folder: title,
                issue: "service-header-tool",
                detail: `${visibleServiceHeaderTools.length} visible header tool(s)`,
            });
        }
        if (hasEditableInputs && !folderEl.classList.contains(RESET_INLINE_PARENT_CLASS)) {
            entries.push({ folder: title, issue: "reset", detail: "editable inputs without local reset" });
        }
        const uncoveredLabels = directInputs
            .filter((inputEl) => !inputEl.querySelector(".tp-mllv"))
            .filter((inputEl) => {
                const status = inputEl.dataset.tpFieldHelpStatus;
                if (status === "described" || status === "standard" || status === "info-only" || status === "label-only") return false;
                const key = inputEl.dataset.tpFieldHelpKey ?? readTweakpaneLabel(inputEl);
                return !isStandardConfigFieldName(key);
            })
            .map((inputEl) => {
                const key = inputEl.dataset.tpFieldHelpKey ?? readTweakpaneLabel(inputEl);
                const section = getTweakpaneSectionTitle(inputEl);
                return section ? `${section}: ${key}` : key;
            })
            .filter(Boolean);
        if (uncoveredLabels.length > 0) {
            entries.push({
                folder: title,
                issue: "field-help",
                detail: `${uncoveredLabels.length} field(s): ${uncoveredLabels.slice(0, 5).join(", ")}`,
            });
        }
    });

    if (entries.length > 0) {
        console.groupCollapsed(`[Tweakpane audit] ${entries.length} contract gap(s)`);
        console.table(entries);
        console.groupEnd();
    }
    return entries;
}

function scheduleTweakpaneContractAudit(pane: Pane) {
    if (!isTweakpaneContractAuditEnabled() || scheduledContractAudits.has(pane)) return;
    scheduledContractAudits.add(pane);
    window.setTimeout(() => {
        if (registeredTweakpanePanes.has(pane)) auditTweakpanePaneContracts(pane);
    }, 2500);
}

function toBladeValue(curve: Curve4Like, bladeApi: any) {
    const currentValue = bladeApi?.value;
    const ctor = currentValue?.constructor;
    if (typeof ctor === "function") {
        try {
            return new ctor(curve[0], curve[1], curve[2], curve[3]);
        } catch (_) {
            // noop
        }
    }
    return cloneCurve(curve);
}

function buildDefaultCurveOptions() {
    const options: Record<string, CurvePresetName> = {};
    Object.keys(CURVE_PRESETS).forEach((name) => {
        options[name] = name as CurvePresetName;
    });
    options.custom = "custom";
    return options;
}

export function addCustomBezierControl({
    folder,
    model,
    curveKey,
    presetKey,
    labelPreset = "curve_preset",
    labelCurve = "curve",
    curveOptions,
    onChange,
}: CustomBezierOptions): CustomBezierControl {
    const fallbackCurve = cloneCurve(CURVE_PRESETS.linear);
    const presetInput = folder.addInput(model, presetKey, {
        label: labelPreset,
        options: curveOptions ?? buildDefaultCurveOptions(),
    });

    const bladeApi = (folder as any).addBlade({
        view: "cubicbezier",
        value: cloneCurve(curveFromUnknown(model[curveKey], fallbackCurve)),
        expanded: false,
        label: labelCurve,
        picker: "inline",
    });
    registerTweakpaneSerializableValue(folder, model, curveKey);

    const refreshPresetInput = () => {
        try {
            (presetInput as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    };

    let muted = false;
    const runMuted = (cb: () => void) => {
        muted = true;
        try {
            cb();
        } finally {
            muted = false;
        }
    };

    const syncBlade = () => {
        const curve = curveFromUnknown(model[curveKey], fallbackCurve);
        model[curveKey] = curve;
        try {
            bladeApi.value = toBladeValue(curve, bladeApi);
        } catch (_) {
            // noop
        }
    };

    presetInput.on("change", (ev: any) => {
        const preset = String(ev?.value || "custom") as CurvePresetName;
        model[presetKey] = preset;

        if (preset !== "custom") {
            const presetCurve = CURVE_PRESETS[preset];
            if (presetCurve) {
                model[curveKey] = cloneCurve(presetCurve);
                runMuted(syncBlade);
            }
        }

        onChange();
    });

    bladeApi.on("change", (ev: any) => {
        if (muted) return;
        model[curveKey] = curveFromUnknown(ev?.value, model[curveKey] ?? fallbackCurve);
        model[presetKey] = "custom";
        refreshPresetInput();
        onChange();
    });

    return {
        sync() {
            runMuted(syncBlade);
            refreshPresetInput();
        },
    };
}

export function addConfigDescriptionList({
    folder,
    items,
    model,
    monitors,
    title = "ⓘ",
    expanded = false,
    attachToFolderHeader = true,
    lazyMonitors = false,
    includeGraphs = false,
    fieldHelpScopeEl = null,
    fieldHelpTitle,
}: {
    folder: FolderApi;
    items: ConfigDescriptionItem[];
    model?: Record<string, any>;
    monitors?: MonitorListItem[];
    title?: string;
    expanded?: boolean;
    attachToFolderHeader?: boolean;
    lazyMonitors?: boolean;
    /** Графики скрыты из обычного Info; включать только для явной диагностики. */
    includeGraphs?: boolean;
    fieldHelpScopeEl?: HTMLElement | null;
    fieldHelpTitle?: string;
}) {
    const folderOptions: Record<string, any> = {
        // Компактный сворачиваемый модуль описания.
        title,
        expanded,
    };
    if (attachToFolderHeader) folderOptions.index = 0;
    const infoFolder = folder.addFolder(folderOptions as any);

    ensureDescModuleStyle();

    const api = infoFolder.addBlade({
        view: "text",
        label: "",
        value: "",
        parse: (v: any) => String(v ?? ""),
    } as any);

    const rootEl = (api as any)?.element as HTMLElement | undefined;
    if (!rootEl || typeof document === "undefined") {
        return infoFolder;
    }

    rootEl.classList.add("tp-desc-hide-label");
    const valueHost = rootEl.querySelector(".tp-lblv_v") as HTMLElement | null;
    if (!valueHost) {
        return infoFolder;
    }
    valueHost.innerHTML = "";

    const body = document.createElement("div");
    body.className = "tp-desc-module tp-desc-body";

    items.filter((item) => item.showInInfo !== false).forEach((item) => {
        const row = document.createElement("div");
        row.className = "tp-desc-row";

        const visibleLegend = getVisibleDebugLegendItems(item.legend ?? []);
        if (visibleLegend.length > 0) {
            const legend = document.createElement("span");
            legend.className = "tp-desc-legend";
            visibleLegend.forEach((legendItem) => {
                legend.appendChild(createDebugSwatch(legendItem));
            });
            row.appendChild(legend);
        }

        const name = document.createElement("span");
        name.className = "tp-desc-name";
        name.textContent = item.label ?? item.name;
        row.appendChild(name);

        if (item.label && item.label.trim().toLowerCase() !== item.name.trim().toLowerCase()) {
            const key = document.createElement("span");
            key.className = "tp-desc-key";
            key.textContent = ` (${item.name})`;
            row.appendChild(key);
        }

        const sep = document.createElement("span");
        sep.className = "tp-desc-sep";
        sep.textContent = " - ";

        const text = document.createElement("span");
        text.className = "tp-desc-text";
        text.textContent = item.desc;
        row.appendChild(sep);
        row.appendChild(text);

        const bullets = item.bullets ?? [];
        if (bullets.length > 0) {
            const list = document.createElement("ul");
            list.className = "tp-desc-bullets";
            bullets.forEach((bullet) => {
                const li = document.createElement("li");
                li.textContent = bullet;
                list.appendChild(li);
            });
            row.appendChild(list);
        }
        body.appendChild(row);
    });

    valueHost.appendChild(body);

    const visibleMonitors = includeGraphs ? monitors : monitors?.filter((monitor) => monitor.view !== "graph");
    if (model && visibleMonitors && visibleMonitors.length > 0) {
        if (lazyMonitors) {
            let monitorApis: any[] = [];
            const syncMonitors = () => {
                if (infoFolder.expanded === true && monitorApis.length === 0) {
                    monitorApis = addMonitorList({ folder: infoFolder, model, items: visibleMonitors });
                    return;
                }
                if (infoFolder.expanded !== true && monitorApis.length > 0) {
                    monitorApis.forEach((monitor) => monitor?.dispose?.());
                    monitorApis = [];
                }
            };
            infoFolder.on("fold", syncMonitors);
            syncMonitors();
        } else {
            addMonitorList({
                folder: infoFolder,
                model,
                items: visibleMonitors,
            });
        }
    }

    if (attachToFolderHeader) {
        attachInlineDescriptionToggle({
            folder,
            infoFolder,
            title,
        });
    }

    scheduleConfigFieldHelp({
        folder,
        title: fieldHelpTitle ?? `Описание: ${(folder as any)?.title ?? "группа"}`,
        items,
        scopeStartEl: fieldHelpScopeEl,
    });

    return infoFolder;
}

export function addMonitorList({
    folder,
    model,
    items,
}: {
    folder: FolderApi;
    model: Record<string, any>;
    items: MonitorListItem[];
}) {
    return items.map((item) => {
        const params: Record<string, any> = {
            label: item.label ?? item.key,
        };
        if (item.view === "graph") {
            params.view = "graph";
            if (typeof item.min === "number") params.min = item.min;
            if (typeof item.max === "number") params.max = item.max;
        } else {
            params.readonly = true;
            if (typeof item.format === "function") {
                params.format = item.format;
            }
        }
        return folder.addMonitor(model, item.key as any, params as any);
    });
}
