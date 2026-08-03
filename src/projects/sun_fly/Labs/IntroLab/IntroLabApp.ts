import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";
import type { FolderApi } from "tweakpane";

import { PageRenderLifecycleController } from "../../../../base/render/PageRenderLifecycleController";
import options from "../../options";
import AssetLoader_sf from "../../AssetLoader_sf";
import { CharacterProfiles, getCharacterProfile } from "../../Components/Characters/CharacterProfiles";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableBinding, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import { ProjectRuntimeTools } from "@soulmine/tp-menu/tweakpane/ProjectRuntimeTools";
import { SimTimeline, SimTimelineConfig } from "../../Debug/SimTimeline";
import {
    INTRO_EASE_OPTIONS,
    INTRO_LINE_MODES,
    INTRO_MOUNT_SOURCE_MODES,
    INTRO_PHASE_NAMES,
    INTRO_POSE_CENTER_MODES,
    INTRO_LAB_LIMITS,
    IntroEaseName,
    IntroLabConfig,
    IntroPhaseName,
    clamp01,
    createIntroLabDefaults,
    getIntroPhaseInfo,
    getIntroPhaseProgressByName,
    normalizeIntroLabConfig,
    smoothstep01,
} from "./IntroLabConfig";
import {
    INTRO_DEBUG_INFO,
    INTRO_DEBUG_MONITORS,
    INTRO_MODEL_DEBUG_LEGEND,
    INTRO_LINES_INFO,
    INTRO_MODEL_INFO,
    INTRO_MOTION_INFO,
    INTRO_PHASES_INFO,
    INTRO_PHASE_MONITORS,
    INTRO_PHASE_DEBUG_LEGEND,
    INTRO_POINTS_DEBUG_LEGEND,
    INTRO_POINTS_INFO,
    INTRO_SCENE_INFO,
} from "./IntroLabGuiMeta";
import { createIntroCharacterPose } from "./IntroCharacterPose";
import {
    INTRO_LAB_SAVE_DIRECTORY,
    loadIntroLabProjectSaveCatalog,
} from "./saves/ProjectSaveCatalog";
import { resolveIntroCharacterMount } from "./IntroCharacterMountResolver";
import { IntroCharacterTargetSampler, IntroTargetSet } from "./IntroCharacterTargetSampler";
import { IntroModelReveal } from "./IntroModelReveal";
import { IntroParticleMorphSystem } from "./IntroParticleMorphSystem";

const LAB_STORAGE_KEY = "Sun-Flye-IntroLab";
const LAB_VERSION = "intro lab 0.1";
const CONFIG_KEY = "intro_lab_config";
const TIMELINE_KEY = "intro_lab_timeline";
const VIEW_STATE_KEY = "intro_lab_view_state";
const LAB_BACK_COLOR = "#000000";

type LabViewState = {
    cameraPosition: { x: number; y: number; z: number; };
    controlsTarget: { x: number; y: number; z: number; };
};

type IntroIntervalInput = {
    min: number;
    max: number;
};

type IntroSelectedPhaseEditor = {
    enabled: boolean;
    interval: IntroIntervalInput;
    ease: IntroEaseName;
    pointSize: IntroIntervalInput;
    boundsStart: { x: number; y: number; z: number; };
    boundsEnd: { x: number; y: number; z: number; };
    randomness: number;
    pulseStrength: number;
    pulseSpeed: number;
};

export class IntroLabApp {
    private readonly _canvas: HTMLCanvasElement;
    private readonly _info: HTMLElement | null;
    private readonly _renderer: THREE.WebGLRenderer;
    private readonly _scene = new THREE.Scene();
    private readonly _camera = new THREE.PerspectiveCamera(62, 1, 0.01, 200);
    private readonly _clock = new THREE.Clock(true);
    private readonly _controls: OrbitControls;
    private readonly _config: IntroLabConfig;
    private readonly _timelineConfig: SimTimelineConfig;
    private readonly _timeline: SimTimeline;
    private readonly _sampler = new IntroCharacterTargetSampler();
    private readonly _particles = new IntroParticleMorphSystem();
    private readonly _reveal = new IntroModelReveal();
    private readonly _runtimeTools = new ProjectRuntimeTools(options);
    private readonly _phaseModel = {
        phase: "origin",
        phase_t: 0,
        t01: 0,
        points: 0,
        sim_t: 0,
        mountSource: "",
        mountPosition: "",
        mountRotation: "",
        mountScale: "",
        revealClip: "",
        mountSourceMode: "",
        poseCenterMode: "",
        samplingWarning: "",
        revealPoseWarning: "",
    };

    private _sourceScene: THREE.Object3D | null = null;
    private _sourceAnimations: THREE.AnimationClip[] = [];
    private _targetSet: IntroTargetSet | null = null;
    private _loadToken = 0;
    private _loadingCharacterId: string | null = null;
    private _lastPhaseName = "";
    private _rebuildTimer: number | null = null;
    private _rafId: number | null = null;
    private readonly _renderLifecycle = new PageRenderLifecycleController({
        pause: () => this._pauseRenderLoop(),
        resume: () => this._resumeRenderLoop(),
    });
    private _lastStateSaveAt = -1;
    private _lastSavedStateKey = "";
    private _phaseIntervalInputs!: Record<IntroPhaseName, IntroIntervalInput>;
    private _selectedPhaseEditor!: IntroSelectedPhaseEditor;

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        this._canvas = canvas;
        this._info = info;

        this._configureOptions();

        this._config = options.Read(CONFIG_KEY, createIntroLabDefaults(), true);
        normalizeIntroLabConfig(this._config, Object.keys(CharacterProfiles));
        options.Set(CONFIG_KEY, this._config);
        this._phaseIntervalInputs = this._createPhaseIntervalInputs();
        this._selectedPhaseEditor = this._createSelectedPhaseEditor();
        this._syncPhaseIntervalInputsFromConfig();
        this._syncSelectedPhaseEditorFromConfig();

        this._timelineConfig = options.Read(TIMELINE_KEY, this._getDefaultTimelineConfig(), true);
        this._timeline = new SimTimeline(this._timelineConfig);
        this._timeline.normalizeConfig();
        this._timelineConfig.ui_seek_min = 0;
        this._timelineConfig.ui_seek_max = this._config.duration;

