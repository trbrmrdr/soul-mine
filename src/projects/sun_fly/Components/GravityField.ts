import * as THREE from 'three'
import { Vector3 } from 'three'
import { HeightParams, heightValue } from '../heightField'
import { conf_many } from '../config'

// Simple CPU particle cloud that visualizes “gravitational” intensity of the height field.
// Particles drift and are pulled toward areas with higher absolute height.
export class GravityField extends THREE.Points {
  private velocities: Float32Array
  private count: number
  private bounds: number
  private params: HeightParams
  private origin: Vector3

  constructor(count = 1500, bounds = conf_many.width_plane) {
    const geometry = new THREE.BufferGeometry()
    const positions = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      positions[i * 3 + 0] = (Math.random() - 0.5) * bounds
      positions[i * 3 + 1] = 0
      positions[i * 3 + 2] = (Math.random() - 0.5) * bounds
      sizes[i] = Math.random()
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1))

    const material = new THREE.PointsMaterial({
      size: 3.5,
      color: '#6ec7ff',
      opacity: 0.55,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    super(geometry, material)

    this.count = count
    this.bounds = bounds
    this.velocities = new Float32Array(count * 3)
    this.params = {
      amplitude: 1,
      frequency: 1,
      speed: new THREE.Vector2(),
      time: 0,
      confCameraTarget: new Vector3(),
    }
    this.origin = new Vector3()
  }

  setHeightParams(params: HeightParams, origin: Vector3) {
    this.params = params
    this.origin.copy(origin)
  }

  update(dt: number) {
    const positions = this.geometry.getAttribute('position') as THREE.BufferAttribute
    const sizeAttr = this.geometry.getAttribute('size') as THREE.BufferAttribute
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3
      let x = positions.getX(i)
      let y = positions.getY(i)
      let z = positions.getZ(i)

      // Sample height and gradient (finite differences)
      const h = heightValue(x - this.origin.x, z - this.origin.z, this.params)
      const h_dx = heightValue(x + 0.5 - this.origin.x, z - this.origin.z, this.params) - h
      const h_dz = heightValue(x - this.origin.x, z + 0.5 - this.origin.z, this.params) - h

      // Attraction toward high |height|
      const attract = Math.tanh(Math.abs(h) * 0.6)
      const vx = this.velocities[ix + 0]
      const vy = this.velocities[ix + 1]
      const vz = this.velocities[ix + 2]

      const ax = (-h_dx * 0.9) + (Math.random() - 0.5) * 0.05
      const az = (-h_dz * 0.9) + (Math.random() - 0.5) * 0.05
      const ay = (attract - y * 0.02) * 0.4

      // Integrate
      const nvx = (vx + ax * dt) * 0.96
      const nvy = (vy + ay * dt) * 0.94
      const nvz = (vz + az * dt) * 0.96

      x += nvx * dt * 60
      y += nvy * dt * 60
      z += nvz * dt * 60

      // Wrap bounds in XZ, clamp Y
      const half = this.bounds * 0.5
      if (x < -half) x = half
      if (x > half) x = -half
      if (z < -half) z = half
      if (z > half) z = -half
      y = Math.max(-this.params.amplitude, Math.min(this.params.amplitude * 1.5, y))

      positions.setXYZ(i, x, y, z)
      sizeAttr.setX(i, 0.4 + attract * 1.6)
      this.velocities[ix + 0] = nvx
      this.velocities[ix + 1] = nvy
      this.velocities[ix + 2] = nvz
    }
    positions.needsUpdate = true
    sizeAttr.needsUpdate = true
  }
}

