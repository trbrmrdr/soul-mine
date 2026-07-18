import type { FolderApi, Pane, TabApi, TabPageApi } from "tweakpane";

import { serializeTweakpaneJson, writeTweakpaneClipboardText } from "./TweakpaneClipboard";
import { showTweakpaneContextMenu } from "./TweakpaneContextMenu";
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

const externalContainers = new WeakMap<object, ExternalContainerRegistration>();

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

    constructor(namespace: string) {
        this._namespace = String(namespace || "default");
    }

    dispose() {
        this._folderCleanups.forEach((cleanup) => cleanup());
        this._folderCleanups.clear();
        this._bindings.clear();
        this._containers.forEach((entry) => externalContainers.delete(entry.api));
        this._containers.clear();
    }

    registerRoot(api: Pane, path: string) {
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
            title: api.title,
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
            showTweakpaneContextMenu(event.clientX, event.clientY, [{
                id: "copy-folder-json",
                label: "⧉ Копировать JSON группы",
                onSelect: () => this._copyFolder(path),
            }]);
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
            showTweakpaneToast(`Скопированы настройки группы «${title}»`);
        } catch (error) {
            console.error("[Tweakpane] Cannot copy folder JSON", error);
            showTweakpaneToast("Не удалось скопировать настройки группы", "error", 2400);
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
