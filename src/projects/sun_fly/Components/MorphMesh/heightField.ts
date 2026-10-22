import { Vector2, Vector3 } from 'three'
import type { MorphMeshTerrainHeightConfig } from './MorphMeshEnvironmentConfig'
import { heightValueStatic } from './heightFieldKernel'

// Чистое ядро (perlin3d, StaticHeightSampler, heightValueStatic) живёт в
// heightFieldKernel.ts без three.js: его разделяют main thread и Worker.
export { StaticHeightSampler, prepareHeightSampler, heightValueStatic } from './heightFieldKernel'

export type HeightParams = {
  amplitude: number
  frequency: number
  speed: Vector2
  time: number
  fieldOffset: Vector2
  terrain?: MorphMeshTerrainHeightConfig | null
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
