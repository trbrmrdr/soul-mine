import "./DevReloadGate.scss";
import {
    addTweakpanePaneHeaderAction,
    addConfigDescriptionList,
    addConfigFieldHelpOverlay,
} from "../tweakpane/TweakpaneTools";
import type { TweakpanePaneHeaderActionHandle } from "../tweakpane/TweakpaneTools";
import {
    BASE_DEV_RELOAD_FIELDS,
    BASE_DEV_RELOAD_INFO,
} from "../BaseGuiMeta";

declare const __SOULMINE_DEV_RELOAD_GATE__: boolean;

type DevBuildState = "connecting" | "building" | "success" | "error";

type DevBuildSnapshot = {
    state: DevBuildState;
    buildId: number;
    hash: string;
    errors: number;
    warnings: number;
    timestamp: number;
};

const DEV_RELOAD_ENDPOINT = "/__soulmine_dev_reload/events";
const SESSION_STORAGE_KEY = "__soulmine_dev_reload_gate_locked__";
const BEFORE_RELOAD_EVENT = "soulmine:dev-before-reload";

export default class DevReloadGate {
    static isEnabled() {
        return typeof __SOULMINE_DEV_RELOAD_GATE__ !== "undefined"
            && __SOULMINE_DEV_RELOAD_GATE__ === true
            && typeof window !== "undefined"
            && typeof window.EventSource === "function";
    }

    private readonly _model = {
        build: "CONNECTING",
    };
    private _folder: any = null;
    private _modeButton: any = null;
    private _reloadButton: any = null;
    private _buildBinding: any = null;
    private _events: EventSource | null = null;
    private _locked = false;
    private _pending = false;
    private _activeBuildId: number | null = null;
    private _disposed = false;
    private _headerAction: TweakpanePaneHeaderActionHandle | null = null;

    attach(parent: any, pane?: any) {
        if (!DevReloadGate.isEnabled() || !parent?.addFolder) return false;

        this._locked = this._readLocked();
        this._folder = parent.addFolder({
            title: "Dev Reload · AUTO",
            expanded: false,
        });
        this._folder.element.classList.add("soulmine-dev-reload-gate");

        this._modeButton = this._folder.addButton({ title: "AUTO RELOAD" });
        this._modeButton.element.classList.add("soulmine-dev-reload-mode");
        this._modeButton.element.title = "AUTO перезагружает вкладку после успешной сборки; LOCKED оставляет новую сборку неприменённой до ручного действия.";
        this._modeButton.on("click", () => this.toggleLocked());

        this._buildBinding = this._folder.addInput(this._model, "build", {
            label: "build",
        });
        this._buildBinding.disabled = true;

        this._reloadButton = this._folder.addButton({ title: "Reload now (Перезагрузить)" });
        this._reloadButton.element.classList.add("soulmine-dev-reload-now");
        this._reloadButton.element.title = "Перезагрузить только эту вкладку и применить последнюю успешно собранную версию.";
        this._reloadButton.on("click", () => this._reload("manual"));

        addConfigDescriptionList({
            folder: this._folder,
            items: BASE_DEV_RELOAD_INFO,
        });
        addConfigFieldHelpOverlay({
            folder: this._folder,
            title: "Состояние Dev Reload",
            fields: [
                { api: this._buildBinding, ...BASE_DEV_RELOAD_FIELDS.build },
            ],
        });

        if (pane) {
            this._headerAction = addTweakpanePaneHeaderAction({
                pane,
                id: "dev-reload-mode",
                label: () => this._locked ? "LOCK" : "AUTO",
                tooltip: () => this._locked
                    ? "Dev Reload LOCKED: успешная сборка ожидает ручного применения"
                    : "Dev Reload AUTO: вкладка перезагрузится после успешной сборки",
                tone: () => this._locked ? "danger" : "active",
                pressed: () => this._locked,
                pending: () => this._pending,
                order: 10,
                onClick: () => this.toggleLocked(),
            });
        }

        this._render();
        this._connect();
        return true;
    }

    dispose() {
        this._disposed = true;
        this._clearDocumentMode();
        this._headerAction?.dispose();
        this._headerAction = null;
        this._events?.close();
        this._events = null;
        this._folder = null;
        this._modeButton = null;
        this._reloadButton = null;
        this._buildBinding = null;
    }

    get locked() {
        return this._locked;
    }

    toggleLocked() {
        this._setLocked(!this._locked);
    }

