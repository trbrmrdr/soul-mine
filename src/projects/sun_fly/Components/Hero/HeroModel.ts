import {
    AnimationAction,
    AnimationMixer,
    AxesHelper,
    Box3,
    BufferGeometry,
    Group,
    Line,
    LineBasicMaterial,
    Mesh,
    MeshBasicMaterial,
    Object3D,
    Quaternion,
    SkeletonHelper,
    Sphere,
    SphereGeometry,
    Vector3
} from "three";
import { LoopOnce, LoopRepeat } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { PI_HALF } from "../../../../helper/Math";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigResetButton } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { HeroActorMeasuredBounds } from "./HeroActorProfileConfig";
import { HERO_DEBUG_COLORS } from "./HeroDebugColors";
import { HERO_MODEL_DEBUG_LEGEND } from "./HeroDebugGuiMeta";

export type HeroModelMountConfig = {
    position: Vector3;
    rotation: Vector3;
    scale: number;
};

export type HeroModelConfig = {
    debug: boolean;
    mount: HeroModelMountConfig;
};

export type HeroCameraBoneScope = "MAIN" | "ALL";

export type HeroCameraBoneCandidate = {
    id: string;
    label: string;
    parentId: string | null;
    main: boolean;
};

type HeroCameraBoneEntry = HeroCameraBoneCandidate & {
    bone: Object3D;
};

export function createHeroModelConfigDefaults(): HeroModelConfig {
    return {
        debug: false,
        mount: {
            position: new Vector3(0, 0.5, 0),
            rotation: new Vector3(0, PI_HALF, 0),
            scale: 4,
        },
    };
}

export class HeroModel {
    conf: HeroModelConfig = createHeroModelConfigDefaults();

    readonly root = new Group();

    object: any = null;
    mixer: AnimationMixer | null = null;

    private readonly _debugRoot = new Group();
    private readonly _mountRoot = new Group();
    private readonly _baseRotationRoot = new Group();
    private readonly _scaleRoot = new Group();
    private readonly _representationRoot = new Group();
    private readonly _sceneRoot = new Group();
    private readonly _zeroAxes = new AxesHelper(0.18);
    private readonly _mountAxes = new AxesHelper(0.28);
    private readonly _rawAxes = new AxesHelper(0.22);
    private readonly _baseAxes = new AxesHelper(0.26);
    private readonly _scaledAxes = new AxesHelper(0.22);
    private readonly _mountLine = new Line(
        new BufferGeometry().setFromPoints([new Vector3(), new Vector3()]),
        new LineBasicMaterial({ color: HERO_DEBUG_COLORS.modelMountLine })
    );
    private readonly _zeroPoint = new Mesh(
        new SphereGeometry(0.022),
        new MeshBasicMaterial({ color: HERO_DEBUG_COLORS.modelZeroPoint })
    );
    private readonly _mountPoint = new Mesh(
        new SphereGeometry(0.026),
        new MeshBasicMaterial({ color: HERO_DEBUG_COLORS.modelMountPoint })
    );

    private _modelScene: Object3D | null = null;
    private _boundingRadius = 0;
    private _boundingRadiusScale = 0;
    private readonly _boundingBox = new Box3();
    private readonly _boundingSize = new Vector3();
    private readonly _measureBox = new Box3();
    private readonly _measureSize = new Vector3();
    private readonly _measureCenterWorld = new Vector3();
    private readonly _measureCenterLocal = new Vector3();
    private readonly _measureSphere = new Sphere();
    private _skeletonHelper: SkeletonHelper | null = null;
    private readonly _cameraBoneById = new Map<string, HeroCameraBoneEntry>();
    private readonly _cameraBoneEntries: HeroCameraBoneEntry[] = [];
    private readonly _cameraMainBoneEntries: HeroCameraBoneEntry[] = [];
    private readonly _cameraBoneWorldScale = new Vector3();
    private _motionYaw = 0;
    private _motionPitch = 0;
    private _motionBank = 0;
    private _animationPaused = false;
    private _activeAction: AnimationAction | null = null;
    private _lastAction: AnimationAction | null = null;
    private readonly _animationActions = new Map<string, AnimationAction>();
    private _rootDebugVisible = false;
    private _modelFolder: FolderApi | null = null;
    private _modelLoadToken = 0;

