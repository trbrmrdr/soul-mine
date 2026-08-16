import type { NumberSliderRange } from "./TweakpaneNumberIncrementEditor";

export type TweakpaneNumericUiFieldKind = "interval" | "point2d" | "point3d" | "scalar";

/**
 * Снимок рабочего состояния одного numeric-поля для внешних UI-проекций.
 * Все working-значения обязательно клампятся к supported hard bounds владельца.
 */
export type TweakpaneNumericUiFieldState = {
    /** Базовый шаг поля из binding/params. */
    baseStep: number;
    /** Публичная идентичность поля, заданная host-ом при регистрации. */
    canonicalPath: string;
    hasCustomHardRange: boolean;
    hasCustomRange: boolean;
    hasCustomStep: boolean;
    /** Целочисленное поле: рабочий шаг всегда целый и >= 1. */
    integerOnly: boolean;
    kind: TweakpaneNumericUiFieldKind;
    /** Отображаемый label поля (params.label либо config key). */
    label: string;
    /** Поддержанные жёсткие границы владельца (исходные min/max binding);
     *  null — поле без слайдера/границ. */
    supportedHardRange: NumberSliderRange | null;
    /** Рабочие жёсткие границы: override, клампнутый внутрь supportedHardRange. */
    workingHardRange: NumberSliderRange | null;
    /** Рабочий диапазон бегунка (working min/max): всегда внутри workingHardRange. */
    workingRange: NumberSliderRange | null;
    /** Рабочий шаг (working step) после override. */
    workingStep: number;
};

/** null означает, что canonicalPath сейчас не опубликован (нет живой регистрации). */
export type TweakpaneNumericUiStateListener = (
    canonicalPath: string,
    state: TweakpaneNumericUiFieldState | null,
) => void;

export type TweakpaneNumericUiResetSection = "all" | "hardRange" | "sliderRange" | "step";

/**
 * Единственный санкционированный доступ UI-проекций к browser-local numeric
 * overrides. Проекции работают только по canonicalPath, зарегистрированному
 * host-ом; внутренний TP path остаётся implementation detail. Чтение
 * `__tweakpane_ui_state__` из storage и скрейпинг DOM numeric popup запрещены.
 */
export interface TweakpaneNumericUiStateApi {
    /**
     * Host-регистрация: связывает уже созданный numeric input с публичным
     * canonicalPath и возвращает unregister. Занятый canonicalPath, повторная
     * регистрация того же input и не-numeric input — явная ошибка, а не
     * молчаливая замена. Регистрация автоматически снимается при dispose input.
     */
    registerCanonicalPath(inputApi: object, canonicalPath: string): () => void;
    /** Синхронный актуальный снимок; null для неопубликованного пути. */
    read(canonicalPath: string): TweakpaneNumericUiFieldState | null;
    /** Снимки всех опубликованных полей. */
    list(): TweakpaneNumericUiFieldState[];
    /** Подписка на один canonicalPath или на все (null). Возвращает dispose. */
    subscribe(canonicalPath: string | null, listener: TweakpaneNumericUiStateListener): () => void;
    /** Сброс override-секций тем же путём, что локальный ↺ popup;
     *  false — путь не опубликован. */
    reset(canonicalPath: string, section?: TweakpaneNumericUiResetSection): boolean;
}

/**
 * Package-internal контракт живого поля между TweakpaneNumberIncrementEditor и
 * hub-ом. Внешние consumers используют только TweakpaneNumericUiStateApi.
 */
export type TweakpaneNumericUiFieldHandle = {
    baseStep: number;
    integerOnly: boolean;
    kind: TweakpaneNumericUiFieldKind;
    label: string;
    getHardRange(): NumberSliderRange | null;
    getSliderRange(): NumberSliderRange | null;
    getStep(): number;
    getSupportedHardRange(): NumberSliderRange | null;
    hasCustomHardRange(): boolean;
    hasCustomRange(): boolean;
    hasCustomStep(): boolean;
    resetHardRange(): void;
    resetSliderRange(): void;
    resetStep(): void;
};

export type TweakpaneNumericUiStateHubConfig = {
    /** Возвращает внутренний TP path input-а, созданного этим Pane, иначе null. */
    resolveInternalPath: (inputApi: object) => string | null;
};

type CanonicalLink = {
    canonicalPath: string;
    handle: TweakpaneNumericUiFieldHandle;
    internalPath: string;
};

