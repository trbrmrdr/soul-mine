import { Vector3 } from "three";
import { Pane } from "tweakpane";
import SS from "../helper/SS_localStorage";
import S from "../helper/S_Cookies";
import TweakpaneStateManager, {
    TWEAKPANE_PANE_WIDTH_STORAGE_KEY,
    TWEAKPANE_STATE_STORAGE_KEY,
} from "@soulmine/tp-menu/tweakpane/TweakpaneStateManager";
import {
    addProjectResetButton,
    registerTweakpanePane,
    unregisterTweakpanePane,
} from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { registerTPMenuEssentials } from "@soulmine/tp-menu/tweakpane/TweakpaneEssentials";
import ProjectSettingsManager, {
    type ProjectSaveSlotStatesListener,
    type ProjectSettingsHost,
} from "@soulmine/tp-menu/settings/ProjectSettingsManager";
import {
    deleteSoulmineSiteData,
    getSoulmineKnownStorageNamespaces,
    getSoulmineProjectSettingsPlatform,
    registerSoulmineProjectStorageNamespaces,
} from "./settings/SoulmineProjectSettingsPlatform";
import { registerAgentProfileHost } from "./settings/AgentSessionProfile";
import type {
    ProjectSaveCatalog,
    ProjectSaveSnapshot,
    ProjectSaveSnapshotPrepare,
    ProjectSaveSnapshotValidationPolicy,
} from "@soulmine/tp-menu/settings/ProjectSaveCatalog";
import { isProjectSaveServiceKey } from "@soulmine/tp-menu/settings/ProjectSaveCatalog";
import inputExclusionRegistry from "./input/InputExclusionRegistry";
import {
    normalizeTouchControlsConfig,
    TOUCH_CONTROLS_CONFIG_DEFAULTS,
} from "./input/TouchControlsConfig";
import { createHandTrackingSystemConfig } from "./input/hand/HandTrackingSettings";
import {
    applySoulmineLoaderConfigToDocument,
    createSoulmineLoaderConfig,
} from "./loader/SoulmineLoaderConfig";

import "./tweakpane/SoulmineTweakpaneCategoryLocaleRu";
import "@soulmine/tp-menu/styles";

declare const __SOULMINE_BUILD_STAMP__: string;

const RELEASE_SETTINGS_REVISION_KEY = "__release_settings_revision__";

export default class BaseOptions {

    static name_versiones = null
    static display_name_versiones = null
    static mainKey = null;
    static projectSaveCatalogLoader: (() => ProjectSaveCatalog) | null = null;
    static projectSaveDirectoryPath: string | null = null;
    static projectSaveSnapshotPrepare: ProjectSaveSnapshotPrepare | null = null;
    static projectSaveValidationPolicy: ProjectSaveSnapshotValidationPolicy = {
        requiredKeys: [{
            key: "base",
            label: "full base settings",
            valueType: "json-object",
        }],
    };
    static projectStorageNamespaces: string[] = [];
    static siteDataDeleteTitle = "Delete all Soulmine data";
    static _projectSaveWorkingCopyCaptureEnabled = false;
    static _projectSaveWorkingCopyCaptureSuspendDepth = 0;

    static hasDebug = false
    static hasLocal = location.host.includes("localhost")
    static gui: Pane
    static tweakpaneStateManager = null
    static _guiPointerActive = false
    static _guiInteractionCleanup: (() => void) | null = null
    static characterConfigId: string | null = null
    static preferCharacterSeedForNewKeys = false
    static readonly characterConfigStorageKey = "character_skin"
    static readonly isolatedCharacterScopedStorageKeys = new Set<string>()
    static readonly characterScopedStorageKeys = new Set<string>([
        "confHero",
        "confCamera",
        "hero_confModel",
        "hero_light_param",
        "hero_actor_profile",
        "character_animation_config",
        "hero_auto_motion",
        "bird_performance_details_config",
    ])

    static camera = null
    static cubicbezier = null

