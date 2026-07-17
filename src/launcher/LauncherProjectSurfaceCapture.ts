import type { LauncherSceneTransitionConfig } from "../base/launcher/LauncherRuntimePort";

const EXCLUDED_SELECTOR = [
    "#loader",
    "#desc_err",
    ".buttons-proj",
    ".tp-dfwv",
    ".project-switch-overlay",
    ".project-switch-wind-dissolve",
    ".project-performance-overlay",
    "[data-soulmine-transition-capture-exclude]",
    "script",
    "style",
    "link",
    "meta",
    "noscript",
].join(",");
const DECLARED_CAPTURE_ROOT_SELECTOR = [
    "[data-soulmine-transition-capture-root]",
    "[data-game-hud-root]",
].join(",");

type PreparedSurfaceCapture = {
    snapshot: HTMLCanvasElement;
};

export type LauncherProjectSurfaceCaptureOptions = {
    sourceCanvas: HTMLCanvasElement;
    fallbackSnapshot: HTMLCanvasElement;
    config: LauncherSceneTransitionConfig;
};

/**
 * SITE-растеризатор поверхности активного проекта. WebGL, CSS-фон и DOM-текст
 * копируются синхронно сразу после полного draw BaseApp. Canvas2D-композиция
 * остаётся origin-clean и безопасно загружается в wind-dissolve WebGL shader.
 */
export class LauncherProjectSurfaceCapture {
    private readonly _registeredRoots = new Set<HTMLElement>();

    registerRoot(root: HTMLElement) {
        this._registeredRoots.add(root);
        let released = false;
        return () => {
            if (released) return;
            released = true;
            this._registeredRoots.delete(root);
        };
    }

    capture(options: LauncherProjectSurfaceCaptureOptions): Promise<HTMLCanvasElement> {
        let prepared: PreparedSurfaceCapture;
        try {
            // Выполняется синхронно непосредственно после полного draw проекта.
            prepared = this._prepare(options);
        } catch (error) {
            console.warn("[LauncherCapture] Не удалось подготовить поверхность проекта; используется резервный canvas.", error);
            return Promise.resolve(options.fallbackSnapshot);
        }
        return Promise.resolve(prepared.snapshot);
    }

    dispose() {
        this._registeredRoots.clear();
    }

    private _prepare(options: LauncherProjectSurfaceCaptureOptions): PreparedSurfaceCapture {
        const { sourceCanvas, fallbackSnapshot } = options;
        const width = Math.max(1, window.innerWidth || sourceCanvas.clientWidth || sourceCanvas.width || 1);
        const height = Math.max(1, window.innerHeight || sourceCanvas.clientHeight || sourceCanvas.height || 1);
        const projectRoot = resolveProjectRoot(sourceCanvas);
        if (!projectRoot || !isVisibleRoot(projectRoot)) {
            return { snapshot: fallbackSnapshot };
        }

        const canvasCopies = snapshotCanvasElements(
            projectRoot,
            sourceCanvas,
            options.config,
        );
        const extraRoots = this._collectExtraRoots(projectRoot);
        extraRoots.forEach((root) => {
            snapshotCanvasElements(root, sourceCanvas, options.config, canvasCopies);
        });
        try {
            return {
                snapshot: renderManualSurface(
                    [projectRoot, ...extraRoots],
                    canvasCopies,
                    width,
                    height,
                    fallbackSnapshot,
                ),
            };
        } catch (error) {
            console.warn("[LauncherCapture] Не удалось подготовить Canvas2D-поверхность; используется WebGL canvas.", error);
            return { snapshot: fallbackSnapshot };
        }
    }

    private _collectExtraRoots(projectRoot: HTMLElement) {
        const roots = new Set<HTMLElement>();
        this._registeredRoots.forEach((root) => roots.add(root));
        document.querySelectorAll<HTMLElement>(DECLARED_CAPTURE_ROOT_SELECTOR)
            .forEach((root) => roots.add(root));
        return Array.from(roots).filter((root) => (
            root !== projectRoot
            && !projectRoot.contains(root)
            && root.isConnected
            && isVisibleRoot(root)
            && !matchesExcluded(root)
        ));
    }
}