    constructor() {
        this.conf = this._createNormalizedConfig(
            options.Read("hero_confModel", this.conf, true),
        );

        [this._zeroAxes, this._mountAxes, this._rawAxes, this._baseAxes, this._scaledAxes].forEach((axes) => {
            axes.setColors(HERO_DEBUG_COLORS.axisX, HERO_DEBUG_COLORS.axisY, HERO_DEBUG_COLORS.axisZ);
        });

        this._zeroAxes.name = "hero_model_zero_axes";
        this._mountAxes.name = "hero_model_mount_axes";
        this._rawAxes.name = "hero_model_raw_axes";
        this._baseAxes.name = "hero_model_base_axes";
        this._scaledAxes.name = "hero_model_scaled_axes";
        this._mountLine.name = "hero_model_mount_line";
        this._zeroPoint.name = "hero_model_zero_point";
        this._mountPoint.name = "hero_model_mount_point";

        this.root.name = "hero_model_motion_yaw_root";
        this._debugRoot.name = "hero_model_debug_root";
        this._mountRoot.name = "hero_model_mount_root";
        this._baseRotationRoot.name = "hero_model_base_rotation_root";
        this._scaleRoot.name = "hero_model_scale_root";
        this._representationRoot.name = "hero_model_representation_root";
        this._sceneRoot.name = "hero_model_scene_root";

        // В debug показываем:
        // zero point — локальный ноль героя,
        // mount point — базовую точку привязки модели,
        // raw axes — исходные оси загруженной сцены,
        // skeleton — кости модели.
        this.root.add(this._debugRoot);
        this.root.add(this._mountRoot);
        this._mountRoot.add(this._baseRotationRoot);
        this._baseRotationRoot.add(this._scaleRoot);
        this._scaleRoot.add(this._representationRoot);
        this._representationRoot.add(this._sceneRoot);

        this._debugRoot.add(this._mountLine);
        this._debugRoot.add(this._zeroAxes);
        this._debugRoot.add(this._zeroPoint);
        this._mountRoot.add(this._mountAxes);
        this._mountRoot.add(this._mountPoint);
        this._mountRoot.add(this._rawAxes);
        this._baseRotationRoot.add(this._baseAxes);
        this._scaleRoot.add(this._scaledAxes);

        this._syncAxesVisible();
        this._applyTransform();
    }

    /** Скрывает только production visual scene; model debug остаётся независимым. */
    setRepresentationVisible(visible: boolean) {
        this._representationRoot.visible = visible === true;
    }

    isRepresentationVisible() {
        return this._representationRoot.visible;
    }

    initGUI(
        rootFolder: FolderApi,
        {
            onMountChange,
        }: {
            onMountChange: () => void;
        }
    ) {
        this._modelFolder = rootFolder.addFolder({
            title: "Model mount",
            expanded: false
        }).on("fold", () => {
            this._syncAxesVisible();
        });
        const onDebugChange = () => {
            this._saveConfig();
            this._syncAxesVisible();
        };
        addConfigDescriptionList({
            folder: this._modelFolder,
            expanded: false,
            items: [
                {
                    name: "debug colors",
                    desc: "Model mount debug показывает оси, mount point, zero point и skeleton helper модели; это debug геометрии модели, не motion-векторы.",
                },
            ],
        });
        addConfigDebugToggle({
            folder: this._modelFolder,
            model: this.conf as unknown as Record<string, any>,
            key: "debug",
            title: "D",
            tooltip: "Model debug axes",
            legend: HERO_MODEL_DEBUG_LEGEND,
            onChange: onDebugChange,
        });
        addConfigResetButton({
            folder: this._modelFolder,
            target: this.conf as unknown as Record<string, any>,
            getDefaults: () => createHeroModelConfigDefaults() as unknown as Record<string, any>,
            tooltip: "Reset Model mount",
            onReset: () => {
                this.refresh(true);
                onMountChange();
            },
        });

        this._modelFolder.addInput(this.conf.mount, "position", { step: 0.01 }).on("change", onMountChange);
        this._modelFolder.addInput(this.conf.mount, "rotation", { step: 0.01 }).on("change", onMountChange);
        this._modelFolder.addInput(this.conf.mount, "scale", { min: 0.001, step: 0.001 }).on("change", onMountChange);
    }