    static base: any = {
        hasOrthographicCamera: true,
        secondViewScale: 0.25,
        scaleResolution: 1,
        renderQuality: {
            pixelRatioMode: "auto",
            pixelRatio: 1,
            maxPixelRatio: 2,
        },
        assetPreload: {
            enabled: false,
            mobile: false,
            characters: true,
            creatures: true,
            trees: true,
        },

        cameraOrto: {
            zoom: 4,
            position: new Vector3(0, 0, 100),
        },

        cameraPersp: {
            position: new Vector3(0, 0, 100),
            rotation: new Vector3(),
            target: new Vector3(0, 0, 0),
            targetOrbit: new Vector3(0, 0, 0),
        },

        speed: 10,

        developmentCamera: {
            enabled: false,
            followActor: true,
            captureInput: true,
            speed: 10,
            boost: 6,
            focusOnEnable: false,
            verticalAxis: "world",
        },

        debugDraw: {
            line_w: 1,
            vec_scale: 1,
            circle_s: 1,
            show_axes: false,
            show_grid: true,
            show_axis_lines: true,
            axes_size: 5,
        },

        renderLifecycle: {
            pauseWhenHidden: true,
            pauseWhenBlurred: true,
        },

        loader: createSoulmineLoaderConfig(),
        touchControls: { ...TOUCH_CONTROLS_CONFIG_DEFAULTS },
        handTracking: createHandTrackingSystemConfig(),

        objectColor: '#93deea',
        backColor: '#928282',
    }

    static ambLight = {
        enabled: true,
        color: '#ffffff',
        intensity: 0.4
    }

    static getBuildDisplayStamp() {
        if (typeof __SOULMINE_BUILD_STAMP__ === "string") {
            return __SOULMINE_BUILD_STAMP__;
        }
        return "";
    }

    static getPaneTitle() {
        const stableName = String(this.display_name_versiones || this.name_versiones || "");
        const buildStamp = this.getBuildDisplayStamp();
        if (!buildStamp) return stableName;
        return `${stableName} · ${buildStamp}`;
    }

    static getProjectSettingsLabel() {
        return String(this.display_name_versiones || this.name_versiones || this.mainKey || "Project");
    }

    static getProjectStorageNamespaces() {
        return Array.from(new Set([
            String(this.mainKey || ""),
            ...this.projectStorageNamespaces,
        ].filter(Boolean)));
    }

    static configureProjectSaveTarget({
        catalogLoader,
        directoryPath,
        prepareSnapshot = null,
    }: {
        catalogLoader: () => ProjectSaveCatalog;
        directoryPath: string;
        prepareSnapshot?: ProjectSaveSnapshotPrepare | null;
    }) {
        this.projectSaveCatalogLoader = catalogLoader;
        this.projectSaveDirectoryPath = directoryPath;
        this.projectSaveSnapshotPrepare = prepareSnapshot;
    }

    static getProjectSaveCatalog(): ProjectSaveCatalog {
        if (this.projectSaveCatalogLoader) return this.projectSaveCatalogLoader();

        return {
            directoryPath: this.getProjectSaveDirectoryPath(),
            defaultId: "00-code-defaults",
            entries: [{
                id: "00-code-defaults",
                fileName: null,
                label: "00 · Code defaults",
                isDefault: true,
                isVirtual: true,
                load: () => null,
            }],
        };
    }

    static getProjectSaveDirectoryPath() {
        return String(this.projectSaveDirectoryPath || "").trim() || "src/projects/<project>/saves";
    }

    static getBundledProjectDefaults(
        catalog: ProjectSaveCatalog = this.getProjectSaveCatalog(),
    ): Record<string, any> | null {
        const entry = catalog.entries.find((candidate) => candidate.id === catalog.defaultId);
        if (!entry) throw new Error(`Missing Project Save default for ${this.getProjectSettingsLabel()}`);
        const loaded = entry.load();
        if (loaded == null) return null;
        const defaults = ProjectSettingsManager.prepareSnapshotForHost(
            this.getProjectSettingsHost(),
            loaded,
            entry.id,
        );
        return defaults;
    }