export function resolveProjectRoot(sourceCanvas: HTMLCanvasElement): HTMLElement | null {
    const explicit = sourceCanvas.closest<HTMLElement>("[data-soulmine-transition-project-root]");
    if (explicit) return explicit;
    const project = sourceCanvas.closest<HTMLElement>("#projects > [data-name], .projects > [data-name]");
    return project ?? sourceCanvas.parentElement;
}

function snapshotCanvasElements(
    root: HTMLElement,
    sourceCanvas: HTMLCanvasElement,
    config: LauncherSceneTransitionConfig,
    copies = new Map<HTMLCanvasElement, HTMLCanvasElement>(),
) {
    const canvases: HTMLCanvasElement[] = [];
    if (root instanceof HTMLCanvasElement) canvases.push(root);
    root.querySelectorAll<HTMLCanvasElement>("canvas").forEach((canvas) => canvases.push(canvas));
    canvases.forEach((canvas) => {
        if (copies.has(canvas) || matchesExcluded(canvas)) return;
        const copy = copyCanvasSynchronously(canvas, canvas === sourceCanvas ? config : null);
        copies.set(canvas, copy);
    });
    return copies;
}

function copyCanvasSynchronously(
    source: HTMLCanvasElement,
    config: LauncherSceneTransitionConfig | null,
) {
    const rect = source.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width || source.clientWidth || source.width || 1);
    const cssHeight = Math.max(1, rect.height || source.clientHeight || source.height || 1);
    const pixelScale = config
        ? Math.max(0.25, Math.min(window.devicePixelRatio || 1, config.maxDpr) * config.snapshotScale)
        : Math.max(0.25, Math.min(window.devicePixelRatio || 1, 1.25));
    const copy = document.createElement("canvas");
    copy.width = Math.max(1, Math.round(cssWidth * pixelScale));
    copy.height = Math.max(1, Math.round(cssHeight * pixelScale));
    const context = copy.getContext("2d", { alpha: true });
    if (!context) throw new Error("Контекст промежуточного canvas недоступен");
    context.clearRect(0, 0, copy.width, copy.height);
    context.drawImage(source, 0, 0, copy.width, copy.height);
    return copy;
}

/**
 * Origin-clean резервный raster для shader. Он намеренно рисует только
 * фактические canvas, CSS-фоны, границы и DOM-текст активного проекта: этого
 * достаточно для HUD/задника, но в нём нет foreignObject и внешних ресурсов.
 */
function renderManualSurface(
    roots: HTMLElement[],
    canvasCopies: ReadonlyMap<HTMLCanvasElement, HTMLCanvasElement>,
    viewportWidth: number,
    viewportHeight: number,
    fallback: HTMLCanvasElement,
) {
    const output = document.createElement("canvas");
    output.width = fallback.width;
    output.height = fallback.height;
    const context = output.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas2D-контекст резервной поверхности недоступен");

    const scaleX = output.width / Math.max(1, viewportWidth);
    const scaleY = output.height / Math.max(1, viewportHeight);
    context.save();
    context.scale(scaleX, scaleY);
    paintBackground(context, window.getComputedStyle(document.body), {
        left: 0,
        top: 0,
        width: viewportWidth,
        height: viewportHeight,
    });
    roots
        .slice()
        .sort((a, b) => finiteZIndex(window.getComputedStyle(a).zIndex) - finiteZIndex(window.getComputedStyle(b).zIndex))
        .forEach((root) => paintElementTree(context, root, canvasCopies, 1));
    context.restore();
    context.getImageData(0, 0, 1, 1);
    return output;
}

type PaintRect = {
    left: number;
    top: number;
    width: number;
    height: number;
};

function paintElementTree(
    context: CanvasRenderingContext2D,
    element: Element,
    canvasCopies: ReadonlyMap<HTMLCanvasElement, HTMLCanvasElement>,
    parentOpacity: number,
) {
    if (matchesExcluded(element)) return;
    const style = window.getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden") return;
    const opacity = parentOpacity * clampOpacity(style.opacity);
    if (opacity <= 0) return;
    const domRect = element.getBoundingClientRect();
    const rect: PaintRect = {
        left: domRect.left,
        top: domRect.top,
        width: domRect.width,
        height: domRect.height,
    };

    context.save();
    context.globalAlpha = opacity;
    if (rect.width > 0 && rect.height > 0) {
        if (style.overflow === "hidden" || style.overflow === "clip") {
            context.beginPath();
            context.rect(rect.left, rect.top, rect.width, rect.height);
            context.clip();
        }
        paintBackground(context, style, rect);
        paintBorder(context, style, rect);
        if (element instanceof HTMLCanvasElement) {
            const copy = canvasCopies.get(element);
            if (copy) context.drawImage(copy, rect.left, rect.top, rect.width, rect.height);
            context.restore();
            return;
        }
    }

    element.childNodes.forEach((child) => {
        if (child.nodeType === Node.TEXT_NODE) {
            paintTextNode(context, child, style, opacity);
        } else if (child instanceof Element) {
            paintElementTree(context, child, canvasCopies, opacity);
        }
    });
    context.restore();
}

