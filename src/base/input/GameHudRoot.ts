import inputExclusionRegistry from "./InputExclusionRegistry";
import visualViewportState, { VisualViewportSnapshot } from "./VisualViewportState";

import "./GameHudRoot.scss";

export type GameHudRootOptions = {
    parent?: HTMLElement | null;
    className?: string;
    ariaLabel?: string;
};

export type GameHudMountRelease = () => void;

export type GameHudRightObstacleOptions = {
    minViewportWidth?: number;
    maxViewportWidth?: number;
    bottomBandHeight?: number;
    gap?: number;
};

export type GameHudTouchObstacleOptions = {
    /** Дополнительный зазор для размещения touch-кнопок. */
    gap?: number;
    /** Запрещает начинать gameplay joystick внутри прямоугольника. */
    blocksInput?: boolean;
};

export type GameHudTouchObstacleRect = {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
    blocksInput: boolean;
};

type GameHudRightObstacle = {
    element: HTMLElement;
    options: Required<GameHudRightObstacleOptions>;
    resizeObserver: ResizeObserver | null;
    releaseTouchObstacle: () => void;
};

type GameHudTouchObstacle = {
    element: HTMLElement;
    gap: number;
    blocksInput: boolean;
};

let nextHudId = 1;

/**
 * Единственный fixed-контейнер игрового HUD конкретного приложения.
 * Дочерние системы монтируются по именованным ролям и не создают свои
 * viewport roots.
 */
export class GameHudRoot {
    readonly element: HTMLDivElement;
    private readonly _roles = new Map<string, HTMLDivElement>();
    private readonly _rightObstacles = new Set<GameHudRightObstacle>();
    private readonly _touchObstacles = new Set<GameHudTouchObstacle>();
    private readonly _releaseViewport: () => void;
    private readonly _releaseExclusion: () => void;
    private _viewportSnapshot: Readonly<VisualViewportSnapshot> = visualViewportState.snapshot;
    private _obstacleFrame = 0;
    private _disposed = false;

    private readonly _onViewportChange = (snapshot: Readonly<VisualViewportSnapshot>) => {
        this._viewportSnapshot = snapshot;
        this._scheduleObstacleSync();
    };

    constructor(options: GameHudRootOptions = {}) {
        if (typeof document === "undefined") {
            throw new Error("GameHudRoot requires a DOM document");
        }

        const root = document.createElement("div");
        root.className = ["soulmine-game-hud", options.className ?? ""]
            .filter(Boolean)
            .join(" ");
        root.dataset.gameHudRoot = String(nextHudId++);
        root.setAttribute("aria-label", options.ariaLabel ?? "Game controls (Игровое управление)");
        (options.parent ?? document.body).appendChild(root);

        this.element = root;
        this._releaseExclusion = inputExclusionRegistry.register(root);
        this._releaseViewport = visualViewportState.acquire({
            cssTarget: root,
            onChange: this._onViewportChange,
        });
    }

    getRole(role: string) {
        if (!role) throw new Error("GameHudRoot role is required");
        let layer = this._roles.get(role);
        if (layer) return layer;

        layer = document.createElement("div");
        layer.className = "soulmine-game-hud__role";
        layer.dataset.gameHudRole = role;
        this._roles.set(role, layer);
        this.element.classList.add(this._getRoleClass(role));
        this.element.appendChild(layer);
        return layer;
    }

    mount(role: string, child: HTMLElement): GameHudMountRelease {
        if (this._disposed) throw new Error("GameHudRoot is disposed");
        const layer = this.getRole(role);
        layer.appendChild(child);

        let released = false;
        return () => {
            if (released) return;
            released = true;
            if (child.parentElement === layer) child.remove();
            if (layer.childElementCount === 0) {
                layer.remove();
                this._roles.delete(role);
                this.element.classList.remove(this._getRoleClass(role));
            }
        };
    }

