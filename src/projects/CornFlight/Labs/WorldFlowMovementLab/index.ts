import "./world-flow-movement-lab.scss";
import { WorldFlowMovementLabApp } from "./WorldFlowMovementLabApp";

declare global {
    interface Window {
        worldFlowMovementLabApp?: WorldFlowMovementLabApp;
    }
}

function startWorldFlowMovementLab() {
    const root = document.getElementById("world-flow-movement-root");
    const canvas = document.getElementById("world-flow-movement-canvas") as HTMLCanvasElement | null;
    if (!root || !canvas) throw new Error("World Flow Movement Lab root or canvas not found");
    window.worldFlowMovementLabApp?.dispose();
    window.worldFlowMovementLabApp = new WorldFlowMovementLabApp(root, canvas);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startWorldFlowMovementLab, { once: true });
} else {
    startWorldFlowMovementLab();
}

export { WorldFlowMovementLabApp };