    load(object: any) {
        const loadToken = ++this._modelLoadToken;
        this.object = object;

        const scene = (object as any).scene as Object3D | undefined;
        this._modelScene = scene ?? object;
        const textureReadyPromise = (object as any)?.userData?.textureReadyPromise
            ?? (this._modelScene as any)?.userData?.textureReadyPromise;
        const textureReady = !textureReadyPromise
            || (object as any)?.userData?.textureReady === true
            || (this._modelScene as any)?.userData?.textureReady === true;
        this._modelScene.removeFromParent();
        this._sceneRoot.clear();
        this._sceneRoot.visible = textureReady;
        this._sceneRoot.add(this._modelScene);

        this.mixer = new AnimationMixer(this.root);
        this._animationActions.clear();
        this._activeAction = null;
        this._lastAction = null;

        const animations = ((object as any).animations ?? []) as any[];
        animations.forEach((anim) => {
            this._animationActions.set(anim.name, this.mixer!.clipAction(anim, this.root));
        });

        this._rebuildSkeletonHelper();
        this._rebuildCameraBones();
        this._applyTransform();
        this.setAction();
        this._syncAxesVisible();
        this._boundingRadius = 0;

        if (textureReadyPromise && !textureReady) {
            Promise.resolve(textureReadyPromise)
                .then(() => {
                    if (loadToken !== this._modelLoadToken) return;
                    this._sceneRoot.visible = true;
                })
                .catch((error) => {
                    if (loadToken !== this._modelLoadToken) return;
                    this._sceneRoot.visible = false;
                    console.warn("[HeroModel] character textures are not ready, model stays hidden", error);
                });
        }
    }

    update(delta: number) {
        if (!this._animationPaused) this.mixer?.update(delta);
    }

    setAnimationPaused(paused: boolean) {
        this._animationPaused = paused === true;
    }

    isAnimationPaused() {
        return this._animationPaused;
    }

    // Половина максимального габарита модели в world units (после mount.scale).
    // Считается лениво один раз на модель/scale; используется визуальными слоями
    // (cloud wake и т.п.), физику героя не трогает.
    getBoundingRadius(): number {
        if (!this._modelScene) return 0;
        const scale = Math.max(0.001, Number(this.conf.mount.scale) || 1);
        if (this._boundingRadius <= 0 || this._boundingRadiusScale !== scale) {
            this._boundingBox.setFromObject(this._modelScene);
            if (this._boundingBox.isEmpty()) return 0;
            this._boundingBox.getSize(this._boundingSize);
            this._boundingRadius = Math.max(this._boundingSize.x, this._boundingSize.y, this._boundingSize.z) * 0.5;
            this._boundingRadiusScale = scale;
        }
        return this._boundingRadius;
    }

    measureMountedBounds(): HeroActorMeasuredBounds | null {
        if (!this._modelScene) return null;

        this.root.updateWorldMatrix(true, true);
        this._measureBox.setFromObject(this._sceneRoot);
        if (this._measureBox.isEmpty()) return null;

        this._measureBox.getSize(this._measureSize);
        this._measureBox.getCenter(this._measureCenterWorld);
        this._measureBox.getBoundingSphere(this._measureSphere);
        this._measureCenterLocal.copy(this._measureCenterWorld);
        this.root.worldToLocal(this._measureCenterLocal);

        const width = Math.max(0.001, this._measureSize.x);
        const height = Math.max(0.001, this._measureSize.y);
        const depth = Math.max(0.001, this._measureSize.z);
        const radius = Math.max(width, depth) * 0.5;

        return {
            width,
            height,
            depth,
            radius,
            sphereRadius: Math.max(0.001, this._measureSphere.radius),
            center: this._measureCenterLocal.clone(),
        };
    }

    getMountedWorldBounds(outBox: Box3, outSphere?: Sphere) {
        if (!this._modelScene) return false;

        this.root.updateWorldMatrix(true, true);
        outBox.setFromObject(this._sceneRoot);
        if (outBox.isEmpty()) return false;
        if (outSphere) {
            outBox.getBoundingSphere(outSphere);
        }
        return true;
    }

    getCameraBoneCandidates(scope: HeroCameraBoneScope = "MAIN"): readonly HeroCameraBoneCandidate[] {
        return scope === "ALL" ? this._cameraBoneEntries : this._cameraMainBoneEntries;
    }

    getCameraBoneCounts() {
        return {
            main: this._cameraMainBoneEntries.length,
            all: this._cameraBoneEntries.length,
        };
    }

    getCameraBoneLabel(id: string) {
        return this._cameraBoneById.get(id)?.label ?? null;
    }

    prepareCameraBoneFrame() {
        if (this._cameraBoneEntries.length === 0) return;
        this.root.updateWorldMatrix(true, true);
    }

