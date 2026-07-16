import type { ProjectSaveSnapshot } from "../ProjectSaveCatalog";
import { evalCurve } from "../../tweakpane/MotionCurve";
import {
    configValuesEqual,
    getConfigValueAtPath,
    interpolateConfigNumber,
    interpolateLinearRgb,
    replaceConfigInPlace,
    setConfigValueAtPath,
} from "./ConfigValueInterpolator";
import {
    createProjectPresetTransitionConfig,
    type ProjectPresetTransitionConfig,
} from "./PresetTransitionConfig";
import {
    RuntimeConfigRegistry,
    type RuntimeConfigAdapterContext,
    type RuntimeConfigCoverageReport,
    type RuntimeConfigOwnerPlan,
    type RuntimeConfigTransitionPlan,
} from "./RuntimeConfigRegistry";

export type ProjectPresetTransitionState =
    | "idle"
    | "preparing"
    | "running"
    | "committing"
    | "completed"
    | "failed";

export type ProjectPresetTransitionRuntime = {
    state: ProjectPresetTransitionState;
    activeTarget: string;
    progress: number;
    coverage: string;
    fallbackReason: string;
    error: string;
};

export type ProjectPresetTransitionRequestResult = {
    action: "started" | "reload" | "refused" | "cancelled";
    coverage: RuntimeConfigCoverageReport | null;
    reason: string;
};

export type ProjectPresetTransitionHost = {
    registry: RuntimeConfigRegistry;
    getConfig: () => Partial<ProjectPresetTransitionConfig> | null | undefined;
    getCurrentSnapshot: () => ProjectSaveSnapshot;
    loadTargetSnapshot: (saveId: string) => ProjectSaveSnapshot | null;
    commitSnapshot: (saveId: string | null, snapshot: ProjectSaveSnapshot) => void;
    reloadTarget: (saveId: string) => unknown;
    confirmLiveLoad?: (saveId: string, coverage: RuntimeConfigCoverageReport) => boolean;
    onRuntimeChange?: (runtime: ProjectPresetTransitionRuntime) => void;
};

type OwnerFrameChange = {
    owner: RuntimeConfigOwnerPlan;
    paths: string[];
    discreteChanged: boolean;
    rebuildChanged: boolean;
};

function clamp01(value: number) {
    return Math.max(0, Math.min(1, Number(value) || 0));
}

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

function emptyCoverage(reason: string): RuntimeConfigCoverageReport {
    return {
        liveReady: false,
        changed: 0,
        covered: 0,
        ignored: 0,
        unsupported: 1,
        items: [{
            ownerId: null,
            storageKey: "*",
            path: "*",
            capability: "unsupported",
            reason,
        }],
        summary: `Reload required · ${reason}`,
    };
}

export class ProjectPresetTransition {
    readonly runtime: ProjectPresetTransitionRuntime = {
        state: "idle",
        activeTarget: "",
        progress: 0,
        coverage: "Not inspected",
        fallbackReason: "",
        error: "",
    };

    private _plan: RuntimeConfigTransitionPlan | null = null;
    private _elapsedMs = 0;
    private _guiRefreshElapsedMs = 0;
    private _refreshingGui = false;
    private _activeTimingConfig: ProjectPresetTransitionConfig | null = null;
    private _lastContext = new Map<string, RuntimeConfigAdapterContext>();

    constructor(private readonly _host: ProjectPresetTransitionHost) { }

    get isActive() {
        return this.runtime.state === "preparing"
            || this.runtime.state === "running"
            || this.runtime.state === "committing";
    }

