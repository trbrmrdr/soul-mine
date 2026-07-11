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
    Material,
    Clock
} from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass'


const CopyShader = {
    uniforms: {
        tDiffuse: { value: null },
        opacity: { value: 1.0 }
    },

    vertexShader: `
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,

    fragmentShader: `
		uniform float opacity;
		uniform sampler2D tDiffuse;
		varying vec2 vUv;
		void main() {
			gl_FragColor = texture2D( tDiffuse, vUv );
			gl_FragColor.a *= opacity;
		}`
};

var fragmentSource = require('./effectFragment.glsl');

const TestShader = {
    uniforms: {

        u_time: { value: 0.0 },
        speedNoise: { value: 0.135 },
        iterFbn: { value: 2 },
        readBuffer: { value: null },

    },

    vertexShader: `
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
		}`,

    fragmentShader: fragmentSource
}
class MainEffectPass extends Pass {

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

    timer = new Clock();
    constructor() {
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

    override setSize(width: number, height: number) {
        this._baseWidth = Math.max(1, Math.floor(width))
        this._baseHeight = Math.max(1, Math.floor(height))
        this._applyScaledSize()
    }

    private _applyScaledSize() {
        this._scaledTarget.setSize(
            Math.max(1, Math.floor(this._baseWidth * this._scaleResolution)),
            Math.max(1, Math.floor(this._baseHeight * this._scaleResolution)),
        )
    }

    override  render(renderer: WebGLRenderer,
        writeBuffer: WebGLRenderTarget,
        readBuffer: WebGLRenderTarget,
        /* deltaTime: number,
        maskActive: boolean */) {

        this.material.uniforms.readBuffer.value = readBuffer.texture
        this.material.uniforms.u_time.value = this.timer.getElapsedTime()
        // this.material.uniforms.Res0.value = new Vector2(150,150)
        // this.material.uniforms.Res0.value = new Vector2(readBuffer.width*0.25, readBuffer.height*0.25)

        if (this._scaleResolution < 0.999) {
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

    }

}

export { MainEffectPass };
