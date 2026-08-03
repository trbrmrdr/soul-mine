import type {
    ProjectRuntimeSourceCapability,
    ProjectRuntimeSourceSnapshot,
} from "../../../packages/tp-menu/src/tweakpane/ProjectRuntimeSourceUi";

import "./DevReloadGate.scss";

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

/**
 * Soulmine host adapter for the package-owned runtime source UI.
 * Transport, session persistence and the actual page reload stay host-side.
 */
export default class DevReloadGate implements ProjectRuntimeSourceCapability {
    static isEnabled() {
        return typeof __SOULMINE_DEV_RELOAD_GATE__ !== "undefined"
            && __SOULMINE_DEV_RELOAD_GATE__ === true
            && typeof window !== "undefined"
            && typeof window.EventSource === "function";
    }

    private _snapshot: ProjectRuntimeSourceSnapshot = {
        mode: "auto",
        status: "CONNECTING",
        title: "Dev Reload · AUTO",
    };
    private readonly _listeners = new Set<(snapshot: ProjectRuntimeSourceSnapshot) => void>();
    private _events: EventSource | null = null;
    private _locked = false;
    private _pending = false;
    private _error = false;
    private _status = "CONNECTING";
    private _activeBuildId: number | null = null;
    private _disposed = false;

    constructor() {
        this._locked = this.readLocked();
        this.publish();
        if (DevReloadGate.isEnabled()) this.connect();
    }

    getSnapshot = () => this._snapshot;

    subscribe = (listener: (snapshot: ProjectRuntimeSourceSnapshot) => void) => {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    };

    toggleMode = () => {
        this.setLocked(!this._locked);
    };

    reload = () => {
        this.reloadPage("manual");
    };

    dispose = () => {
        this._disposed = true;
        this._events?.close();
        this._events = null;
        this._listeners.clear();
        if (typeof document !== "undefined") {
            delete document.documentElement.dataset.soulmineDevReloadMode;
        }
    };

    private connect() {
        this._events?.close();
        const events = this._events = new EventSource(DEV_RELOAD_ENDPOINT);

        events.addEventListener("snapshot", (event) => {
            const snapshot = this.parseSnapshot(event);
            if (!snapshot) return;
            if (snapshot.state === "building") this._activeBuildId = snapshot.buildId;
            this.applySnapshot(snapshot);
        });
        events.addEventListener("status", (event) => {
            const snapshot = this.parseSnapshot(event);
            if (snapshot) this.applySnapshot(snapshot);
        });
        events.onerror = () => {
            if (this._disposed) return;
            this._error = true;
            this._status = "DISCONNECTED";
            this.publish();
        };
    }

    private parseSnapshot(event: Event): DevBuildSnapshot | null {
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
        } catch (_) {
            return null;
        }
    }

    private applySnapshot(snapshot: DevBuildSnapshot) {
        if (snapshot.state === "building") {
            this._activeBuildId = snapshot.buildId;
            this._pending = false;
            this._error = false;
            this._status = "BUILDING…";
            this.publish();
            return;
        }

        if (snapshot.state === "error") {
            this._activeBuildId = null;
            this._pending = false;
            this._error = true;
            this._status = snapshot.errors > 0 ? `ERROR · ${snapshot.errors}` : "ERROR";
            this.publish();
            return;
        }

        if (snapshot.state === "success") {
            const completedObservedBuild = this._activeBuildId === snapshot.buildId;
            this._activeBuildId = null;
            this._error = false;

            if (completedObservedBuild && !this._locked) {
                this._status = "RELOADING…";
                this.publish();
                this.reloadPage("automatic");
                return;
            }

            this._pending = this._locked && (completedObservedBuild || this._pending);
            this._status = this._pending
                ? "NEW BUILD"
                : snapshot.warnings > 0
                    ? `READY · ${snapshot.warnings} WARN`
                    : "READY";
            this.publish();
            return;
        }

        this._error = false;
        this._status = "CONNECTING";
        this.publish();
    }

    private setLocked(locked: boolean) {
        const shouldApplyPendingBuild = this._locked && !locked && this._pending;
        this._locked = locked;
        this.writeLocked(locked);
        if (shouldApplyPendingBuild) {
            this._status = "RELOADING…";
            this.publish();
            this.reloadPage("automatic");
            return;
        }
        this.publish();
    }

    private reloadPage(reason: "automatic" | "manual") {
        if (typeof window === "undefined") return;
        window.dispatchEvent(new CustomEvent(BEFORE_RELOAD_EVENT, {
            detail: { reason },
        }));
        window.location.reload();
    }

    private publish() {
        const mode = this._locked ? "locked" : "auto";
        const modeLabel = this._locked ? "LOCKED" : "AUTO";
        const pendingSuffix = this._pending ? " · NEW BUILD" : "";
        this._snapshot = {
            mode,
            status: this._status,
            pending: this._pending,
            error: this._error,
            title: `Dev Reload · ${modeLabel}${pendingSuffix}`,
            detail: this._locked
                ? "LOCKED: успешная сборка ожидает ручного применения"
                : "AUTO: вкладка перезагрузится после успешной сборки",
        };
        if (typeof document !== "undefined") {
            document.documentElement.dataset.soulmineDevReloadMode = mode;
        }
        this._listeners.forEach((listener) => listener(this._snapshot));
    }

    private readLocked() {
        try {
            return sessionStorage.getItem(SESSION_STORAGE_KEY) === "true";
        } catch (_) {
            return false;
        }
    }

    private writeLocked(locked: boolean) {
        try {
            sessionStorage.setItem(SESSION_STORAGE_KEY, locked ? "true" : "false");
        } catch (_) {
            // Private/embedded contexts may block storage; in-memory mode still works.
        }
    }
}
