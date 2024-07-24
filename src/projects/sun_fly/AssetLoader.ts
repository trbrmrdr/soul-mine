

import BaseAssetLoader from '../../base/BaseAssetLoader';



export default class AssetLoader_sf extends BaseAssetLoader {



    static override  sources = [
        // {
        //     name: 'room',
        //     src: `assets/space_room/all_details.gltf?` + Date.now(),
        // },
    ]


    constructor() { super() }

}

export { BaseAssetLoader as AssetLoader };
