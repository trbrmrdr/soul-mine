import type {
    ProjectRuntimeSourceCapability,
    ProjectRuntimeSourceSnapshot,
} from "../../../packages/tp-menu/src/tweakpane/ProjectRuntimeSourceUi";
import type { LauncherRuntimePort, LauncherRuntimeSnapshot } from "./LauncherRuntimePort";

function toSourceSnapshot(snapshot: LauncherRuntimeSnapshot): ProjectRuntimeSourceSnapshot {
    const pending = snapshot.shell.pending || snapshot.project.pending || snapshot.project.busy;
    const error = snapshot.shell.status === "SITE ERROR"
        || snapshot.project.status === "JS ERROR"
        || Boolean(snapshot.project.error || snapshot.transition.error);
    const applyMode = snapshot.applyMode === "hold" ? "HOLD" : "APPLY";
    return {
        mode: "site-live",
        status: `${snapshot.shell.status} · ${snapshot.project.status}`,
        pending,
        error,
        title: "Source · SITE LIVE",
        detail: `${applyMode}: ${snapshot.project.name || "project"}`,
    };
}

/** Normalizes launcher state without moving launcher business logic into tp-menu. */
export class LauncherRuntimeSourceCapability implements ProjectRuntimeSourceCapability {
    constructor(private readonly _port: LauncherRuntimePort) { }

    getSnapshot = () => toSourceSnapshot(this._port.getSnapshot());

    subscribe = (listener: (snapshot: ProjectRuntimeSourceSnapshot) => void) => (
        this._port.subscribe((snapshot) => listener(toSourceSnapshot(snapshot)))
    );

    reload = async () => {
        const snapshot = this._port.getSnapshot();
        if (snapshot.shell.pending || snapshot.project.pending) {
            await this._port.applyPending();
            return;
        }
        await this._port.checkActiveProjectBundle();
    };
}
