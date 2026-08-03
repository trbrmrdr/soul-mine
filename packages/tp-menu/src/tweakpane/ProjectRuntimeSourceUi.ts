import {
    addConfigDescriptionList,
    addConfigFieldHelpOverlay,
    addTweakpanePaneHeaderAction,
} from "./TweakpaneTools";
import type { TweakpanePaneHeaderActionHandle } from "./TweakpaneTools";
import {
    PROJECT_RUNTIME_SOURCE_FIELDS,
    PROJECT_RUNTIME_SOURCE_INFO,
} from "./ProjectRuntimeToolsMeta";

import "./ProjectRuntimeSourceUi.scss";

export type ProjectRuntimeSourceMode = "auto" | "locked" | "site-live";

export type ProjectRuntimeSourceSnapshot = Readonly<{
    mode: ProjectRuntimeSourceMode;
    status: string;
    pending?: boolean;
    error?: boolean;
    title?: string;
    detail?: string;
}>;

/** Host owns transport, persistence and reload/apply policy. */
export type ProjectRuntimeSourceCapability = {
    getSnapshot: () => ProjectRuntimeSourceSnapshot;
    subscribe?: (listener: (snapshot: ProjectRuntimeSourceSnapshot) => void) => (() => void);
    toggleMode?: () => void | Promise<void>;
    reload?: () => void | Promise<void>;
    dispose?: () => void;
};

/** Structural mount contract accepted by ProjectRuntimeTools. */
export interface ProjectRuntimeSourceUi {
    attach(parent: any, pane?: any): boolean | void;
    dispose(): void;
}

function sourceModeLabel(mode: ProjectRuntimeSourceMode) {
    if (mode === "locked") return "LOCKED";
    if (mode === "site-live") return "SITE LIVE";
    return "AUTO";
}

class DefaultProjectRuntimeSourceUi implements ProjectRuntimeSourceUi {
    private readonly _model = { status: "CONNECTING" };
    private _snapshot: ProjectRuntimeSourceSnapshot;
    private _folder: any = null;
    private _modeButton: any = null;
    private _reloadButton: any = null;
    private _statusBinding: any = null;
    private _headerAction: TweakpanePaneHeaderActionHandle | null = null;
    private _unsubscribe: (() => void) | null = null;

    constructor(private readonly _capability: ProjectRuntimeSourceCapability) {
        this._snapshot = _capability.getSnapshot();
    }

    attach(parent: any, pane?: any) {
        this.disposeView();
        if (!parent?.addFolder) return false;

        this._snapshot = this._capability.getSnapshot();
        this._model.status = this._snapshot.status;
        this._folder = parent.addFolder({
            title: "Source",
            expanded: false,
        });
        this._folder.element?.classList?.add("tp-menu-runtime-source");

        if (this._capability.toggleMode) {
            this._modeButton = this._folder.addButton({ title: sourceModeLabel(this._snapshot.mode) });
            this._modeButton.element?.classList?.add("tp-menu-runtime-source-mode");
            this._modeButton.on("click", () => void this._capability.toggleMode?.());
        }

        this._statusBinding = this._folder.addInput(this._model, "status", { label: "status" });
        this._statusBinding.disabled = true;

        if (this._capability.reload) {
            this._reloadButton = this._folder.addButton({ title: "Reload / Apply now" });
            this._reloadButton.element?.classList?.add("tp-menu-runtime-source-reload");
            this._reloadButton.on("click", () => void this._capability.reload?.());
        }

        addConfigDescriptionList({ folder: this._folder, items: PROJECT_RUNTIME_SOURCE_INFO });
        addConfigFieldHelpOverlay({
            folder: this._folder,
            title: "Состояние runtime source",
            fields: [{ api: this._statusBinding, ...PROJECT_RUNTIME_SOURCE_FIELDS.status }],
        });

        if (pane) {
            this._headerAction = addTweakpanePaneHeaderAction({
                pane,
                id: "runtime-source-mode",
                label: () => this._snapshot.mode === "locked"
                    ? "LOCK"
                    : this._snapshot.mode === "site-live"
                        ? "SITE"
                        : "AUTO",
                tooltip: () => this._snapshot.detail
                    || `${sourceModeLabel(this._snapshot.mode)} · ${this._snapshot.status}`,
                tone: () => this._snapshot.error
                    ? "danger"
                    : this._snapshot.mode === "locked"
                        ? "danger"
                        : "active",
                pressed: () => this._snapshot.mode === "locked",
                pending: () => this._snapshot.pending === true,
                order: 10,
                onClick: () => {
                    if (this._capability.toggleMode) void this._capability.toggleMode();
                    else void this._capability.reload?.();
                },
            });
        }

        this._unsubscribe = this._capability.subscribe?.((snapshot) => {
            this._snapshot = snapshot;
            this.render();
        }) ?? null;
        this.render();
        return true;
    }

    dispose() {
        this.disposeView();
        this._capability.dispose?.();
    }

    private disposeView() {
        this._unsubscribe?.();
        this._unsubscribe = null;
        this._headerAction?.dispose();
        this._headerAction = null;
        this._folder?.dispose?.();
        this._folder = null;
        this._modeButton = null;
        this._reloadButton = null;
        this._statusBinding = null;
    }

    private render() {
        const mode = sourceModeLabel(this._snapshot.mode);
        this._model.status = this._snapshot.status;
        if (this._folder) {
            this._folder.title = this._snapshot.title || `Source · ${mode}`;
            this._folder.element.dataset.sourceMode = this._snapshot.mode;
            this._folder.element.dataset.sourceError = String(this._snapshot.error === true);
        }
        if (this._modeButton) {
            this._modeButton.title = mode;
            this._modeButton.element.dataset.sourceMode = this._snapshot.mode;
        }
        if (this._reloadButton) {
            this._reloadButton.element.dataset.sourcePending = String(this._snapshot.pending === true);
        }
        this._statusBinding?.refresh?.();
        this._headerAction?.refresh();
    }
}

export function createProjectRuntimeSourceUi(
    capability: ProjectRuntimeSourceCapability,
): ProjectRuntimeSourceUi {
    return new DefaultProjectRuntimeSourceUi(capability);
}
