import { Vector2, Vector3 } from 'three'
import type { MorphMeshTerrainHeightConfig } from './MorphMeshEnvironmentConfig'

// Скалярные хелперы повторяют GLSL-функции из displace.glsl.
const mod289 = (x: number) => x - Math.floor(x * (1.0 / 289.0)) * 289.0
const permute = (x: number) => mod289(((x * 34.0) + 1.0) * x)
const taylorInvSqrt = (r: number) => 1.79284291400159 - 0.85373472095314 * r
const fade = (t: number) => t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
const fract = (x: number) => x - Math.floor(x)
const step = (edge: number, x: number) => (x < edge ? 0.0 : 1.0)

// Градиент одного угла решётки: та же последовательность операций,
// что и в векторной версии perlin3d.glsl (сначала масштаб норм, затем dot).
function gradDot(hash: number, x: number, y: number, z: number): number {
  let gx = hash / 7.0
  let gy = fract(Math.floor(gx) / 7.0) - 0.5
  gx = fract(gx)
  let gz = 0.5 - Math.abs(gx) - Math.abs(gy)
  const sz = step(gz, 0.0)
  gx -= sz * (step(0.0, gx) - 0.5)
  gy -= sz * (step(0.0, gy) - 0.5)
  const norm = taylorInvSqrt(gx * gx + gy * gy + gz * gz)
  gx *= norm
  gy *= norm
  gz *= norm
  return gx * x + gy * y + gz * z
}