function clampNumber(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function intersectRange(
    range: NumberSliderRange | null,
    bounds: NumberSliderRange,
): NumberSliderRange | null {
    if (!range) return null;
    const min = clampNumber(range.min, bounds.min, bounds.max);
    const max = clampNumber(range.max, bounds.min, bounds.max);
    if (!(max > min)) return null;
    return { max, min };
}

/**
 * Реестр canonical-публикаций numeric-полей одного Pane. Overrides здесь не
 * хранятся: второй store/mirror-state не создаётся — источником остаются
 * live-контрол и существующий UI state store менеджера.
 */
export class TweakpaneNumericUiStateHub implements TweakpaneNumericUiStateApi {

    private readonly config: TweakpaneNumericUiStateHubConfig;
    private readonly fieldsByInternalPath = new Map<string, TweakpaneNumericUiFieldHandle>();
    private readonly linksByCanonicalPath = new Map<string, CanonicalLink>();
    private readonly linksByInternalPath = new Map<string, CanonicalLink>();
    private readonly listenersAll = new Set<TweakpaneNumericUiStateListener>();
    private readonly listenersByCanonicalPath = new Map<string, Set<TweakpaneNumericUiStateListener>>();
    private readonly dirtyCanonicalPaths = new Set<string>();
    private notifyTimer: number | null = null;
    private disposed = false;

    constructor(config: TweakpaneNumericUiStateHubConfig) {
        this.config = config;
    }

    // --- package wiring: вызывает только TweakpaneStateManager ---

    attachField(internalPath: string, handle: TweakpaneNumericUiFieldHandle) {
        if (this.disposed) return;
        this.fieldsByInternalPath.set(internalPath, handle);
    }

    detachField(internalPath: string, handle: TweakpaneNumericUiFieldHandle) {
        if (this.disposed) return;
        if (this.fieldsByInternalPath.get(internalPath) === handle) {
            this.fieldsByInternalPath.delete(internalPath);
        }
        const link = this.linksByInternalPath.get(internalPath);
        // Canonical-публикация живёт вместе с конкретным input instance.
        if (link && link.handle === handle) this.removeLink(link);
    }

    markChangedByInternalPath(internalPath: string) {
        const link = this.linksByInternalPath.get(internalPath);
        if (!link) return;
        if (this.fieldsByInternalPath.get(internalPath) !== link.handle) return;
        this.markDirty(link.canonicalPath);
    }

    flushNotifications() {
        if (this.notifyTimer !== null) {
            window.clearTimeout(this.notifyTimer);
            this.notifyTimer = null;
        }
        this.deliver();
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this.notifyTimer !== null) {
            window.clearTimeout(this.notifyTimer);
            this.notifyTimer = null;
        }
        this.dirtyCanonicalPaths.clear();
        this.fieldsByInternalPath.clear();
        this.linksByCanonicalPath.clear();
        this.linksByInternalPath.clear();
        this.listenersAll.clear();
        this.listenersByCanonicalPath.clear();
    }

    // --- public API ---

    registerCanonicalPath(inputApi: object, canonicalPath: string): () => void {
        if (this.disposed) {
            throw new Error("Numeric UI state: hub is disposed.");
        }
        const normalized = typeof canonicalPath === "string" ? canonicalPath.trim() : "";
        if (!normalized) {
            throw new Error("Numeric UI state: canonicalPath must be a non-empty string.");
        }
        if (!inputApi || typeof inputApi !== "object") {
            throw new Error(`Numeric UI state: "${normalized}" requires an input api object.`);
        }
        const internalPath = this.config.resolveInternalPath(inputApi);
        if (!internalPath) {
            throw new Error(`Numeric UI state: "${normalized}" input is not managed by this pane.`);
        }
        const handle = this.fieldsByInternalPath.get(internalPath);
        if (!handle) {
            throw new Error(`Numeric UI state: "${normalized}" input is not an editable numeric field.`);
        }
        if (this.linksByCanonicalPath.has(normalized)) {
            throw new Error(`Numeric UI state: canonicalPath "${normalized}" is already registered.`);
        }
        const existing = this.linksByInternalPath.get(internalPath);
        if (existing && this.fieldsByInternalPath.get(internalPath) === existing.handle) {
            throw new Error(
                `Numeric UI state: input is already registered as "${existing.canonicalPath}".`,
            );
        }
        const link: CanonicalLink = { canonicalPath: normalized, handle, internalPath };
        this.linksByCanonicalPath.set(normalized, link);
        this.linksByInternalPath.set(internalPath, link);
        this.markDirty(normalized);
        return () => {
            if (this.disposed) return;
            if (this.linksByCanonicalPath.get(normalized) !== link) return;
            this.removeLink(link);
        };
    }

    read(canonicalPath: string): TweakpaneNumericUiFieldState | null {
        const link = this.resolveLiveLink(canonicalPath);
        return link ? this.makeSnapshot(link) : null;
    }

    list(): TweakpaneNumericUiFieldState[] {
        const result: TweakpaneNumericUiFieldState[] = [];
        this.linksByCanonicalPath.forEach((link) => {
            if (this.fieldsByInternalPath.get(link.internalPath) !== link.handle) return;
            result.push(this.makeSnapshot(link));
        });
        return result;
    }

    subscribe(canonicalPath: string | null, listener: TweakpaneNumericUiStateListener): () => void {
        if (typeof listener !== "function") {
            throw new Error("Numeric UI state: listener must be a function.");
        }
        if (canonicalPath === null) {
            this.listenersAll.add(listener);
            return () => {
                this.listenersAll.delete(listener);
            };
        }
        const normalized = typeof canonicalPath === "string" ? canonicalPath.trim() : "";
        if (!normalized) {
            throw new Error("Numeric UI state: canonicalPath must be a non-empty string or null.");
        }
        let listeners = this.listenersByCanonicalPath.get(normalized);
        if (!listeners) {
            listeners = new Set();
            this.listenersByCanonicalPath.set(normalized, listeners);
        }
        listeners.add(listener);
        return () => {
            const current = this.listenersByCanonicalPath.get(normalized);
            if (!current) return;
            current.delete(listener);
            if (current.size === 0) this.listenersByCanonicalPath.delete(normalized);
        };
    }

    reset(canonicalPath: string, section: TweakpaneNumericUiResetSection = "all"): boolean {
        const link = this.resolveLiveLink(canonicalPath);
        if (!link) return false;
        if (section === "all" || section === "hardRange") link.handle.resetHardRange();
        if (section === "all" || section === "sliderRange") link.handle.resetSliderRange();
        if (section === "all" || section === "step") link.handle.resetStep();
        // Сброс уведомляет даже без сохранённых overrides: подписчики получают
        // актуальный снимок одним коалесцированным событием.
        this.markDirty(link.canonicalPath);
        return true;
    }

    // --- внутреннее ---

    private resolveLiveLink(canonicalPath: string): CanonicalLink | null {
        if (typeof canonicalPath !== "string") return null;
        const link = this.linksByCanonicalPath.get(canonicalPath.trim());
        if (!link) return null;
        if (this.fieldsByInternalPath.get(link.internalPath) !== link.handle) return null;
        return link;
    }

    private makeSnapshot(link: CanonicalLink): TweakpaneNumericUiFieldState {
        const handle = link.handle;
        const supported = handle.getSupportedHardRange();
        // Обязательный clamp: рабочие значения никогда не выходят за supported
        // hard bounds владельца, даже если popup расширил границы шире базовых.
        const workingHardRange = supported
            ? intersectRange(handle.getHardRange(), supported) ?? { ...supported }
            : null;
        const workingRange = workingHardRange
            ? intersectRange(handle.getSliderRange(), workingHardRange) ?? { ...workingHardRange }
            : null;
        return {
            baseStep: handle.baseStep,
            canonicalPath: link.canonicalPath,
            hasCustomHardRange: handle.hasCustomHardRange(),
            hasCustomRange: handle.hasCustomRange(),
            hasCustomStep: handle.hasCustomStep(),
            integerOnly: handle.integerOnly,
            kind: handle.kind,
            label: handle.label,
            supportedHardRange: supported,
            workingHardRange,
            workingRange,
            workingStep: handle.getStep(),
        };
    }

    private removeLink(link: CanonicalLink) {
        if (this.linksByCanonicalPath.get(link.canonicalPath) === link) {
            this.linksByCanonicalPath.delete(link.canonicalPath);
        }
        if (this.linksByInternalPath.get(link.internalPath) === link) {
            this.linksByInternalPath.delete(link.internalPath);
        }
        this.markDirty(link.canonicalPath);
    }

    private markDirty(canonicalPath: string) {
        if (this.disposed) return;
        this.dirtyCanonicalPaths.add(canonicalPath);
        if (this.notifyTimer !== null) return;
        this.notifyTimer = window.setTimeout(() => {
            this.notifyTimer = null;
            this.deliver();
        }, 0);
    }

    private deliver() {
        if (this.disposed || this.dirtyCanonicalPaths.size === 0) return;
        const paths = Array.from(this.dirtyCanonicalPaths);
        this.dirtyCanonicalPaths.clear();
        paths.forEach((canonicalPath) => {
            const link = this.resolveLiveLink(canonicalPath);
            const state = link ? this.makeSnapshot(link) : null;
            const targets = new Set([
                ...this.listenersAll,
                ...(this.listenersByCanonicalPath.get(canonicalPath) ?? []),
            ]);
            targets.forEach((listener) => {
                try {
                    listener(canonicalPath, state);
                } catch (error) {
                    // Сломанный подписчик не должен рушить остальные проекции.
                    console.error("Numeric UI state listener failed", error);
                }
            });
        });
    }
}
