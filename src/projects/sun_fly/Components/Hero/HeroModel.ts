import { AnimationAction, AnimationMixer, AxesHelper, Group, Object3D, Vector3 } from "three";
import { FolderApi } from "tweakpane";

import { options } from "../../options";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { PI_HALF } from "../../../../helper/Math";

export type HeroModelConfig = {
    position: Vector3;
    rotation: Vector3;
    scale: number;
    focusOffset: Vector3;
};

export class HeroModel {
    conf: HeroModelConfig = {
        position: new Vector3(0, 0.5, 0),
        rotation: new Vector3(0, PI_HALF, 0),
        scale: 4,
        focusOffset: new Vector3(0, 0, 0),
    };

    readonly root = new Group();

    object: any = null;
    mixer: AnimationMixer | null = null;

    private readonly _offsetRoot = new Group();
    private readonly _baseAxesRoot = new Group();
    private readonly _modelRoot = new Group();
    private readonly _rawAxes = new AxesHelper(0.18);
    private readonly _baseAxes = new AxesHelper(0.32);

    private _modelScene: Object3D | null = null;
    private _motionYaw = 0;
    private _activeAction: AnimationAction | null = null;
    private _lastAction: AnimationAction | null = null;
    private readonly _animationActions = new Map<string, AnimationAction>();
    private _rootDebugVisible = false;
    private _modelFolder: FolderApi | null = null;

    constructor() {
        this.conf = options.Read("hero_confModel", this.conf, true);
        this._normalizeConfig();

        this._rawAxes.name = "hero_model_axes_raw";
        this._baseAxes.name = "hero_model_axes_base";

        this.root.name = "hero_model_yaw_root";
        this._offsetRoot.name = "hero_model_offset_root";
        this._baseAxesRoot.name = "hero_model_base_axes_root";
        this._modelRoot.name = "hero_model_root";

        // Две системы осей:
        // rawAxes показывают исходную ось загруженной модели,
        // baseAxes показывают ось после наших базовых правок rotation/scale.
        this.root.add(this._offsetRoot);
        this._offsetRoot.add(this._rawAxes);
        this._offsetRoot.add(this._baseAxesRoot);
        this._offsetRoot.add(this._modelRoot);
        this._baseAxesRoot.add(this._baseAxes);

        this._syncAxesVisible();
        this._applyTransform();
    }

    initGUI(rootFolder: FolderApi, onChange: () => void) {
        this._modelFolder = rootFolder.addFolder({
            title: "Model",
            expanded: false
        }).on("fold", () => {
            this._syncAxesVisible();
        });

        this._modelFolder.addInput(this.conf, "position", { step: 0.01 }).on("change", () => {
            onChange();
        });
        this._modelFolder.addInput(this.conf, "rotation", { step: 0.01 }).on("change", () => {
            onChange();
        });
        this._modelFolder.addInput(this.conf, "scale", { min: 0.001, step: 0.01 }).on("change", () => {
            onChange();
        });
    }

    load(object: any) {
        this.object = object;

        const scene = (object as any).scene as Object3D | undefined;
        this._modelScene = scene ?? object;
        this._modelScene.removeFromParent();
        this._modelRoot.clear();
        this._modelRoot.add(this._modelScene);

        this.mixer = new AnimationMixer(this.root);
        this._animationActions.clear();
        this._activeAction = null;
        this._lastAction = null;

        const animations = ((object as any).animations ?? []) as any[];
        animations.forEach((anim) => {
            this._animationActions.set(anim.name, this.mixer!.clipAction(anim, this.root));
        });

        this._applyTransform();
        this.setAction();
        this._syncAxesVisible();
    }

    update(delta: number) {
        this.mixer?.update(delta);
    }

    dispose() {
        this._animationActions.clear();
        this._activeAction = null;
        this._lastAction = null;
        this.mixer = null;
        this.object = null;
        this._modelScene = null;
        this._modelRoot.clear();
    }

    refresh(save = true) {
        this._normalizeConfig();
        this._applyTransform();

        if (save) {
            this.conf = options.Set("hero_confModel", this.conf);
            this._normalizeConfig();
            this._applyTransform();
        }

        this._syncAxesVisible();
    }

    setDebugVisible(show: boolean) {
        this._rootDebugVisible = show;
        this._syncAxesVisible();
    }

    setMotionYaw(yaw: number) {
        this._motionYaw = yaw;
        this._applyYaw();
    }

    setAction(name = "Bird|fly_B2") {
        let nextAction = this._animationActions.get(name) ?? null;
        if (!nextAction) {
            const first = this._animationActions.values().next();
            nextAction = first.done ? null : first.value;
        }

        if (!nextAction || nextAction === this._activeAction) return;

        this._lastAction = this._activeAction;
        this._activeAction = nextAction;
        this._lastAction?.fadeOut(1);
        this._activeAction.reset();
        this._activeAction.fadeIn(1);
        this._activeAction.play();
    }

    private _normalizeConfig() {
        this.conf = {
            position: objV3Get(this.conf.position),
            rotation: objV3Get(this.conf.rotation),
            scale: Math.max(0.001, Number(this.conf.scale) || 1),
            focusOffset: objV3Get(this.conf.focusOffset),
        };
    }

    private _applyTransform() {
        const pos = objV3Get(this.conf.position);
        const rot = objV3Get(this.conf.rotation);
        const scale = Math.max(0.001, Number(this.conf.scale) || 1);

        this._offsetRoot.position.copy(pos);
        this._baseAxesRoot.rotation.set(rot.x, 0, rot.z);
        this._modelRoot.rotation.set(rot.x, 0, rot.z);
        this._modelRoot.scale.set(scale, scale, scale);
        this._applyYaw();
    }

    private _applyYaw() {
        this.root.rotation.set(0, this._motionYaw + this.conf.rotation.y, 0);
    }

    private _syncAxesVisible() {
        const show = this._rootDebugVisible && !!this._modelFolder?.expanded;
        this._rawAxes.visible = show;
        this._baseAxes.visible = show;
    }
}