    request(saveId: string): ProjectPresetTransitionRequestResult {
        const targetId = String(saveId || "").trim();
        const activePlan = this.isActive ? this._plan : null;
        const isRetarget = activePlan != null;
        if (!targetId) {
            return isRetarget
                ? { action: "refused", coverage: null, reason: "Не выбран Project Save" }
                : this._refuse(null, "Не выбран Project Save");
        }

        const config = createProjectPresetTransitionConfig(this._host.getConfig());
        if (config.loadMode === "reload") {
            if (activePlan) this._handoffActive(config.retargetPolicy);
            this.runtime.activeTarget = targetId;
            this.runtime.fallbackReason = "Preset transition mode = reload";
            this.runtime.coverage = "Reload mode";
            this._emitRuntime();
            this._host.reloadTarget(targetId);
            return {
                action: "reload",
                coverage: null,
                reason: this.runtime.fallbackReason,
            };
        }

        let targetSnapshot: ProjectSaveSnapshot | null;
        let sourceSnapshot: ProjectSaveSnapshot;
        let captureByStorageKey: ReadonlyMap<string, unknown> | undefined;
        try {
            sourceSnapshot = this._host.registry.createWorkingSnapshot(
                this._host.getCurrentSnapshot(),
            );
            if (activePlan && config.retargetPolicy === "rollback") {
                const rollbackCapture = new Map<string, unknown>();
                activePlan.owners.forEach((owner) => {
                    const serialized = JSON.stringify(owner.rollback);
                    if (serialized === undefined) {
                        throw new Error(`Runtime owner ${owner.adapter.id} не сериализует rollback`);
                    }
                    rollbackCapture.set(owner.adapter.storageKey, owner.rollback);
                    sourceSnapshot[owner.adapter.storageKey] = serialized;
                });
                captureByStorageKey = rollbackCapture;
            }
            targetSnapshot = this._host.loadTargetSnapshot(targetId);
        } catch (error) {
            const reason = `Не удалось проверить Project Save: ${errorMessage(error)}`;
            return isRetarget
                ? { action: "refused", coverage: null, reason }
                : this._fail(null, reason);
        }

        if (targetSnapshot == null) {
            const coverage = emptyCoverage("Code defaults не имеют физического snapshot для live apply");
            if (config.loadMode === "auto") return this._fallbackReload(targetId, coverage, isRetarget);
            return isRetarget
                ? { action: "refused", coverage, reason: coverage.summary }
                : this._refuse(coverage, coverage.summary);
        }

        let plan: RuntimeConfigTransitionPlan;
        try {
            plan = this._host.registry.createPlan({
                saveId: targetId,
                sourceSnapshot,
                targetSnapshot,
                captureByStorageKey,
            });
        } catch (error) {
            const coverage = emptyCoverage(errorMessage(error));
            if (config.loadMode === "auto") return this._fallbackReload(targetId, coverage, isRetarget);
            return isRetarget
                ? { action: "refused", coverage, reason: coverage.summary }
                : this._refuse(coverage, coverage.summary);
        }

        if (!plan.coverage.liveReady) {
            if (config.loadMode === "auto") {
                return this._fallbackReload(targetId, plan.coverage, isRetarget);
            }
            return isRetarget
                ? { action: "refused", coverage: plan.coverage, reason: plan.coverage.summary }
                : this._refuse(plan.coverage, plan.coverage.summary);
        }

        let confirmed = true;
        try {
            confirmed = this._host.confirmLiveLoad?.(targetId, plan.coverage) !== false;
        } catch (error) {
            const reason = `Не удалось подтвердить Project Save: ${errorMessage(error)}`;
            return isRetarget
                ? { action: "refused", coverage: plan.coverage, reason }
                : this._fail(plan.coverage, reason);
        }
        if (!confirmed) {
            return {
                action: "cancelled",
                coverage: plan.coverage,
                reason: "Пользователь отменил загрузку",
            };
        }

        if (activePlan) this._handoffActive(config.retargetPolicy);
        return this._start(plan, config);
    }