    static seedBundledProjectDefaults() {
        const catalog = this.getProjectSaveCatalog();
        const defaults = this.getBundledProjectDefaults(catalog);
        if (defaults) this.writeLocalStorage(defaults);
        ProjectSettingsManager.markProjectSaveApplied(
            this.getProjectSettingsHost(),
            catalog.defaultId,
        );
        return defaults;
    }

    private static getProjectSettingsHost(): ProjectSettingsHost {
        return {
            label: this.getProjectSettingsLabel(),
            namespace: String(this.mainKey || ""),
            knownNamespaces: getSoulmineKnownStorageNamespaces(
                this.getProjectStorageNamespaces(),
            ),
            platform: getSoulmineProjectSettingsPlatform(),
            getSaveCatalog: () => this.getProjectSaveCatalog(),
            prepareSnapshot: this.projectSaveSnapshotPrepare,
            validationPolicy: this.projectSaveValidationPolicy,
            releaseSettingsRevision: this.getReleaseSettingsRevision(),
        };
    }

    static restoreProjectDefaults() {
        return ProjectSettingsManager.restoreProjectDefaults(this.getProjectSettingsHost());
    }

    static getProjectSaveSnapshot(saveId: string) {
        return ProjectSettingsManager.getProjectSaveSnapshot(this.getProjectSettingsHost(), saveId);
    }

    static importProjectJson(value: unknown): Promise<boolean> {
        return ProjectSettingsManager.importProjectJson(
            this.getProjectSettingsHost(),
            value,
        );
    }

    static commitLiveProjectSave(saveId: string | null, snapshot: ProjectSaveSnapshot) {
        return ProjectSettingsManager.commitLiveProjectSave(
            this.getProjectSettingsHost(),
            saveId,
            snapshot,
        );
    }

    static getAppliedProjectSaveId() {
        return ProjectSettingsManager.getAppliedProjectSaveId(this.getProjectSettingsHost());
    }

    static captureAppliedProjectSaveWorkingCopy() {
        if (this._projectSaveWorkingCopyCaptureSuspendDepth > 0) return false;
        return ProjectSettingsManager.captureAppliedProjectSaveWorkingCopy(
            this.getProjectSettingsHost(),
        );
    }

    static setProjectSaveWorkingCopyCaptureSuspended(suspended: boolean) {
        this._projectSaveWorkingCopyCaptureSuspendDepth = suspended
            ? this._projectSaveWorkingCopyCaptureSuspendDepth + 1
            : Math.max(0, this._projectSaveWorkingCopyCaptureSuspendDepth - 1);
    }

    static getProjectSaveSlotStates() {
        return ProjectSettingsManager.getProjectSaveSlotStates(this.getProjectSettingsHost());
    }

    static subscribeProjectSaveSlotStates(listener: ProjectSaveSlotStatesListener) {
        return ProjectSettingsManager.subscribeProjectSaveSlotStates(
            this.getProjectSettingsHost(),
            listener,
        );
    }

    static deleteSiteData() {
        return deleteSoulmineSiteData();
    }

