import { ShaderMaterial, TextureLoader, Vector2 } from 'three'
import { options } from '../../options';

import fragmentShader from './pencil-lines.frag';
import vertexShader from './pencil-lines.vert';


export class PencilLinesShader extends ShaderMaterial {
    constructor(width: number, height: number) {
        super({
            uniforms: {
                uDiffuse: { value: null },
                uResolution: {
                    value: new Vector2(1, 1),
                },
                uDepthBuffer: { value: null },
                uSurfaceBuffer: { value: null },
                uCameraNear: { value: options.camera.near },
                uCameraFar: { value: options.camera.far },

                uColorTexture: {
                    value: new TextureLoader().load('./assets/color-noise.png'),
                },
                uCloudTexture: {
                    value: new TextureLoader().load('./assets/cloud-noise.png'),
                },
            },
            'fragmentShader': fragmentShader,
            'vertexShader': vertexShader,
        })

        this.uniforms.uResolution.value = new Vector2(
            width,
            height
        )
    }

    update() { }

    setSize(width: number, height: number) {
        this.uniforms.uResolution.value = new Vector2(width, height)
    }
}