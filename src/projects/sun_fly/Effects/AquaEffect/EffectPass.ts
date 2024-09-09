import {
    WebGLRenderTarget,
    MeshNormalMaterial,
    ShaderMaterial,
    Vector2,
    Vector4,
    DepthTexture,
    NearestFilter,
    WebGLRenderer,
    TextureLoader,
    Texture,
    Material
} from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass'
import { options } from '../../options';
import { textures_old } from '../../config';


const CopyShader = {
    uniforms: {
        'tDiffuse': { value: null },
        'opacity': { value: 1.0 }
    },

    vertexShader: /* glsl */`
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,

    fragmentShader: /* glsl */`
		uniform float opacity;
		uniform sampler2D tDiffuse;
		varying vec2 vUv;
		void main() {
			gl_FragColor = texture2D( tDiffuse, vUv );
			gl_FragColor.a *= opacity;
		}`

};



// import fragmentSource from './effectFragment.glsl';
var fragmentSource = require('./effectFragment.glsl');

const TestShader = {
    uniforms: {

        'opacity': { value: 1.0 },

        Res: { value: new Vector2() },
        Res0: { value: new Vector2() },
        'tDiffuse': { value: null },


        SampNum: { value: 4 },
        backMap: { value: null },

        noiseMap: { value: null },
        noiseRes: { value: new Vector2(1 / 256, 1 / 256) }
    },

    vertexShader: `
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,

    fragmentShader: fragmentSource
}
class EffectPass extends Pass {

    fsQuad: FullScreenQuad
    material: ShaderMaterial

    noiseMap: Texture
    backMap: Texture
    constructor() {
        super();
        this.material = new ShaderMaterial(TestShader)
        this.fsQuad = new FullScreenQuad(this.material)

        this.noiseMap = textures_old.noise;//new TextureLoader().load("./assets/noise.png");
        this.material.uniforms.noiseRes.value = new Vector2(256., 256.);

        // this.noiseMap = new TextureLoader().load("./assets/color-noise.png");
        // this.material.uniforms.noiseRes.value = new Vector2(512,  512);

        this.backMap = textures_old.noise_mat;//new TextureLoader().load("./assets/noise_metal.jpeg");

        this.material.uniforms.noiseMap.value = this.noiseMap
        this.material.uniforms.backMap.value = this.backMap
    }

    dispose() {
        this.material.dispose()
        this.fsQuad.dispose()
    }

    override  render(renderer: WebGLRenderer,
        writeBuffer: WebGLRenderTarget,
        readBuffer: WebGLRenderTarget,
        /* deltaTime: number,
        maskActive: boolean */) {

        this.material.uniforms.SampNum.value = options.base.acvaEffect.acvaEffectSampl;
        this.material.uniforms.tDiffuse.value = readBuffer.texture
        this.material.uniforms.Res.value = new Vector2(readBuffer.width, readBuffer.height)

        this.material.uniforms.Res0.value = this.material.uniforms.Res.value
        // this.material.uniforms.Res0.value = new Vector2(150,150)
        // this.material.uniforms.Res0.value = new Vector2(readBuffer.width*0.25, readBuffer.height*0.25)

        if (this.renderToScreen) {
            renderer.setRenderTarget(null)
            this.fsQuad.render(renderer)
        } else {
            renderer.setRenderTarget(writeBuffer)
            if (this.clear) renderer.clear()
            this.fsQuad.render(renderer)
        }

        /*  const uniforms = this.fsQuad.material.uniforms;
         uniforms.normalEdgeStrength.value = this.normalEdgeStrength;
         uniforms.depthEdgeStrength.value = this.depthEdgeStrength;
 
         renderer.setRenderTarget(this.beautyRenderTarget);
         renderer.render(this.scene, this.camera);
 
         const overrideMaterial_old = this.scene.overrideMaterial;
         renderer.setRenderTarget(this.normalRenderTarget);
         this.scene.overrideMaterial = this.normalMaterial;
         renderer.render(this.scene, this.camera);
         this.scene.overrideMaterial = overrideMaterial_old;
 
         uniforms.tDiffuse.value = this.beautyRenderTarget.texture;
         uniforms.tDepth.value = this.beautyRenderTarget.depthTexture;
         uniforms.tNormal.value = this.normalRenderTarget.texture;
 
         if (this.renderToScreen) {
 
             renderer.setRenderTarget(null);
 
         } else {
 
             renderer.setRenderTarget(writeBuffer);
 
             if (this.clear) renderer.clear();
 
         }
 
         this.fsQuad.render(renderer); */

    }

}

export { EffectPass };
