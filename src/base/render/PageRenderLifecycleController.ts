export type PageRenderLifecycleCallbacks = {
    pause: () => void;
    resume: () => void;
};

/** Общий lifecycle для специальных runtime, которые пока не наследуются от BaseApp. */
export class PageRenderLifecycleController {
    private readonly callbacks: PageRenderLifecycleCallbacks;
    private started = false;
    private disposed = false;
    private documentVisible = document.visibilityState !== "hidden";
    private windowFocused = typeof document.hasFocus === "function" ? document.hasFocus() : true;

    constructor(callbacks: PageRenderLifecycleCallbacks) {
        this.callbacks = callbacks;
    }

    start() {
        if (this.started || this.disposed) return;
        this.started = true;
        document.addEventListener("visibilitychange", this.onVisibilityChange);
        window.addEventListener("focus", this.onWindowFocus);
        window.addEventListener("blur", this.onWindowBlur);
        window.addEventListener("pageshow", this.onPageShow);
        window.addEventListener("pagehide", this.onPageHide);
        this.sync();
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        document.removeEventListener("visibilitychange", this.onVisibilityChange);
        window.removeEventListener("focus", this.onWindowFocus);
        window.removeEventListener("blur", this.onWindowBlur);
        window.removeEventListener("pageshow", this.onPageShow);
        window.removeEventListener("pagehide", this.onPageHide);
        this.callbacks.pause();
    }

    private sync() {
        if (!this.started || this.disposed) return;
        if (!this.documentVisible || !this.windowFocused) this.callbacks.pause();
        else this.callbacks.resume();
    }

    private readonly onVisibilityChange = () => {
        this.documentVisible = document.visibilityState !== "hidden";
        this.sync();
    };

    private readonly onWindowFocus = () => {
        this.windowFocused = true;
        this.sync();
    };

    private readonly onWindowBlur = () => {
        this.windowFocused = false;
        this.sync();
    };

    private readonly onPageShow = () => {
        this.documentVisible = document.visibilityState !== "hidden";
        this.windowFocused = typeof document.hasFocus === "function" ? document.hasFocus() : true;
        this.sync();
    };

    private readonly onPageHide = () => {
        this.documentVisible = false;
        this.sync();
    };
}
