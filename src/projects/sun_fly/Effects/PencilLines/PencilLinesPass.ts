import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass'
import type { Camera, Scene, WebGLRenderer } from 'three'
import {
  HalfFloatType,
  MeshNormalMaterial,
  NearestFilter,
  RGBAFormat,
  WebGLRenderTarget,
} from 'three'
import { PencilLinesShader } from './PencilLinesShader'
import { options } from '../../options'
// import type { Engine } from '../engine/Engine'

export class PencilLinesPass extends Pass {
  fsQuad: FullScreenQuad
  material: PencilLinesShader
  normalMaterial: MeshNormalMaterial

  surfaceBuffer: WebGLRenderTarget

  camera: Camera = options.camera
  scene: Scene
  private _baseWidth = 1
  private _baseHeight = 1
  private _scaleResolution = 1
  constructor(scene: Scene, width: number, height: number, near = 0.01, far = 10000) {
    super()
    this.scene = scene

    this.fsQuad = new FullScreenQuad()
    this.material = new PencilLinesShader(width, height)

    this.fsQuad.material = this.material

    const surfaceBuffer = new WebGLRenderTarget(
      width,
      height
    )
    surfaceBuffer.texture.format = RGBAFormat
    surfaceBuffer.texture.type = HalfFloatType
    surfaceBuffer.texture.minFilter = NearestFilter
    surfaceBuffer.texture.magFilter = NearestFilter
    surfaceBuffer.texture.generateMipmaps = false
    surfaceBuffer.stencilBuffer = false
    this.surfaceBuffer = surfaceBuffer

    this.normalMaterial = new MeshNormalMaterial()

    this.material.uniforms.uCameraNear.value = near
    this.material.uniforms.uCameraFar.value = far
  }

  render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget
  ) {
    const depthBuffer = writeBuffer.depthBuffer
    writeBuffer.depthBuffer = false

    renderer.setRenderTarget(this.surfaceBuffer)
    const overrideMaterialValue = this.scene.overrideMaterial

    this.scene.overrideMaterial = this.normalMaterial
    renderer.render(this.scene, this.camera)
    this.scene.overrideMaterial = overrideMaterialValue

    this.material.uniforms.uDiffuse.value = readBuffer.texture
    this.material.uniforms.uDepthBuffer.value = readBuffer.depthTexture
    this.material.uniforms.uSurfaceBuffer.value = this.surfaceBuffer.texture

    if (this.renderToScreen) {
      renderer.setRenderTarget(null)
      this.fsQuad.render(renderer)
    } else {
      renderer.setRenderTarget(writeBuffer)
      if (this.clear) renderer.clear()
      this.fsQuad.render(renderer)
    }

    writeBuffer.depthBuffer = depthBuffer
  }

  dispose() {
    this.material.dispose()
    this.fsQuad.dispose()
    this.surfaceBuffer.dispose()
  }

  setScaleResolution(scale: number) {
    this._scaleResolution = Math.max(0.15, Math.min(1, Number(scale) || 1))
    this._applyScaledSize()
  }

  setSize(width: number, height: number) {
    this._baseWidth = Math.max(1, Math.floor(width))
    this._baseHeight = Math.max(1, Math.floor(height))
    this._applyScaledSize()
  }

  private _applyScaledSize() {
    const width = Math.max(1, Math.floor(this._baseWidth * this._scaleResolution))
    const height = Math.max(1, Math.floor(this._baseHeight * this._scaleResolution))
    this.surfaceBuffer.setSize(width, height)
    this.material.setSize(width, height)
  }
}
