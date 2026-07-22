import type { Camera, Vector3 } from "three";
import type { DevelopmentCameraConfig } from "./DevelopmentCameraController";

/**
 * Узкая gameplay-capability актора (реализуется production Hero).
 * Координатор — единственный, кто дёргает эти методы; приложения не зовут их
 * напрямую при смене ракурса.
 */
export type ActorCameraCapability = {
    setViewActive: (active: boolean) => void;
    setInputActive: (active: boolean) => void;
    handoffFromDevelopment: (camera: Camera, orbitTarget?: Vector3 | null) => boolean;
};

export type CameraOwnershipView = "development" | "hero";
export type CameraOwnershipInput = "inspect" | "hero" | "none";

/** Канонические пользовательские режимы (CAMERA_RUNTIME_RULES.ru.md §2). */
export type CameraCoordinatorMode = "hero" | "follow" | "free" | "observe";

export type CameraOwnershipState = {
    requestedViewCamera: CameraOwnershipView;
    requestedInputOwner: CameraOwnershipInput;
    viewCamera: CameraOwnershipView;
    inputOwner: CameraOwnershipInput;
    heroAvailable: boolean;
    controlMode: string;
    controls: string;
    reason: string;
};

export type CameraContextRequest = {
    viewCamera: CameraOwnershipView;
    inputOwner: CameraOwnershipInput;
    /** undefined — followActor не трогается и при pop не восстанавливается. */
    followActor?: boolean;
};

export type CameraCoordinatorHost = {
    getDevelopmentConfig: () => DevelopmentCameraConfig;
    /** Персист base-конфига (options.saveBase). */
    persistDevelopmentConfig: () => void;
    /** Делегат канонического BaseApp Reset to actor без собственной математики. */
    resetDevelopmentCameraToActor: () => boolean;
    /** input ушёл от inspect-камеры — хост сбрасывает свои keyboard-состояния. */
    onInspectInputReleased?: () => void;
    /** Запрос применён; хост может перекадрировать при возврате к development. */
    onOwnershipApplied?: (previousView: CameraOwnershipView) => void;
    /** Внешний переключатель (Hero → Camera → enable) сменил runtime view. */
    onExternalActorViewChange?: (actorViewActive: boolean) => void;
};

/**
 * Единая машина владения камерой и вводом между Base Development Camera и
 * gameplay-камерой актора. Логика поднята из Hero Lab (эталонная реализация)
 * и обязана оставаться единственной: приложения регистрируют capability и
 * зовут requestOwnership/setMode, но не решают ownership сами.
 */
export class CameraCoordinator {
    readonly state: CameraOwnershipState = {
        requestedViewCamera: "development",
        requestedInputOwner: "inspect",
        viewCamera: "development",
        inputOwner: "inspect",
        heroAvailable: false,
        controlMode: "Inspect / Free",
        controls: "WASD · Space/Ctrl · Shift: camera",
        reason: "",
    };
    private _capability: ActorCameraCapability | null = null;
    private _viewActive = false;
    private _inputActive = false;
    private readonly _listeners = new Set<() => void>();
    private _lastStateSignature = "";
    private readonly _contextStack: Array<{
        id: string;
        request: CameraContextRequest;
        snapshot: {
            viewCamera: CameraOwnershipView;
            inputOwner: CameraOwnershipInput;
            followActor: boolean | null;
        };
    }> = [];

    constructor(private readonly _host: CameraCoordinatorHost) {}

    get capability() { return this._capability; }

    subscribe(listener: () => void) {
        this._listeners.add(listener);
        return () => this._listeners.delete(listener);
    }

    /**
     * Регистрация gameplay-камеры актора; null снимает регистрацию.
     * `initial` — фактическое runtime-состояние актора на момент регистрации:
     * dedup не пошлёт актору команды, которые уже выполнены (важно, чтобы не
     * сбрасывать его debug/observer-состояние избыточным setViewActive).
     */
    registerActor(
        capability: ActorCameraCapability | null,
        initial: { viewActive?: boolean; inputActive?: boolean } = {},
    ) {
        if (this._capability === capability) return () => undefined;
        this._setViewActive(false);
        this._setInputActive(false);
        this._capability = capability;
        this._viewActive = initial.viewActive === true;
        this._inputActive = initial.inputActive === true;
        this.applyRequest({ persist: false });
        return () => {
            if (this._capability !== capability) return;
            this.registerActor(null);
        };
    }

    /** Тихое освобождение при dispose хоста: без повторного apply. */
    releaseActor() {
        this._setViewActive(false);
        this._setInputActive(false);
        this._capability = null;
    }

    /** Единственная точка смены camera view и владельца input. */
    requestOwnership(
        viewCamera: CameraOwnershipView,
        inputOwner: CameraOwnershipInput,
        { persist = true }: { persist?: boolean } = {},
    ) {
        this.state.requestedViewCamera = viewCamera;
        this.state.requestedInputOwner = inputOwner;
        this.applyRequest({ persist });
    }

