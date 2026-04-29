
import * as THREE from 'three';
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader';
import { addTexture, textures } from './TextureLoader';
import { apply_KHR_Material_GLTF, KHRMaterialProfileName } from '../helper/ThreeHelper';




export default class BaseAssetLoader {
    static sources = [
        {
            name: 'room',
            src: `assets/space_room/all_details.gltf?` + Date.now(),
        },
    ]

    static _callback: () => void;
    // @ts-ignore
    static assets: Map<string, THREE.Object3D> = {};
    static _manager = new THREE.LoadingManager();

    constructor() { }

    static traverseObj = (mesh) => { }

    public static load(callback: () => void, traverseObj = null, no_traverse = false) {
        this._callback = callback;
        this.traverseObj = traverseObj;

        textures


        this._manager.onLoad = () => {
            if (this._callback) {
                this._callback();
            }
        };

        this.loadGL(no_traverse);

    }

    private static loadGL(no_traverse = false) {
        const loader = new GLTFLoader(this._manager)
        const dracoLoader = new DRACOLoader();
        loader.setDRACOLoader(dracoLoader);

        if (this.sources.length <= 0) {
            this._manager.onLoad();
        }
        this.sources.map((item, i) => {
            const src = item.src;

            loader.load(src, (gltf) => {

                const mesh = gltf.scene.children[0];
                // // @ts-ignore
                // mesh.modelGameName = item.name;

                // Единая точка совместимости для KHR_materials_pbrSpecularGlossiness:
                // подгружаем текстуры и патчим материалы сразу после загрузки GLTF.
                const sourceNoQuery = typeof src === "string" ? src.split("?")[0].toLowerCase() : "";
                let profileName: KHRMaterialProfileName = "default";

                if (/kingfisher|common\.kingfisher|glb_common_kingfisher/.test(sourceNoQuery)) {
                    profileName = "kingfisher";
                } else if (/whale|humpback/.test(sourceNoQuery)) {
                    profileName = "whale";
                } else if (/sparrow|eurasian\.tree\.sparrow|treesparrow/.test(sourceNoQuery)) {
                    profileName = "sparrow";
                } else if (/platypus/.test(sourceNoQuery)) {
                    profileName = "platypus";
                } else if (/cheetah/.test(sourceNoQuery)) {
                    profileName = "cheetah";
                }

                apply_KHR_Material_GLTF(gltf, textures, addTexture, undefined, {
                    profile: profileName
                });

                if (!no_traverse) {
                    // console.log(gltf.scene.children)
                    gltf.scene.traverse((object) => {
                        // if (object.type == "Group") return;
                        //@ts-ignore
                        if (object.material) {
                            //@ts-ignore
                            // console.log(object.material)
                            //@ts-ignore
                            const material = object.material as THREE.Material;
                            material.side = THREE.DoubleSide;
                            // //@ts-ignore
                            // material.wireframe = true
                        }
                        if(this.traverseObj)this.traverseObj(object)
                    })
                }
                this.assets[item.name] = gltf;
                this.assets[mesh.name] = gltf.scene;
            }, (xhr) => {
                // console.log(xhr);
                console.log((xhr.loaded / xhr.total * 100) + '% loaded');
            }, (err) => {
                console.error(src, err);
            })
        })

    }
}

export { BaseAssetLoader as AssetLoader };
