/**
 * Изолированная верификация и бенчмарк CPU height sampler.
 *
 * НЕ импортируется production-кодом и не попадает в bundle.
 * Запуск (из корня проекта, dev-сервер не нужен):
 *   npx tsc src/projects/sun_fly/Components/WorldField/heightSampler.bench.ts \
 *     --outDir <tmp>/bench-out --module commonjs --target ES2019 --esModuleInterop --skipLibCheck
 *   # положить рядом стаб three (нужен только класс Vector3) и выполнить node.
 *
 * Что проверяет:
 * 1) Численная эквивалентность новой скалярной реализации замороженной копии
 *    старой (reference): legacy — бит-в-бит, layered — max|diff| <= 1e-8.
 * 2) Float32Array чанка (петля как в WorldFieldGenerator.buildChunk): <= 1e-6.
 * 3) Median/p95 бенчмарк: один чанк и полоса из 51 чанка, конфиг из last.json.
 */

import type { MorphMeshTerrainHeightConfig } from '../MorphMesh/MorphMeshEnvironmentConfig'
import { heightValueStatic, prepareHeightSampler } from '../MorphMesh/heightField'

const perf: { now(): number } = (globalThis as any).performance

// ---------------------------------------------------------------------------
// REFERENCE: дословная копия старой реализации heightField.ts (до оптимизации).
// Ничего не менять — это эталон для сравнения.
// ---------------------------------------------------------------------------

const mod289 = (x: number) => x - Math.floor(x * (1.0 / 289.0)) * 289.0
const permute = (x: number) => mod289(((x * 34.0) + 1.0) * x)
const taylorInvSqrt = (r: number) => 1.79284291400159 - 0.85373472095314 * r
const fade = (t: number) => t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
const fract = (x: number) => x - Math.floor(x)
const step = (edge: number, x: number) => (x < edge ? 0.0 : 1.0)

type Vec3 = [number, number, number]

