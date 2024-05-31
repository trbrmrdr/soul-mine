
import {
    BufferGeometry,
    Camera,
    Group,
    Material,
    Scene,
    Sprite,
    SpriteMaterial,
    WebGLRenderer,
} from 'three';
import TextTexture from '@seregpie/three.text-texture';

export class TextSprite extends Sprite {
    constructor(
        {
            fontSize = 1,
            ...options
        } = {},
        material = new SpriteMaterial({
            depthWrite: false,
            depthTest: false,
        }),
    ) {
        super(material);
        let texture = new TextTexture({
            fontSize,
            ...options,
        });
        this.material.map = texture;
    }


    once = true;
    // onAfterRender: (renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: Group) => void;
    //@ts-ignore
    onBeforeRender(renderer: WebGLRenderer, scene: Scene, camera: Camera, geometry: BufferGeometry, material: Material, group: Group) {
        
        //@ts-ignore
        let texture = material.map;
        if (texture.checkFontFace()) {
            let { scale } = this;
            let {
                height,
                width,
            } = texture;
            if (width && height) {
                scale.setX(width).setY(height);
                texture.setOptimalPixelRatio(this, renderer, camera);
                texture.redraw();
            } else {
                scale.setScalar(1);
            }
        } else {
            texture.loadFontFace();
        }
    }

    dispose() {
        let { material } = this;
        let { map: texture } = material;
        texture.dispose();
        material.dispose();
    }
};