    update(deltaSeconds: number) {
        if (!this._plan || this.runtime.state !== "running") return this.runtime;
        const config = this._activeTimingConfig;
        if (!config) {
            this._rollback("Live transition failed: отсутствует зафиксированный timing config");
            return this.runtime;
        }
        const deltaMs = Math.max(0, Number(deltaSeconds) || 0) * 1000;
        this._elapsedMs += deltaMs;
        this._guiRefreshElapsedMs += deltaMs;
        const linearProgress = config.durationMs <= 0
            ? 1
            : clamp01(this._elapsedMs / config.durationMs);
        const progress = evalCurve(config.easing, linearProgress);
        this.runtime.progress = progress;

        try {
            const changes = this._writeFrame(
                this._plan,
                linearProgress,
                progress,
                config,
                linearProgress >= 1,
            );
            this._applyFrame(changes, linearProgress, progress, linearProgress >= 1);
            this._refreshGuiIfDue(config, linearProgress >= 1);
            this._emitRuntime();
            if (linearProgress >= 1) this._commit();
        } catch (error) {
            this._rollback(`Live transition failed: ${errorMessage(error)}`);
        }
        return this.runtime;
    }

    notifyManualEdit() {
        if (!this.isActive || this._refreshingGui) return false;
        const config = createProjectPresetTransitionConfig(this._host.getConfig());
        this.cancel(
            config.manualEditPolicy === "rollback" ? "rollback" : "accept-current",
            config.manualEditPolicy === "accept-current",
        );
        return true;
    }

    cancel(policy: "rollback" | "accept-current" = "rollback", persistAccepted = true) {
        if (!this._plan || !this.isActive) return false;
        if (policy === "rollback") {
            this._rollback("Переход отменён с rollback", false);
            this.runtime.state = "idle";
        } else {
            const plan = this._plan;
            if (persistAccepted) {
                try {
                    const current = this._host.registry.createWorkingSnapshot(plan.sourceSnapshot);
                    this._host.commitSnapshot(null, current);
                } catch (error) {
                    this._rollback(`Accept-current commit failed: ${errorMessage(error)}`);
                    return true;
                }
            }
            this._refreshAllGui(plan);
            this._plan = null;
            this._activeTimingConfig = null;
            this._lastContext.clear();
            this.runtime.state = "idle";
            this.runtime.fallbackReason = "Переход отменён; текущее смешанное состояние принято";
            this._emitRuntime();
        }
        return true;
    }

    dispose() {
        this._plan = null;
        this._activeTimingConfig = null;
        this._lastContext.clear();
        this.runtime.state = "idle";
    }

    private _start(
        plan: RuntimeConfigTransitionPlan,
        config: ProjectPresetTransitionConfig,
    ): ProjectPresetTransitionRequestResult {
        this.runtime.activeTarget = plan.saveId;
        this.runtime.coverage = plan.coverage.summary;
        this.runtime.fallbackReason = "";
        this.runtime.error = "";
        this.runtime.state = "preparing";
        this.runtime.progress = 0;
        this._plan = plan;
        this._activeTimingConfig = createProjectPresetTransitionConfig(config);
        this._elapsedMs = 0;
        this._guiRefreshElapsedMs = 0;
        this._lastContext.clear();
        this._emitRuntime();

        const prepared: RuntimeConfigOwnerPlan[] = [];
        try {
            plan.owners.forEach((owner) => {
                if (owner.operations.length === 0) return;
                const context = this._context(owner, 0, 0, [], false, false, false);
                prepared.push(owner);
                owner.adapter.prepare?.(context);
            });
        } catch (error) {
            prepared.forEach((owner) => {
                try {
                    replaceConfigInPlace(owner.adapter.target, owner.rollback);
                } catch (_) {
                    // Исходная ошибка prepare остаётся основной причиной отказа.
                }
            });
            [...prepared].reverse().forEach((owner) => {
                try {
                    const context = this._context(owner, 0, 0, [], false, false, false);
                    if (owner.adapter.rollback) owner.adapter.rollback(context);
                    else owner.adapter.apply?.(context);
                } catch (_) {
                    // Исходная ошибка prepare остаётся основной причиной отказа.
                }
            });
            return this._fail(plan.coverage, `Prepare failed: ${errorMessage(error)}`);
        }

        this.runtime.state = "running";
        this._emitRuntime();
        if (this._activeTimingConfig.durationMs <= 0) this.update(0);
        return {
            action: "started",
            coverage: plan.coverage,
            reason: plan.coverage.summary,
        };
    }