    getCameraBoneWorldPosition(id: string, out: Vector3) {
        const entry = this._cameraBoneById.get(id);
        if (!entry) return false;
        out.setFromMatrixPosition(entry.bone.matrixWorld);
        return true;
    }

    /**
     * Возвращает фактический world-frame кости из текущего визуального кадра.
     * Он включает authored animation и все procedural-родители модели
     * (surface-align, yaw, pitch и bank), поэтому picker, camera socket и
     * editable helper всегда читают одну и ту же точку.
     */
    resolveCameraBoneFrame(
        id: string,
        outPosition: Vector3,
        outQuaternion: Quaternion,
    ) {
        const entry = this._cameraBoneById.get(id);
        if (!entry) return false;

        entry.bone.updateWorldMatrix(true, false);
        entry.bone.matrixWorld.decompose(
            outPosition,
            outQuaternion,
            this._cameraBoneWorldScale,
        );
        return true;
    }

    /** Read-only фактический frame корня визуальной модели этого кадра. */
    resolveCameraRootFrame(
        outPosition: Vector3,
        outQuaternion: Quaternion,
    ) {
        this.root.updateWorldMatrix(true, false);
        this.root.matrixWorld.decompose(
            outPosition,
            outQuaternion,
            this._cameraBoneWorldScale,
        );
        return true;
    }

    // Read-only geometry contract for character-owned visual effects. The
    // returned meshes keep their authored materials, UV sets and skeletons;
    // callers may sample them but must not mutate the source geometry.
    getSpiritSurfaceMeshes(out: Mesh[] = []) {
        out.length = 0;
        if (!this._modelScene) return out;
        this._modelScene.traverse((child) => {
            const mesh = child as Mesh;
            if (!(mesh as any).isMesh || !mesh.geometry?.getAttribute("position")) return;
            out.push(mesh);
        });
        return out;
    }

    /** Root published to host look adapters; geometry identity stays model-owned. */
    getVisualRoot() {
        return this._modelScene;
    }

    dispose() {
        this._modelLoadToken++;
        this._animationActions.clear();
        this._activeAction = null;
        this._lastAction = null;
        this.mixer = null;
        this._animationPaused = false;
        this.object = null;
        this._modelScene = null;
        this._cameraBoneById.clear();
        this._cameraBoneEntries.length = 0;
        this._cameraMainBoneEntries.length = 0;
        this._removeSkeletonHelper();
        this._sceneRoot.clear();
        this._sceneRoot.visible = true;
    }

    refresh(save = true) {
        this._normalizeConfigInPlace();
        this._applyTransform();
        this._boundingRadius = 0;

        if (save) {
            this._saveConfig();
        }

        this._syncAxesVisible();
    }

    loadConfigFromOptions() {
        const next = this._createNormalizedConfig(
            options.Read("hero_confModel", this.conf, true),
        );
        this.conf.mount.position.copy(next.mount.position);
        this.conf.mount.rotation.copy(next.mount.rotation);
        this.conf.mount.scale = next.mount.scale;
        this._applyTransform();
        this._syncAxesVisible();
    }

    applyMountConfig(source: Partial<HeroModelMountConfig> | null | undefined, save = false) {
        if (!source) return;

        if (source.position) {
            this.conf.mount.position.copy(objV3Get(source.position));
        }
        if (source.rotation) {
            this.conf.mount.rotation.copy(objV3Get(source.rotation));
        }
        if (source.scale != null) {
            this.conf.mount.scale = Math.max(0.001, Number(source.scale) || this.conf.mount.scale);
        }

        this.refresh(save);
    }

    save() {
        this._normalizeConfigInPlace();
        this._saveConfig();
    }

    setDebugVisible(show: boolean) {
        this._rootDebugVisible = show;
        this._syncAxesVisible();
    }

    setMotionYaw(yaw: number) {
        this._motionYaw = yaw;
        this._applyYaw();
    }

    setMotionBank(bank: number) {
        this._motionBank = Number.isFinite(Number(bank)) ? Number(bank) : 0;
        this._applyBaseRotation();
    }

    setMotionPitch(pitch: number) {
        this._motionPitch = Number.isFinite(Number(pitch)) ? Number(pitch) : 0;
        this._applyBaseRotation();
    }