function referencePerlin3d(P: Vec3): number {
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

function referenceSeedOffset(seed: number, salt: number): number {
  let h = Math.imul((Math.floor(seed) || 1) ^ salt, 0x45d9f3b)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
  h ^= h >>> 16
  return ((h >>> 0) / 4294967296) * 257.0
}

function referenceLayeredHeight01(fieldX: number, fieldZ: number, frequency: number, config: MorphMeshTerrainHeightConfig): number {
  const baseFrequency = Math.max(0.000001, Math.abs(frequency))
  const baseX = fieldX * baseFrequency
  const baseZ = -fieldZ * baseFrequency
  const seed = Math.floor(config.seed) || 1
  const ox = referenceSeedOffset(seed, 0x68bc21eb)
  const oz = referenceSeedOffset(seed, 0x02e5be93)

  const warpX = referencePerlin3d([
    baseX * config.warp_scale + ox,
    0.0,
    baseZ * config.warp_scale + oz,
  ]) * config.warp_strength
  const warpZ = referencePerlin3d([
    baseX * config.warp_scale + oz + 41.7,
    0.0,
    baseZ * config.warp_scale - ox - 17.3,
  ]) * config.warp_strength
  const x = baseX + warpX
  const z = baseZ + warpZ

  const macro = referencePerlin3d([x * config.macro_scale + ox, 0.0, z * config.macro_scale + oz])
  const hills = referencePerlin3d([x * config.hills_scale - oz, 0.0, z * config.hills_scale + ox])
  const ridgeNoise = referencePerlin3d([x * config.ridge_scale + ox * 0.37, 0.0, z * config.ridge_scale - oz * 0.41])
  const ridge = (1.0 - Math.min(1, Math.abs(ridgeNoise))) * 2.0 - 1.0
  const detail = referencePerlin3d([x * config.detail_scale - ox * 0.23, 0.0, z * config.detail_scale + oz * 0.29])
  const weight = Math.max(0.000001,
    config.macro_strength + config.hills_strength + config.ridge_strength + config.detail_strength)

  return Math.max(-1, Math.min(1, (
    macro * config.macro_strength
    + hills * config.hills_strength
    + ridge * config.ridge_strength
    + detail * config.detail_strength
  ) / weight))
}

function referenceHeightValueStatic(
  fieldX: number,
  fieldZ: number,
  amplitude: number,
  frequency: number,
  terrain: MorphMeshTerrainHeightConfig | null = null,
): number {
  const legacy = referencePerlin3d([fieldX * frequency, 0.0, (-fieldZ) * frequency])
  if (!terrain?.enabled) return legacy * amplitude

  const layered = referenceLayeredHeight01(fieldX, fieldZ, frequency, terrain)
  const blend = Math.max(0, Math.min(1, Number(terrain.blend) || 0))
  return (legacy + (layered - legacy) * blend) * amplitude
}

// ---------------------------------------------------------------------------
// Конфиги: строго из saves/last.json (-world_chunk_config + morphMesh_config).
// ---------------------------------------------------------------------------

const LAST_JSON_FREQUENCY = 0.07880000770898657
const LAST_JSON_AMPLITUDE = 3
const CHUNK_SIZE = 5
const CHUNK_RESOLUTION = 8
const ROW_CHUNKS = 51

const LAST_JSON_TERRAIN: MorphMeshTerrainHeightConfig = {
  enabled: true,
  seed: 1737,
  blend: 3.642919299551295e-17,
  warp_scale: 0.03,
  warp_strength: 0.8,
  macro_scale: 0.39,
  macro_strength: 0.42,
  hills_scale: 0.48,
  hills_strength: 0.72,
  ridge_scale: 0.82,
  ridge_strength: 0.22,
  detail_scale: 7.81,
  detail_strength: 0.08,
}

function terrainVariant(patch: Partial<MorphMeshTerrainHeightConfig>): MorphMeshTerrainHeightConfig {
  return { ...LAST_JSON_TERRAIN, ...patch }
}

// Детерминированный LCG вместо Math.random.
let lcgState = 0x12345678
function lcg(): number {
  lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0
  return lcgState / 4294967296
}

function buildCoordSet(frequency: number): { xs: number[]; zs: number[] } {
  const xs: number[] = []
  const zs: number[] = []
  const push = (x: number, z: number) => { xs.push(x); zs.push(z) }
  // Сетка окна: +-127.5 (окно 51 x chunkSize 5).
  for (let x = -127.5; x <= 127.5; x += 12.75) {
    for (let z = -127.5; z <= 127.5; z += 12.75) push(x, z)
  }
  // Большие координаты (полёт далеко от старта), включая отрицательные.
  for (let i = 0; i < 200; i++) {
    push((lcg() * 2 - 1) * 1e4, (lcg() * 2 - 1) * 1e4)
    push((lcg() * 2 - 1) * 1e5, (lcg() * 2 - 1) * 1e5)
  }
  // Целочисленные границы решётки шума.
  const eps = [0, 1e-12, 1e-9, 1e-6, 0.5]
  for (const base of [5, -7, 0, 1289, -40001]) {
    for (const e of eps) { push(base + e, base - e); push(base - e, base + e) }
  }
  // Окрестность периода 289 в координатах шума: fieldX * frequency = 289k.
  for (const k of [1, 2, 7, -3]) {
    const fieldAtPeriod = (289 * k) / frequency
    for (const e of [0, 1e-7, 1e-3, -1e-3]) push(fieldAtPeriod + e, -fieldAtPeriod + e)
  }
  return { xs, zs }
}

// ---------------------------------------------------------------------------
// 1. Численная эквивалентность.
// ---------------------------------------------------------------------------

type EquivalenceCase = {
  name: string
  terrain: MorphMeshTerrainHeightConfig | null
  amplitude: number
  frequency: number
  tolerance: number
  exact?: boolean
}

const CASES: EquivalenceCase[] = [
  { name: 'legacy terrain=null a=3', terrain: null, amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 0, exact: true },
  { name: 'legacy terrain.enabled=false', terrain: terrainVariant({ enabled: false }), amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 0, exact: true },
  { name: 'legacy a=-2.5 f=0.5', terrain: null, amplitude: -2.5, frequency: 0.5, tolerance: 0, exact: true },
  { name: 'blend=0 (skip точный)', terrain: terrainVariant({ blend: 0 }), amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 0, exact: true },
  { name: 'blend=3.64e-17 last.json (skip по порогу)', terrain: LAST_JSON_TERRAIN, amplitude: LAST_JSON_AMPLITUDE, frequency: LAST_JSON_FREQUENCY, tolerance: 1e-8 },
  { name: 'blend=0.5 seed=1737', terrain: terrainVariant({ blend: 0.5 }), amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 1e-8 },
  { name: 'blend=1 seed=1737', terrain: terrainVariant({ blend: 1 }), amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 1e-8 },
  { name: 'blend=0.5 seed=1', terrain: terrainVariant({ blend: 0.5, seed: 1 }), amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 1e-8 },
  { name: 'blend=0.5 seed=42 f=0.5', terrain: terrainVariant({ blend: 0.5, seed: 42 }), amplitude: 3, frequency: 0.5, tolerance: 1e-8 },
  { name: 'blend=0.5 seed=999983', terrain: terrainVariant({ blend: 0.5, seed: 999983 }), amplitude: 3, frequency: LAST_JSON_FREQUENCY, tolerance: 1e-8 },
  { name: 'blend=1 amplitude=0 (fast path)', terrain: terrainVariant({ blend: 1 }), amplitude: 0, frequency: LAST_JSON_FREQUENCY, tolerance: 0, exact: true },
]

function runEquivalence(): boolean {
  let ok = true
  console.log('\n=== 1. Эквивалентность heightValueStatic / prepared sampler ===')
  for (const c of CASES) {
    const { xs, zs } = buildCoordSet(Math.abs(c.frequency) || LAST_JSON_FREQUENCY)
    const sampler = prepareHeightSampler(c.amplitude, c.frequency, c.terrain)
    let maxStatic = 0
    let maxPrepared = 0
    for (let i = 0; i < xs.length; i++) {
      const ref = referenceHeightValueStatic(xs[i], zs[i], c.amplitude, c.frequency, c.terrain)
      const viaStatic = heightValueStatic(xs[i], zs[i], c.amplitude, c.frequency, c.terrain)
      const viaPrepared = sampler.sample(xs[i], zs[i])
      const dStatic = Math.abs(viaStatic - ref)
      const dPrepared = Math.abs(viaPrepared - ref)
      if (dStatic > maxStatic) maxStatic = dStatic
      if (dPrepared > maxPrepared) maxPrepared = dPrepared
    }
    const limit = c.exact ? 0 : c.tolerance
    const pass = maxStatic <= limit && maxPrepared <= limit
    if (!pass) ok = false
    console.log(
      `${pass ? 'PASS' : 'FAIL'}  ${c.name.padEnd(42)} ` +
      `maxErr static=${maxStatic.toExponential(3)} prepared=${maxPrepared.toExponential(3)} ` +
      `(допуск ${c.exact ? 'точно 0' : c.tolerance.toExponential(0)}, точек ${xs.length})`)
  }
  return ok
}

// ---------------------------------------------------------------------------
// 2. Float32Array чанка — петля идентична WorldFieldGenerator.buildChunk.
// ---------------------------------------------------------------------------

function buildChunkReference(
  chunkX: number, chunkZ: number,
  amplitude: number, frequency: number,
  terrain: MorphMeshTerrainHeightConfig | null,
): Float32Array {
  const size = CHUNK_SIZE
  const resolution = CHUNK_RESOLUTION
  const px = size / resolution
  const centerX = chunkX * size
  const centerZ = chunkZ * size
  const half = size * 0.5
  const heights = new Float32Array((resolution + 1) * (resolution + 1))
  for (let iz = 0; iz <= resolution; iz++) {
    const fieldZ = centerZ - half + iz * px
    for (let ix = 0; ix <= resolution; ix++) {
      const fieldX = centerX - half + ix * px
      heights[iz * (resolution + 1) + ix] = referenceHeightValueStatic(fieldX, fieldZ, amplitude, frequency, terrain)
    }
  }
  return heights
}

function buildChunkNew(
  chunkX: number, chunkZ: number,
  amplitude: number, frequency: number,
  terrain: MorphMeshTerrainHeightConfig | null,
): Float32Array {
  const size = CHUNK_SIZE
  const resolution = CHUNK_RESOLUTION
  const px = size / resolution
  const centerX = chunkX * size
  const centerZ = chunkZ * size
  const half = size * 0.5
  const heights = new Float32Array((resolution + 1) * (resolution + 1))
  const sampler = prepareHeightSampler(amplitude, frequency, terrain)
  for (let iz = 0; iz <= resolution; iz++) {
    const fieldZ = centerZ - half + iz * px
    const row = iz * (resolution + 1)
    for (let ix = 0; ix <= resolution; ix++) {
      const fieldX = centerX - half + ix * px
      heights[row + ix] = sampler.sample(fieldX, fieldZ)
    }
  }
  return heights
}

function runChunkEquivalence(): boolean {
  console.log('\n=== 2. Float32Array чанка (res 8, size 5) ===')
  let ok = true
  const chunkCoords = [[0, 0], [100, 275], [-37, 12], [733, -733]]
  const modes: Array<[string, MorphMeshTerrainHeightConfig | null, number]> = [
    ['legacy', null, 0],
    ['last.json terrain', LAST_JSON_TERRAIN, 1e-6],
    ['blend=0.5', terrainVariant({ blend: 0.5 }), 1e-6],
  ]
  for (const [name, terrain, tol] of modes) {
    let maxErr = 0
    for (const [cx, cz] of chunkCoords) {
      const a = buildChunkReference(cx, cz, LAST_JSON_AMPLITUDE, LAST_JSON_FREQUENCY, terrain)
      const b = buildChunkNew(cx, cz, LAST_JSON_AMPLITUDE, LAST_JSON_FREQUENCY, terrain)
      for (let i = 0; i < a.length; i++) {
        const d = Math.abs(a[i] - b[i])
        if (d > maxErr) maxErr = d
      }
    }
    const pass = maxErr <= tol
    if (!pass) ok = false
    console.log(`${pass ? 'PASS' : 'FAIL'}  chunk ${name.padEnd(20)} maxErr=${maxErr.toExponential(3)} (допуск ${tol === 0 ? 'точно 0' : tol.toExponential(0)})`)
  }
  return ok
}

// ---------------------------------------------------------------------------
// 3. Бенчмарк: один чанк и полоса 51 чанк, median/p95.
// ---------------------------------------------------------------------------

function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function p95(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]
}

