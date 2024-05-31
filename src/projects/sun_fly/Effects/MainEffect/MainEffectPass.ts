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
    Material,
    Clock
} from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass'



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

    noiseMap: Texture
    backMap: Texture

    timer = new Clock();
    constructor() {
        super();
        this.material = new ShaderMaterial(TestShader)
        this.fsQuad = new FullScreenQuad(this.material)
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

        this.material.uniforms.readBuffer.value = readBuffer.texture
        this.material.uniforms.u_time.value = this.timer.getElapsedTime()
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

    }

}

export { MainEffectPass };