    setActionTimeScale(scale: number) {
        const safeScale = Number.isFinite(Number(scale)) && Number(scale) > 0
            ? Number(scale)
            : 1;
        if (this._activeAction) {
            this._activeAction.timeScale = safeScale;
        }
    }

    resumeActiveAction(loop = true, timeScale = 1, name = "") {
        let action = this._activeAction;
        if (!action && name) {
            action = this._animationActions.get(name) ?? null;
        }
        if (!action) {
            const first = this._animationActions.values().next();
            action = first.done ? null : first.value;
        }
        if (!action) return;
        this._activeAction = action;
        const safeScale = Number.isFinite(Number(timeScale)) && Number(timeScale) > 0
            ? Number(timeScale)
            : 1;
        action.enabled = true;
        action.paused = false;
        action.timeScale = safeScale;
        action.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
        action.clampWhenFinished = !loop;
        action.play();
    }

    setAction(name = "", fade = 0.35, reset = false, loop = true) {
        let nextAction = name ? this._animationActions.get(name) ?? null : null;
        if (!nextAction) {
            const first = this._animationActions.values().next();
            nextAction = first.done ? null : first.value;
        }

        if (!nextAction) return;
        if (nextAction === this._activeAction) {
            if (!reset) return;
            this._activeAction.enabled = true;
            this._activeAction.timeScale = 1;
            this._activeAction.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
            this._activeAction.clampWhenFinished = !loop;
            this._activeAction.reset();
            this._activeAction.play();
            return;
        }

        this._lastAction = this._activeAction;
        this._activeAction = nextAction;
        if (this._lastAction) {
            this._lastAction.timeScale = 1;
        }
        this._activeAction.timeScale = 1;
        this._lastAction?.fadeOut(fade);
        this._activeAction.enabled = true;
        this._activeAction.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
        this._activeAction.clampWhenFinished = !loop;
        if (reset) {
            this._activeAction.reset();
        }
        this._activeAction.fadeIn(fade);
        this._activeAction.play();
    }

    getActionState() {
        if (!this._activeAction) return null;
        const clip = this._activeAction.getClip();
        return {
            name: clip.name,
            time: this._activeAction.time,
            duration: clip.duration,
            loop: this._activeAction.loop === LoopRepeat,
            timeScale: this._activeAction.timeScale,
        };
    }

    getActionDuration(name: string) {
        const clip = this._animationActions.get(name)?.getClip();
        return clip ? clip.duration : null;
    }

    private _createNormalizedConfig(source: any): HeroModelConfig {
        const mount = source?.mount ?? source ?? {};

        return {
            debug: source?.debug === true,
            mount: {
                position: objV3Get(mount.position ?? source?.position ?? createHeroModelConfigDefaults().mount.position),
                rotation: objV3Get(mount.rotation ?? source?.rotation ?? createHeroModelConfigDefaults().mount.rotation),
                scale: Math.max(0.001, Number(mount.scale ?? source?.scale) || createHeroModelConfigDefaults().mount.scale),
            },
        };
    }

    private _normalizeConfigInPlace() {
        const next = this._createNormalizedConfig(this.conf);
        this.conf.mount.position.copy(next.mount.position);
        this.conf.mount.rotation.copy(next.mount.rotation);
        this.conf.mount.scale = next.mount.scale;
    }

    private _applyTransform() {
        const scale = Math.max(0.001, Number(this.conf.mount.scale) || 1);

        this._applyMountPosition();
        this._applyBaseRotation();
        this._scaleRoot.scale.set(scale, scale, scale);
        this._syncDebugGeometry();
        this._applyYaw();
    }

    private _applyBaseRotation() {
        const rot = objV3Get(this.conf.mount.rotation);
        this._baseRotationRoot.rotation.set(rot.x + this._motionPitch, 0, rot.z + this._motionBank);
    }

    private _applyMountPosition() {
        this._mountRoot.position.copy(objV3Get(this.conf.mount.position));
    }

    private _applyYaw() {
        this.root.rotation.set(0, this._motionYaw + this.conf.mount.rotation.y, 0);
    }

    private _syncDebugGeometry() {
        const points = [
            new Vector3(),
            objV3Get(this.conf.mount.position),
        ];
        this._mountLine.geometry.setFromPoints(points);
    }

    private _removeSkeletonHelper() {
        if (!this._skeletonHelper) return;
        this._skeletonHelper.removeFromParent();
        this._skeletonHelper = null;
    }

