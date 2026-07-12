import { Vector2, Vector3 } from 'three'
import type { MorphMeshTerrainHeightConfig } from './MorphMeshEnvironmentConfig'

// Скалярные хелперы повторяют GLSL-функции из displace.glsl.
const mod289 = (x: number) => x - Math.floor(x * (1.0 / 289.0)) * 289.0
const permute = (x: number) => mod289(((x * 34.0) + 1.0) * x)
const taylorInvSqrt = (r: number) => 1.79284291400159 - 0.85373472095314 * r
const fade = (t: number) => t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
const fract = (x: number) => x - Math.floor(x)
const step = (edge: number, x: number) => (x < edge ? 0.0 : 1.0)

type Vec3 = [number, number, number]

// Прямой перенос perlin3d из shaders/partials/perlin3d.glsl.
function perlin3d(P: Vec3): number {
  let Pi0: Vec3 = [Math.floor(P[0]), Math.floor(P[1]), Math.floor(P[2])]
  let Pi1: Vec3 = [Pi0[0] + 1.0, Pi0[1] + 1.0, Pi0[2] + 1.0]
  Pi0 = [mod289(Pi0[0]), mod289(Pi0[1]), mod289(Pi0[2])]
  Pi1 = [mod289(Pi1[0]), mod289(Pi1[1]), mod289(Pi1[2])]

  const Pf0: Vec3 = [P[0] - Math.floor(P[0]), P[1] - Math.floor(P[1]), P[2] - Math.floor(P[2])]
  const Pf1: Vec3 = [Pf0[0] - 1.0, Pf0[1] - 1.0, Pf0[2] - 1.0]

  const ix = [Pi0[0], Pi1[0], Pi0[0], Pi1[0]]
  const iy = [Pi0[1], Pi0[1], Pi1[1], Pi1[1]]
  const iz0 = [Pi0[2], Pi0[2], Pi0[2], Pi0[2]]
  const iz1 = [Pi1[2], Pi1[2], Pi1[2], Pi1[2]]

  const permuteVec = (arr: number[]) => arr.map(permute)

  const ixy = permuteVec(permuteVec(ix).map((v, i) => v + iy[i]))
  const ixy0 = permuteVec(ixy.map((v, i) => v + iz0[i]))
  const ixy1 = permuteVec(ixy.map((v, i) => v + iz1[i]))

  let gx0 = ixy0.map(v => v / 7.0)
  let gy0 = gx0.map(v => fract(Math.floor(v) / 7.0) - 0.5)
  gx0 = gx0.map(v => fract(v))
  let gz0 = gx0.map((v, i) => 0.5 - Math.abs(v) - Math.abs(gy0[i]))
  const sz0 = gz0.map(v => step(v, 0.0))
  gx0 = gx0.map((v, i) => v - sz0[i] * (step(0.0, v) - 0.5))
  gy0 = gy0.map((v, i) => v - sz0[i] * (step(0.0, v) - 0.5))

  let gx1 = ixy1.map(v => v / 7.0)
  let gy1 = gx1.map(v => fract(Math.floor(v) / 7.0) - 0.5)
  gx1 = gx1.map(v => fract(v))
  let gz1 = gx1.map((v, i) => 0.5 - Math.abs(v) - Math.abs(gy1[i]))
  const sz1 = gz1.map(v => step(v, 0.0))
  gx1 = gx1.map((v, i) => v - sz1[i] * (step(0.0, v) - 0.5))
  gy1 = gy1.map((v, i) => v - sz1[i] * (step(0.0, v) - 0.5))

  const g000: Vec3 = [gx0[0], gy0[0], gz0[0]]
  const g100: Vec3 = [gx0[1], gy0[1], gz0[1]]
  const g010: Vec3 = [gx0[2], gy0[2], gz0[2]]
  const g110: Vec3 = [gx0[3], gy0[3], gz0[3]]
  const g001: Vec3 = [gx1[0], gy1[0], gz1[0]]
  const g101: Vec3 = [gx1[1], gy1[1], gz1[1]]
  const g011: Vec3 = [gx1[2], gy1[2], gz1[2]]
  const g111: Vec3 = [gx1[3], gy1[3], gz1[3]]

  const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

  const norm0 = [g000, g010, g100, g110].map(g => taylorInvSqrt(dot3(g, g)))
  const norm1 = [g001, g011, g101, g111].map(g => taylorInvSqrt(dot3(g, g)))

  ;[g000, g010, g100, g110].forEach((g, i) => {
    g[0] *= norm0[i]; g[1] *= norm0[i]; g[2] *= norm0[i]
  })
  ;[g001, g011, g101, g111].forEach((g, i) => {
    g[0] *= norm1[i]; g[1] *= norm1[i]; g[2] *= norm1[i]
  })

  const Pf0x = Pf0[0], Pf0y = Pf0[1], Pf0z = Pf0[2]
  const Pf1x = Pf1[0], Pf1y = Pf1[1], Pf1z = Pf1[2]

  const n000 = dot3(g000, [Pf0x, Pf0y, Pf0z])
  const n100 = dot3(g100, [Pf1x, Pf0y, Pf0z])
  const n010 = dot3(g010, [Pf0x, Pf1y, Pf0z])
  const n110 = dot3(g110, [Pf1x, Pf1y, Pf0z])
  const n001 = dot3(g001, [Pf0x, Pf0y, Pf1z])
  const n101 = dot3(g101, [Pf1x, Pf0y, Pf1z])
  const n011 = dot3(g011, [Pf0x, Pf1y, Pf1z])
  const n111 = dot3(g111, [Pf1x, Pf1y, Pf1z])

  const fade_xyz: Vec3 = [fade(Pf0x), fade(Pf0y), fade(Pf0z)]
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  const n_z0 = [mix(n000, n001, fade_xyz[2]), mix(n010, n011, fade_xyz[2])]
  const n_z1 = [mix(n100, n101, fade_xyz[2]), mix(n110, n111, fade_xyz[2])]
  const n_yz0 = mix(n_z0[0], n_z0[1], fade_xyz[1])
  const n_yz1 = mix(n_z1[0], n_z1[1], fade_xyz[1])
  const n_xyz = mix(n_yz0, n_yz1, fade_xyz[0])

  return 2.2 * n_xyz
}

