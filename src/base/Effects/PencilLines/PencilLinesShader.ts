import { Color, ShaderMaterial, TextureLoader, Vector2 } from 'three'
import fragmentShader from './pencil-lines.frag';
import vertexShader from './pencil-lines.vert';


export class PencilLinesShader extends ShaderMaterial {
    constructor(width: number, height: number,near = 0.1, far = 1000) {
        super({
            uniforms: {
                uDiffuse: { value: null },
                uResolution: {
                    value: new Vector2(1, 1),
                },
                uDepthBuffer: { value: null },
                uSurfaceBuffer: { value: null },
                uCameraNear: { value: near },
                uCameraFar: { value: far },
                uLineColor: { value: new Color('#521f33') },
                uLineOpacity: { value: 0.5 },
                uEdgeLow: { value: 0.01 },
                uEdgeHigh: { value: 0.03 },
                uDiffuseWeight: { value: 0.6 },
                uNormalWeight: { value: 0.3 },
                uNoiseStrength: { value: 10 },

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
