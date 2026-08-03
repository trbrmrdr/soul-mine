import type { FolderApi, Pane, TabApi, TabPageApi } from "tweakpane";

import { serializeTweakpaneJson, writeTweakpaneClipboardText } from "./TweakpaneClipboard";
import {
    showTweakpaneContextMenu,
    type TweakpaneContextMenuAction,
} from "./TweakpaneContextMenu";
import { showTweakpaneToast } from "./TweakpaneToast";

type ContainerKind = "root" | "folder" | "tab" | "page";

type ContainerEntry = {
    api: Pane | FolderApi | TabApi | TabPageApi;
    kind: ContainerKind;
    parentPath: string | null;
    path: string;
    title: string;
};

type BindingEntry = {
    api: any;
    key: string;
    model: Record<string, any>;
    parentPath: string;
    path: string;
};

type ExternalContainerRegistration = {
    nextIndex: number;
    owner: TweakpaneFolderClipboard;
    path: string;
};

type ProjectSaveOwnerEntry = {
    marker: HTMLElement | null;
    resolveStorageKeys: () => readonly string[];
    token: symbol;
};

export type TweakpaneProjectSaveOwnerOptions = {
    storageKeys: string | readonly string[] | (() => string | readonly string[]);
};

type TweakpaneFolderClipboardOptions = {
    getProjectSaveSnapshot?: () => Readonly<Record<string, string>>;
};

const externalContainers = new WeakMap<object, ExternalContainerRegistration>();
const PROJECT_SAVE_OWNER_MARKER_CLASS = "tp-menu-project-save-owner-marker";
const LEGACY_PROJECT_SAVE_OWNER_MARKER_CLASS = "soulmine-tp-project-save-owner-marker";

export function registerTweakpaneSerializableValue(
    container: object,
    model: Record<string, any>,
    key: string,
) {
    const registration = externalContainers.get(container);
    if (!registration) return () => { };
    const index = registration.nextIndex++;
    const path = `${registration.path}/custom:${encodeURIComponent(String(key || "value"))}#${index}`;
    registration.owner.registerInput(container, model, key, path, registration.path);
    return () => registration.owner.unregister(path);
}

/**
 * Declares that this exact canonical owner Folder can copy a Project Save
 * fragment. Child folders never inherit the action implicitly.
 */
export function registerTweakpaneProjectSaveOwner(
    container: object,
    options: TweakpaneProjectSaveOwnerOptions,
) {
    const registration = externalContainers.get(container);
    if (!registration) return () => { };
    const resolveStorageKeys = () => {
        const source = typeof options.storageKeys === "function"
            ? options.storageKeys()
            : options.storageKeys;
        const values = Array.isArray(source) ? source : [source];
        return [...new Set(values
            .map((value) => String(value || "").trim())
            .filter(Boolean))];
    };
    return registration.owner.registerProjectSaveOwner(
        registration.path,
        resolveStorageKeys,
    );
}

export type TweakpaneFolderCopyPayload = {
    $schema: "soulmine.tweakpane-folder.v1";
    folder: string;
    project: string;
    settings: Record<string, unknown>;
};

function isMounted(api: any) {
    const element = api?.element;
    if (!(element instanceof HTMLElement)) return true;
    return !("isConnected" in element) || element.isConnected;
}

function sameValue(a: unknown, b: unknown) {
    if (Object.is(a, b)) return true;
    try {
        return JSON.stringify(a) === JSON.stringify(b);
    } catch (_) {
        return false;
    }
}

function assignValue(target: Record<string, unknown>, key: string, value: unknown) {
    if (!(key in target)) {
        target[key] = value;
        return;
    }
    if (sameValue(target[key], value)) return;

    let index = 2;
    while (`${key}__${index}` in target) index += 1;
    target[`${key}__${index}`] = value;
}