    static init(force_clear = false, init_data_cb = () => { this.clearCache(true); }): any {
        this._projectSaveWorkingCopyCaptureEnabled = false;
        this._projectSaveWorkingCopyCaptureSuspendDepth = 0;
        this.disposeGui();
        registerSoulmineProjectStorageNamespaces(this.getProjectStorageNamespaces());
        const hasProjectStorage = this.Get("base", null) != null;
        const releaseSettingsRevision = this.getReleaseSettingsRevision();
        const shouldResetReleaseSettings = this.shouldResetReleaseSettings(releaseSettingsRevision);
        const shouldResetProject = (
            force_clear ||
            shouldResetReleaseSettings ||
            !hasProjectStorage ||
            this.SGet("versionName", true) == true ||
            this.SGet("versionName", this.name_versiones) !== this.name_versiones
        );
        if (shouldResetProject) {
            init_data_cb();
            if (shouldResetReleaseSettings) {
                // Проектный обработчик сохраняет подготовку (например профиль птицы),
                // затем общий слой гарантированно чистит псевдонимы и пространства персонажей.
                this.getProjectStorageNamespaces().forEach((namespace) => this.clearCache(true, namespace));
            }
            this.seedBundledProjectDefaults();
        }

        this.SSet("versionName", this.name_versiones);
        // Agent-профиль (?agent_profile=): регистрируем namespace-хост.
        // Профиль применяется, когда готовы и хост, и загруженный JSON —
        // в любом порядке (init может идти и до, и после fetch профиля).
        registerAgentProfileHost({
            namespace: String(this.mainKey || ""),
            read: (key, def) => this.Get(key, def),
            write: (key, value) => this.Set(key, value),
            resetAndSeed: () => {
                this.clearCache(true);
                this.seedBundledProjectDefaults();
            },
            refresh: () => {
                this.base = this.Read("base", this.base, true);
                this.ambLight = this.Read("ambLight", this.ambLight, true);
                this.normalizeBaseRuntimeConfig();
            },
        });
        this.base = this.Read("base", this.base, true);
        this.ambLight = this.Read("ambLight", this.ambLight, true);
        this.normalizeBaseRuntimeConfig();
        this.Set('base', this.base);
        this.Set('ambLight', this.ambLight);
        if (releaseSettingsRevision) {
            this.Set(RELEASE_SETTINGS_REVISION_KEY, releaseSettingsRevision);
        }
        applySoulmineLoaderConfigToDocument(this.base.loader);

        this.hasDebug = this.SGet('hasDebug', this.hasLocal, true);

        this.gui = new Pane({ title: this.getPaneTitle(), expanded: this.SGet("expanded", this.hasDebug) })
        registerTPMenuEssentials(this.gui);
        registerTweakpanePane(this.gui);
        addProjectResetButton({
            pane: this.gui,
            onReset: () => this.restoreProjectDefaults(),
        });
        this.bindGuiInteractionTracking();
        const tweakpaneStateNamespace = String(this.mainKey || this.name_versiones || "default");
        this.tweakpaneStateManager = TweakpaneStateManager.attach(this.gui, {
            namespace: tweakpaneStateNamespace,
            // Fold/tab/editor state belongs to the project UI. Character changes
            // during runtime must not redirect later writes to another namespace.
            read: () => SS.Get(TWEAKPANE_STATE_STORAGE_KEY, null, tweakpaneStateNamespace),
            write: (state) => SS.Set(TWEAKPANE_STATE_STORAGE_KEY, state, tweakpaneStateNamespace),
            getProjectSaveSnapshot: () => this.getSaves(),
            initialPaneWidth: this.readProjectPaneWidth(),
            onPaneWidthChange: (width) => {
                SS.Set(TWEAKPANE_PANE_WIDTH_STORAGE_KEY, width, this.mainKey);
            },
        });


        // console.log("init", this.hasDebug)
        // this.hasDebug = true;
        if (this.hasDebug) {
            // setDebugMode(process.env.PRODUCTION == false);
            this.setDebugMode(true, true);
            // setDebugMode();
        } else {
            this.setDebugMode(false, true);
        }
        this._projectSaveWorkingCopyCaptureEnabled = true;
        try {
            ProjectSettingsManager.captureAppliedProjectSaveWorkingCopy(
                this.getProjectSettingsHost(),
                { assumeClean: shouldResetProject },
            );
        } catch (error) {
            console.warn("[ProjectSettings] Cannot initialize Project Save working copy", error);
        }
        return this;
    }

    static disposeGui() {
        this._guiInteractionCleanup?.();
        this._guiInteractionCleanup = null;
        this._guiPointerActive = false;
        this.tweakpaneStateManager?.dispose?.();
        this.tweakpaneStateManager = null;
        unregisterTweakpanePane(this.gui);
        this.gui?.dispose?.();
        this.gui = null;
    }

