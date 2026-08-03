import type { Pane } from "tweakpane";

import {
    applyConfigDebugMasterEntries,
    getConfigDebugMasterEntries,
    subscribeConfigDebugToggles,
} from "./TweakpaneTools";
import type {
    ConfigDebugMasterEntry,
    ConfigDebugSyncReason,
} from "./TweakpaneTools";
import { addTweakpanePaneHeaderAction } from "./TweakpanePaneHeaderActions";
import type {
    TweakpanePaneHeaderActionHandle,
} from "./TweakpanePaneHeaderActions";

type DebugMasterSnapshot = {
    enabledIds: string[];
    muted: true;
    version: 1;
};

const SNAPSHOT_VERSION = 1;
const STORAGE_PREFIX = "__soulmine_tweakpane_debug_master__:";

export type TweakpaneDebugMasterStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type TweakpaneDebugMasterOptions = {
    /** `undefined` uses browser sessionStorage; `null` keeps the snapshot in memory only. */
    storage?: TweakpaneDebugMasterStorage | null;
    storagePrefix?: string;
};

function getDefaultSessionStorage(): TweakpaneDebugMasterStorage | null {
    if (typeof window === "undefined") return null;
    try {
        return window.sessionStorage;
    } catch (_) {
        return null;
    }
}

function uniqueStrings(values: readonly string[]) {
    return [...new Set(values.filter((value) => typeof value === "string" && value.length > 0))];
}

export default class TweakpaneDebugMaster {
    private readonly action: TweakpanePaneHeaderActionHandle | null;
    private readonly storage: TweakpaneDebugMasterStorage | null;
    private readonly storageKey: string;
    private readonly unsubscribe: () => void;
    private enabledCount = 0;
    private restorableCount = 0;
    private snapshot: DebugMasterSnapshot | null;
    private synchronizing = false;
    private totalCount = 0;

    constructor(
        private readonly pane: Pane,
        namespace: string,
        options: TweakpaneDebugMasterOptions = {},
    ) {
        this.storage = options.storage === undefined
            ? getDefaultSessionStorage()
            : options.storage;
        this.storageKey = `${options.storagePrefix ?? STORAGE_PREFIX}${encodeURIComponent(namespace || "default")}`;
        this.snapshot = this.readSnapshot();
        this.action = addTweakpanePaneHeaderAction({
            pane,
            id: "debug-master",
            label: "D",
            tooltip: () => this.getTooltip(),
            tone: () => this.enabledCount > 0 ? "active" : "default",
            pressed: () => this.enabledCount > 0,
            order: 14,
            wide: false,
            onClick: () => this.toggle(),
        });
        this.unsubscribe = subscribeConfigDebugToggles((reason) => this.sync(reason));
        this.sync("register");
    }

    dispose() {
        this.unsubscribe();
        this.action?.dispose();
    }

    private toggle() {
        const entries = getConfigDebugMasterEntries(this.pane);
        const enabledIds = entries
            .filter((entry) => entry.enabled)
            .map((entry) => entry.id);

        if (enabledIds.length > 0) {
            this.setSnapshot({
                enabledIds: uniqueStrings(enabledIds),
                muted: true,
                version: SNAPSHOT_VERSION,
            });
            this.apply(null);
            return;
        }

        if (!this.snapshot) return;
        const restoreIds = new Set(this.snapshot.enabledIds);
        this.setSnapshot(null);
        this.apply(restoreIds);
    }

    private apply(enabledIds: ReadonlySet<string> | null) {
        this.synchronizing = true;
        try {
            applyConfigDebugMasterEntries(this.pane, enabledIds);
        } finally {
            this.synchronizing = false;
            this.sync("change");
        }
    }

    private sync(reason: ConfigDebugSyncReason) {
        if (this.synchronizing) return;

        let entries = getConfigDebugMasterEntries(this.pane);
        const enabledEntries = entries.filter((entry) => entry.enabled);

        if (this.snapshot && reason === "register" && enabledEntries.length > 0) {
            this.setSnapshot({
                enabledIds: uniqueStrings([
                    ...this.snapshot.enabledIds,
                    ...enabledEntries.map((entry) => entry.id),
                ]),
                muted: true,
                version: SNAPSHOT_VERSION,
            });
            this.apply(null);
            return;
        }

        // A local D is an explicit user override of the temporary global mute.
        if (this.snapshot && reason === "change" && enabledEntries.length > 0) {
            this.setSnapshot(null);
        }

        entries = getConfigDebugMasterEntries(this.pane);
        this.updateView(entries);
    }

    private updateView(entries: readonly ConfigDebugMasterEntry[]) {
        this.totalCount = entries.length;
        this.enabledCount = entries.reduce((count, entry) => count + (entry.enabled ? 1 : 0), 0);
        const restoreIds = new Set(this.snapshot?.enabledIds ?? []);
        this.restorableCount = entries.reduce((count, entry) => {
            return count + (restoreIds.has(entry.id) ? 1 : 0);
        }, 0);

        if (this.action) {
            this.action.element.style.display = this.totalCount > 0 ? "" : "none";
            this.action.refresh();
        }
    }

    private getTooltip() {
        if (this.enabledCount > 0) {
            return `Выключить весь debug (${this.enabledCount}/${this.totalCount}) и запомнить активные группы`;
        }
        if (this.snapshot) {
            return `Восстановить сохранённый debug (${this.restorableCount}/${this.snapshot.enabledIds.length})`;
        }
        return "Весь зарегистрированный debug выключен; сохранённого набора для восстановления нет";
    }

    private readSnapshot(): DebugMasterSnapshot | null {
        if (!this.storage) return null;
        try {
            const raw = this.storage.getItem(this.storageKey);
            if (!raw) return null;
            const value = JSON.parse(raw) as Partial<DebugMasterSnapshot>;
            if (value.version !== SNAPSHOT_VERSION || value.muted !== true || !Array.isArray(value.enabledIds)) {
                this.storage.removeItem(this.storageKey);
                return null;
            }
            const enabledIds = uniqueStrings(value.enabledIds);
            if (enabledIds.length === 0) {
                this.storage.removeItem(this.storageKey);
                return null;
            }
            return { enabledIds, muted: true, version: SNAPSHOT_VERSION };
        } catch (_) {
            return null;
        }
    }

    private setSnapshot(snapshot: DebugMasterSnapshot | null) {
        this.snapshot = snapshot;
        if (!this.storage) return;
        try {
            if (snapshot) {
                this.storage.setItem(this.storageKey, JSON.stringify(snapshot));
            } else {
                this.storage.removeItem(this.storageKey);
            }
        } catch (_) {
            // Private browsing can deny sessionStorage; in-memory restore still works.
        }
    }
}