export default class TweakpaneFolderClipboard {
    private readonly _bindings = new Map<string, BindingEntry>();
    private readonly _containers = new Map<string, ContainerEntry>();
    private readonly _folderCleanups = new Map<string, () => void>();
    private readonly _namespace: string;
    private readonly _projectSaveOwners = new Map<string, ProjectSaveOwnerEntry>();
    private readonly _getProjectSaveSnapshot: (() => Readonly<Record<string, string>>) | null;
    private _document: Document | null = null;

    constructor(namespace: string, options: TweakpaneFolderClipboardOptions = {}) {
        this._namespace = String(namespace || "default");
        this._getProjectSaveSnapshot = options.getProjectSaveSnapshot ?? null;
    }

    dispose() {
        this._folderCleanups.forEach((cleanup) => cleanup());
        this._folderCleanups.clear();
        this._bindings.clear();
        this._projectSaveOwners.forEach((owner) => owner.marker?.remove());
        this._projectSaveOwners.clear();
        this._containers.forEach((entry) => externalContainers.delete(entry.api));
        this._containers.clear();
        this._document = null;
    }

    registerRoot(api: Pane, path: string) {
        this._document = api.element?.ownerDocument
            ?? (typeof document === "undefined" ? null : document);
        this._containers.set(path, {
            api,
            kind: "root",
            parentPath: null,
            path,
            title: this._namespace,
        });
        externalContainers.set(api, { nextIndex: 0, owner: this, path });
    }

    registerFolder(api: FolderApi, path: string, parentPath: string) {
        this._containers.set(path, {
            api,
            kind: "folder",
            parentPath,
            path,
            title: String(api.title ?? ""),
        });
        externalContainers.set(api, { nextIndex: 0, owner: this, path });
        this._attachFolderCopy(api, path);
    }

    registerTab(api: TabApi, path: string, parentPath: string) {
        this._containers.set(path, {
            api,
            kind: "tab",
            parentPath,
            path,
            title: "Tabs",
        });
        externalContainers.set(api, { nextIndex: 0, owner: this, path });
    }

    registerPage(api: TabPageApi, path: string, parentPath: string) {
        this._containers.set(path, {
            api,
            kind: "page",
            parentPath,
            path,
            title: api.title,
        });
        externalContainers.set(api, { nextIndex: 0, owner: this, path });
    }

    registerInput(
        api: any,
        model: Record<string, any>,
        key: string,
        path: string,
        parentPath: string,
    ) {
        this._bindings.set(path, { api, key, model, parentPath, path });
    }

    registerProjectSaveOwner(path: string, resolveStorageKeys: () => readonly string[]) {
        const folder = this._containers.get(path);
        if (!folder || folder.kind !== "folder") return () => { };
        const token = Symbol(path);
        this._projectSaveOwners.get(path)?.marker?.remove();
        const owner: ProjectSaveOwnerEntry = {
            marker: null,
            resolveStorageKeys,
            token,
        };
        owner.marker = this._attachProjectSaveOwnerMarker(folder.api as FolderApi, owner);
        this._projectSaveOwners.set(path, owner);
        return () => {
            const current = this._projectSaveOwners.get(path);
            if (current?.token === token) {
                current.marker?.remove();
                this._projectSaveOwners.delete(path);
            }
        };
    }

    unregister(path: string) {
        const prefix = `${path}/`;
        [...this._folderCleanups.keys()].forEach((entryPath) => {
            if (entryPath !== path && !entryPath.startsWith(prefix)) return;
            this._folderCleanups.get(entryPath)?.();
            this._folderCleanups.delete(entryPath);
        });
        [...this._bindings.keys()].forEach((entryPath) => {
            if (entryPath === path || entryPath.startsWith(prefix)) this._bindings.delete(entryPath);
        });
        [...this._projectSaveOwners.keys()].forEach((entryPath) => {
            if (entryPath !== path && !entryPath.startsWith(prefix)) return;
            this._projectSaveOwners.get(entryPath)?.marker?.remove();
            this._projectSaveOwners.delete(entryPath);
        });
        [...this._containers.keys()].forEach((entryPath) => {
            if (entryPath !== path && !entryPath.startsWith(prefix)) return;
            const entry = this._containers.get(entryPath);
            if (entry) externalContainers.delete(entry.api);
            this._containers.delete(entryPath);
        });
    }