    private _writeFrame(
        plan: RuntimeConfigTransitionPlan,
        linearProgress: number,
        progress: number,
        config: ProjectPresetTransitionConfig,
        final: boolean,
    ) {
        const changes: OwnerFrameChange[] = [];
        plan.owners.forEach((owner) => {
            const paths: string[] = [];
            let discreteChanged = false;
            let rebuildChanged = false;
            owner.operations.forEach((operation) => {
                let shouldWrite = false;
                let next: unknown;
                if (operation.capability === "continuous") {
                    next = interpolateConfigNumber(operation.from, operation.to, progress);
                    shouldWrite = true;
                } else if (operation.capability === "color") {
                    next = interpolateLinearRgb(operation.from, operation.to, progress);
                    shouldWrite = true;
                } else if (operation.capability === "discrete") {
                    const targetApplied = final || linearProgress >= config.discreteSwitchAt;
                    if (targetApplied !== operation.targetApplied) {
                        operation.targetApplied = targetApplied;
                        next = targetApplied ? operation.to : operation.from;
                        shouldWrite = true;
                        discreteChanged = true;
                    }
                } else if (operation.capability === "rebuild") {
                    const targetApplied = final || linearProgress >= config.rebuildSwitchAt;
                    if (targetApplied !== operation.targetApplied) {
                        operation.targetApplied = targetApplied;
                        next = targetApplied ? operation.to : operation.from;
                        shouldWrite = true;
                        rebuildChanged = true;
                    }
                }
                if (!shouldWrite) return;
                const current = getConfigValueAtPath(owner.adapter.target, operation.path);
                if (configValuesEqual(current, next)) return;
                setConfigValueAtPath(owner.adapter.target, operation.path, next);
                paths.push(operation.pathText);
            });
            if (paths.length > 0) changes.push({ owner, paths, discreteChanged, rebuildChanged });
        });
        return changes;
    }

    private _applyFrame(
        changes: OwnerFrameChange[],
        linearProgress: number,
        progress: number,
        final: boolean,
    ) {
        // Вторая фаза начинается только после записи всех owner config. Поэтому
        // callback одного владельца никогда не видит наполовину обновлённую сцену.
        changes.forEach(({ owner, paths, discreteChanged, rebuildChanged }) => {
            const context = this._context(
                owner,
                linearProgress,
                progress,
                paths,
                discreteChanged,
                rebuildChanged,
                final,
            );
            this._lastContext.set(owner.adapter.id, context);
            owner.adapter.apply?.(context);
        });
    }

    private _handoffActive(policy: "rollback" | "from-current") {
        const plan = this._plan;
        if (!plan || !this.isActive) return;
        if (policy === "rollback") this._restoreOwners(plan);
        this._plan = null;
        this._activeTimingConfig = null;
        this._lastContext.clear();
        this._elapsedMs = 0;
        this._guiRefreshElapsedMs = 0;
    }

    private _commit() {
        const plan = this._plan;
        if (!plan) return;
        this.runtime.state = "committing";
        this._emitRuntime();
        try {
            plan.owners.forEach((owner) => {
                if (owner.operations.length === 0) return;
                const context = this._lastContext.get(owner.adapter.id)
                    ?? this._context(owner, 1, 1, [], false, false, true);
                owner.adapter.commit?.({ ...context, final: true, linearProgress: 1, progress: 1 });
            });
            const snapshot = this._host.registry.createSnapshotFromRuntime(plan);
            this._host.commitSnapshot(plan.saveId, snapshot);
            this._refreshAllGui(plan);
            this.runtime.state = "completed";
            this.runtime.progress = 1;
            this.runtime.fallbackReason = "";
            this._plan = null;
            this._activeTimingConfig = null;
            this._lastContext.clear();
            this._emitRuntime();
        } catch (error) {
            this._rollback(`Commit failed: ${errorMessage(error)}`);
        }
    }

