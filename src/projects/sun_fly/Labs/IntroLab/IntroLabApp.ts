import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";

import options from "../../options";
import AssetLoader_sf from "../../AssetLoader_sf";
import { CharacterProfiles, getCharacterProfile } from "../../Components/Characters/CharacterProfiles";
import { addConfigDebugToggle, addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";
import { SimTimeline, SimTimelineConfig } from "../../Debug/SimTimeline";
import {
    INTRO_PHASE_NAMES,
    IntroLabConfig,
    clamp01,
    createIntroLabDefaults,
    getIntroPhaseInfo,
    normalizeIntroLabConfig,
    smoothstep01,
    INTRO_LAB_LIMITS,
} from "./IntroLabConfig";
import {
    INTRO_DEBUG_INFO,
    INTRO_DEBUG_MONITORS,
    INTRO_LINES_INFO,
    INTRO_MODEL_INFO,
    INTRO_MOTION_INFO,
    INTRO_PHASES_INFO,
    INTRO_PHASE_MONITORS,
    INTRO_POINTS_INFO,
    INTRO_SCENE_INFO,
} from "./IntroLabGuiMeta";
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
    private readonly _phaseModel = { phase: "origin", phase_t: 0, t01: 0, points: 0, sim_t: 0 };

    private _sourceScene: THREE.Object3D | null = null;
    private _targetSet: IntroTargetSet | null = null;
    private _loadToken = 0;
    private _loadingCharacterId: string | null = null;
    private _lastPhaseName = "";
    private _rebuildTimer: number | null = null;
    private _rafId: number | null = null;
    private _lastStateSaveAt = -1;
    private _lastSavedStateKey = "";

    constructor(canvas: HTMLCanvasElement, info: HTMLElement | null = null) {
        this._canvas = canvas;
        this._info = info;

        this._configureOptions();

        this._config = options.Read(CONFIG_KEY, createIntroLabDefaults(), true);
        normalizeIntroLabConfig(this._config, Object.keys(CharacterProfiles));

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
        if (this._rafId != null) return;
        this._tick();
    }

    dispose() {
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
        options.gui?.dispose?.();
    }

    private _configureOptions() {
        options.gui?.dispose?.();
        options.mainKey = LAB_STORAGE_KEY;
        options.name_versiones = LAB_VERSION;
        options.characterConfigId = null;
        options._inited = false;
        options.init();
        Object.assign(options.base, {
            hasOrthographicCamera: false,
            backColor: LAB_BACK_COLOR,
            enablePencill: false,
            mainEffect: false,
            scaleResolution: 0.5,
            bloomEffect: {
                enable: false,
                strength: 0,
                radius: 0,
                threshold: 0,
            },
            acvaEffect: {
                enable: false,
                acvaEffectSampl: 1,
            },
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

    private _saveConfig = () => {
        normalizeIntroLabConfig(this._config, Object.keys(CharacterProfiles));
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
        const mount = (profile.configSeed as any)?.hero_confModel?.mount;
        const yaw = Number(mount?.rotation?.y) || 0;

        const targetSet = this._sampler.sample(
            this._sourceScene,
            this._config.selectedCharacterId,
            this._config.pointCount,
            yaw,
        );
        if (!targetSet) {
            console.error(`[IntroLab] target sampling failed for "${this._config.selectedCharacterId}"`);
            return;
        }
        this._targetSet = targetSet;
        this._particles.rebuild(targetSet, this._config);
        this._reveal.setModel(this._sourceScene, targetSet);
        this._phaseModel.points = targetSet.count;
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
        const characterOptions: Record<string, string> = {};
        Object.keys(CharacterProfiles).forEach((id) => {
            characterOptions[CharacterProfiles[id].label] = id;
        });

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
        points.addInput(this._config, "pointSizeMin", { label: "size_min", min: 0.2, max: 16, step: 0.1 }).on("change", this._saveConfig);
        points.addInput(this._config, "pointSizeMax", { label: "size_max", min: 0.2, max: 24, step: 0.1 }).on("change", this._saveConfig);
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
            onChange: () => {
                this._saveConfig();
                this._particles.syncDebugVisibility(this._config);
            },
        });

        const phases = gui.addFolder({ title: "Phases", expanded: false });
        const phaseInput = (key: keyof IntroLabConfig["phase"], label: string) => {
            phases.addInput(this._config.phase, key, { label, min: 0.01, max: 1, step: 0.001 }).on("change", () => {
                this._saveConfig();
                try {
                    (gui as any).refresh?.();
                } catch (_) {
                    // noop
                }
            });
        };
        phaseInput("originEnd", "origin_end");
        phaseInput("spread2dEnd", "spread2d_end");
        phaseInput("spread3dEnd", "spread3d_end");
        phaseInput("searchEnd", "search_end");
        phaseInput("settleEnd", "settle_end");
        phaseInput("revealEnd", "reveal_end");
        phaseInput("flashEnd", "flash_end");
        addConfigDescriptionList({
            folder: phases,
            expanded: false,
            items: INTRO_PHASES_INFO,
            model: this._phaseModel,
            monitors: INTRO_PHASE_MONITORS,
        });

        const motion = gui.addFolder({ title: "Motion", expanded: false });
        motion.addInput(this._config, "spread2dRadius", { label: "spread2d_radius", min: 0.1, max: 12, step: 0.05 }).on("change", this._saveConfig);
        motion.addInput(this._config, "spread3dDepth", { label: "spread3d_depth", min: 0, max: 12, step: 0.05 }).on("change", this._saveConfig);
        motion.addInput(this._config, "noiseAmpX", { label: "noise_amp_x", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "noiseAmpY", { label: "noise_amp_y", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "noiseAmpZ", { label: "noise_amp_z", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "noiseSpeed", { label: "noise_speed", min: 0, max: 8, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "orbitStrength", { label: "orbit_strength", min: 0, max: 4, step: 0.01 }).on("change", this._saveConfig);
        motion.addInput(this._config, "settleStrength", { label: "settle_strength", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: motion,
            expanded: false,
            items: INTRO_MOTION_INFO,
        });

        const lines = gui.addFolder({ title: "Lines", expanded: false });
        lines.addInput(this._config, "lineEnable", { label: "line_enable" }).on("change", this._saveConfig);
        lines.addInput(this._config, "lineCount", {
            label: "line_count",
            min: INTRO_LAB_LIMITS.lineCount.min,
            max: INTRO_LAB_LIMITS.lineCount.max,
            step: 10,
        }).on("change", () => {
            this._saveConfig();
            this._particles.rebuildLines(this._config);
        });
        lines.addInput(this._config, "lineOpacity", { label: "line_opacity", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
        addConfigDescriptionList({
            folder: lines,
            expanded: false,
            items: INTRO_LINES_INFO,
        });

        const model = gui.addFolder({ title: "Model Reveal", expanded: false });
        model.addInput(this._config, "modelRevealEnable", { label: "reveal_enable" }).on("change", this._saveConfig);
        model.addInput(this._config, "modelOpacity", { label: "model_opacity", min: 0, max: 1, step: 0.01 }).on("change", this._saveConfig);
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
            onChange: () => {
                this._saveConfig();
                this._particles.syncDebugVisibility(this._config);
            },
        });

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

        this._timeline.initGUI({
            gui,
            canvasParent: document.body,
            onSaveConfig: this._saveTimelineConfig,
            getGuiExpanded: () => options.gui?.expanded === true,
        });
    }

    // ---------- цикл ----------

    private _tick = () => {
        this._rafId = requestAnimationFrame(this._tick);

        const delta = Math.min(this._clock.getDelta(), 0.1);
        const elapsed = this._clock.elapsedTime;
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

        const t01 = clamp01(introT / duration);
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

        const revealK = smoothstep01(this._config.phase.settleEnd, this._config.phase.revealEnd, t01);
        const flashK = clamp01((t01 - this._config.phase.revealEnd) / Math.max(this._config.phase.flashEnd - this._config.phase.revealEnd, 1e-4));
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
