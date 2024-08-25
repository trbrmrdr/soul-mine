

import { text } from 'stream/consumers';
import BaseAssetLoader from '../../base/BaseAssetLoader';
import { addTexture } from '../../base/TextureLoader';



export default class AssetLoader_sf extends BaseAssetLoader {


    static three_map = {
        //"#e2c41c"
        "dreamweaver_tree-yellow": {
            src: `assets/sun_fly/VEGETATION_TREE/dreamweaver_tree-yellow/scene.gltf?` + Date.now(),
        },

        // //"#c4d1cf"
        // "pale_radiance_tree-white": {
        //     src: `assets/sun_fly/VEGETATION_TREE/pale_radiance_tree-white/scene.gltf?` + Date.now(),
        // },
        // "ghostleaf_tree-white": {
        //     src: `assets/sun_fly/VEGETATION_TREE/ghostleaf_tree-white/scene.gltf?` + Date.now(),
        // },

        // // //"#e100ff"
        // "moonlight_ash_tree-pink": {
        //     src: `assets/sun_fly/VEGETATION_TREE/moonlight_ash_tree-pink/scene.gltf?` + Date.now(),
        // },
        // "#1ad614" аркой
        // "nimbus_willow_2_tree-green": {
        //     src: `assets/sun_fly/VEGETATION_TREE/nimbus_willow_2_tree-green/scene.gltf?` + Date.now(),
        // },
        // "#00ff3c"
        "nimbus_willow_tree-green2": {
            src: `assets/sun_fly/VEGETATION_TREE/nimbus_willow_tree-green2/scene.gltf?` + Date.now(),
        },

        // //"#ff0000"
        "riverwood_tree-red": {
            src: `assets/sun_fly/VEGETATION_TREE/riverwood_tree-red/scene.gltf?` + Date.now(),
        },
        // "scarlet_maple_tree-red": {
        //     src: `assets/sun_fly/VEGETATION_TREE/scarlet_maple_tree-red/scene.gltf?` + Date.now(),
        // },


        // //"#9000ff"
        "violet_elm_tree-blue-p": {

            src: `assets/sun_fly/VEGETATION_TREE/violet_elm_tree-blue-p/scene.gltf?` + Date.now(),
        },
        // "whispering_elm_tree-blue-p": {
        //     src: `assets/sun_fly/VEGETATION_TREE/whispering_elm_tree-blue-p/scene.gltf?` + Date.now(),
        // },
    };

    static override  sources = [
        {
            name: 'bird',
            src: `assets/sun_fly/bird/glb_common_kingfisher/scene.gltf?` + Date.now(),
            // src: `assets/sun_fly/04- Humpback.Whale/c79d4871844e424181d3256234db5adb_Textured.gltf?` + Date.now(),
        },
        // {
        //     name: 'three',
        //     src: `assets/sun_fly/VEGETATION_TREE/riverwood_tree-red/scene.gltf?` + Date.now(),
        // },
    ]


    constructor() {
        super()

    }


    public static load(callback: () => void, traverseObj = null, no_traverse = false) {
        Object.keys(AssetLoader_sf.three_map).forEach(name => {

            // const conf = AssetLoader_sf.three_map[name]
            // // var textures = {};
            // Object.keys(conf.textures).forEach(text_name => {
            //     // textures[text_name] =
            //     addTexture(text_name, conf.textures[text_name]);
            // })


            AssetLoader_sf.sources.push({
                name: name,
                src: AssetLoader_sf.three_map[name].src
            })
        })

        super.load(callback, traverseObj, no_traverse)
    }

}

export { BaseAssetLoader as AssetLoader };
