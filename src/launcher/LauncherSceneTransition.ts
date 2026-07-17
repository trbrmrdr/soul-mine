import type { LauncherGlobalConfig } from "../base/launcher/LauncherRuntimePort";
import { resolveSoulmineLoaderPresentation } from "../base/loader/SoulmineLoaderConfig";
import { WindDissolveEffect } from "./WindDissolveEffect";

type LauncherSceneTransitionOptions = {
    getConfig: () => LauncherGlobalConfig;
    onAdapterStatusChange?: (status: "READY" | "FALLBACK", reason?: string | null) => void;
};

export type LauncherTransitionPlayback = {
    handled: boolean;
    effect: "wind-dissolve" | "fade";
    durationMs: number;
    reason?: string;
};

/**
 * SITE-owned transition compositor. It keeps the last stable frame visible while
 * the next project is constructed, then owns the wind shader and the final fade
 * back to the live (paused) canvas.
 */
export class LauncherSceneTransition {
    private readonly _getConfig: () => LauncherGlobalConfig;
    private readonly _onAdapterStatusChange: (
        status: "READY" | "FALLBACK",
        reason?: string | null,
    ) => void;
    private readonly _wind: WindDissolveEffect;
    private _overlay: HTMLCanvasElement | null = null;
    private _heldAt = 0;
    private _token = 0;
    private _adapterStatus: "READY" | "FALLBACK" = "READY";

    constructor(options: LauncherSceneTransitionOptions) {
        this._getConfig = options.getConfig;
        this._onAdapterStatusChange = options.onAdapterStatusChange ?? (() => undefined);
        this._wind = new WindDissolveEffect({
            className: "project-switch-wind-dissolve",
            zIndex: 19,
            // The snapshot is already capped by sceneTransition.maxDpr and
            // snapshotScale. Keep the compositor ceiling high enough so a
            // user-selected maxDpr is not silently clamped a second time.
            maxDpr: 3,
        });
    }

    get adapterStatus() {
        return this._adapterStatus;
    }

    capture(sourceCanvas: HTMLCanvasElement) {
        const config = this._getConfig().sceneTransition;
        const width = Math.max(1, window.innerWidth || sourceCanvas.clientWidth || sourceCanvas.width || 1);
        const height = Math.max(1, window.innerHeight || sourceCanvas.clientHeight || sourceCanvas.height || 1);
        const pixelScale = Math.max(
            0.25,
            Math.min(window.devicePixelRatio || 1, config.maxDpr) * config.snapshotScale,
        );
        const snapshot = document.createElement("canvas");
        snapshot.width = Math.max(1, Math.round(width * pixelScale));
        snapshot.height = Math.max(1, Math.round(height * pixelScale));
        snapshot.style.width = `${width}px`;
        snapshot.style.height = `${height}px`;
        const context = snapshot.getContext("2d", { alpha: false });
        if (!context) throw new Error("2D snapshot context is unavailable");
        context.fillStyle = "#02070f";
        context.fillRect(0, 0, snapshot.width, snapshot.height);
        context.drawImage(sourceCanvas, 0, 0, snapshot.width, snapshot.height);
        return snapshot;
    }

    hold(snapshot: HTMLCanvasElement) {
        const config = this._getConfig();
        if (!config.sceneTransition.enabled) return false;
        const overlay = this._getOverlay();
        this._drawSnapshot(overlay, snapshot);
        this._showOverlay(overlay);
        this._heldAt = this._now();
        return true;
    }

    async play(
        oldSnapshot: HTMLCanvasElement,
        newSnapshot: HTMLCanvasElement | null,
        mode: "out" | "old-to-new" = newSnapshot ? "old-to-new" : "out",
    ): Promise<LauncherTransitionPlayback> {
        const token = ++this._token;
        const config = this._getConfig();
        const presentation = resolveSoulmineLoaderPresentation(config.loader as any);
        if (!config.sceneTransition.enabled) {
            this.cancel();
            return { handled: false, effect: "fade", durationMs: 0, reason: "transition-disabled" };
        }

        if (!this._overlay?.classList.contains("show")) this.hold(oldSnapshot);
        const elapsed = Math.max(0, this._now() - this._heldAt);
        const holdMs = Math.max(0, config.sceneTransition.minimumCoverMs - elapsed);
        if (holdMs > 0) await this._wait(holdMs);
        if (token !== this._token) {
            return { handled: false, effect: "fade", durationMs: 0, reason: "cancelled" };
        }

        const windConfig = config.loader.transition.windDissolve;
        const useWind = config.loader.transition.mode === "wind-dissolve" && windConfig.enabled;
        if (mode === "out") this._drawDark(this._getOverlay());

        if (useWind) {
            const result = this._wind.play({
                oldSnapshot,
                newSnapshot,
                mode,
                config: windConfig,
                holdFinalFrame: true,
                onFallback: (reason) => this._setAdapterStatus("FALLBACK", reason),
            });
            if (result.handled) {
                this._setAdapterStatus("READY", null);
                const completion = await result.finished;
                if (token !== this._token) {
                    return { handled: false, effect: "wind-dissolve", durationMs: result.durationMs, reason: "cancelled" };
                }
                if (completion.status === "completed") {
                    if (newSnapshot) this._drawSnapshot(this._getOverlay(), newSnapshot);
                    else this._drawDark(this._getOverlay());
                    this._showOverlay(this._getOverlay());
                    this._wind.cancel("handoff-to-fade");
                    await this._fadeOverlay(presentation.fadeDurationMs, presentation.fadeEasing, token);
                    return {
                        handled: true,
                        effect: "wind-dissolve",
                        durationMs: result.durationMs + presentation.fadeDurationMs,
                    };
                }
            }
        }

        const reason = useWind ? "wind-dissolve-fallback" : "fade-selected";
        if (newSnapshot && mode === "old-to-new") this._drawSnapshot(this._getOverlay(), oldSnapshot);
        this._showOverlay(this._getOverlay());
        await this._fadeOverlay(presentation.fadeDurationMs, presentation.fadeEasing, token);
        return {
            handled: true,
            effect: "fade",
            durationMs: presentation.fadeDurationMs,
            reason,
        };
    }

