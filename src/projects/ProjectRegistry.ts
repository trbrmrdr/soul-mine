import type { BaseApp } from "../base/BaseApp";

type ProjectManifestEntry = {
    id?: string;
    name: string;
    bundleUrl: string;
    labUrl?: string;
    loaderAccent?: string;
    loaderAccentEnd?: string;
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
    launchContext?: import("../base/launcher/LauncherRuntimePort").ProjectLaunchContext,
) => BaseApp;

export type ProjectDefinition = {
    id: string;
    name: string;
    bundleUrl?: string;
    labUrl?: string;
    loaderAccent?: string;
    loaderAccentEnd?: string;
};

export type ProjectBundleRevisionCheck = {
    ok: boolean;
    revision: string | null;
    error: string | null;
};

export type LoadProjectAppOptions = {
    forceReload?: boolean;
};

export const PROJECT_DEFINITIONS: ProjectDefinition[] = projectManifest.map((definition) => ({
    id: definition.id || definition.name,
    name: definition.name,
    bundleUrl: versionedBundleUrl(definition.bundleUrl),
    labUrl: definition.labUrl,
    loaderAccent: definition.loaderAccent,
    loaderAccentEnd: definition.loaderAccentEnd,
}));

const loadingBundles = new Map<string, Promise<ProjectAppConstructor>>();
const loadedBundleRevisions = new Map<string, string>();

export function shouldCheckDevBundleRevision() {
    return typeof __SOULMINE_DEV_RELOAD_GATE__ !== "undefined"
        && __SOULMINE_DEV_RELOAD_GATE__ === true;
}

async function readBundleRevision(bundleUrl: string): Promise<ProjectBundleRevisionCheck> {
    if (!shouldCheckDevBundleRevision() || typeof fetch !== "function") {
        return { ok: true, revision: null, error: null };
    }
    try {
        const response = await fetch(bundleUrl, {
            method: "HEAD",
            cache: "no-store",
        });
        if (!response.ok) {
            return {
                ok: false,
                revision: null,
                error: `HTTP ${response.status} ${response.statusText}`.trim(),
            };
        }
        const etag = response.headers.get("etag") || "";
        const modified = response.headers.get("last-modified") || "";
        const length = response.headers.get("content-length") || "";
        const revision = [etag, modified, length].filter(Boolean).join("|");
        return { ok: true, revision: revision || null, error: null };
    } catch (error) {
        console.warn(`[ProjectLoader] Не удалось проверить ревизию ${bundleUrl}`, error);
        return {
            ok: false,
            revision: null,
            error: error instanceof Error ? error.message : String(error),
        };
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

export async function inspectProjectBundleRevision(
    name: string | undefined | null,
): Promise<ProjectBundleRevisionCheck> {
    const definition = getProjectDefinition(name);
    if (!definition?.bundleUrl) {
        return {
            ok: false,
            revision: null,
            error: `Project is not registered: ${name ?? ""}`,
        };
    }
    return readBundleRevision(definition.bundleUrl);
}

export function getLoadedProjectBundleRevision(name: string | undefined | null) {
    if (!name) return null;
    return loadedBundleRevisions.get(name) ?? null;
}

export function loadProjectApp(
    name: string,
    options: LoadProjectAppOptions = {},
): Promise<ProjectAppConstructor> {
    const apps = (window as any).apps as Record<string, ProjectAppConstructor>;
    const existing = loadingBundles.get(name);
    if (existing) return existing;

    const definition = getProjectDefinition(name);
    if (!definition?.bundleUrl) {
        return Promise.reject(new Error(`Project is not registered: ${name}`));
    }

    const previousConstructor = apps?.[name];
    const promise = (async () => {
        const revisionCheck = await readBundleRevision(definition.bundleUrl);
        const revision = revisionCheck.ok ? revisionCheck.revision : null;
        const previousRevision = loadedBundleRevisions.get(name);
        if (previousConstructor && !options.forceReload && (!revision || revision === previousRevision)) {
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
            const loadRevision = revision || (options.forceReload ? `force-${Date.now()}` : null);
            script.src = versionBundleForDev(definition.bundleUrl, loadRevision);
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