let sinkAccumulator = 0

function timeRow(builder: (cx: number, cz: number) => Float32Array, rowIndex: number): number {
  const t0 = perf.now()
  for (let i = 0; i < ROW_CHUNKS; i++) {
    const heights = builder(i - 25, 275 + rowIndex)
    sinkAccumulator += heights[40]
  }
  return perf.now() - t0
}

function runBenchmark(terrain: MorphMeshTerrainHeightConfig | null, label: string) {
  const refBuilder = (cx: number, cz: number) => buildChunkReference(cx, cz, LAST_JSON_AMPLITUDE, LAST_JSON_FREQUENCY, terrain)
  const newBuilder = (cx: number, cz: number) => buildChunkNew(cx, cz, LAST_JSON_AMPLITUDE, LAST_JSON_FREQUENCY, terrain)

  // Прогрев обеих реализаций (JIT).
  for (let i = 0; i < 60; i++) { timeRow(refBuilder, i); timeRow(newBuilder, i) }

  const RUNS = 25
  const refRows: number[] = []
  const newRows: number[] = []
  const refChunks: number[] = []
  const newChunks: number[] = []
  for (let r = 0; r < RUNS; r++) {
    refRows.push(timeRow(refBuilder, 1000 + r))
    newRows.push(timeRow(newBuilder, 1000 + r))
    let t0 = perf.now()
    sinkAccumulator += refBuilder(r, -500 - r)[40]
    refChunks.push(perf.now() - t0)
    t0 = perf.now()
    sinkAccumulator += newBuilder(r, -500 - r)[40]
    newChunks.push(perf.now() - t0)
  }

  const rowMedRef = median(refRows), rowMedNew = median(newRows)
  console.log(`\n=== 3. Бенчмарк: ${label} (runs=${RUNS}, warmup=60, res=${CHUNK_RESOLUTION}, полоса=${ROW_CHUNKS}) ===`)
  console.log(`один чанк   : old median=${median(refChunks).toFixed(3)}ms p95=${p95(refChunks).toFixed(3)}ms | new median=${median(newChunks).toFixed(3)}ms p95=${p95(newChunks).toFixed(3)}ms`)
  console.log(`полоса 51   : old median=${rowMedRef.toFixed(2)}ms p95=${p95(refRows).toFixed(2)}ms | new median=${rowMedNew.toFixed(2)}ms p95=${p95(newRows).toFixed(2)}ms`)
  console.log(`SPEEDUP (median, полоса): x${(rowMedRef / rowMedNew).toFixed(2)}`)
  return rowMedRef / rowMedNew
}

// ---------------------------------------------------------------------------

function main() {
  console.log('CPU Height Sampler: верификация и бенчмарк (конфиг из saves/last.json)')
  const eqOk = runEquivalence()
  const chunkOk = runChunkEquivalence()
  const speedupMain = runBenchmark(LAST_JSON_TERRAIN, 'last.json terrain (blend~0, layered skip)')
  const speedupLayered = runBenchmark(terrainVariant({ blend: 0.5 }), 'blend=0.5 (layered реально считается)')
  console.log('\n=== ИТОГ ===')
  console.log(`Эквивалентность: ${eqOk && chunkOk ? 'OK' : 'ПРОВАЛ'}`)
  console.log(`Speedup полосы (last.json): x${speedupMain.toFixed(2)} | (blend=0.5): x${speedupLayered.toFixed(2)}`)
  console.log(`(sink=${sinkAccumulator.toFixed(6)} — защита от выбрасывания кода оптимизатором)`)
  if (!eqOk || !chunkOk) (globalThis as any).process && ((globalThis as any).process.exitCode = 1)
}

main()