    /** Legacy presets поверх независимых requestOwnership + followActor axes. */
    setMode(mode: CameraCoordinatorMode, { persist = true }: { persist?: boolean } = {}) {
        if (mode === "hero") {
            this.requestOwnership("hero", "hero", { persist });
            return;
        }
        this._host.getDevelopmentConfig().followActor = mode !== "free";
        this.requestOwnership("development", mode === "observe" ? "hero" : "inspect", { persist });
    }

    getMode(): CameraCoordinatorMode {
        if (this.state.viewCamera === "hero") return "hero";
        if (this.state.inputOwner === "hero") return "observe";
        return this._host.getDevelopmentConfig().followActor ? "follow" : "free";
    }

    /** Reset разрешён только фактическому development-view. */
    resetDevelopmentCameraToActor() {
        this.syncResolved();
        if (this.state.viewCamera !== "development") return false;
        if (this._host.getDevelopmentConfig().enabled !== true) return false;
        return this._host.resetDevelopmentCameraToActor();
    }

    /** Применить requested-состояние к Development Camera и capability. */
    applyRequest({ persist }: { persist: boolean }) {
        const previousView = this.state.viewCamera;
        const heroAvailable = this._capability !== null;
        const requestedView = this.state.requestedViewCamera;
        const requestedInput = this.state.requestedInputOwner;
        const resolvedView: CameraOwnershipView = requestedView === "hero" && heroAvailable
            ? "hero"
            : "development";
        const resolvedInput: CameraOwnershipInput = requestedInput === "hero"
            ? heroAvailable ? "hero" : "none"
            : requestedInput === "inspect" && resolvedView === "development"
                ? "inspect"
                : "none";
        const development = this._host.getDevelopmentConfig();
        development.enabled = resolvedView === "development";
        development.captureInput = resolvedInput === "inspect";
        this.state.heroAvailable = heroAvailable;
        this.syncResolved();
        this._host.onOwnershipApplied?.(previousView);
        if (persist) this._host.persistDevelopmentConfig();
    }

    /**
     * Покадровая сверка: конфиг Development Camera могли поменять руками в
     * Base GUI, поэтому resolved-состояние выводится из фактического конфига,
     * а не из последнего запроса.
     */
    syncResolved() {
        const development = this._host.getDevelopmentConfig();
        const heroAvailable = this._capability !== null;
        const requestedView = this.state.requestedViewCamera;
        const requestedInput = this.state.requestedInputOwner;
        const viewCamera: CameraOwnershipView = !development.enabled && heroAvailable && requestedView === "hero"
            ? "hero"
            : "development";
        const inputOwner: CameraOwnershipInput = development.enabled && development.captureInput
            ? "inspect"
            : heroAvailable && requestedInput === "hero"
                ? "hero"
                : "none";
        const reasons: string[] = [];
        if (requestedView === "hero" && !heroAvailable) {
            reasons.push("HeroCamera unavailable until Motion Hero is attached");
        }
        if (requestedInput === "hero" && !heroAvailable) {
            reasons.push("Hero input unavailable until Motion Hero is attached");
        }
        if (requestedInput === "inspect" && viewCamera === "hero") {
            reasons.push("inspect input requires development view");
        }
        if (viewCamera === "development" && !development.enabled) {
            reasons.push("Development Camera is disabled in Base");
        }

        this.state.viewCamera = viewCamera;
        this.state.inputOwner = inputOwner;
        this.state.heroAvailable = heroAvailable;
        if (viewCamera === "development" && inputOwner === "inspect") {
            this.state.controlMode = development.followActor ? "Developer Follow" : "Inspect / Free";
            this.state.controls = "WASD · Space/Ctrl · Shift: camera";
        } else if (viewCamera === "development" && inputOwner === "hero") {
            this.state.controlMode = development.followActor
                ? "Observe & Play"
                : "Observe & Play · free view";
            this.state.controls = "Shift+WASD · Space/Ctrl: Hero";
        } else if (viewCamera === "hero" && inputOwner === "hero") {
            this.state.controlMode = "Hero Play";
            this.state.controls = "Shift+WASD · Space/Ctrl: Hero";
        } else {
            this.state.controlMode = "Observe only";
            this.state.controls = "input is released";
        }
        this.state.reason = reasons.join("; ");
        if (inputOwner !== "inspect") this._host.onInspectInputReleased?.();
        this._setViewActive(viewCamera === "hero");
        this._setInputActive(inputOwner === "hero");
        this._notifyIfChanged(development.followActor);
    }

