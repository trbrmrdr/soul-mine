import { CHUNK_TIER_COLORS } from "../WorldField/ChunkTierColors";

export const WORLD_VISUAL_LAB_DEBUG_COLORS = {
    bounds: "#88d9ff",
} as const;

export const WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS = {
    near: { solid: CHUNK_TIER_COLORS.near, stroke: `${CHUNK_TIER_COLORS.near}fa` },
    mid: { solid: CHUNK_TIER_COLORS.mid, stroke: `${CHUNK_TIER_COLORS.mid}f5` },
    far: { solid: CHUNK_TIER_COLORS.far, stroke: `${CHUNK_TIER_COLORS.far}f0` },
    preload: { solid: CHUNK_TIER_COLORS.preload, stroke: `${CHUNK_TIER_COLORS.preload}f0` },
    clear: { solid: "#4fe1ff", stroke: "rgba(79,225,255,.92)" },
    waiting: { solid: "#7b8791", stroke: "rgba(123,135,145,.92)" },
} as const;

export const WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS = {
    empty: { solid: "#12201d", rgb: [18, 32, 29] as const },
    full: { solid: "#32d866", rgb: [50, 216, 102] as const },
} as const;
