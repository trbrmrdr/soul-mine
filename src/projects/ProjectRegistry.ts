import type { BaseApp } from "../base/BaseApp";

type ProjectManifestEntry = {
    name: string;
    bundleUrl: string;
    labUrl?: string;
};

const projectManifest = require("../../project-manifest.json") as ProjectManifestEntry[];

declare const __SOULMINE_BUILD_STAMP__: string;
declare const __SOULMINE_DEV_RELOAD_GATE__: boolean;

const versionedBundleUrl = (url: string) => {
    const stamp = typeof __SOULMINE_BUILD_STAMP__ === "string"
        ? __SOULMINE_BUILD_STAMP__
        : "dev";
    return `${url}?v=${encodeURIComponent(stamp)}`;
};

export type ProjectAppConstructor = new (
    root: HTMLElement,
    canvas: HTMLCanvasElement,
    loaderCb?: Function | null,
) => BaseApp;

export type ProjectDefinition = {
    name: string;
    bundleUrl?: string;
    labUrl?: string;
};

export const PROJECT_DEFINITIONS: ProjectDefinition[] = projectManifest.map((definition) => ({
    name: definition.name,
    bundleUrl: versionedBundleUrl(definition.bundleUrl),
    labUrl: definition.labUrl,
}));

const loadingBundles = new Map<string, Promise<ProjectAppConstructor>>();
const loadedBundleRevisions = new Map<string, string>();

function shouldCheckDevBundleRevision() {
    return typeof __SOULMINE_DEV_RELOAD_GATE__ !== "undefined"
        && __SOULMINE_DEV_RELOAD_GATE__ === true;
}

async function readBundleRevision(bundleUrl: string) {
    if (!shouldCheckDevBundleRevision() || typeof fetch !== "function") return null;
    try {
        const response = await fetch(bundleUrl, {
            method: "HEAD",
            cache: "no-store",
        });
        if (!response.ok) return null;
        const etag = response.headers.get("etag") || "";
        const modified = response.headers.get("last-modified") || "";
        const length = response.headers.get("content-length") || "";
        const revision = [etag, modified, length].filter(Boolean).join("|");
        return revision || null;
    } catch (error) {
        console.warn(`[ProjectLoader] Не удалось проверить ревизию ${bundleUrl}`, error);
        return null;
    }
}

function versionBundleForDev(bundleUrl: string, revision: string | null) {
    if (!revision) return bundleUrl;
    const url = new URL(bundleUrl, window.location.href);
    url.searchParams.set("devBundle", revision);
    return `${url.pathname}${url.search}${url.hash}`;
}

function removeLoadedBundleScript(name: string) {
    document.querySelectorAll<HTMLScriptElement>("script[data-project-bundle]")
        .forEach((script) => {
            if (script.dataset.projectBundle === name) script.remove();
        });
}

export function getProjectDefinition(name: string | undefined | null) {
    return PROJECT_DEFINITIONS.find((definition) => definition.name === name) ?? null;
}

export function loadProjectApp(name: string): Promise<ProjectAppConstructor> {
    const apps = (window as any).apps as Record<string, ProjectAppConstructor>;
    const existing = loadingBundles.get(name);
    if (existing) return existing;

    const definition = getProjectDefinition(name);
    if (!definition?.bundleUrl) {
        return Promise.reject(new Error(`Project is not registered: ${name}`));
    }

    const previousConstructor = apps?.[name];
    const promise = (async () => {
        const revision = await readBundleRevision(definition.bundleUrl);
        const previousRevision = loadedBundleRevisions.get(name);
        if (previousConstructor && (!revision || revision === previousRevision)) {
            if (revision) loadedBundleRevisions.set(name, revision);
            return previousConstructor;
        }

        if (previousConstructor) {
            removeLoadedBundleScript(name);
            delete apps[name];
        }

        return new Promise<ProjectAppConstructor>((resolve, reject) => {
            const script = document.createElement("script");
            const timeout = window.setTimeout(() => {
                script.remove();
                if (previousConstructor) apps[name] = previousConstructor;
                reject(new Error(`Project bundle loading timeout: ${definition.bundleUrl}`));
            }, 15000);
            script.src = versionBundleForDev(definition.bundleUrl, revision);
            script.async = true;
            script.dataset.projectBundle = name;
            script.onload = () => {
                clearTimeout(timeout);
                const constructor = ((window as any).apps ?? {})[name] as ProjectAppConstructor | undefined;
                if (constructor) {
                    if (revision) loadedBundleRevisions.set(name, revision);
                    resolve(constructor);
                    return;
                }
                if (previousConstructor) apps[name] = previousConstructor;
                reject(new Error(`Project bundle loaded without registration: ${name}`));
            };
            script.onerror = () => {
                clearTimeout(timeout);
                script.remove();
                if (previousConstructor) apps[name] = previousConstructor;
                reject(new Error(`Cannot load project bundle: ${definition.bundleUrl}`));
            };
            document.head.appendChild(script);
        });
    })();
    loadingBundles.set(name, promise);
    void promise.finally(() => loadingBundles.delete(name)).catch(() => undefined);
    return promise;
}