    private static readProjectPaneWidth() {
        const width = Number(SS.Get(TWEAKPANE_PANE_WIDTH_STORAGE_KEY, null, this.mainKey));
        return Number.isFinite(width) && width > 0 ? width : null;
    }

    static normalizeBaseRuntimeConfig() {
        const base = this.base ?? {};
        const defaultMaxPixelRatio = this.getDefaultMaxPixelRatio();

        if (!this.base.debugDraw || typeof this.base.debugDraw !== "object") {
            this.base.debugDraw = {
                line_w: 1,
                vec_scale: 1,
                circle_s: 1,
            };
        }
        this.base.debugDraw.line_w = Math.max(0.05, Number(this.base.debugDraw.line_w) || 1);
        const vectorScale = Number(this.base.debugDraw.vec_scale);
        // Ноль — валидный способ полностью скрыть длины debug-векторов. `|| 1`
        // ломал сохранённое значение после reload и расходился с DebugGizmoHost.
        this.base.debugDraw.vec_scale = Number.isFinite(vectorScale)
            ? Math.max(0, vectorScale)
            : 1;
        this.base.debugDraw.circle_s = Math.max(0.05, Number(this.base.debugDraw.circle_s) || 1);
        this.base.debugDraw.show_axes = this.base.debugDraw.show_axes === true;
        this.base.debugDraw.show_grid = this.base.debugDraw.show_grid !== false;
        this.base.debugDraw.show_axis_lines = this.base.debugDraw.show_axis_lines !== false;
        this.base.debugDraw.axes_size = Math.max(0.01, Number(this.base.debugDraw.axes_size) || 5);

        if (!base.developmentCamera || typeof base.developmentCamera !== "object") {
            base.developmentCamera = {};
        }
        const developmentCamera = base.developmentCamera;
        developmentCamera.enabled = developmentCamera.enabled === true;
        developmentCamera.followActor = developmentCamera.followActor !== false;
        developmentCamera.captureInput = developmentCamera.captureInput !== false;
        developmentCamera.speed = Math.max(0.01, Number(developmentCamera.speed) || Number(base.speed) || 10);
        // boost≤1 — «мёртвое» значение (Shift ничего не ускоряет): считаем его
        // незаданным и мигрируем на текущий default, чтобы старые сейвы получили буст.
        const developmentCameraBoost = Number(developmentCamera.boost) || 0;
        developmentCamera.boost = developmentCameraBoost > 1 ? developmentCameraBoost : 6;
        developmentCamera.focusOnEnable = developmentCamera.focusOnEnable === true;
        developmentCamera.verticalAxis = ["world", "cameraUp", "actorUp"].includes(developmentCamera.verticalAxis)
            ? developmentCamera.verticalAxis
            : "world";
        base.speed = developmentCamera.speed;

        if (!base.renderQuality || typeof base.renderQuality !== "object") {
            base.renderQuality = {};
        }
        const renderQuality = base.renderQuality;
        renderQuality.pixelRatioMode = renderQuality.pixelRatioMode === "manual" ? "manual" : "auto";
        renderQuality.pixelRatio = Math.max(0.5, Math.min(3, Number(renderQuality.pixelRatio) || 1));
        renderQuality.maxPixelRatio = Math.max(0.5, Math.min(3, Number(renderQuality.maxPixelRatio) || defaultMaxPixelRatio));
        base.scaleResolution = Math.max(0.15, Math.min(4, Number(base.scaleResolution) || 1));

        if (!base.assetPreload || typeof base.assetPreload !== "object") {
            base.assetPreload = {};
        }
        base.assetPreload.enabled = base.assetPreload.enabled === true;
        base.assetPreload.mobile = base.assetPreload.mobile === true;
        base.assetPreload.characters = base.assetPreload.characters !== false;
        base.assetPreload.creatures = base.assetPreload.creatures !== false;
        base.assetPreload.trees = base.assetPreload.trees !== false;

        if (!base.renderLifecycle || typeof base.renderLifecycle !== "object") {
            base.renderLifecycle = {};
        }
        base.renderLifecycle.pauseWhenHidden = base.renderLifecycle.pauseWhenHidden !== false;
        base.renderLifecycle.pauseWhenBlurred = base.renderLifecycle.pauseWhenBlurred !== false;

        base.loader = createSoulmineLoaderConfig(base.loader);
        base.touchControls = normalizeTouchControlsConfig(base.touchControls);
        // Camera permission and live control are session-scoped. Visual, detector,
        // gesture and joystick calibration remain persisted in the project config.
        base.handTracking = createHandTrackingSystemConfig(base.handTracking, true);
    }