export type HeightParams = {
  amplitude: number
  frequency: number
  speed: Vector2
  time: number
  fieldOffset: Vector2
  terrain?: MorphMeshTerrainHeightConfig | null
}

function seedOffset(seed: number, salt: number): number {
  let h = Math.imul((Math.floor(seed) || 1) ^ salt, 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h ^= h >>> 16
  return ((h >>> 0) / 4294967296) * 257.0
}

function layeredHeight01(fieldX: number, fieldZ: number, frequency: number, config: MorphMeshTerrainHeightConfig): number {
  const baseFrequency = Math.max(0.000001, Math.abs(frequency))
  const baseX = fieldX * baseFrequency
  const baseZ = -fieldZ * baseFrequency
  const seed = Math.floor(config.seed) || 1
  const ox = seedOffset(seed, 0x68bc21eb)
  const oz = seedOffset(seed, 0x02e5be93)

  const warpX = perlin3d([
    baseX * config.warp_scale + ox,
    0.0,
    baseZ * config.warp_scale + oz,
  ]) * config.warp_strength
  const warpZ = perlin3d([
    baseX * config.warp_scale + oz + 41.7,
    0.0,
    baseZ * config.warp_scale - ox - 17.3,
  ]) * config.warp_strength
  const x = baseX + warpX
  const z = baseZ + warpZ

  const macro = perlin3d([x * config.macro_scale + ox, 0.0, z * config.macro_scale + oz])
  const hills = perlin3d([x * config.hills_scale - oz, 0.0, z * config.hills_scale + ox])
  const ridgeNoise = perlin3d([x * config.ridge_scale + ox * 0.37, 0.0, z * config.ridge_scale - oz * 0.41])
  const ridge = (1.0 - Math.min(1, Math.abs(ridgeNoise))) * 2.0 - 1.0
  const detail = perlin3d([x * config.detail_scale - ox * 0.23, 0.0, z * config.detail_scale + oz * 0.29])
  const weight = Math.max(0.000001,
    config.macro_strength + config.hills_strength + config.ridge_strength + config.detail_strength)

  return Math.max(-1, Math.min(1, (
    macro * config.macro_strength
    + hills * config.hills_strength
    + ridge * config.ridge_strength
    + detail * config.detail_strength
  ) / weight))
}

// Статическая версия высоты без временных и scroll-смещений.
// Нужна для chunk-генератора, который хранит мир в координатах поля.
export function heightValueStatic(
  fieldX: number,
  fieldZ: number,
  amplitude: number,
  frequency: number,
  terrain: MorphMeshTerrainHeightConfig | null = null,
): number {
  const legacy = perlin3d([fieldX * frequency, 0.0, (-fieldZ) * frequency])
  if (!terrain?.enabled) return legacy * amplitude

  const layered = layeredHeight01(fieldX, fieldZ, frequency, terrain)
  const blend = Math.max(0, Math.min(1, Number(terrain.blend) || 0))
  return (legacy + (layered - legacy) * blend) * amplitude
}

/**
 * CPU-вычисление высоты, полностью совпадающее с displace.glsl.
 * localX/localZ задаются в мировой XZ, но относительно origin поверхности.
 * Ось Z инвертируется, чтобы совпасть с доменом getPosInMesh().
 */
export function heightValue(localX: number, localZ: number, params: HeightParams): number {
  // Scroll живёт в мировых единицах.
  // Camera target не должен участвовать в phase поля:
  // target плавает как follow-цель камеры, а не как сама среда.
  const phaseX = params.time * params.speed.x - params.fieldOffset.x
  const phaseZ = params.time * params.speed.y + params.fieldOffset.y
  return heightValueStatic(
    localX + phaseX,
    localZ - phaseZ,
    params.amplitude,
    params.frequency,
    params.terrain ?? null,
  )
}

/**
 * Удобный враппер: возвращает мировую точку, где пересчитан только Y.
 */
export function heightAtWorld(pos: Vector3, origin: Vector3, params: HeightParams): Vector3 {
  const localX = pos.x - origin.x
  const localZ = pos.z - origin.z
  const y = heightValue(localX, localZ, params) + origin.y
  return new Vector3(pos.x, y, pos.z)
}