// Прямой перенос perlin3d из shaders/partials/perlin3d.glsl.
// Скалярная развёртка без единой аллокации: CPU и GPU обязаны давать
// одинаковый рельеф, поэтому порядок операций совпадает с GLSL один в один.
function perlin3d(px: number, py: number, pz: number): number {
  const fpx = Math.floor(px)
  const fpy = Math.floor(py)
  const fpz = Math.floor(pz)
  const Pi0x = mod289(fpx)
  const Pi0y = mod289(fpy)
  const Pi0z = mod289(fpz)
  const Pi1x = mod289(fpx + 1.0)
  const Pi1y = mod289(fpy + 1.0)
  const Pi1z = mod289(fpz + 1.0)
  const Pf0x = px - fpx
  const Pf0y = py - fpy
  const Pf0z = pz - fpz
  const Pf1x = Pf0x - 1.0
  const Pf1y = Pf0y - 1.0
  const Pf1z = Pf0z - 1.0

  // permute(permute(ix) + iy) по четырём колонкам (x0y0, x1y0, x0y1, x1y1).
  const hx0 = permute(Pi0x)
  const hx1 = permute(Pi1x)
  const q00 = permute(hx0 + Pi0y)
  const q10 = permute(hx1 + Pi0y)
  const q01 = permute(hx0 + Pi1y)
  const q11 = permute(hx1 + Pi1y)

  const n000 = gradDot(permute(q00 + Pi0z), Pf0x, Pf0y, Pf0z)
  const n100 = gradDot(permute(q10 + Pi0z), Pf1x, Pf0y, Pf0z)
  const n010 = gradDot(permute(q01 + Pi0z), Pf0x, Pf1y, Pf0z)
  const n110 = gradDot(permute(q11 + Pi0z), Pf1x, Pf1y, Pf0z)
  const n001 = gradDot(permute(q00 + Pi1z), Pf0x, Pf0y, Pf1z)
  const n101 = gradDot(permute(q10 + Pi1z), Pf1x, Pf0y, Pf1z)
  const n011 = gradDot(permute(q01 + Pi1z), Pf0x, Pf1y, Pf1z)
  const n111 = gradDot(permute(q11 + Pi1z), Pf1x, Pf1y, Pf1z)

  const fx = fade(Pf0x)
  const fy = fade(Pf0y)
  const fz = fade(Pf0z)
  const nz00 = n000 + (n001 - n000) * fz
  const nz10 = n010 + (n011 - n010) * fz
  const nz01 = n100 + (n101 - n100) * fz
  const nz11 = n110 + (n111 - n110) * fz
  const nyz0 = nz00 + (nz10 - nz00) * fy
  const nyz1 = nz01 + (nz11 - nz01) * fy
  return 2.2 * (nyz0 + (nyz1 - nyz0) * fx)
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

/**
 * Подготовленный CPU-сэмплер высоты: все неизменные коэффициенты
 * (нормализация frequency, seed-смещения, масштабы/веса слоёв, blend)
 * вычисляются один раз в configure(), а sample() не делает ни одной аллокации.
 *
 * Layered-слой пропускается только когда его вклад доказуемо ниже точности:
 * |ошибка| <= blend * |layered - legacy| * |amplitude| <= blend * 4 * |amplitude|,
 * порог 1e-9 на два порядка жёстче acceptance 1e-8 и на порядок ниже ULP Float32.
 * При blend = 0 пропуск точный: legacy + (layered - legacy) * 0 === legacy.
 * Поднятие blend в конфиге автоматически возвращает layered-путь.
 */
export class StaticHeightSampler {
  private _amplitude = 0
  private _frequency = 0
  private _layeredActive = false
  private _blend = 0
  private _baseFrequency = 0.000001
  private _ox = 0
  private _oz = 0
  private _ox037 = 0
  private _oz041 = 0
  private _ox023 = 0
  private _oz029 = 0
  private _warpScale = 0
  private _warpStrength = 0
  private _macroScale = 0
  private _macroStrength = 0
  private _hillsScale = 0
  private _hillsStrength = 0
  private _ridgeScale = 0
  private _ridgeStrength = 0
  private _detailScale = 0
  private _detailStrength = 0
  private _weight = 1

  configure(
    amplitude: number,
    frequency: number,
    terrain: MorphMeshTerrainHeightConfig | null = null,
  ): this {
    this._amplitude = amplitude
    this._frequency = frequency
    if (!terrain?.enabled) {
      this._layeredActive = false
      return this
    }
    const blend = Math.max(0, Math.min(1, Number(terrain.blend) || 0))
    this._blend = blend
    if (blend * 4 * Math.abs(amplitude) < 1e-9) {
      this._layeredActive = false
      return this
    }
    this._layeredActive = true
    this._baseFrequency = Math.max(0.000001, Math.abs(frequency))
    const seed = Math.floor(terrain.seed) || 1
    const ox = seedOffset(seed, 0x68bc21eb)
    const oz = seedOffset(seed, 0x02e5be93)
    this._ox = ox
    this._oz = oz
    this._ox037 = ox * 0.37
    this._oz041 = oz * 0.41
    this._ox023 = ox * 0.23
    this._oz029 = oz * 0.29
    this._warpScale = terrain.warp_scale
    this._warpStrength = terrain.warp_strength
    this._macroScale = terrain.macro_scale
    this._macroStrength = terrain.macro_strength
    this._hillsScale = terrain.hills_scale
    this._hillsStrength = terrain.hills_strength
    this._ridgeScale = terrain.ridge_scale
    this._ridgeStrength = terrain.ridge_strength
    this._detailScale = terrain.detail_scale
    this._detailStrength = terrain.detail_strength
    this._weight = Math.max(0.000001,
      terrain.macro_strength + terrain.hills_strength + terrain.ridge_strength + terrain.detail_strength)
    return this
  }

  sample(fieldX: number, fieldZ: number): number {
    const amplitude = this._amplitude
    if (amplitude === 0) return 0.0
    const legacy = perlin3d(fieldX * this._frequency, 0.0, (-fieldZ) * this._frequency)
    if (!this._layeredActive) return legacy * amplitude

    const baseX = fieldX * this._baseFrequency
    const baseZ = -fieldZ * this._baseFrequency
    const warpX = perlin3d(
      baseX * this._warpScale + this._ox,
      0.0,
      baseZ * this._warpScale + this._oz,
    ) * this._warpStrength
    const warpZ = perlin3d(
      baseX * this._warpScale + this._oz + 41.7,
      0.0,
      baseZ * this._warpScale - this._ox - 17.3,
    ) * this._warpStrength
    const x = baseX + warpX
    const z = baseZ + warpZ

    const macro = perlin3d(x * this._macroScale + this._ox, 0.0, z * this._macroScale + this._oz)
    const hills = perlin3d(x * this._hillsScale - this._oz, 0.0, z * this._hillsScale + this._ox)
    const ridgeNoise = perlin3d(x * this._ridgeScale + this._ox037, 0.0, z * this._ridgeScale - this._oz041)
    const ridge = (1.0 - Math.min(1, Math.abs(ridgeNoise))) * 2.0 - 1.0
    const detail = perlin3d(x * this._detailScale - this._ox023, 0.0, z * this._detailScale + this._oz029)
    const layered = Math.max(-1, Math.min(1, (
      macro * this._macroStrength
      + hills * this._hillsStrength
      + ridge * this._ridgeStrength
      + detail * this._detailStrength
    ) / this._weight))

    return (legacy + (layered - legacy) * this._blend) * amplitude
  }
}

/**
 * Фабрика для chunk-генератора: один configure на чанк,
 * дальше только sample() без аллокаций.
 */
export function prepareHeightSampler(
  amplitude: number,
  frequency: number,
  terrain: MorphMeshTerrainHeightConfig | null = null,
): StaticHeightSampler {
  return new StaticHeightSampler().configure(amplitude, frequency, terrain)
}

const sharedStaticSampler = new StaticHeightSampler()

// Статическая версия высоты без временных и scroll-смещений.
// Нужна для chunk-генератора, который хранит мир в координатах поля.
export function heightValueStatic(
  fieldX: number,
  fieldZ: number,
  amplitude: number,
  frequency: number,
  terrain: MorphMeshTerrainHeightConfig | null = null,
): number {
  return sharedStaticSampler.configure(amplitude, frequency, terrain).sample(fieldX, fieldZ)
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