    static getReleaseSettingsRevision() {
        if (typeof window === "undefined") return null;
        const revision = String((window as any).__SOULMINE_RELEASE__?.settingsRevision || "");
        return /^v[1-9]\d*$/.test(revision) ? revision : null;
    }

    static shouldResetReleaseSettings(revision = this.getReleaseSettingsRevision()) {
        if (!revision) return false;
        // v1 — безопасная baseline-ревизия: при установке механизма она только
        // запоминается и не уничтожает существующие пользовательские настройки.
        if (Number(revision.slice(1)) <= 1) return false;
        return String(this.Get(RELEASE_SETTINGS_REVISION_KEY, "") || "") !== revision;
    }

    static getDefaultMaxPixelRatio() {
        const userAgent = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
        return /iPhone|iPad|iPod|Android|Mobile/i.test(userAgent) ? 1 : 2;
    }


    static saveBase(guiRefresh = false) {

        this.Set('base', this.base);
        this.Set('ambLight', this.ambLight);
        this.SSet("expanded", this.gui?.expanded == true);
        this.SSet('hasDebug', this.hasDebug, true);
        this.tweakpaneStateManager?.flush?.();
        if (guiRefresh) this.gui.refresh();
    }

    static setDebugMode(enable: boolean = this.hasDebug, notSave = false) {
        if (this.hasDebug == enable) return;
        
        this.hasDebug = enable;
        if (!notSave) this.saveBase();
        // options.gui.hidden = enable == false;
        if (this.gui) this.gui.expanded = enable;
    }

    static SGet(key, defVal: any = null, global = false) {
        return S.Get(key, defVal, global ? null : this.getStorageMainKey(key));
    }
    static SSet(key: any, defVal: any, global = false) {
        return S.Set(key, defVal, global ? null : this.getStorageMainKey(key));
    }

    static Set(key, val: any, global = false) {
        const result = SS.Set(key, val, global ? null : this.getStorageMainKey(key));
        if (
            !global
            && this._projectSaveWorkingCopyCaptureEnabled
            && this._projectSaveWorkingCopyCaptureSuspendDepth === 0
            && !isProjectSaveServiceKey(String(key || ""))
        ) {
            ProjectSettingsManager.notifyProjectSaveStorageMutation(this.getProjectSettingsHost());
        }
        return result;
    }
    static Get(key, val: any, global = false) {
        return SS.Get(key, val, global ? null : this.getStorageMainKey(key))
    }
    static Read(key: string, defObj: Object, resave = false, global = false): any {
        return SS.Read(key, defObj, resave, global ? null : this.getStorageMainKey(key))
    }
    static writeLocalStorage(data) {
        SS.writeLocalStorage(data, this.mainKey);
        if (
            this._projectSaveWorkingCopyCaptureEnabled
            && this._projectSaveWorkingCopyCaptureSuspendDepth === 0
        ) {
            ProjectSettingsManager.notifyProjectSaveStorageMutation(this.getProjectSettingsHost());
        }
    }
    static getSaves() {
        return ProjectSettingsManager.getCurrentProjectSaveSnapshot(this.getProjectSettingsHost());
    }

