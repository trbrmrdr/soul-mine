import type { BaseApp } from "../base/BaseApp";

type ProjectManifestEntry = {
    name: string;
    bundleUrl: string;
    labUrl?: string;
};

const projectManifest = require("../../project-manifest.json") as ProjectManifestEntry[];

declare const __SOULMINE_BUILD_STAMP__: string;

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

export function getProjectDefinition(name: string | undefined | null) {
    return PROJECT_DEFINITIONS.find((definition) => definition.name === name) ?? null;
}

export function loadProjectApp(name: string): Promise<ProjectAppConstructor> {
    const apps = (window as any).apps as Record<string, ProjectAppConstructor>;
    if (apps?.[name]) return Promise.resolve(apps[name]);

    const existing = loadingBundles.get(name);
    if (existing) return existing;

    const definition = getProjectDefinition(name);
    if (!definition?.bundleUrl) {
        return Promise.reject(new Error(`Project is not registered: ${name}`));
    }

    const promise = new Promise<ProjectAppConstructor>((resolve, reject) => {
        const script = document.createElement("script");
        const timeout = window.setTimeout(() => {
            script.remove();
            reject(new Error(`Project bundle loading timeout: ${definition.bundleUrl}`));
        }, 15000);
        script.src = definition.bundleUrl;
        script.async = true;
        script.dataset.projectBundle = name;
        script.onload = () => {
            clearTimeout(timeout);
            const constructor = ((window as any).apps ?? {})[name] as ProjectAppConstructor | undefined;
            if (constructor) {
                resolve(constructor);
                return;
            }
            reject(new Error(`Project bundle loaded without registration: ${name}`));
        };
        script.onerror = () => {
            clearTimeout(timeout);
            reject(new Error(`Cannot load project bundle: ${definition.bundleUrl}`));
        };
        document.head.appendChild(script);
    });
    loadingBundles.set(name, promise);
    promise.catch(() => loadingBundles.delete(name));
    return promise;
}