    /**
     * Контекст (map editor, XR, пауза мира) временно перехватывает камеру:
     * push снимает снапшот текущего запроса и применяет свой, pop
     * восстанавливает снапшот. Идемпотентно по кадрам; повторный push того же
     * id обновляет запрос, сохраняя исходный снапшот. Контекст-операции не
     * персистятся (CAMERA_RUNTIME_RULES.ru.md §3).
     */
    pushContext(id: string, request: CameraContextRequest) {
        const development = this._host.getDevelopmentConfig();
        let entry = this._contextStack.find((item) => item.id === id);
        if (!entry) {
            entry = {
                id,
                request: { ...request },
                snapshot: {
                    viewCamera: this.state.requestedViewCamera,
                    inputOwner: this.state.requestedInputOwner,
                    followActor: request.followActor === undefined ? null : development.followActor,
                },
            };
            this._contextStack.push(entry);
        } else {
            entry.request = { ...request };
        }

        // Вложенный (не верхний) контекст обновляет свой будущий запрос, но не
        // перехватывает текущего owner-а. Он будет применён при pop верхнего.
        if (this._contextStack[this._contextStack.length - 1] !== entry) return;
        this._applyContextRequest(entry.request);
    }

    private _applyContextRequest(request: CameraContextRequest) {
        if (request.followActor !== undefined) {
            this._host.getDevelopmentConfig().followActor = request.followActor;
        }
        if (
            this.state.requestedViewCamera !== request.viewCamera
            || this.state.requestedInputOwner !== request.inputOwner
        ) {
            this.requestOwnership(request.viewCamera, request.inputOwner, { persist: false });
        }
    }

    popContext(id: string) {
        const index = this._contextStack.findIndex((item) => item.id === id);
        if (index === -1) return;
        const [entry] = this._contextStack.splice(index, 1);

        // Удаление контекста из середины не должно сбрасывать верхнего owner-а.
        // Его successor наследует исходный snapshot удалённого контекста, чтобы
        // финальный pop вернул состояние до всей вложенной цепочки.
        const successor = this._contextStack[index];
        if (successor) {
            successor.snapshot.viewCamera = entry.snapshot.viewCamera;
            successor.snapshot.inputOwner = entry.snapshot.inputOwner;
            if (entry.snapshot.followActor !== null) {
                successor.snapshot.followActor = entry.snapshot.followActor;
            }
            return;
        }

        if (entry.snapshot.followActor !== null) {
            this._host.getDevelopmentConfig().followActor = entry.snapshot.followActor;
        }

        const resumed = this._contextStack[this._contextStack.length - 1];
        if (resumed) {
            this._applyContextRequest(resumed.request);
            return;
        }
        this.requestOwnership(entry.snapshot.viewCamera, entry.snapshot.inputOwner, { persist: false });
    }

    hasContext(id: string) {
        return this._contextStack.some((item) => item.id === id);
    }

    /**
     * Актор мог сменить runtime view сам (production GUI `Hero → Camera →
     * enable`). Координатор принимает изменение и приводит Development Camera
     * в согласованное состояние вместо зависшего кадра.
     */
    reconcileExternalActorView(actorViewActive: boolean) {
        if (actorViewActive === this._viewActive) return;
        this._viewActive = actorViewActive;
        const development = this._host.getDevelopmentConfig();
        if (actorViewActive) {
            this.state.requestedViewCamera = "hero";
            this.state.requestedInputOwner = "hero";
            development.enabled = false;
            development.captureInput = false;
        } else if (this.state.requestedViewCamera === "hero") {
            this.state.requestedViewCamera = "development";
            development.enabled = true;
            development.captureInput = false;
            development.followActor = true;
        }
        this._host.onExternalActorViewChange?.(actorViewActive);
        this._host.persistDevelopmentConfig();
        this.syncResolved();
    }

    /**
     * Переключение владельца ввода в developer-view (Base hotkey command):
     * inspect ⇄ hero (Observe & Play). Камера остаётся development-view;
     * в режиме hero-view ввод и так у актора — переключать нечего.
     */
    toggleActorInput({ persist = false }: { persist?: boolean } = {}) {
        if (this.state.viewCamera === "hero" || this._capability === null) {
            return this.state.inputOwner;
        }
        const next: CameraOwnershipInput = this.state.requestedInputOwner === "hero" ? "inspect" : "hero";
        this.requestOwnership("development", next, { persist });
        return next;
    }

    /** Handoff scene-camera актору при отключении Development Camera. */
    handoffToActor(camera: Camera, orbitTarget: Vector3 | null) {
        if (this.state.viewCamera !== "hero") return false;
        return this._capability?.handoffFromDevelopment(camera, orbitTarget) === true;
    }

    private _setViewActive(active: boolean) {
        if (this._viewActive === active) return;
        this._viewActive = active;
        this._capability?.setViewActive(active);
    }

    private _setInputActive(active: boolean) {
        if (this._inputActive === active) return;
        this._inputActive = active;
        this._capability?.setInputActive(active);
    }

    private _notifyIfChanged(followActor: boolean) {
        const state = this.state;
        const signature = [
            state.requestedViewCamera,
            state.requestedInputOwner,
            state.viewCamera,
            state.inputOwner,
            state.heroAvailable ? "1" : "0",
            followActor ? "1" : "0",
            state.controlMode,
            state.reason,
        ].join("|");
        if (signature === this._lastStateSignature) return;
        this._lastStateSignature = signature;
        this._listeners.forEach((listener) => listener());
    }
}
