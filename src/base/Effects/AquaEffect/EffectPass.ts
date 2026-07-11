import {
    WebGLRenderTarget,
    MeshNormalMaterial,
    ShaderMaterial,
    Vector2,
    Vector4,
    DepthTexture,
    LinearFilter,
    NearestFilter,
    WebGLRenderer,
    TextureLoader,
    Texture,
    Material
} from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass'
import { addTexture } from '../../TextureLoader';
import { AquaConfig } from './AquaConfig';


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
        uPigment: { value: 1.3 },
        uContrast: { value: 1.12 },
        uEdgeStrength: { value: 1.1 },
        uPaperStrength: { value: 0.12 },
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

    readonly runtime = { resolution: '1 × 1', renderMs: 0 }

    fsQuad: FullScreenQuad
    material: ShaderMaterial
    copyMaterial: ShaderMaterial
    copyQuad: FullScreenQuad

    noiseMap: Texture
    backMap: Texture
    private readonly _scaledTarget: WebGLRenderTarget
    private _baseWidth = 1
    private _baseHeight = 1
    private _scaleResolution = 1
    private _sampleCount = 4
    constructor(params: { sampleCount?: number } = {}) {
        super();
        this.material = new ShaderMaterial(TestShader)
        this.fsQuad = new FullScreenQuad(this.material)
        this.copyMaterial = new ShaderMaterial(CopyShader)
        this.copyQuad = new FullScreenQuad(this.copyMaterial)
        this._scaledTarget = new WebGLRenderTarget(1, 1, {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            depthBuffer: false,
            stencilBuffer: false,
        })

        this._sampleCount = Math.max(1, Math.round(Number(params.sampleCount) || 4))
        this.noiseMap = addTexture('base_effect_noise', "/assets/noise.png");
        this.material.uniforms.noiseRes.value = new Vector2(256., 256.);

        // this.noiseMap = new TextureLoader().load("./assets/color-noise.png");
        // this.material.uniforms.noiseRes.value = new Vector2(512,  512);

        this.backMap = addTexture('base_effect_noise_metal', "/assets/noise_metal_2.jpeg");

        this.material.uniforms.noiseMap.value = this.noiseMap
        this.material.uniforms.backMap.value = this.backMap
    }

    dispose() {
        this.material.dispose()
        this.fsQuad.dispose()
        this.copyMaterial.dispose()
        this.copyQuad.dispose()
        this._scaledTarget.dispose()
    }

    setScaleResolution(scale: number) {
        this._scaleResolution = Math.max(0.15, Math.min(1, Number(scale) || 1))
        this._applyScaledSize()
    }

    setSampleCount(value: number) {
        this._sampleCount = Math.max(1, Math.round(Number(value) || 1))
    }

    setConfig(config: AquaConfig) {
        this.enabled = config.enabled
        this.setScaleResolution(config.resolutionScale)
        this.setSampleCount(config.sampleCount)
        this.material.uniforms.uPigment.value = config.pigment
        this.material.uniforms.uContrast.value = config.contrast
        this.material.uniforms.uEdgeStrength.value = config.edgeStrength
        this.material.uniforms.uPaperStrength.value = config.paperStrength
    }

    override setSize(width: number, height: number) {
        this._baseWidth = Math.max(1, Math.floor(width))
        this._baseHeight = Math.max(1, Math.floor(height))
        this._applyScaledSize()
    }

    private _applyScaledSize() {
        const width = Math.max(1, Math.floor(this._baseWidth * this._scaleResolution))
        const height = Math.max(1, Math.floor(this._baseHeight * this._scaleResolution))
        this._scaledTarget.setSize(width, height)
        this.runtime.resolution = `${width} × ${height}`
    }

    override  render(renderer: WebGLRenderer,
        writeBuffer: WebGLRenderTarget,
        readBuffer: WebGLRenderTarget,
        /* deltaTime: number,
        maskActive: boolean */) {

        const startedAt = performance.now()

        const useScaledTarget = this._scaleResolution < 0.999;
        const outputWidth = useScaledTarget ? this._scaledTarget.width : readBuffer.width;
        const outputHeight = useScaledTarget ? this._scaledTarget.height : readBuffer.height;
        this.material.uniforms.SampNum.value = this._sampleCount;
        this.material.uniforms.tDiffuse.value = readBuffer.texture
        this.material.uniforms.Res.value.set(outputWidth, outputHeight)

        this.material.uniforms.Res0.value.set(readBuffer.width, readBuffer.height)
        // this.material.uniforms.Res0.value = new Vector2(150,150)
        // this.material.uniforms.Res0.value = new Vector2(readBuffer.width*0.25, readBuffer.height*0.25)

        if (useScaledTarget) {
            renderer.setRenderTarget(this._scaledTarget)
            renderer.clear()
            this.fsQuad.render(renderer)
            this.copyMaterial.uniforms.tDiffuse.value = this._scaledTarget.texture
            if (this.renderToScreen) {
                renderer.setRenderTarget(null)
                this.copyQuad.render(renderer)
            } else {
                renderer.setRenderTarget(writeBuffer)
                if (this.clear) renderer.clear()
                this.copyQuad.render(renderer)
            }
            this.runtime.renderMs = performance.now() - startedAt
            return
        }

        if (this.renderToScreen) {
            renderer.setRenderTarget(null)
            this.fsQuad.render(renderer)
        } else {
            renderer.setRenderTarget(writeBuffer)
            if (this.clear) renderer.clear()
            this.fsQuad.render(renderer)
        }
        this.runtime.renderMs = performance.now() - startedAt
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