    private _rollback(reason: string, failed = true) {
        const plan = this._plan;
        if (!plan) return;
        this._restoreOwners(plan);
        try {
            this._refreshAllGui(plan);
        } catch (refreshError) {
            console.error("[PresetTransition] Rollback GUI refresh failed", refreshError);
        }
        this._plan = null;
        this._activeTimingConfig = null;
        this._lastContext.clear();
        this.runtime.progress = 0;
        this.runtime.error = failed ? reason : "";
        this.runtime.fallbackReason = reason;
        this.runtime.state = failed ? "failed" : "idle";
        this._emitRuntime();
    }

    private _restoreOwners(plan: RuntimeConfigTransitionPlan) {
        plan.owners.forEach((owner) => {
            replaceConfigInPlace(owner.adapter.target, owner.rollback);
        });
        [...plan.owners].reverse().forEach((owner) => {
            if (owner.operations.length === 0) return;
            const context = this._context(owner, 0, 0, [], false, false, false);
            try {
                if (owner.adapter.rollback) owner.adapter.rollback(context);
                else owner.adapter.apply?.(context);
            } catch (rollbackError) {
                console.error(
                    `[PresetTransition] Rollback callback failed for ${owner.adapter.id}`,
                    rollbackError,
                );
            }
        });
    }

    private _context(
        owner: RuntimeConfigOwnerPlan,
        linearProgress: number,
        progress: number,
        changedPaths: string[],
        discreteChanged: boolean,
        rebuildChanged: boolean,
        final: boolean,
    ): RuntimeConfigAdapterContext {
        return {
            saveId: this._plan?.saveId ?? "",
            source: owner.source,
            target: owner.target,
            changedPaths,
            linearProgress,
            progress,
            discreteChanged,
            rebuildChanged,
            final,
        };
    }

    private _refreshGuiIfDue(config: ProjectPresetTransitionConfig, force: boolean) {
        if (!this._plan) return;
        const intervalMs = config.guiRefreshHz > 0 ? 1000 / config.guiRefreshHz : Infinity;
        if (!force && this._guiRefreshElapsedMs < intervalMs) return;
        this._guiRefreshElapsedMs = 0;
        this._refreshAllGui(this._plan);
    }

    private _refreshAllGui(plan: RuntimeConfigTransitionPlan) {
        this._refreshingGui = true;
        try {
            plan.owners.forEach((owner) => owner.adapter.refreshGui?.());
        } finally {
            this._refreshingGui = false;
        }
    }

    private _fallbackReload(
        saveId: string,
        coverage: RuntimeConfigCoverageReport,
        preserveRuntime = false,
    ): ProjectPresetTransitionRequestResult {
        const reason = coverage.items
            .filter((item) => item.capability === "unsupported")
            .map((item) => `${item.storageKey}:${item.path} — ${item.reason}`)
            .join("; ") || "Live coverage incomplete";
        if (!preserveRuntime) {
            this.runtime.activeTarget = saveId;
            this.runtime.coverage = coverage.summary;
            this.runtime.fallbackReason = reason;
            this._emitRuntime();
        }
        this._host.reloadTarget(saveId);
        return { action: "reload", coverage, reason };
    }

    private _refuse(
        coverage: RuntimeConfigCoverageReport | null,
        reason: string,
    ): ProjectPresetTransitionRequestResult {
        this.runtime.state = "failed";
        this.runtime.coverage = coverage?.summary ?? "Live unavailable";
        this.runtime.fallbackReason = reason;
        this.runtime.error = reason;
        this._emitRuntime();
        return { action: "refused", coverage, reason };
    }

    private _fail(
        coverage: RuntimeConfigCoverageReport | null,
        reason: string,
    ): ProjectPresetTransitionRequestResult {
        this._plan = null;
        this._activeTimingConfig = null;
        this.runtime.state = "failed";
        this.runtime.coverage = coverage?.summary ?? "Validation failed";
        this.runtime.fallbackReason = "";
        this.runtime.error = reason;
        this._emitRuntime();
        return { action: "refused", coverage, reason };
    }

    private _emitRuntime() {
        this._host.onRuntimeChange?.(this.runtime);
    }
}