    buildPayload(folderPath: string): TweakpaneFolderCopyPayload | null {
        const folder = this._containers.get(folderPath);
        if (!folder || folder.kind !== "folder") return null;
        return {
            $schema: "soulmine.tweakpane-folder.v1",
            folder: this._buildBreadcrumb(folderPath),
            project: this._namespace,
            settings: this._buildContainerSettings(folderPath),
        };
    }

    private _attachFolderCopy(folder: FolderApi, path: string) {
        const title = folder.element?.querySelector(":scope > .tp-fldv_b > .tp-fldv_t");
        if (!(title instanceof HTMLElement)) return;
        title.dataset.folderContextMenu = "true";
        const existingTitle = String(title.getAttribute("title") || "").trim();
        const copyHint = "Правый клик: действия с группой";
        title.setAttribute("title", existingTitle ? `${existingTitle}\n${copyHint}` : copyHint);

        const onContextMenu = (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
            const owner = this._projectSaveOwners.get(path);
            const storageKeys = owner ? this._resolveStorageKeys(owner) : [];
            const hasSnapshot = this._getProjectSaveSnapshot !== null;
            const canCopyProjectSave = owner != null && hasSnapshot && storageKeys.length > 0;
            const projectSaveDescription = !owner
                ? "Сохранение доступно у корневой группы владельца"
                : storageKeys.length === 0
                    ? "Storage key не зарегистрирован"
                    : hasSnapshot
                        ? `Storage · ${storageKeys.join(", ")}`
                        : `Storage · ${storageKeys.join(", ")} · snapshot недоступен`;
            const actions: TweakpaneContextMenuAction[] = [{
                id: "copy-folder-ai-json",
                label: "Копировать для AI",
                onSelect: () => this._copyFolder(path),
            }, {
                description: projectSaveDescription,
                disabled: !canCopyProjectSave,
                id: "copy-folder-project-save",
                label: "Копировать для Project Save",
                onSelect: () => this._copyProjectSaveFragment(path),
                tone: "project-save",
            }];
            showTweakpaneContextMenu(event.clientX, event.clientY, actions, this._document);
        };
        title.addEventListener("contextmenu", onContextMenu);
        this._folderCleanups.set(path, () => title.removeEventListener("contextmenu", onContextMenu));
    }

    private async _copyFolder(path: string) {
        const payload = this.buildPayload(path);
        if (!payload) return;
        try {
            await writeTweakpaneClipboardText(serializeTweakpaneJson(payload));
            const title = this._readContainerTitle(this._containers.get(path));
            showTweakpaneToast(`Скопированы настройки группы «${title}»`, "success", 1800, this._document);
        } catch (error) {
            console.error("[Tweakpane] Cannot copy folder JSON", error);
            showTweakpaneToast("Не удалось скопировать настройки группы", "error", 2400, this._document);
        }
    }