    static getCharacterConfigId(defaultId = "bird") {
        if (this.characterConfigId) return this.characterConfigId;
        return String(SS.Get(this.characterConfigStorageKey, defaultId, this.mainKey) || defaultId);
    }

    static useCharacterConfig(id: string, seed: Record<string, any> = {}) {
        const nextId = this.normalizeCharacterConfigId(id);
        this.seedCharacterConfig(nextId, seed);
        this.characterConfigId = nextId;
        SS.Set(this.characterConfigStorageKey, nextId, this.mainKey);
        return nextId;
    }

    /** Выбирает namespace, уже целиком записанный атомарным Project Save commit. */
    static activateCommittedCharacterConfig(id: string) {
        const nextId = this.normalizeCharacterConfigId(id);
        this.characterConfigId = nextId;
        return nextId;
    }

    static getStorageMainKey(key: string) {
        if (!this.characterConfigId || !this.characterScopedStorageKeys.has(String(key))) {
            return this.mainKey;
        }
        return this.getCharacterStorageMainKey(this.characterConfigId);
    }

    static getCharacterStorageMainKey(id = this.characterConfigId || "bird") {
        return `${this.mainKey}-character-${this.normalizeCharacterConfigId(id)}`;
    }

    private static normalizeCharacterConfigId(id: string) {
        const raw = String(id || "bird").trim().toLowerCase();
        return raw.replace(/[^a-z0-9_-]+/g, "_") || "bird";
    }

    private static seedCharacterConfig(id: string, seed: Record<string, any> = {}) {
        const targetMainKey = this.getCharacterStorageMainKey(id);
        const keys = new Set<string>([
            ...Array.from(this.characterScopedStorageKeys),
            ...Object.keys(seed),
        ]);

        keys.forEach((key) => {
            if (this.hasLocalStorageKey(key, targetMainKey)) return;

            if (this.isolatedCharacterScopedStorageKeys.has(key)) {
                if (Object.prototype.hasOwnProperty.call(seed, key)) {
                    SS.Set(key, seed[key], targetMainKey);
                }
                return;
            }

            if (
                this.preferCharacterSeedForNewKeys
                && Object.prototype.hasOwnProperty.call(seed, key)
            ) {
                SS.Set(key, seed[key], targetMainKey);
                return;
            }

            const activeMainKey = this.characterConfigId
                ? this.getCharacterStorageMainKey(this.characterConfigId)
                : null;
            const activeValue = activeMainKey && activeMainKey !== targetMainKey
                ? this.getRawLocalStorageValue(key, activeMainKey)
                : null;
            if (activeValue != null) {
                this.setSeededRawLocalStorageValue(key, activeValue, seed, targetMainKey);
                return;
            }

            const baseValue = this.getRawLocalStorageValue(key, this.mainKey);
            if (baseValue != null) {
                this.setSeededRawLocalStorageValue(key, baseValue, seed, targetMainKey);
                return;
            }

            if (Object.prototype.hasOwnProperty.call(seed, key)) {
                SS.Set(key, seed[key], targetMainKey);
            }
        });
    }

    private static makeStorageKey(key: string, mainKey = this.mainKey) {
        return mainKey ? `${mainKey}-${key}` : key;
    }

    private static hasLocalStorageKey(key: string, mainKey = this.mainKey) {
        return localStorage.getItem(this.makeStorageKey(key, mainKey)) !== null;
    }

    private static getRawLocalStorageValue(key: string, mainKey = this.mainKey) {
        return localStorage.getItem(this.makeStorageKey(key, mainKey));
    }

    private static setRawLocalStorageValue(key: string, value: string, mainKey = this.mainKey) {
        localStorage.setItem(this.makeStorageKey(key, mainKey), value);
    }