        this._renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
        });
        this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this._renderer.outputColorSpace = THREE.SRGBColorSpace;

        this._scene.background = new THREE.Color(LAB_BACK_COLOR);

        this._camera.position.set(0, 1.1, 7.2);
        this._camera.lookAt(0, 0.2, 0);
        this._controls = new OrbitControls(this._camera, canvas);
        this._controls.target.set(0, 0.2, 0);
        this._controls.enableDamping = true;
        this._controls.dampingFactor = 0.08;
        this._applyViewState(options.Read(VIEW_STATE_KEY, this._getDefaultViewState(), true));

        // Мягкий свет только ради читаемости ghost-модели; точки additive и света не требуют.
        this._scene.add(new THREE.AmbientLight(0x8fa5ca, 0.5));
        this._scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x0a1020, 0.8));
        const key = new THREE.DirectionalLight(0xf8fbff, 1.6);
        key.position.set(-3.5, 6.5, 4.5);
        this._scene.add(key);

        this._scene.add(this._particles);
        this._scene.add(this._reveal);

        this._initGui();
        this._onResize();
        window.addEventListener("resize", this._onResize);
        window.addEventListener("beforeunload", this._saveLabStateNow);
        window.addEventListener("pagehide", this._saveLabStateNow);

        this._applyCharacter(this._config.selectedCharacterId);
    }

    start() {
        this._renderLifecycle.start();
    }

    dispose() {
        this._renderLifecycle.dispose();
        if (this._rafId != null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        if (this._rebuildTimer != null) {
            window.clearTimeout(this._rebuildTimer);
            this._rebuildTimer = null;
        }
        this._loadToken++;
        window.removeEventListener("resize", this._onResize);
        window.removeEventListener("beforeunload", this._saveLabStateNow);
        window.removeEventListener("pagehide", this._saveLabStateNow);
        this._saveLabStateNow();
        this._controls.dispose();
        this._timeline.disposeUI();
        this._scene.remove(this._particles);
        this._scene.remove(this._reveal);
        this._particles.dispose();
        this._reveal.dispose();
        this._sourceScene = null;
        this._targetSet = null;
        this._renderer.dispose();
        options.disposeGui();
    }

    private _configureOptions() {
        options.disposeGui();
        options.configureProjectSaveTarget({
            catalogLoader: loadIntroLabProjectSaveCatalog,
            directoryPath: INTRO_LAB_SAVE_DIRECTORY,
        });
        options.mainKey = LAB_STORAGE_KEY;
        options.name_versiones = LAB_VERSION;
        options.characterConfigId = null;
        options._inited = false;
        options.init();
        Object.assign(options.base, {
            hasOrthographicCamera: false,
            backColor: LAB_BACK_COLOR,
            scaleResolution: 0.5,
        });
        options.Set("base", options.base);
        options.setDebugMode(true, true);
        options.gui.expanded = true;
    }

    private _getDefaultTimelineConfig(): SimTimelineConfig {
        return {
            enable: true,
            paused: false,
            time_scale: 1,
            seek_t: 0,
            warmup_steps: 0,
            warmup_dt: 0.016,
            auto_pause_seek: false,
            current_t: 0,
            ui_enable: true,
            ui_seek_min: 0,
            ui_seek_max: 14,
            ui_scrub_step: 0.1,
        };
    }

    private _getDefaultViewState(): LabViewState {
        return {
            cameraPosition: { x: 0, y: 1.1, z: 7.2 },
            controlsTarget: { x: 0, y: 0.2, z: 0 },
        };
    }

    private _applyViewState(state: Partial<LabViewState> = {}) {
        this._copyVectorLike(this._camera.position, state.cameraPosition, this._camera.position);
        this._copyVectorLike(this._controls.target, state.controlsTarget, this._controls.target);
        this._camera.lookAt(this._controls.target);
        this._controls.update();
    }

    private _copyVectorLike(target: THREE.Vector3, source: any, fallback: THREE.Vector3) {
        const x = Number(source?.x);
        const y = Number(source?.y);
        const z = Number(source?.z);
        target.set(
            Number.isFinite(x) ? x : fallback.x,
            Number.isFinite(y) ? y : fallback.y,
            Number.isFinite(z) ? z : fallback.z,
        );
    }

    private _createPhaseIntervalInputs() {
        const inputs = {} as Record<IntroPhaseName, IntroIntervalInput>;
        INTRO_PHASE_NAMES.forEach((name) => {
            inputs[name] = { min: 0, max: 1 };
        });
        return inputs;
    }

    private _createSelectedPhaseEditor(): IntroSelectedPhaseEditor {
        return {
            enabled: true,
            interval: { min: 0, max: 1 },
            ease: "smoothstep",
            pointSize: { min: 1, max: 2 },
            boundsStart: { x: 0.01, y: 0.01, z: 0.01 },
            boundsEnd: { x: 0.1, y: 0.1, z: 0.1 },
            randomness: 0,
            pulseStrength: 0,
            pulseSpeed: 0,
        };
    }

    private _syncPhaseIntervalInputsFromConfig() {
        if (!this._phaseIntervalInputs) return;
        INTRO_PHASE_NAMES.forEach((name) => {
            const interval = this._config.phase[name];
            this._phaseIntervalInputs[name].min = interval.start;
            this._phaseIntervalInputs[name].max = interval.end;
        });
    }

    private _applyPhaseIntervalInput(name: IntroPhaseName) {
        const input = this._phaseIntervalInputs[name];
        const interval = this._config.phase[name];
        interval.start = input.min;
        interval.end = input.max;
    }

    private _syncSelectedPhaseEditorFromConfig() {
        if (!this._selectedPhaseEditor) return;
        const name = this._config.selectedPhase;
        const phase = this._config.phase[name];
        const pointSize = this._config.phasePointSize[name];
        const motion = this._config.phaseMotion[name];
        this._selectedPhaseEditor.enabled = phase.enabled;
        this._selectedPhaseEditor.interval.min = phase.start;
        this._selectedPhaseEditor.interval.max = phase.end;
        this._selectedPhaseEditor.ease = phase.ease;
        this._selectedPhaseEditor.pointSize.min = pointSize.min;
        this._selectedPhaseEditor.pointSize.max = pointSize.max;
        this._copyVectorConfig(this._selectedPhaseEditor.boundsStart, motion.boundsStart);
        this._copyVectorConfig(this._selectedPhaseEditor.boundsEnd, motion.boundsEnd);
        this._selectedPhaseEditor.randomness = motion.randomness;
        this._selectedPhaseEditor.pulseStrength = motion.pulseStrength;
        this._selectedPhaseEditor.pulseSpeed = motion.pulseSpeed;
    }

    private _applySelectedPhaseEditorToConfig() {
        const name = this._config.selectedPhase;
        const phase = this._config.phase[name];
        const pointSize = this._config.phasePointSize[name];
        const motion = this._config.phaseMotion[name];
        phase.enabled = this._selectedPhaseEditor.enabled;
        phase.start = this._selectedPhaseEditor.interval.min;
        phase.end = this._selectedPhaseEditor.interval.max;
        phase.ease = this._selectedPhaseEditor.ease;
        pointSize.min = this._selectedPhaseEditor.pointSize.min;
        pointSize.max = this._selectedPhaseEditor.pointSize.max;
        this._copyVectorConfig(motion.boundsStart, this._selectedPhaseEditor.boundsStart);
        this._copyVectorConfig(motion.boundsEnd, this._selectedPhaseEditor.boundsEnd);
        motion.randomness = this._selectedPhaseEditor.randomness;
        motion.pulseStrength = this._selectedPhaseEditor.pulseStrength;
        motion.pulseSpeed = this._selectedPhaseEditor.pulseSpeed;
    }

    private _copyVectorConfig(target: { x: number; y: number; z: number; }, source: { x: number; y: number; z: number; }) {
        target.x = source.x;
        target.y = source.y;
        target.z = source.z;
    }

    private _refreshGui() {
        try {
            (options.gui as any)?.refresh?.();
        } catch (_) {
            // noop
        }
    }

    private _saveConfig = () => {
        normalizeIntroLabConfig(this._config, Object.keys(CharacterProfiles));
        this._syncPhaseIntervalInputsFromConfig();
        this._syncSelectedPhaseEditorFromConfig();
        options.Set(CONFIG_KEY, this._config);
    };

    private _saveTimelineConfig = () => {
        options.Set(TIMELINE_KEY, this._timelineConfig);
    };

    private _saveLabStateNow = () => {
        this._saveConfig();
        this._saveTimelineConfig();
        const viewState: LabViewState = {
            cameraPosition: {
                x: this._camera.position.x,
                y: this._camera.position.y,
                z: this._camera.position.z,
            },
            controlsTarget: {
                x: this._controls.target.x,
                y: this._controls.target.y,
                z: this._controls.target.z,
            },
        };
        options.Set(VIEW_STATE_KEY, viewState);
        options.tweakpaneStateManager?.flush?.();
        this._lastSavedStateKey = this._getLabStateKey();
        this._lastStateSaveAt = this._clock.elapsedTime;
    };

    private _getLabStateKey() {
        return [
            this._camera.position.x.toFixed(3),
            this._camera.position.y.toFixed(3),
            this._camera.position.z.toFixed(3),
            this._controls.target.x.toFixed(3),
            this._controls.target.y.toFixed(3),
            this._controls.target.z.toFixed(3),
            this._timelineConfig.paused ? 1 : 0,
        ].join("|");
    }

    private _saveLabStateThrottled(elapsed: number) {
        if (elapsed - this._lastStateSaveAt < 0.5) return;
        const stateKey = this._getLabStateKey();
        if (stateKey === this._lastSavedStateKey) return;
        this._saveLabStateNow();
    }

    // ---------- персонаж и цели ----------

    private _applyCharacter(id: string) {
        const token = ++this._loadToken;
        this._loadingCharacterId = id;
        AssetLoader_sf.loadCharacter(id)
            .then((gltf: any) => {
                if (token !== this._loadToken) return;
                this._loadingCharacterId = null;
                const scene = gltf?.scene;
                if (!scene) {
                    console.error(`[IntroLab] character "${id}" has no scene`);
                    return;
                }
                this._sourceScene = scene;
                this._sourceAnimations = (gltf?.animations ?? []) as THREE.AnimationClip[];
                this._rebuildFromSource();
            })
            .catch((err) => {
                if (token !== this._loadToken) return;
                this._loadingCharacterId = null;
                console.error(`[IntroLab] failed to load character "${id}"`, err);
            });
    }

    private _rebuildFromSource() {
        if (!this._sourceScene) return;
        const profile = getCharacterProfile(this._config.selectedCharacterId);
        const mountResult = resolveIntroCharacterMount(
            this._config.selectedCharacterId,
            profile,
            this._config.mountSourceMode,
        );
        this._syncMountDebug(mountResult);

        const clipInfo = this._resolveRevealClip();
        const posedSource = this._createAnimatedSamplingSource(clipInfo.clipName);
        const pose = createIntroCharacterPose(
            posedSource.scene,
            mountResult.mount,
            this._sampler.normalizedSize,
            this._config.poseCenterMode,
        );
        if (!pose) {
            posedSource.dispose();
            console.error(`[IntroLab] pose build failed for "${this._config.selectedCharacterId}"`);
            return;
        }

        const targetSet = this._sampler.sample(
            posedSource.scene,
            this._config.selectedCharacterId,
            this._config.pointCount,
            pose,
        );
        posedSource.dispose();
        if (!targetSet) {
            console.error(`[IntroLab] target sampling failed for "${this._config.selectedCharacterId}"`);
            return;
        }
        this._targetSet = targetSet;
        this._particles.rebuild(targetSet, this._config);
        this._reveal.setModel(this._sourceScene, targetSet, {
            animations: this._sourceAnimations,
            clipName: clipInfo.clipName,
            poseTime01: this._config.revealPoseTime01,
        });
        this._phaseModel.points = targetSet.count;
        this._phaseModel.revealClip = clipInfo.clipName || "";
        this._phaseModel.mountSourceMode = this._config.mountSourceMode;
        this._phaseModel.poseCenterMode = this._config.poseCenterMode;
        this._phaseModel.samplingWarning = targetSet.samplingWarning || "";
        this._phaseModel.revealPoseWarning = [
            clipInfo.warning,
            posedSource.warning,
            targetSet.samplingWarning,
            this._reveal.animationWarning,
        ].filter(Boolean).join(" | ");
    }

    private _resolveRevealClip() {
        const profile = getCharacterProfile(this._config.selectedCharacterId);
        const role = String(this._config.revealAnimationRole || "fly_forward");
        const byRole = (profile.animations.roleMap as any)[role]?.[0] as string | undefined;
        if (byRole) return { clipName: byRole, warning: "" };

        const flyForward = profile.animations.roleMap.fly_forward?.[0];
        if (flyForward) {
            return {
                clipName: flyForward,
                warning: `role fallback: ${role} -> fly_forward`,
            };
        }

        const byDefault = profile.animations.roleMap[profile.animations.defaultRole]?.[0];
        if (byDefault) {
            return {
                clipName: byDefault,
                warning: `role fallback: ${role} -> ${profile.animations.defaultRole}`,
            };
        }

        const first = Object.values(profile.animations.roleMap).find((clips) => !!clips?.length)?.[0] ?? "";
        return {
            clipName: first,
            warning: first ? `role fallback: ${role} -> first clip` : "no reveal animation clip",
        };
    }

    private _createAnimatedSamplingSource(clipName: string) {
        const source = this._sourceScene!;
        let scene: THREE.Object3D;
        let warning = "";
        try {
            scene = cloneSkeleton(source);
        } catch (err) {
            console.warn("[IntroLab] SkeletonUtils.clone failed for sampling, fallback to plain clone", err);
            scene = source.clone(true);
            warning = "sampling clone fallback: SkeletonUtils.clone failed";
        }

        let mixer: THREE.AnimationMixer | null = null;
        const clip = this._sourceAnimations.find((item) => item.name === clipName) ?? null;
        if (clip) {
            mixer = new THREE.AnimationMixer(scene);
            const action = mixer.clipAction(clip);
            action.enabled = true;
            action.reset();
            action.play();
            mixer.setTime(clip.duration * clamp01(this._config.revealPoseTime01));
            scene.updateMatrixWorld(true);
        } else if (clipName) {
            warning = [warning, `sampling clip not found: ${clipName}`].filter(Boolean).join(" | ");
            scene.updateMatrixWorld(true);
        }

        return {
            scene,
            warning,
            dispose: () => {
                if (mixer) {
                    mixer.stopAllAction();
                    mixer.uncacheRoot(scene);
                }
            },
        };
    }

    private _syncMountDebug(result: ReturnType<typeof resolveIntroCharacterMount>) {
        this._phaseModel.mountSource = result.source;
        this._phaseModel.mountPosition = this._formatVector(result.mount.position);
        this._phaseModel.mountRotation = this._formatVector(result.mount.rotation);
        this._phaseModel.mountScale = Number(result.mount.scale || 0).toFixed(4);
    }

    private _formatVector(v: THREE.Vector3) {
        return `${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}`;
    }

    private _makeRevealRoleOptions() {
        const roleOptions: Record<string, string> = {};
        Object.values(CharacterProfiles).forEach((profile) => {
            Object.keys(profile.animations.roleMap).forEach((role) => {
                roleOptions[role] = role;
            });
        });
        if (!roleOptions.fly_forward) roleOptions.fly_forward = "fly_forward";
        return roleOptions;
    }

    private _seekSelectedPhase(position: "start" | "mid" | "end") {
        const interval = this._config.phase[this._config.selectedPhase];
        if (!interval) return;
        const t01 = position === "start"
            ? interval.start
            : position === "end"
                ? interval.end
                : (interval.start + interval.end) * 0.5;
        this._timelineConfig.enable = true;
        this._timeline.requestSeek(t01 * Math.max(this._config.duration, 0.01));
        this._saveTimelineConfig();
    }

    private _selectPhaseRelative(delta: number) {
        const currentIndex = Math.max(0, INTRO_PHASE_NAMES.indexOf(this._config.selectedPhase));
        const nextIndex = (currentIndex + delta + INTRO_PHASE_NAMES.length) % INTRO_PHASE_NAMES.length;
        this._config.selectedPhase = INTRO_PHASE_NAMES[nextIndex];
        this._saveConfig();
        this._particles.syncPhaseBoundsDebug(this._config);
        this._refreshGui();
    }

    private _previewSelectedPhase() {
        this._config.soloPhase = this._config.selectedPhase;
        this._saveConfig();
        this._particles.syncPhaseBoundsDebug(this._config);
        this._seekSelectedPhase("start");
        this._refreshGui();
    }

    private _enableOnlySelectedPhase() {
        INTRO_PHASE_NAMES.forEach((name) => {
            this._config.phase[name].enabled = name === this._config.selectedPhase;
        });
        this._config.phase[this._config.selectedPhase].enabled = true;
        this._config.soloPhase = this._config.selectedPhase;
        this._saveConfig();
        this._particles.syncPhaseBoundsDebug(this._config);
        this._seekSelectedPhase("start");
        this._refreshGui();
    }

    private _enableAllPhases() {
        INTRO_PHASE_NAMES.forEach((name) => {
            this._config.phase[name].enabled = true;
        });
        this._saveConfig();
        this._particles.syncPhaseBoundsDebug(this._config);
        this._refreshGui();
    }

    private _resolveSoloT01(introT: number, duration: number, t01: number) {
        if (this._config.soloPhase === "off") return t01;
        const interval = this._config.phase[this._config.soloPhase as IntroPhaseName];
        if (!interval) return t01;
        const span = Math.max(interval.end - interval.start, 0.001);
        const phaseDuration = Math.max(duration * span, 0.001);
        const local = (introT % phaseDuration) / phaseDuration;
        return clamp01(interval.start + local * span);
    }

    // Debounce на слайдер pointCount: пересборка буферов только после паузы ввода.
    private _scheduleTargetsRebuild() {
        if (this._rebuildTimer != null) {
            window.clearTimeout(this._rebuildTimer);
        }
        this._rebuildTimer = window.setTimeout(() => {
            this._rebuildTimer = null;
            this._rebuildFromSource();
        }, 180);
    }

    // ---------- GUI ----------

    private _initGui() {
        const gui = options.gui;
        this._runtimeTools.initGui({
            expanded: true,
            renderer: this._renderer,
            copyPayloads: [
                { title: "copy Intro config", getValue: () => this._config },
                { title: "copy Timeline config", getValue: () => this._timelineConfig },
            ],
        });
        const characterOptions: Record<string, string> = {};
        Object.keys(CharacterProfiles).forEach((id) => {
            characterOptions[CharacterProfiles[id].label] = id;
        });
        const phaseOptions: Record<string, string> = {};
        const soloPhaseOptions: Record<string, string> = { off: "off" };
        INTRO_PHASE_NAMES.forEach((name) => {
            phaseOptions[name] = name;
            soloPhaseOptions[name] = name;
        });
        const easeOptions: Record<string, string> = {};
        INTRO_EASE_OPTIONS.forEach((name) => {
            easeOptions[name] = name;
        });
        const lineModeOptions: Record<string, string> = {};
        INTRO_LINE_MODES.forEach((name) => {
            lineModeOptions[name] = name;
        });
        const mountSourceOptions: Record<string, string> = {};
        INTRO_MOUNT_SOURCE_MODES.forEach((name) => {
            mountSourceOptions[name] = name;
        });
        const poseCenterOptions: Record<string, string> = {};
        INTRO_POSE_CENTER_MODES.forEach((name) => {
            poseCenterOptions[name] = name;
        });
        const revealRoleOptions = this._makeRevealRoleOptions();
        const addIntroReset = (
            folder: FolderApi,
            keys: readonly (keyof IntroLabConfig)[],
            tooltip: string,
            afterReset?: () => void,
        ) => {
            addConfigResetButton({
                folder,
                target: this._config as unknown as Record<string, any>,
                getDefaults: () => {
                    const defaults = createIntroLabDefaults();
                    return keys.reduce<Record<string, any>>((result, key) => {
                        result[key] = defaults[key];
                        return result;
                    }, {});
                },
                tooltip,
                onReset: () => {
                    this._saveConfig();
                    afterReset?.();
                    this._particles.syncDebugVisibility(this._config);
                    this._refreshGui();
                },
            });
        };

        const scene = gui.addFolder({ title: "Intro Lab", expanded: true });
        scene.addInput(this._config, "selectedCharacterId", {
            label: "character",
            options: characterOptions,
        }).on("change", () => {
            this._saveConfig();
            this._applyCharacter(this._config.selectedCharacterId);
        });
        scene.addInput(this._config, "duration", {
            label: "duration",
            min: INTRO_LAB_LIMITS.duration.min,
            max: INTRO_LAB_LIMITS.duration.max,
            step: 0.1,
        }).on("change", () => {
            this._saveConfig();
            this._timelineConfig.ui_seek_max = this._config.duration;
            this._saveTimelineConfig();
        });
        scene.addInput(this._config, "loop", { label: "loop" }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: scene,
            expanded: false,
            items: INTRO_SCENE_INFO,
        });
        addConfigResetButton({
            folder: scene,
            target: this._config as unknown as Record<string, any>,
            getDefaults: () => createIntroLabDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Intro Lab",
            onReset: () => {
                this._saveConfig();
                this._timelineConfig.ui_seek_max = this._config.duration;
                this._particles.syncDebugVisibility(this._config);
                this._applyCharacter(this._config.selectedCharacterId);
                this._refreshGui();
            },
        });

        const points = gui.addFolder({ title: "Points", expanded: true });
        points.addInput(this._config, "pointCount", {
            label: "point_count",
            min: INTRO_LAB_LIMITS.pointCount.min,
            max: INTRO_LAB_LIMITS.pointCount.max,
            step: 100,
        }).on("change", () => {
            this._saveConfig();
            this._scheduleTargetsRebuild();
        });
        points.addInput(this._config, "pulseStrength", { label: "pulse", min: 0, max: 3, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: points,
            expanded: false,
            items: INTRO_POINTS_INFO,
        });
        addConfigDebugToggle({
            folder: points,
            model: this._config,
            key: "debugShowTargets",
            tooltip: "Показать сырые target-точки",
            legend: INTRO_POINTS_DEBUG_LEGEND,
            onChange: () => {
                this._saveConfig();
                this._particles.syncDebugVisibility(this._config);
            },
        });
        addIntroReset(
            points,
            ["pointCount", "pulseStrength", "debugShowTargets"],
            "Reset Points",
            () => this._scheduleTargetsRebuild(),
        );

        const phases = gui.addFolder({ title: "Phases", expanded: false });
        const savePhaseConfig = () => {
            this._saveConfig();
            this._particles.syncPhaseBoundsDebug(this._config);
            this._refreshGui();
        };
        const saveSelectedPhaseEditor = () => {
            this._applySelectedPhaseEditorToConfig();
            savePhaseConfig();
        };
        const savePhaseInterval = (name: IntroPhaseName) => {
            this._applyPhaseIntervalInput(name);
            savePhaseConfig();
        };
        phases.addInput(this._config, "selectedPhase", {
            label: "edit stage",
            options: phaseOptions,
        }).on("change", savePhaseConfig);
        phases.addInput(this._config, "soloPhase", {
            label: "play only",
            options: soloPhaseOptions,
        }).on("change", savePhaseConfig);
        phases.addButton({ title: "preview edit stage" }).on("click", () => this._previewSelectedPhase());
        phases.addButton({ title: "enable selected only" }).on("click", () => this._enableOnlySelectedPhase());
        phases.addButton({ title: "enable all phases" }).on("click", () => this._enableAllPhases());
        phases.addButton({ title: "seek selected start" }).on("click", () => this._seekSelectedPhase("start"));
        phases.addButton({ title: "seek selected mid" }).on("click", () => this._seekSelectedPhase("mid"));
        phases.addButton({ title: "seek selected end" }).on("click", () => this._seekSelectedPhase("end"));
        phases.addButton({ title: "prev phase" }).on("click", () => this._selectPhaseRelative(-1));
        phases.addButton({ title: "next phase" }).on("click", () => this._selectPhaseRelative(1));
        addConfigDebugToggle({
            folder: phases,
            model: this._config,
            key: "debugShowPhaseBounds",
            tooltip: "Показать start/end bounds выбранной фазы",
            legend: INTRO_PHASE_DEBUG_LEGEND,
            onChange: savePhaseConfig,
        });
        addIntroReset(
            phases,
            ["selectedPhase", "soloPhase", "phase", "phasePointSize", "phaseMotion", "debugShowPhaseBounds"],
            "Reset Phases",
            () => this._particles.syncPhaseBoundsDebug(this._config),
        );

        const selectedStage = phases.addFolder({ title: "Selected Stage", expanded: true });
        const vector3Params = {
            x: { min: 0.001, max: 8, step: 0.01 },
            y: { min: 0.001, max: 8, step: 0.01 },
            z: { min: 0.001, max: 8, step: 0.01 },
        };
        selectedStage.addInput(this._selectedPhaseEditor, "enabled", { label: "enabled" }).on("change", saveSelectedPhaseEditor);
        addConfigEnableBinding({ folder: selectedStage, model: this._selectedPhaseEditor as unknown as Record<string, any>, key: "enabled", onChange: saveSelectedPhaseEditor, tooltip: "Selected Intro Stage" });
        (selectedStage as any).addInput(this._selectedPhaseEditor, "interval", {
            label: "interval",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", saveSelectedPhaseEditor);
        selectedStage.addInput(this._selectedPhaseEditor, "ease", { label: "ease", options: easeOptions }).on("change", saveSelectedPhaseEditor);
        (selectedStage as any).addInput(this._selectedPhaseEditor, "pointSize", {
            label: "point size",
            min: INTRO_LAB_LIMITS.pointSize.min,
            max: INTRO_LAB_LIMITS.pointSize.max,
            step: 0.1,
        }).on("change", saveSelectedPhaseEditor);
        (selectedStage as any).addInput(this._selectedPhaseEditor, "boundsStart", {
            label: "bounds start",
            ...vector3Params,
        }).on("change", saveSelectedPhaseEditor);
        (selectedStage as any).addInput(this._selectedPhaseEditor, "boundsEnd", {
            label: "bounds end",
            ...vector3Params,
        }).on("change", saveSelectedPhaseEditor);
        selectedStage.addInput(this._selectedPhaseEditor, "randomness", {
            label: "randomness",
            min: 0,
            max: 1,
            step: 0.01,
        }).on("change", saveSelectedPhaseEditor);
        selectedStage.addInput(this._selectedPhaseEditor, "pulseStrength", {
            label: "pulse",
            min: 0,
            max: 4,
            step: 0.01,
        }).on("change", saveSelectedPhaseEditor);
        selectedStage.addInput(this._selectedPhaseEditor, "pulseSpeed", {
            label: "pulse speed",
            min: 0,
            max: 8,
            step: 0.01,
        }).on("change", saveSelectedPhaseEditor);
        addConfigResetButton({
            folder: selectedStage,
            target: this._selectedPhaseEditor as unknown as Record<string, any>,
            getDefaults: () => {
                const defaults = createIntroLabDefaults();
                const name = this._config.selectedPhase;
                const phase = defaults.phase[name];
                const motion = defaults.phaseMotion[name];
                return {
                    enabled: phase.enabled,
                    interval: { min: phase.start, max: phase.end },
                    ease: phase.ease,
                    pointSize: defaults.phasePointSize[name],
                    boundsStart: motion.boundsStart,
                    boundsEnd: motion.boundsEnd,
                    randomness: motion.randomness,
                    pulseStrength: motion.pulseStrength,
                    pulseSpeed: motion.pulseSpeed,
                };
            },
            tooltip: "Reset Selected Stage",
            onReset: saveSelectedPhaseEditor,
        });

        const allStages = phases.addFolder({ title: "All Stage Details", expanded: false });
        INTRO_PHASE_NAMES.forEach((name) => {
            const phaseFolder = allStages.addFolder({
                title: name,
                expanded: false,
            });
            const phaseMotion = this._config.phaseMotion[name];
            phaseFolder.addInput(this._config.phase[name], "enabled", { label: "enabled" }).on("change", savePhaseConfig);
            addConfigEnableBinding({ folder: phaseFolder, model: this._config.phase[name] as unknown as Record<string, any>, key: "enabled", onChange: savePhaseConfig, tooltip: `Intro phase: ${name}` });
            (phaseFolder as any).addInput(this._phaseIntervalInputs, name, {
                label: "interval",
                min: 0,
                max: 1,
                step: 0.001,
            }).on("change", () => savePhaseInterval(name));
            phaseFolder.addInput(this._config.phase[name], "ease", { label: "ease", options: easeOptions }).on("change", savePhaseConfig);
            (phaseFolder as any).addInput(this._config.phasePointSize, name, {
                label: "point size",
                min: INTRO_LAB_LIMITS.pointSize.min,
                max: INTRO_LAB_LIMITS.pointSize.max,
                step: 0.1,
            }).on("change", savePhaseConfig);
            (phaseFolder as any).addInput(phaseMotion, "boundsStart", {
                label: "bounds start",
                ...vector3Params,
            }).on("change", savePhaseConfig);
            (phaseFolder as any).addInput(phaseMotion, "boundsEnd", {
                label: "bounds end",
                ...vector3Params,
            }).on("change", savePhaseConfig);
            phaseFolder.addInput(phaseMotion, "randomness", {
                label: "randomness",
                min: 0,
                max: 1,
                step: 0.01,
            }).on("change", savePhaseConfig);
            phaseFolder.addInput(phaseMotion, "pulseStrength", {
                label: "pulse",
                min: 0,
                max: 4,
                step: 0.01,
            }).on("change", savePhaseConfig);
            phaseFolder.addInput(phaseMotion, "pulseSpeed", {
                label: "pulse speed",
                min: 0,
                max: 8,
                step: 0.01,
            }).on("change", savePhaseConfig);
            addConfigResetButton({
                folder: phaseFolder,
                target: phaseMotion as unknown as Record<string, any>,
                getDefaults: () => createIntroLabDefaults().phaseMotion[name] as unknown as Record<string, any>,
                tooltip: `Reset ${name} stage`,
                onReset: () => {
                    const defaults = createIntroLabDefaults();
                    Object.assign(this._config.phase[name], defaults.phase[name]);
                    this._config.phasePointSize[name] = defaults.phasePointSize[name];
                    savePhaseConfig();
                },
            });
        });
        addConfigDescriptionList({
            folder: phases,
            expanded: false,
            items: INTRO_PHASES_INFO,
            model: this._phaseModel,
            monitors: INTRO_PHASE_MONITORS,
        });

        const birth = gui.addFolder({ title: "Birth", expanded: false });
        birth.addInput(this._config, "birth1Count", { label: "birth1Count", min: 1, max: 20, step: 1 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birth1At", { label: "birth1At", min: 0, max: 1, step: 0.001 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birth2Count", { label: "birth2Count", min: 1, max: 40, step: 1 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birth2At", { label: "birth2At", min: 0, max: 1, step: 0.001 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birth3Count", { label: "birth3Count", min: 1, max: 80, step: 1 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birth3At", { label: "birth3At", min: 0, max: 1, step: 0.001 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birthFullAt", { label: "birthFullAt", min: 0, max: 1, step: 0.001 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birthSizeBoost", { label: "birthSizeBoost", min: 0, max: 6, step: 0.01 }).on("change", this._saveConfig);
        birth.addInput(this._config, "birthEase", { label: "birthEase", options: easeOptions }).on("change", this._saveConfig);
        addIntroReset(
            birth,
            ["birth1Count", "birth1At", "birth2Count", "birth2At", "birth3Count", "birth3At", "birthFullAt", "birthSizeBoost", "birthEase"],
            "Reset Birth",
        );

        const motion = gui.addFolder({ title: "Motion", expanded: false });
        motion.addInput(this._config, "spread2dRadius", { label: "spread2d_radius", min: 0.1, max: 12, step: 0.05 }).on("change", this._saveConfig);
        motion.addInput(this._config, "spread3dDepth", { label: "spread3d_depth", min: 0, max: 12, step: 0.05 }).on("change", this._saveConfig);
        (motion as any).addInput(this._config, "noiseAmp", {
            label: "noiseAmp",
            x: { min: 0, max: 4, step: 0.01 },
            y: { min: 0, max: 4, step: 0.01 },
            z: { min: 0, max: 4, step: 0.01 },
        }).on("change", this._saveConfig);
        (motion as any).addInput(this._config, "noiseFrequency", {
            label: "noiseFrequency",
            x: { min: 0.01, max: 8, step: 0.01 },
            y: { min: 0.01, max: 8, step: 0.01 },
            z: { min: 0.01, max: 8, step: 0.01 },
        }).on("change", this._saveConfig);
        motion.addInput(this._config, "noiseSpeed", { label: "noise_speed", min: 0, max: 8, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "orbitStrength", { label: "orbit_strength", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "settleStrength", { label: "settle_strength", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: motion,
            expanded: false,
            items: INTRO_MOTION_INFO,
        });
        addIntroReset(
            motion,
            ["spread2dRadius", "spread3dDepth", "noiseAmp", "noiseFrequency", "noiseSpeed", "orbitStrength", "settleStrength"],
            "Reset Motion",
        );

        const color = gui.addFolder({ title: "Color", expanded: false });
        color.addInput(this._config, "baseColor", { label: "baseColor" }).on("change", this._saveConfig);
        color.addInput(this._config, "baseIntensity", { label: "baseIntensity", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        color.addInput(this._config, "revealColorA", { label: "revealColorA" }).on("change", this._saveConfig);
        color.addInput(this._config, "revealColorB", { label: "revealColorB" }).on("change", this._saveConfig);
        color.addInput(this._config, "colorRevealStart", { label: "colorRevealStart", min: 0, max: 1, step: 0.001 }).on("change", this._saveConfig);
        color.addInput(this._config, "colorRevealStrength", { label: "colorRevealStrength", min: 0, max: 2, step: 0.01 }).on("change", this._saveConfig);
        color.addInput(this._config, "whiteCoreStrength", { label: "whiteCoreStrength", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        addIntroReset(
            color,
            ["baseColor", "baseIntensity", "revealColorA", "revealColorB", "colorRevealStart", "colorRevealStrength", "whiteCoreStrength"],
            "Reset Color",
        );

        const lines = gui.addFolder({ title: "Lines", expanded: false });
        lines.addInput(this._config, "lineMode", {
            label: "lineMode",
            options: lineModeOptions,
        }).on("change", () => {
            this._saveConfig();
            this._particles.rebuildLines(this._config);
        });
        lines.addInput(this._config, "lineCount", {
            label: "line_count",
            min: INTRO_LAB_LIMITS.lineCount.min,
            max: INTRO_LAB_LIMITS.lineCount.max,
            step: 10,
        }).on("change", () => {
            this._saveConfig();
            this._particles.rebuildLines(this._config);
        });
        lines.addInput(this._config, "lineMaxDistance", { label: "lineMaxDistance", min: 0.02, max: 10, step: 0.01 }).on("change", () => {
            this._saveConfig();
            this._particles.rebuildLines(this._config);
        });
        lines.addInput(this._config, "lineNeighbors", {
            label: "lineNeighbors",
            min: INTRO_LAB_LIMITS.lineNeighbors.min,
            max: INTRO_LAB_LIMITS.lineNeighbors.max,
            step: 1,
        }).on("change", () => {
            this._saveConfig();
            this._particles.rebuildLines(this._config);
        });
        lines.addInput(this._config, "lineOpacity", { label: "line_opacity", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        lines.addInput(this._config, "lineIntensity", { label: "line_intensity", min: 0.2, max: 6, step: 0.05 }).on("change", this._saveConfig);
        lines.addInput(this._config, "lineEarlyStrength", { label: "early_strength", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: lines,
            expanded: false,
            items: INTRO_LINES_INFO,
        });
        addIntroReset(
            lines,
            ["lineMode", "lineCount", "lineMaxDistance", "lineNeighbors", "lineOpacity", "lineIntensity", "lineEarlyStrength"],
            "Reset Lines",
            () => this._particles.rebuildLines(this._config),
        );

        const model = gui.addFolder({ title: "Model Reveal", expanded: false });
        model.addInput(this._config, "modelRevealEnable", { label: "reveal_enable" }).on("change", this._saveConfig);
        addConfigEnableBinding({ folder: model, model: this._config as unknown as Record<string, any>, key: "modelRevealEnable", onChange: this._saveConfig, tooltip: "Model Reveal" });
        model.addInput(this._config, "modelOpacity", { label: "model_opacity", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        model.addInput(this._config, "mountSourceMode", {
            label: "mount source",
            options: mountSourceOptions,
        }).on("change", () => {
            this._saveConfig();
            this._scheduleTargetsRebuild();
        });
        model.addInput(this._config, "poseCenterMode", {
            label: "pose center",
            options: poseCenterOptions,
        }).on("change", () => {
            this._saveConfig();
            this._scheduleTargetsRebuild();
        });
        model.addInput(this._config, "revealAnimationRole", {
            label: "revealAnimationRole",
            options: revealRoleOptions,
        }).on("change", () => {
            this._saveConfig();
            this._scheduleTargetsRebuild();
        });
        model.addInput(this._config, "revealPoseTime01", {
            label: "revealPoseTime01",
            min: 0,
            max: 1,
            step: 0.001,
        }).on("change", () => {
            this._saveConfig();
            this._scheduleTargetsRebuild();
        });
        model.addInput(this._config, "flashStrength", { label: "flash_strength", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: model,
            expanded: false,
            items: INTRO_MODEL_INFO,
        });
        addConfigDebugToggle({
            folder: model,
            model: this._config,
            key: "debugShowBounds",
            tooltip: "Показать bounds нормализованной модели",
            legend: INTRO_MODEL_DEBUG_LEGEND,
            onChange: () => {
                this._saveConfig();
                this._particles.syncDebugVisibility(this._config);
            },
        });
        addIntroReset(
            model,
            ["modelRevealEnable", "modelOpacity", "mountSourceMode", "poseCenterMode", "revealAnimationRole", "revealPoseTime01", "flashStrength", "debugShowBounds"],
            "Reset Model Reveal",
            () => this._scheduleTargetsRebuild(),
        );

        const debug = gui.addFolder({ title: "Debug", expanded: false });
        const pauseOptions: Record<string, string> = { off: "off" };
        INTRO_PHASE_NAMES.forEach((name) => {
            pauseOptions[name] = name;
        });
        debug.addInput(this._config, "debugPauseOnPhase", {
            label: "pause_on_phase",
            options: pauseOptions,
        }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: debug,
            expanded: false,
            items: INTRO_DEBUG_INFO,
            model: this._phaseModel,
            monitors: INTRO_DEBUG_MONITORS,
        });
        addIntroReset(debug, ["debugPauseOnPhase"], "Reset Debug");

        this._timeline.initGUI({
            gui,
            canvasParent: document.body,
            onSaveConfig: this._saveTimelineConfig,
            getGuiExpanded: () => options.gui?.expanded === true,
            getDefaults: () => this._getDefaultTimelineConfig(),
        });
    }

    // ---------- цикл ----------

    private _pauseRenderLoop() {
        if (this._rafId == null) return;
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
    }

    private _resumeRenderLoop() {
        if (this._rafId != null) return;
        this._clock.oldTime = performance.now();
        this._tick();
    }

    private _tick = () => {
        this._rafId = requestAnimationFrame(this._tick);

        const delta = Math.min(this._clock.getDelta(), 0.1);
        const elapsed = this._clock.elapsedTime;
        this._runtimeTools.beginFrame(delta);
        this._controls.update();

        const frame = this._timeline.beginFrame(elapsed, delta);
        const duration = Math.max(this._config.duration, 0.01);
        let introT = frame.elapsed;

        if (this._timelineConfig.enable) {
            if (this._config.loop && !this._timelineConfig.paused && introT > duration) {
                const wrapped = introT % duration;
                this._timeline.requestSeek(wrapped);
                // Автоперемотка цикла не должна ставить паузу даже при включенном pause_seek.
                this._timelineConfig.paused = false;
                introT = wrapped;
            }
        } else {
            introT = this._config.loop ? introT % duration : Math.min(introT, duration);
        }

        const rawT01 = clamp01(introT / duration);
        const t01 = this._resolveSoloT01(introT, duration, rawT01);
        const phaseInfo = getIntroPhaseInfo(this._config.phase, t01);

        this._phaseModel.phase = phaseInfo.name;
        this._phaseModel.phase_t = phaseInfo.phaseT;
        this._phaseModel.t01 = t01;
        this._phaseModel.sim_t = introT;
        this._phaseModel.points = this._particles.pointCount;

        // debug: автопауза при входе воспроизведения в выбранную фазу.
        if (
            this._config.debugPauseOnPhase !== "off"
            && phaseInfo.name === this._config.debugPauseOnPhase
            && this._lastPhaseName !== phaseInfo.name
            && !this._timelineConfig.paused
        ) {
            if (!this._timelineConfig.enable) {
                this._timelineConfig.enable = true;
                this._timeline.requestSeek(introT);
            }
            this._timelineConfig.paused = true;
            this._saveTimelineConfig();
        }
        this._lastPhaseName = phaseInfo.name;

        this._particles.updateUniforms(t01, introT, this._config);

        const revealK = getIntroPhaseProgressByName(this._config.phase, "reveal", t01);
        const flashK = getIntroPhaseProgressByName(this._config.phase, "flash", t01, false);
        const dissolve = 1 - smoothstep01(0.3, 1, flashK);
        const ghostOpacity = this._config.modelRevealEnable ? this._config.modelOpacity * revealK * dissolve : 0;
        this._reveal.setGhostOpacity(ghostOpacity);

        this._timeline.syncUI();
        this._saveLabStateThrottled(elapsed);

        this._renderer.render(this._scene, this._camera);

        if (this._info) {
            const loading = this._loadingCharacterId ? ` · loading ${this._loadingCharacterId}...` : "";
            this._info.textContent =
                `${this._config.selectedCharacterId} · phase ${phaseInfo.name} ${phaseInfo.phaseT.toFixed(2)}`
                + ` · t ${introT.toFixed(2)}/${duration.toFixed(1)}s`
                + ` · pts ${this._particles.pointCount}${loading}`;
        }
        this._runtimeTools.endFrame();
    };

    private _onResize = () => {
        const width = Math.max(1, this._canvas.clientWidth || window.innerWidth || 1);
        const height = Math.max(1, this._canvas.clientHeight || window.innerHeight || 1);
        this._camera.aspect = width / height;
        this._camera.updateProjectionMatrix();
        this._renderer.setSize(width, height, false);
        this._particles.setViewport(this._renderer.getPixelRatio(), height);
    };
}