    private async _copyProjectSaveFragment(path: string) {
        const owner = this._projectSaveOwners.get(path);
        if (!owner || !this._getProjectSaveSnapshot) return;
        const storageKeys = this._resolveStorageKeys(owner);
        if (storageKeys.length === 0) {
            showTweakpaneToast("Для группы не зарегистрирован Project Save key", "error", 2400, this._document);
            return;
        }

        try {
            const snapshot = this._getProjectSaveSnapshot();
            const missing = storageKeys.filter((key) => !Object.prototype.hasOwnProperty.call(snapshot, key));
            if (missing.length > 0) {
                throw new Error(`Project Save snapshot has no key: ${missing.join(", ")}`);
            }
            const fragment = storageKeys.reduce<Record<string, string>>((result, key) => {
                result[key] = snapshot[key];
                return result;
            }, {});
            await writeTweakpaneClipboardText(serializeTweakpaneJson(fragment));
            const title = this._readContainerTitle(this._containers.get(path));
            showTweakpaneToast(
                `Скопирован Project Save · «${title}» · ${storageKeys.join(", ")}`,
                "success",
                1800,
                this._document,
            );
        } catch (error) {
            console.error("[Tweakpane] Cannot copy Project Save fragment", error);
            showTweakpaneToast("Не удалось скопировать Project Save fragment", "error", 2400, this._document);
        }
    }

    private _attachProjectSaveOwnerMarker(
        folder: FolderApi,
        owner: ProjectSaveOwnerEntry,
    ) {
        const title = folder.element?.querySelector(":scope > .tp-fldv_b > .tp-fldv_t");
        if (!(title instanceof HTMLElement)) return null;
        title.querySelector(`:scope > .${PROJECT_SAVE_OWNER_MARKER_CLASS}`)?.remove();

        const marker = title.ownerDocument.createElement("span");
        marker.classList.add(
            PROJECT_SAVE_OWNER_MARKER_CLASS,
            LEGACY_PROJECT_SAVE_OWNER_MARKER_CLASS,
        );
        marker.dataset.projectSaveOwner = "true";
        marker.setAttribute("aria-hidden", "true");
        const updateTooltip = () => {
            const storageKeys = this._resolveStorageKeys(owner);
            marker.title = storageKeys.length > 0
                ? `Project Save owner\nStorage: ${storageKeys.join(", ")}`
                : "Project Save owner\nStorage key не зарегистрирован";
        };
        marker.addEventListener("pointerenter", updateTooltip);
        updateTooltip();
        title.appendChild(marker);
        return marker;
    }

    private _resolveStorageKeys(owner: ProjectSaveOwnerEntry) {
        try {
            return owner.resolveStorageKeys();
        } catch (error) {
            console.error("[Tweakpane] Cannot resolve Project Save storage keys", error);
            return [];
        }
    }

    private _buildContainerSettings(path: string): Record<string, unknown> {
        const result: Record<string, unknown> = {};

        this._bindings.forEach((binding) => {
            if (binding.parentPath !== path || !isMounted(binding.api)) return;
            assignValue(result, binding.key, binding.model?.[binding.key]);
        });

        this._containers.forEach((child) => {
            if (child.parentPath !== path || !isMounted(child.api)) return;
            if (child.kind === "folder" || child.kind === "page") {
                const settings = this._buildContainerSettings(child.path);
                if (Object.keys(settings).length > 0) {
                    assignValue(result, this._readContainerTitle(child), settings);
                }
                return;
            }
            if (child.kind === "tab") {
                this._containers.forEach((page) => {
                    if (page.parentPath !== child.path || page.kind !== "page" || !isMounted(page.api)) return;
                    const settings = this._buildContainerSettings(page.path);
                    if (Object.keys(settings).length > 0) {
                        assignValue(result, this._readContainerTitle(page), settings);
                    }
                });
            }
        });

        return result;
    }

    private _buildBreadcrumb(path: string) {
        const titles: string[] = [];
        let current = this._containers.get(path);
        while (current && current.kind !== "root") {
            if (current.kind === "folder" || current.kind === "page") {
                titles.unshift(this._readContainerTitle(current));
            }
            current = current.parentPath ? this._containers.get(current.parentPath) : undefined;
        }
        return titles.join(" / ");
    }

    private _readContainerTitle(entry: ContainerEntry | undefined) {
        if (!entry) return "Group";
        const apiTitle = (entry.api as FolderApi | TabPageApi)?.title;
        return String(apiTitle || entry.title || "Group").trim() || "Group";
    }
}