    private _rebuildSkeletonHelper() {
        this._removeSkeletonHelper();
        if (!this._modelScene) return;

        let hasSkinnedMesh = false;
        this._modelScene.traverse((child) => {
            if ((child as any).isSkinnedMesh) {
                hasSkinnedMesh = true;
            }
        });

        if (!hasSkinnedMesh) return;

        this._skeletonHelper = new SkeletonHelper(this._modelScene);
        this._skeletonHelper.name = "hero_model_skeleton_helper";
        this._debugRoot.add(this._skeletonHelper);
    }

    private _rebuildCameraBones() {
        this._cameraBoneById.clear();
        this._cameraBoneEntries.length = 0;
        this._cameraMainBoneEntries.length = 0;
        if (!this._modelScene) return;

        const bones: Object3D[] = [];
        this._modelScene.traverse((child) => {
            if ((child as any).isBone === true) bones.push(child);
        });
        if (bones.length === 0) return;

        const nameCounts = new Map<string, number>();
        bones.forEach((bone, index) => {
            const name = bone.name.trim() || `Bone ${index + 1}`;
            nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
        });
        const nameIndices = new Map<string, number>();
        const boneIds = new Map<Object3D, string>();
        bones.forEach((bone, index) => {
            const name = bone.name.trim() || `Bone ${index + 1}`;
            const occurrence = (nameIndices.get(name) ?? 0) + 1;
            nameIndices.set(name, occurrence);
            const duplicate = (nameCounts.get(name) ?? 0) > 1;
            boneIds.set(bone, duplicate ? `${name}#${occurrence}` : name);
        });

        bones.forEach((bone, index) => {
            const id = boneIds.get(bone)!;
            const baseLabel = bone.name.trim() || `Bone ${index + 1}`;
            const duplicate = (nameCounts.get(baseLabel) ?? 0) > 1;
            const occurrence = Number(id.slice(id.lastIndexOf("#") + 1));
            let parent = bone.parent;
            let parentId: string | null = null;
            while (parent) {
                const resolved = boneIds.get(parent);
                if (resolved) {
                    parentId = resolved;
                    break;
                }
                parent = parent.parent;
            }
            const entry: HeroCameraBoneEntry = {
                id,
                label: duplicate ? `${baseLabel} · ${occurrence}` : baseLabel,
                parentId,
                main: false,
                bone,
            };
            this._cameraBoneEntries.push(entry);
            this._cameraBoneById.set(id, entry);
        });

        const mainIds = new Set<string>();
        const excluded = /(end|mouth|beak|peck|toe|finger|claw|tail|wing|feather|prop|eye|fish)/i;
        const structural = /(root|center|pelvis|hips?|waist|spine|chest|torso|body)/i;
        this._cameraBoneEntries.forEach((entry) => {
            if (!excluded.test(entry.label) && structural.test(entry.label)) {
                mainIds.add(entry.id);
            }
        });

        const head = this._cameraBoneEntries.find((entry) => (
            /^head(?:[._\s]|$)/i.test(entry.label) && !excluded.test(entry.label)
        ));
        if (head) {
            let cursor: HeroCameraBoneEntry | undefined = head;
            while (cursor) {
                mainIds.add(cursor.id);
                cursor = cursor.parentId ? this._cameraBoneById.get(cursor.parentId) : undefined;
            }
        } else {
            this._cameraBoneEntries.forEach((entry) => {
                if (!excluded.test(entry.label) && /(neck|head)/i.test(entry.label)) {
                    mainIds.add(entry.id);
                }
            });
        }

        if (mainIds.size === 0) {
            this._cameraBoneEntries
                .filter((entry) => entry.parentId === null)
                .slice(0, 8)
                .forEach((entry) => mainIds.add(entry.id));
        }

        this._cameraBoneEntries.forEach((entry) => {
            entry.main = mainIds.has(entry.id);
            if (entry.main) this._cameraMainBoneEntries.push(entry);
        });
    }

    private _saveConfig() {
        options.Set("hero_confModel", this.conf);
    }

    private _syncAxesVisible() {
        const show = this.conf.debug === true;
        this._debugRoot.visible = show;
        this._rawAxes.visible = show;
        this._baseAxes.visible = show;
        this._scaledAxes.visible = show;
        this._zeroAxes.visible = show;
        this._mountAxes.visible = show;
        this._mountLine.visible = show;
        this._zeroPoint.visible = show;
        this._mountPoint.visible = show;
        if (this._skeletonHelper) {
            this._skeletonHelper.visible = show;
        }
    }
}