    /**
     * Резервирует нижнюю правую часть HUD под внешнюю панель (например,
     * раскрытый TwinPeek). Размер читается из реального DOM, без device presets.
     */
    trackRightObstacle(element: HTMLElement, options: GameHudRightObstacleOptions = {}) {
        if (this._disposed) throw new Error("GameHudRoot is disposed");
        const entry: GameHudRightObstacle = {
            element,
            options: {
                minViewportWidth: Math.max(0, Number(options.minViewportWidth) || 0),
                maxViewportWidth: Math.max(1, Number(options.maxViewportWidth) || Number.POSITIVE_INFINITY),
                bottomBandHeight: Math.max(1, Number(options.bottomBandHeight) || 260),
                gap: Math.max(0, Number(options.gap) || 0),
            },
            resizeObserver: null,
            releaseTouchObstacle: () => undefined,
        };
        entry.releaseTouchObstacle = this.trackTouchObstacle(element, {
            gap: entry.options.gap,
            blocksInput: true,
        });

        const schedule = () => this._scheduleObstacleSync();
        if (typeof ResizeObserver !== "undefined") {
            entry.resizeObserver = new ResizeObserver(schedule);
            entry.resizeObserver.observe(element);
        }
        this._rightObstacles.add(entry);
        this._scheduleObstacleSync();

        let released = false;
        return () => {
            if (released) return;
            released = true;
            entry.resizeObserver?.disconnect();
            entry.releaseTouchObstacle();
            this._rightObstacles.delete(entry);
            this._scheduleObstacleSync();
        };
    }

    /**
     * Регистрирует реальную DOM-область, которую плавающий touch HUD не должен
     * перекрывать. Геометрия читается только по событию раскладки/касания.
     */
    trackTouchObstacle(element: HTMLElement, options: GameHudTouchObstacleOptions = {}) {
        if (this._disposed) throw new Error("GameHudRoot is disposed");
        const entry: GameHudTouchObstacle = {
            element,
            gap: Math.max(0, Number(options.gap) || 0),
            blocksInput: options.blocksInput !== false,
        };
        this._touchObstacles.add(entry);

        let released = false;
        return () => {
            if (released) return;
            released = true;
            this._touchObstacles.delete(entry);
        };
    }

    getTouchObstacleRects(): readonly GameHudTouchObstacleRect[] {
        const rects: GameHudTouchObstacleRect[] = [];
        this._touchObstacles.forEach((entry) => {
            if (!entry.element.isConnected) return;
            const style = window.getComputedStyle(entry.element);
            if (style.display === "none" || style.visibility === "hidden") return;
            const rect = entry.element.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            const gap = entry.gap;
            rects.push({
                left: rect.left - gap,
                top: rect.top - gap,
                right: rect.right + gap,
                bottom: rect.bottom + gap,
                width: rect.width + gap * 2,
                height: rect.height + gap * 2,
                blocksInput: entry.blocksInput,
            });
        });
        return rects;
    }

    isTouchInputBlocked(clientX: number, clientY: number) {
        return this.getTouchObstacleRects().some((rect) => rect.blocksInput
            && clientX >= rect.left
            && clientX <= rect.right
            && clientY >= rect.top
            && clientY <= rect.bottom);
    }

    private _getRoleClass(role: string) {
        return `has-role-${role.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}`;
    }

    private _scheduleObstacleSync() {
        if (this._disposed || this._obstacleFrame !== 0) return;
        this._obstacleFrame = window.requestAnimationFrame(() => {
            this._obstacleFrame = 0;
            this._syncRightObstacles();
        });
    }

    private _syncRightObstacles() {
        const hudRect = this.element.getBoundingClientRect();
        const viewportWidth = this._viewportSnapshot.width || hudRect.width;
        let inset = 0;

        this._rightObstacles.forEach((entry) => {
            const { minViewportWidth, maxViewportWidth, bottomBandHeight, gap } = entry.options;
            if (viewportWidth < minViewportWidth || viewportWidth > maxViewportWidth) return;
            const style = window.getComputedStyle(entry.element);
            if (style.display === "none" || style.visibility === "hidden") return;

            const rect = entry.element.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;
            if (rect.bottom <= hudRect.bottom - bottomBandHeight) return;
            if (rect.right < hudRect.right - 32) return;

            inset = Math.max(inset, hudRect.right - Math.max(hudRect.left, rect.left) + gap);
        });

        const hasObstacle = inset > 0.5;
        this.element.classList.toggle("has-right-obstacle", hasObstacle);
        if (hasObstacle) {
            this.element.style.setProperty("--soulmine-hud-right-obstacle", `${inset.toFixed(2)}px`);
        } else {
            this.element.style.removeProperty("--soulmine-hud-right-obstacle");
        }
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        if (this._obstacleFrame !== 0) {
            window.cancelAnimationFrame(this._obstacleFrame);
            this._obstacleFrame = 0;
        }
        this._rightObstacles.forEach((entry) => {
            entry.resizeObserver?.disconnect();
            entry.releaseTouchObstacle();
        });
        this._rightObstacles.clear();
        this._touchObstacles.clear();
        this._releaseViewport();
        this._releaseExclusion();
        this._roles.clear();
        this.element.remove();
    }
}

export default GameHudRoot;
