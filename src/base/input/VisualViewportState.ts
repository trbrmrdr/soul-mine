export const VISUAL_VIEWPORT_CSS_VARS = {
    left: "--soulmine-vv-left",
    top: "--soulmine-vv-top",
    right: "--soulmine-vv-right",
    bottom: "--soulmine-vv-bottom",
    width: "--soulmine-vv-width",
    height: "--soulmine-vv-height",
    scale: "--soulmine-vv-scale",
} as const;

export type VisualViewportSnapshot = {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
    layoutWidth: number;
    layoutHeight: number;
    scale: number;
    revision: number;
};

export type VisualViewportSubscriber = (snapshot: Readonly<VisualViewportSnapshot>) => void;

export type VisualViewportAcquireOptions = {
    cssTarget?: HTMLElement | null;
    onChange?: VisualViewportSubscriber | null;
};

type VisualViewportLease = {
    cssTarget: HTMLElement | null;
    onChange: VisualViewportSubscriber | null;
};

const CSS_VAR_NAMES = Object.keys(VISUAL_VIEWPORT_CSS_VARS).map((key) => (
    VISUAL_VIEWPORT_CSS_VARS[key as keyof typeof VISUAL_VIEWPORT_CSS_VARS]
));

function makeFallbackSnapshot(): VisualViewportSnapshot {
    return {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: 1,
        height: 1,
        layoutWidth: 1,
        layoutHeight: 1,
        scale: 1,
        revision: 0,
    };
}

/**
 * Общий событийный снимок visualViewport. Глобальные listeners существуют
 * только пока хотя бы один владелец удерживает acquire-lease.
 */
export class VisualViewportState {
    private readonly _leases = new Set<VisualViewportLease>();
    private _snapshot = makeFallbackSnapshot();
    private _bound = false;
    private _raf = 0;

    private readonly _schedule = () => {
        if (this._raf !== 0 || typeof window === "undefined") return;
        this._raf = window.requestAnimationFrame(this._flush);
    };

    private readonly _flush = () => {
        this._raf = 0;
        const next = this._measure(this._snapshot.revision + 1);
        if (this._sameGeometry(this._snapshot, next)) return;

        this._snapshot = next;
        this._leases.forEach((lease) => this._applyLease(lease));
    };

    get snapshot(): Readonly<VisualViewportSnapshot> {
        return this._snapshot;
    }

    acquire(options: VisualViewportAcquireOptions = {}) {
        const lease: VisualViewportLease = {
            cssTarget: options.cssTarget ?? null,
            onChange: options.onChange ?? null,
        };
        this._leases.add(lease);

        if (!this._bound) {
            this._bind();
            this._snapshot = this._measure(Math.max(1, this._snapshot.revision + 1));
        }
        this._applyLease(lease);

        let released = false;
        return () => {
            if (released) return;
            released = true;

            this._leases.delete(lease);
            if (lease.cssTarget && !this._hasCssTargetLease(lease.cssTarget)) {
                this._clearCssVariables(lease.cssTarget);
            }
            if (this._leases.size === 0) this._unbind();
        };
    }

    applyCssVariables(target: HTMLElement, snapshot = this._snapshot) {
        const style = target.style;
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.left, `${snapshot.left.toFixed(3)}px`);
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.top, `${snapshot.top.toFixed(3)}px`);
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.right, `${snapshot.right.toFixed(3)}px`);
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.bottom, `${snapshot.bottom.toFixed(3)}px`);
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.width, `${snapshot.width.toFixed(3)}px`);
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.height, `${snapshot.height.toFixed(3)}px`);
        style.setProperty(VISUAL_VIEWPORT_CSS_VARS.scale, snapshot.scale.toFixed(4));
    }

    private _bind() {
        if (this._bound || typeof window === "undefined") return;
        this._bound = true;
        window.addEventListener("resize", this._schedule, { passive: true });
        window.addEventListener("orientationchange", this._schedule, { passive: true });
        window.visualViewport?.addEventListener("resize", this._schedule, { passive: true });
        window.visualViewport?.addEventListener("scroll", this._schedule, { passive: true });
    }

    private _unbind() {
        if (!this._bound || typeof window === "undefined") return;
        this._bound = false;
        window.removeEventListener("resize", this._schedule);
        window.removeEventListener("orientationchange", this._schedule);
        window.visualViewport?.removeEventListener("resize", this._schedule);
        window.visualViewport?.removeEventListener("scroll", this._schedule);
        if (this._raf !== 0) {
            window.cancelAnimationFrame(this._raf);
            this._raf = 0;
        }
    }

    private _measure(revision: number): VisualViewportSnapshot {
        if (typeof window === "undefined") return makeFallbackSnapshot();

        const documentWidth = document.documentElement?.clientWidth || 0;
        const documentHeight = document.documentElement?.clientHeight || 0;
        const layoutWidth = Math.max(1, Number(window.innerWidth) || documentWidth || 1);
        const layoutHeight = Math.max(1, Number(window.innerHeight) || documentHeight || 1);
        const viewport = window.visualViewport;
        const left = Math.max(0, Number(viewport?.offsetLeft) || 0);
        const top = Math.max(0, Number(viewport?.offsetTop) || 0);
        const width = Math.max(1, Number(viewport?.width) || layoutWidth);
        const height = Math.max(1, Number(viewport?.height) || layoutHeight);

        return {
            left,
            top,
            right: Math.max(0, layoutWidth - left - width),
            bottom: Math.max(0, layoutHeight - top - height),
            width,
            height,
            layoutWidth,
            layoutHeight,
            scale: Math.max(0.01, Number(viewport?.scale) || 1),
            revision,
        };
    }

    private _sameGeometry(a: VisualViewportSnapshot, b: VisualViewportSnapshot) {
        return a.left === b.left
            && a.top === b.top
            && a.right === b.right
            && a.bottom === b.bottom
            && a.width === b.width
            && a.height === b.height
            && a.layoutWidth === b.layoutWidth
            && a.layoutHeight === b.layoutHeight
            && a.scale === b.scale;
    }

    private _applyLease(lease: VisualViewportLease) {
        if (lease.cssTarget) this.applyCssVariables(lease.cssTarget);
        lease.onChange?.(this._snapshot);
    }

    private _hasCssTargetLease(target: HTMLElement) {
        for (const lease of this._leases) {
            if (lease.cssTarget === target) return true;
        }
        return false;
    }

    private _clearCssVariables(target: HTMLElement) {
        CSS_VAR_NAMES.forEach((name) => target.style.removeProperty(name));
    }
}

export const visualViewportState = new VisualViewportState();

export default visualViewportState;