function paintBackground(
    context: CanvasRenderingContext2D,
    style: CSSStyleDeclaration,
    rect: PaintRect,
) {
    if (rect.width <= 0 || rect.height <= 0) return;
    const gradientColors = extractGradientColors(style.backgroundImage);
    if (gradientColors.length >= 2) {
        const gradient = context.createLinearGradient(rect.left, rect.top, rect.left, rect.top + rect.height);
        const last = gradientColors.length - 1;
        gradientColors.forEach((color, index) => gradient.addColorStop(index / last, color));
        context.fillStyle = gradient;
        context.fillRect(rect.left, rect.top, rect.width, rect.height);
        return;
    }
    if (isVisibleColor(style.backgroundColor)) {
        context.fillStyle = style.backgroundColor;
        context.fillRect(rect.left, rect.top, rect.width, rect.height);
    }
}

function paintBorder(
    context: CanvasRenderingContext2D,
    style: CSSStyleDeclaration,
    rect: PaintRect,
) {
    const width = Number.parseFloat(style.borderTopWidth);
    if (!(width > 0) || !isVisibleColor(style.borderTopColor) || style.borderTopStyle === "none") return;
    context.strokeStyle = style.borderTopColor;
    context.lineWidth = width;
    context.strokeRect(
        rect.left + width / 2,
        rect.top + width / 2,
        Math.max(0, rect.width - width),
        Math.max(0, rect.height - width),
    );
}

function paintTextNode(
    context: CanvasRenderingContext2D,
    node: ChildNode,
    style: CSSStyleDeclaration,
    opacity: number,
) {
    const rawText = String(node.textContent || "").replace(/\s+/g, " ").trim();
    if (!rawText || !isVisibleColor(style.color)) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    range.detach();
    if (rect.width <= 0 || rect.height <= 0) return;

    const text = applyTextTransform(rawText, style.textTransform);
    const fontSize = Math.max(1, Number.parseFloat(style.fontSize) || 16);
    context.save();
    context.globalAlpha = opacity;
    context.fillStyle = style.color;
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    try {
        context.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    } catch {
        context.font = `${fontSize}px sans-serif`;
    }
    (context as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = style.letterSpacing;
    context.fillText(text, rect.left, rect.top + Math.min(rect.height, fontSize * 1.05));
    context.restore();
}

function extractGradientColors(backgroundImage: string) {
    if (!/^linear-gradient\(/i.test(String(backgroundImage || "").trim())) return [];
    return backgroundImage.match(/rgba?\([^)]*\)|#[\da-f]{3,8}/gi) || [];
}

function isVisibleColor(value: string) {
    const color = String(value || "").trim();
    return Boolean(color)
        && color !== "transparent"
        && !/^rgba\(0,\s*0,\s*0,\s*0\)$/i.test(color);
}

function clampOpacity(value: string) {
    const opacity = Number(value);
    return Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
}

function applyTextTransform(value: string, transform: string) {
    if (transform === "uppercase") return value.toLocaleUpperCase();
    if (transform === "lowercase") return value.toLocaleLowerCase();
    if (transform === "capitalize") return value.replace(/(^|\s)\S/g, (letter) => letter.toLocaleUpperCase());
    return value;
}

function matchesExcluded(element: Element) {
    return element.matches(EXCLUDED_SELECTOR) || Boolean(element.closest(EXCLUDED_SELECTOR));
}

function isVisibleRoot(root: HTMLElement) {
    const style = window.getComputedStyle(root);
    const rect = root.getBoundingClientRect();
    return style.display !== "none"
        && style.visibility !== "hidden"
        && Number(style.opacity) > 0
        && rect.width > 0
        && rect.height > 0;
}

function finiteZIndex(value: string) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
}
