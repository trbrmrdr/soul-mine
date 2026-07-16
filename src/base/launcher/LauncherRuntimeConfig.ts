import { createSoulmineLoaderConfig } from "../loader/SoulmineLoaderConfig";
import type {
    LauncherGlobalConfig,
    LauncherGlobalConfigPatch,
    LauncherLoaderConfig,
    LauncherSceneTransitionConfig,
} from "./LauncherRuntimePort";

function finiteInRange(value: unknown, fallback: number, min: number, max: number) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback;
}

function createLauncherLoaderConfig(raw?: Partial<LauncherLoaderConfig> | null): LauncherLoaderConfig {
    const { presetTransition: _presetTransition, ...loader } = createSoulmineLoaderConfig(raw as any);
    return loader;
}

const SCENE_TRANSITION_DEFAULTS: LauncherSceneTransitionConfig = {
    enabled: true,
    minimumCoverMs: 140,
    snapshotScale: 0.75,
    maxDpr: 1.25,
};

export function createLauncherGlobalConfig(raw?: Partial<LauncherGlobalConfig> | null): LauncherGlobalConfig {
    const source = raw ?? {};
    const sceneTransition = source.sceneTransition ?? {} as LauncherSceneTransitionConfig;
    return {
        loader: createLauncherLoaderConfig(source.loader),
        sceneTransition: {
            enabled: sceneTransition.enabled !== false,
            minimumCoverMs: finiteInRange(
                sceneTransition.minimumCoverMs,
                SCENE_TRANSITION_DEFAULTS.minimumCoverMs,
                0,
                10000,
            ),
            snapshotScale: finiteInRange(
                sceneTransition.snapshotScale,
                SCENE_TRANSITION_DEFAULTS.snapshotScale,
                0.25,
                1,
            ),
            maxDpr: finiteInRange(
                sceneTransition.maxDpr,
                SCENE_TRANSITION_DEFAULTS.maxDpr,
                0.5,
                3,
            ),
        },
    };
}

export const LAUNCHER_GLOBAL_CONFIG_DEFAULTS = createLauncherGlobalConfig();

export function mergeLauncherGlobalConfig(
    current: LauncherGlobalConfig,
    patch: LauncherGlobalConfigPatch,
): LauncherGlobalConfig {
    const loaderPatch = patch.loader ?? {};
    const transitionPatch = loaderPatch.transition ?? {};
    const windPatch = transitionPatch.windDissolve ?? {};
    return createLauncherGlobalConfig({
        loader: {
            ...current.loader,
            ...loaderPatch,
            transition: {
                ...current.loader.transition,
                ...transitionPatch,
                windDissolve: {
                    ...current.loader.transition.windDissolve,
                    ...windPatch,
                },
            },
        },
        sceneTransition: {
            ...current.sceneTransition,
            ...(patch.sceneTransition ?? {}),
        },
    });
}

