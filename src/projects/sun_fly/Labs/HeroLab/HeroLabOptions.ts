import { Vector3 } from "three";

import BaseOptions from "../../../../base/BaseOptions";
import { plugins } from "../../../../../libs-extend/plugin-essentials-main/src";
import { HERO_LAB_VISUAL_CONFIG_KEY } from "./HeroLabVisualProfiles";
import {
    HERO_LAB_SAVE_DIRECTORY,
    loadHeroLabProjectSaveCatalog,
} from "./saves/ProjectSaveCatalog";
import { prepareHeroLabProjectSaveSnapshot } from "./HeroLabProjectSaveDefaults";
import { migrateSunFlyLocalStorageNamespace } from "../../RuntimeConfig/SunFlyStorageKeys";
import { HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY } from "./HeroLabCharacterMaterialDefaults";

const CONFIG_KEY = "hero_lab_config";
const VIEW_STATE_KEY = "hero_lab_view_state";
const CAMERA_MIGRATION_KEY = "hero_lab_base_camera_migrated";

function copyVector(target: Vector3, source: any, fallback: Vector3) {
    const x = Number(source?.x);
    const y = Number(source?.y);
    const z = Number(source?.z);
    target.set(
        Number.isFinite(x) ? x : fallback.x,
        Number.isFinite(y) ? y : fallback.y,
        Number.isFinite(z) ? z : fallback.z,
    );
}

export default class HeroLabOptions extends BaseOptions {
    static name_versiones = "hero lab 0.2";
    static display_name_versiones = "Hero Lab";
    static mainKey = "Sun-Flye-HeroLab";
    static projectSaveCatalogLoader = loadHeroLabProjectSaveCatalog;
    static projectSaveDirectoryPath = HERO_LAB_SAVE_DIRECTORY;
    static projectSaveSnapshotPrepare = prepareHeroLabProjectSaveSnapshot;
    static _inited = false;
    static preferCharacterSeedForNewKeys = true;
    static readonly isolatedCharacterScopedStorageKeys = new Set<string>([
        "hero_confModel",
        HERO_LAB_VISUAL_CONFIG_KEY,
        "hero_lab_whale_material_details_config",
        "hero_lab_jellyfish_material_details_config",
        HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY,
    ]);
    static readonly characterScopedStorageKeys = new Set<string>([
        ...Array.from(BaseOptions.characterScopedStorageKeys),
        HERO_LAB_VISUAL_CONFIG_KEY,
        "hero_lab_whale_material_details_config",
        "hero_lab_jellyfish_material_details_config",
        HERO_LAB_CHEETAH_MATERIAL_CONFIG_KEY,
    ]);

    static base: any = {
        hasOrthographicCamera: false,
        secondViewScale: 0.25,
        renderQuality: {
            pixelRatioMode: "auto",
            pixelRatio: 1,
            maxPixelRatio: 2,
        },
        cameraPersp: {
            position: new Vector3(0.8, 1.05, 3.2),
            rotation: new Vector3(),
            target: new Vector3(0, 0.45, 0),
            targetOrbit: new Vector3(0, 0.45, 0),
        },
        cameraOrto: {
            zoom: 5,
            position: new Vector3(0, 0, 5),
            rotation: new Vector3(),
        },
        speed: 1.25,
        developmentCamera: {
            enabled: true,
            followActor: false,
            captureInput: true,
            speed: 1.25,
            boost: 3,
            focusOnEnable: false,
            verticalAxis: "world",
        },
        debugDraw: {
            show_axes: false,
            show_grid: false,
            line_w: 1,
            vec_scale: 1,
            circle_s: 1,
        },
        objectColor: "#93deea",
        backColor: "#10151f",
        dPos: new Vector3(),
        dRot: new Vector3(),
        opacity: 0,
        helperBox: false,
        scaleResolution: 0.75,
    };

    static init(): typeof HeroLabOptions {
        if (this._inited) return this;
        this._inited = true;
        migrateSunFlyLocalStorageNamespace(this.mainKey);
        this.characterConfigId = null;
        super.init(false, () => {
            this.clearCache(true);
        });
        this.gui.registerPlugin({ plugins });

        if (Number(this.Get(CAMERA_MIGRATION_KEY, 0)) < 1) {
            const legacyConfig = this.Get(CONFIG_KEY, null) as any;
            const legacyDrive = legacyConfig?.cameraDrive;
            const developmentCamera = this.base.developmentCamera;
            developmentCamera.enabled = legacyDrive?.enabled !== false;
            developmentCamera.followActor = false;
            developmentCamera.captureInput = true;
            developmentCamera.speed = Math.max(0.05, Number(legacyDrive?.speed) || 1.25);
            developmentCamera.boost = 3;
            developmentCamera.focusOnEnable = false;
            developmentCamera.verticalAxis = "world";
            this.base.speed = developmentCamera.speed;

            const legacyView = this.Get(VIEW_STATE_KEY, null) as any;
            copyVector(this.base.cameraPersp.position, legacyView?.cameraPosition, new Vector3(0.8, 1.05, 3.2));
            copyVector(this.base.cameraPersp.target, legacyView?.controlsTarget, new Vector3(0, 0.45, 0));
            copyVector(this.base.cameraPersp.targetOrbit, legacyView?.controlsTarget, new Vector3(0, 0.45, 0));
            this.Set("base", this.base);
            this.Set(CAMERA_MIGRATION_KEY, 1);
        }

        this.setDebugMode(true, true);
        this.gui.expanded = true;
        return this;
    }
}

export { HeroLabOptions as options };
