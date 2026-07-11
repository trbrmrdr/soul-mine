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
import { PencilConfig } from './PencilConfig'

export type PencilRuntime = {
  resolution: string
  renderMs: number
}

export class PencilLinesPass extends Pass {
  fsQuad: FullScreenQuad
  material: PencilLinesShader
  normalMaterial: MeshNormalMaterial

  surfaceBuffer: WebGLRenderTarget

  scene: Scene
  readonly runtime: PencilRuntime = { resolution: '1 × 1', renderMs: 0 }
  private _baseWidth = 1
  private _baseHeight = 1
  private _scaleResolution = 1
  constructor(scene: Scene, private readonly _getCamera: () => Camera, config: PencilConfig) {
    super()
    this.scene = scene

    this.fsQuad = new FullScreenQuad()
    this.material = new PencilLinesShader(1, 1)

    this.fsQuad.material = this.material

    const surfaceBuffer = new WebGLRenderTarget(
      1,
      1
    )
    surfaceBuffer.texture.format = RGBAFormat
    surfaceBuffer.texture.type = HalfFloatType
    surfaceBuffer.texture.minFilter = NearestFilter
    surfaceBuffer.texture.magFilter = NearestFilter
    surfaceBuffer.texture.generateMipmaps = false
    surfaceBuffer.stencilBuffer = false
    this.surfaceBuffer = surfaceBuffer

    this.normalMaterial = new MeshNormalMaterial()

    this.setConfig(config)
  }

  render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget
  ) {
    const startedAt = performance.now()
    const depthBuffer = writeBuffer.depthBuffer
    writeBuffer.depthBuffer = false

    renderer.setRenderTarget(this.surfaceBuffer)
    const overrideMaterialValue = this.scene.overrideMaterial
    const backgroundValue = this.scene.background

    this.scene.overrideMaterial = this.normalMaterial
    this.scene.background = null
    renderer.clear()
    renderer.render(this.scene, this._getCamera())
    this.scene.overrideMaterial = overrideMaterialValue
    this.scene.background = backgroundValue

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
    this.runtime.renderMs = performance.now() - startedAt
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

  setConfig(config: PencilConfig) {
    this.enabled = config.enabled
    this.material.uniforms.uLineColor.value.set(config.lineColor)
    this.material.uniforms.uLineOpacity.value = config.lineOpacity
    this.material.uniforms.uEdgeLow.value = config.edgeLow
    this.material.uniforms.uEdgeHigh.value = config.edgeHigh
    this.material.uniforms.uDiffuseWeight.value = config.diffuseWeight
    this.material.uniforms.uNormalWeight.value = config.normalWeight
    this.material.uniforms.uNoiseStrength.value = config.noiseStrength
    this.setScaleResolution(config.resolutionScale)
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
    this.runtime.resolution = `${width} × ${height}`
  }
}
