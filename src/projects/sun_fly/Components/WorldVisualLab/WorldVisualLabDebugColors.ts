export const WORLD_VISUAL_LAB_DEBUG_COLORS = {
    bounds: "#88d9ff",
} as const;

export const WORLD_VISUAL_LAB_TREE_LOD_DEBUG_COLORS = {
    near: { solid: "#55ff80", stroke: "rgba(85,255,128,.98)" },
    mid: { solid: "#ffd84c", stroke: "rgba(255,216,76,.96)" },
    far: { solid: "#ff5c5c", stroke: "rgba(255,92,92,.94)" },
    preload: { solid: "#9a72ff", stroke: "rgba(154,114,255,.94)" },
    clear: { solid: "#4fe1ff", stroke: "rgba(79,225,255,.92)" },
    waiting: { solid: "#7b8791", stroke: "rgba(123,135,145,.92)" },
} as const;

export const WORLD_VISUAL_LAB_TREE_DENSITY_DEBUG_COLORS = {
    empty: { solid: "#12201d", rgb: [18, 32, 29] as const },
    full: { solid: "#32d866", rgb: [50, 216, 102] as const },
} as const;
