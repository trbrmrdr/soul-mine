import { BASE_DEBUG_COLORS } from "../../../base/BaseDebugColors";

export const FIELD_DEBUG_COLORS = {
    chunkBounds: "#2fd0ff",
    subChunkBounds: "#7dd3fc",
    focusBounds: "#ffffff",
    surfaceUp: "#5be7ff",
    surfaceCenter: "#fff3b0",
    surfaceDown: "#ff9f6e",
    nodeOutside: "#4cc9f0",
    nodeInside: "#ff8a65",
    nodeSurface: "#fff3b0",
    fieldWeight: "#00ffd5",
    gravity: "#ff5c5c",
    flow: "#b744ff",
    hold: "#facc15",
    drag: "#ff79c6",
    boundary: "#ffd166",
    slope: "#70e000",
    total: "#ffffff",
    axisX: BASE_DEBUG_COLORS.worldAxisX,
    axisY: BASE_DEBUG_COLORS.worldAxisY,
    axisZ: BASE_DEBUG_COLORS.worldAxisZ,
} as const;