    private static setSeededRawLocalStorageValue(
        key: string,
        inheritedRawValue: string,
        seed: Record<string, any>,
        mainKey = this.mainKey,
    ) {
        if (!Object.prototype.hasOwnProperty.call(seed, key)) {
            this.setRawLocalStorageValue(key, inheritedRawValue, mainKey);
            return;
        }

        const inheritedValue = this.parseRawLocalStorageValue(inheritedRawValue);
        if (inheritedValue == null) {
            SS.Set(key, seed[key], mainKey);
            return;
        }

        SS.Set(key, this.deepMergeSeed(inheritedValue, seed[key]), mainKey);
    }

    private static parseRawLocalStorageValue(value: string) {
        try {
            return JSON.parse(value);
        } catch (err) {
            return value;
        }
    }

    private static isPlainObject(value: any): boolean {
        if (value == null || typeof value !== "object" || Array.isArray(value)) return false;
        const proto = Object.getPrototypeOf(value);
        return proto === Object.prototype || proto === null;
    }

    private static deepMergeSeed(base: any, seed: any): any {
        if (!this.isPlainObject(base) || !this.isPlainObject(seed)) {
            return seed;
        }

        const out = { ...base };
        Object.keys(seed).forEach((key) => {
            out[key] = this.deepMergeSeed(base[key], seed[key]);
        });
        return out;
    }

    static clearCache(force: boolean = false, mainKey = this.mainKey) {
        if (!force) {
            if (!confirm("очистить данные?")) return false;
            if (confirm("Удалить и localStorage или только Cookies?")) {
                SS.clearLocalStorage(mainKey);
            }
        } else {
            SS.clearLocalStorage(mainKey);
        }
        S.clear(mainKey)

        return true;
    }

    static isGuiTarget(target: EventTarget | null) {
        const guiRoot = this.gui?.element;
        const inTweakpane = !!guiRoot && target instanceof Node && guiRoot.contains(target);
        return inTweakpane || inputExclusionRegistry.contains(target);
    }

    static isGuiFocused() {
        return this.isGuiTarget(document.activeElement);
    }

    static isGuiInteracting(target: EventTarget | null = null) {
        return this._guiPointerActive || this.isGuiTarget(target) || this.isGuiFocused();
    }

    static bindGuiInteractionTracking() {
        this._guiInteractionCleanup?.();
        this._guiInteractionCleanup = null;
        this._guiPointerActive = false;

        const guiRoot = this.gui?.element;
        if (!guiRoot) return;

        const owner = this;
        const onPointerStart = (event: Event) => {
            if (!owner.isGuiTarget(event.target)) return;
            owner._guiPointerActive = true;
        };
        const onPointerEnd = () => {
            owner._guiPointerActive = false;
        };
        const onVisibilityChange = () => {
            if (document.visibilityState !== "visible") {
                owner._guiPointerActive = false;
            }
        };

        guiRoot.addEventListener("pointerdown", onPointerStart, true);
        guiRoot.addEventListener("mousedown", onPointerStart, true);
        guiRoot.addEventListener("touchstart", onPointerStart, true);

        window.addEventListener("pointerup", onPointerEnd, true);
        window.addEventListener("mouseup", onPointerEnd, true);
        window.addEventListener("touchend", onPointerEnd, true);
        window.addEventListener("touchcancel", onPointerEnd, true);
        window.addEventListener("blur", onPointerEnd);
        document.addEventListener("visibilitychange", onVisibilityChange);

        this._guiInteractionCleanup = () => {
            guiRoot.removeEventListener("pointerdown", onPointerStart, true);
            guiRoot.removeEventListener("mousedown", onPointerStart, true);
            guiRoot.removeEventListener("touchstart", onPointerStart, true);

            window.removeEventListener("pointerup", onPointerEnd, true);
            window.removeEventListener("mouseup", onPointerEnd, true);
            window.removeEventListener("touchend", onPointerEnd, true);
            window.removeEventListener("touchcancel", onPointerEnd, true);
            window.removeEventListener("blur", onPointerEnd);
            document.removeEventListener("visibilitychange", onVisibilityChange);
        };
    }
}