    private _connect() {
        this._events?.close();
        const events = this._events = new EventSource(DEV_RELOAD_ENDPOINT);

        events.addEventListener("snapshot", (event) => {
            const snapshot = this._parseSnapshot(event);
            if (!snapshot) return;
            if (snapshot.state === "building") this._activeBuildId = snapshot.buildId;
            this._applySnapshot(snapshot);
        });
        events.addEventListener("status", (event) => {
            const snapshot = this._parseSnapshot(event);
            if (!snapshot) return;
            this._applySnapshot(snapshot);
        });
        events.onerror = () => {
            if (this._disposed) return;
            this._model.build = "DISCONNECTED";
            this._render("disconnected");
        };
    }

    private _parseSnapshot(event: Event): DevBuildSnapshot | null {
        try {
            const value = JSON.parse(String((event as MessageEvent).data || ""));
            if (!value || !["connecting", "building", "success", "error"].includes(value.state)) {
                return null;
            }
            return {
                state: value.state,
                buildId: Number(value.buildId) || 0,
                hash: String(value.hash || ""),
                errors: Math.max(0, Number(value.errors) || 0),
                warnings: Math.max(0, Number(value.warnings) || 0),
                timestamp: Number(value.timestamp) || 0,
            };
        } catch (error) {
            return null;
        }
    }

    private _applySnapshot(snapshot: DevBuildSnapshot) {
        if (snapshot.state === "building") {
            this._activeBuildId = snapshot.buildId;
            this._pending = false;
            this._model.build = "BUILDING…";
            this._render("building");
            return;
        }

        if (snapshot.state === "error") {
            this._activeBuildId = null;
            this._pending = false;
            this._model.build = snapshot.errors > 0
                ? `ERROR · ${snapshot.errors}`
                : "ERROR";
            this._render("error");
            return;
        }

        if (snapshot.state === "success") {
            const completedObservedBuild = this._activeBuildId === snapshot.buildId;
            this._activeBuildId = null;

            if (completedObservedBuild && !this._locked) {
                this._model.build = "RELOADING…";
                this._render("reloading");
                this._reload("automatic");
                return;
            }

            this._pending = this._locked && (completedObservedBuild || this._pending);
            this._model.build = this._pending
                ? "NEW BUILD"
                : snapshot.warnings > 0
                    ? `READY · ${snapshot.warnings} WARN`
                    : "READY";
            this._render(this._pending ? "pending" : "ready");
            return;
        }

        this._model.build = "CONNECTING";
        this._render("connecting");
    }

    private _setLocked(locked: boolean) {
        const shouldApplyPendingBuild = this._locked && !locked && this._pending;
        this._locked = locked;
        this._writeLocked(locked);
        if (shouldApplyPendingBuild) {
            this._model.build = "RELOADING…";
            this._render("reloading");
            this._reload("automatic");
            return;
        }
        this._render(this._pending ? "pending" : undefined);
    }

    private _reload(reason: "automatic" | "manual") {
        window.dispatchEvent(new CustomEvent(BEFORE_RELOAD_EVENT, {
            detail: { reason },
        }));
        window.location.reload();
    }

    private _render(buildState?: string) {
        this._syncDocumentMode();
        this._headerAction?.refresh();
        if (!this._folder) return;

        const mode = this._locked ? "LOCKED" : "AUTO";
        const suffix = this._pending ? " · NEW BUILD" : "";
        this._folder.title = `Dev Reload · ${mode}${suffix}`;
        this._folder.element.dataset.reloadMode = this._locked ? "locked" : "auto";

        if (this._modeButton) {
            this._modeButton.title = this._locked ? "LOCKED" : "AUTO RELOAD";
            this._modeButton.element.dataset.reloadMode = this._locked ? "locked" : "auto";
        }
        if (this._reloadButton) {
            this._reloadButton.element.dataset.buildState = buildState || (this._pending ? "pending" : "ready");
        }
        this._buildBinding?.refresh?.();
    }

    private _syncDocumentMode() {
        if (typeof document === "undefined") return;
        document.documentElement.dataset.soulmineDevReloadMode = this._locked ? "locked" : "auto";
    }

    private _clearDocumentMode() {
        if (typeof document === "undefined") return;
        delete document.documentElement.dataset.soulmineDevReloadMode;
    }

    private _readLocked() {
        try {
            return sessionStorage.getItem(SESSION_STORAGE_KEY) === "true";
        } catch (error) {
            return false;
        }
    }

    private _writeLocked(locked: boolean) {
        try {
            sessionStorage.setItem(SESSION_STORAGE_KEY, locked ? "true" : "false");
        } catch (error) {
            // В приватном или встроенном контексте storage может быть недоступен;
            // режим всё равно продолжит работать до закрытия страницы.
        }
    }
}