    async revealHeld() {
        if (!this._overlay?.classList.contains("show")) return false;
        const token = ++this._token;
        const presentation = resolveSoulmineLoaderPresentation(this._getConfig().loader as any);
        await this._fadeOverlay(presentation.fadeDurationMs, presentation.fadeEasing, token);
        return token === this._token;
    }

    cancel() {
        this._token += 1;
        this._wind.cancel("scene-transition-cancelled");
        if (this._overlay) this._clearOverlay(this._overlay);
    }

    dispose() {
        this.cancel();
        this._wind.dispose();
        this._overlay?.remove();
        this._overlay = null;
    }

    private _getOverlay() {
        if (this._overlay) return this._overlay;
        const overlay = document.createElement("canvas");
        overlay.className = "project-switch-overlay";
        overlay.setAttribute("aria-hidden", "true");
        document.body.appendChild(overlay);
        this._overlay = overlay;
        return overlay;
    }

    private _drawSnapshot(overlay: HTMLCanvasElement, snapshot: HTMLCanvasElement) {
        if (overlay.width !== snapshot.width) overlay.width = snapshot.width;
        if (overlay.height !== snapshot.height) overlay.height = snapshot.height;
        overlay.style.width = snapshot.style.width || `${window.innerWidth}px`;
        overlay.style.height = snapshot.style.height || `${window.innerHeight}px`;
        const context = overlay.getContext("2d", { alpha: false });
        if (!context) throw new Error("Transition overlay context is unavailable");
        context.fillStyle = "#02070f";
        context.fillRect(0, 0, overlay.width, overlay.height);
        context.drawImage(snapshot, 0, 0, overlay.width, overlay.height);
    }

    private _drawDark(overlay: HTMLCanvasElement) {
        const width = Math.max(1, Math.round(window.innerWidth * Math.min(window.devicePixelRatio || 1, 1.25)));
        const height = Math.max(1, Math.round(window.innerHeight * Math.min(window.devicePixelRatio || 1, 1.25)));
        if (overlay.width !== width) overlay.width = width;
        if (overlay.height !== height) overlay.height = height;
        overlay.style.width = `${window.innerWidth}px`;
        overlay.style.height = `${window.innerHeight}px`;
        const context = overlay.getContext("2d", { alpha: false });
        if (!context) return;
        context.fillStyle = "#02070f";
        context.fillRect(0, 0, width, height);
    }

    private _showOverlay(overlay: HTMLCanvasElement) {
        overlay.classList.remove("fade-out");
        overlay.style.transition = "none";
        overlay.classList.add("show");
        void overlay.offsetWidth;
    }

    private async _fadeOverlay(durationMs: number, easing: string, token: number) {
        const overlay = this._overlay;
        if (!overlay) return;
        overlay.style.transition = `opacity ${Math.max(0, durationMs)}ms ${easing}`;
        void overlay.offsetWidth;
        overlay.classList.add("fade-out");
        await this._wait(durationMs);
        if (token !== this._token) return;
        this._clearOverlay(overlay);
    }

    private _clearOverlay(overlay: HTMLCanvasElement) {
        const context = overlay.getContext("2d");
        context?.clearRect(0, 0, overlay.width, overlay.height);
        overlay.classList.remove("show", "fade-out");
        overlay.style.transition = "";
    }

    private _setAdapterStatus(status: "READY" | "FALLBACK", reason: string | null) {
        this._adapterStatus = status;
        this._onAdapterStatusChange(status, reason);
    }

    private _wait(durationMs: number) {
        return new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, durationMs)));
    }

    private _now() {
        return typeof performance !== "undefined" ? performance.now() : Date.now();
    }
}
