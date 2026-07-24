import {
    CharacterAnimationProfile,
    CharacterAnimationRole,
    CharacterAnimationTransition,
} from "./CharacterProfile";
import { HeroMotionAnimationState } from "../Hero/HeroMotionTypes";

export type CharacterAnimationTarget = {
    setAction(name: string, fade?: number, reset?: boolean, loop?: boolean): void;
    setActionTimeScale?(scale: number): void;
    getActionState?(): CharacterAnimationActionState | null;
    getActionDuration?(name: string): number | null;
};

export type CharacterAnimationActionState = {
    name: string;
    time: number;
    duration: number;
    loop: boolean;
    timeScale?: number;
};

type PendingAnimation = {
    role: CharacterAnimationRole;
    clip: string;
    variantIndex: number;
};

type ActiveAnimationTransition = {
    fromRole: CharacterAnimationRole;
    toRole: CharacterAnimationRole;
    clips: string[];
    index: number;
    fade: number;
};

export type CharacterAnimationTransitionOptions = {
    fastFinishEnabled?: boolean;
    fastFinishSpeed?: number;
    fastFinishMinRemaining?: number;
    motionSyncEnabled?: boolean;
    motionSyncLandContactAt?: number;
    motionSyncStartMotionAt?: number;
    motionSyncTimeScaleMax?: number;
    motionSyncLandTimeScaleMax?: number;
    motionSyncLeadMargin?: number;
    motionSyncLandNowT?: number;
};

export type CharacterAnimationRuntime = {
    active_role: string;
    active_clip: string;
    pending_role: string;
    pending_clip: string;
    phase: string;
    transition_from: string;
    transition_to: string;
    transition_step: number;
    transition_steps: number;
    loop: number;
    one_shot: number;
    clip_time: number;
    clip_duration: number;
    time_scale: number;
    sync_landing: number;
    sync_land_now: number;
    sync_time_to_land: number;
    sync_time_to_motion: number;
    sync_land_lead: number;
    sync_active_remain: number;
    sync_land_duration: number;
    sync_scale: number;
};

export class CharacterAnimationController {
    private _activeRole: CharacterAnimationRole | null = null;
    private _activeClip = "";
    private _roleElapsed = 0;
    private _time = 0;
    private _fadeOverride: number | null = null;
    private _variantCursor = new Map<CharacterAnimationRole, number>();
    private _lastTriggerAt = new Map<CharacterAnimationRole, number>();
    private _pending: PendingAnimation | null = null;
    private _transition: ActiveAnimationTransition | null = null;
    private _lastActionCycleTime = 0;
    private _lastMotionState: HeroMotionAnimationState | null = null;
    private _motionSyncScaleActive = false;
    private _transitionOptions: Required<CharacterAnimationTransitionOptions> = {
        fastFinishEnabled: false,
        fastFinishSpeed: 1,
        fastFinishMinRemaining: 0.18,
        motionSyncEnabled: true,
        motionSyncLandContactAt: 0.58,
        motionSyncStartMotionAt: 0.42,
        motionSyncTimeScaleMax: 1.22,
        motionSyncLandTimeScaleMax: 1.6,
        motionSyncLeadMargin: 0.08,
        motionSyncLandNowT: 0.12,
    };
    private readonly _runtime: CharacterAnimationRuntime = {
        active_role: "",
        active_clip: "",
        pending_role: "",
        pending_clip: "",
        phase: "role",
        transition_from: "",
        transition_to: "",
        transition_step: 0,
        transition_steps: 0,
        loop: 0,
        one_shot: 0,
        clip_time: 0,
        clip_duration: 0,
        time_scale: 1,
        sync_landing: 0,
        sync_land_now: 0,
        sync_time_to_land: Infinity,
        sync_time_to_motion: 0,
        sync_land_lead: 0,
        sync_active_remain: 0,
        sync_land_duration: 0,
        sync_scale: 1,
    };

    constructor(
        private _profile: CharacterAnimationProfile,
        private readonly _target: CharacterAnimationTarget,
    ) { }

    setProfile(profile: CharacterAnimationProfile) {
        this._profile = profile;
        this.reset();
    }

    setFadeOverride(fade: number | null) {
        const value = Number(fade);
        this._fadeOverride = Number.isFinite(value) && value > 0 ? value : null;
    }

    setTransitionOptions(options: CharacterAnimationTransitionOptions) {
        const speed = Number(options.fastFinishSpeed);
        const minRemaining = Number(options.fastFinishMinRemaining);
        const landContactAt = Number(options.motionSyncLandContactAt);
        const startMotionAt = Number(options.motionSyncStartMotionAt);
        const timeScaleMax = Number(options.motionSyncTimeScaleMax);
        const landTimeScaleMax = Number(options.motionSyncLandTimeScaleMax);
        const leadMargin = Number(options.motionSyncLeadMargin);
        const landNowT = Number(options.motionSyncLandNowT);
        this._transitionOptions.fastFinishEnabled = options.fastFinishEnabled === true;
        this._transitionOptions.fastFinishSpeed = Number.isFinite(speed)
            ? Math.max(1, Math.min(8, speed))
            : 1;
        this._transitionOptions.fastFinishMinRemaining = Number.isFinite(minRemaining)
            ? Math.max(0, Math.min(5, minRemaining))
            : 0.18;
        this._transitionOptions.motionSyncEnabled = options.motionSyncEnabled !== false;
        this._transitionOptions.motionSyncLandContactAt = Number.isFinite(landContactAt)
            ? Math.max(0, Math.min(1, landContactAt))
            : Math.max(0, Math.min(1, this._profile.motionSync?.landContactAt ?? 0.58));
        this._transitionOptions.motionSyncStartMotionAt = Number.isFinite(startMotionAt)
            ? Math.max(0, Math.min(1, startMotionAt))
            : Math.max(0, Math.min(1, this._profile.motionSync?.startMotionAt ?? 0.42));
        this._transitionOptions.motionSyncTimeScaleMax = Number.isFinite(timeScaleMax)
            ? Math.max(1, Math.min(3, timeScaleMax))
            : Math.max(1, Math.min(3, this._profile.motionSync?.syncTimeScaleMax ?? 1.22));
        this._transitionOptions.motionSyncLandTimeScaleMax = Number.isFinite(landTimeScaleMax)
            ? Math.max(1, Math.min(3, landTimeScaleMax))
            : Math.max(1, Math.min(3, this._profile.motionSync?.landTimeScaleMax ?? 1.6));
        this._transitionOptions.motionSyncLeadMargin = Number.isFinite(leadMargin)
            ? Math.max(0, Math.min(2, leadMargin))
            : Math.max(0, Math.min(2, this._profile.motionSync?.leadMargin ?? 0.08));
        this._transitionOptions.motionSyncLandNowT = Number.isFinite(landNowT)
            ? Math.max(0, Math.min(2, landNowT))
            : Math.max(0, Math.min(2, this._profile.motionSync?.landNowT ?? 0.12));
    }

    getRuntime() {
        return this._runtime;
    }

    reset() {
        this._activeRole = null;
        this._activeClip = "";
        this._roleElapsed = 0;
        this._time = 0;
        this._pending = null;
        this._transition = null;
        this._lastMotionState = null;
        this._lastActionCycleTime = 0;
        this._motionSyncScaleActive = false;
        this._variantCursor.clear();
        this._lastTriggerAt.clear();
        this._target.setActionTimeScale?.(1);
        this._syncRuntime();
    }

    update(state: HeroMotionAnimationState, delta: number) {
        const dt = Math.max(0, delta);
        this._time += dt;
        this._roleElapsed += dt;
        this._lastMotionState = state;

        const desiredRole = this._resolveRole(state);
        if (this._transition) {
            this._updateActiveTransition(desiredRole, dt);
            this._syncRuntime();
            return;
        }
        if (this._activeRole && desiredRole !== this._activeRole) {
            const transition = this._findTransition(this._activeRole, desiredRole);
            if (transition && this._startTransition(this._activeRole, desiredRole, transition)) {
                this._syncRuntime();
                return;
            }
        }

        if (this._pending) {
            this._updatePendingTarget(state);
        }
        this._updatePendingTransition(dt);
        if (this._pending) {
            this._syncRuntime();
            return;
        }
        // Motion sync может масштабировать активный takeoff/land и без pending,
        // поэтому сбрасываем timeScale только когда sync в этом кадре не активен.
        if (!this._motionSyncScaleActive) {
            this._target.setActionTimeScale?.(1);
        }

        const role = desiredRole;
        const shouldRotateIdle = role === "idle"
            && this._roleElapsed >= Math.max(0.1, this._profile.idleVariantEvery ?? 4.5);
        const shouldRotateRole = !shouldRotateIdle
            && role === this._activeRole
            && this._roleElapsed >= this._roleVariantEvery(role);
        const next = this._resolveClip(role, shouldRotateIdle || shouldRotateRole);
        const clip = next.clip;

        if (!clip || (role === this._activeRole && clip === this._activeClip && !shouldRotateIdle && !shouldRotateRole)) {
            this._syncRuntime();
            return;
        }

        this._queueOrActivate(role, clip, next.variantIndex);
        this._syncRuntime();
    }

    playRole(role: CharacterAnimationRole) {
        const rule = this._rule(role);
        const lastTriggerAt = this._lastTriggerAt.get(role) ?? -Infinity;
        if (this._time - lastTriggerAt < Math.max(0, rule.retriggerCooldown ?? 0)) return;
        if (role === this._activeRole || this._pending?.role === role) return;

        const next = this._resolveClip(role, true);
        const clip = next.clip;
        if (!clip) return;
        this._lastTriggerAt.set(role, this._time);
        this._queueOrActivate(role, clip, next.variantIndex);
        this._syncRuntime();
    }

    private _resolveRole(state: HeroMotionAnimationState): CharacterAnimationRole {
        if (!state.canFly) {
            return this._resolveGroundRole(state);
        }

        const landRole = this._getMotionSyncLandRole();
        if (state.landed && this._hasReadyRole(landRole)) return landRole;
        const syncedLandRole = this._resolveLandingSyncRole(state);
        if (syncedLandRole) return syncedLandRole;
        const takeoffRole = this._getMotionSyncTakeoffRole();
        if (state.takingOff && this._hasReadyRole(takeoffRole)) return takeoffRole;

        if (!state.flying && !state.moving) {
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

        if (state.airImpulse && this._hasReadyRole("fly_impulse")) return "fly_impulse";
        if (state.diving && this._hasReadyRole("dive")) return "dive";
        if (state.rising && this._hasReadyRole("rise")) return "rise";
        if (state.braking && this._hasRole("brake")) return "brake";
        if (state.turnLeft && this._hasReadyRole("turn_left")) return "turn_left";
        if (state.turnRight && this._hasReadyRole("turn_right")) return "turn_right";
        if (state.strafeLeft && this._hasRole("strafe_left")) return "strafe_left";
        if (state.strafeRight && this._hasRole("strafe_right")) return "strafe_right";

        if (state.airTime >= Math.max(0.2, this._profile.flyLongAfter ?? 3.2) && this._hasRole("fly_long")) {
            return "fly_long";
        }

        if (this._wantsFastForward(state) && this._hasRole("fly_forward_fast")) {
            return "fly_forward_fast";
        }

        if (this._hasRole("fly_forward")) return "fly_forward";
        return this._profile.defaultRole;
    }

    // Boost (double forward) включает fast-роль раньше, чем speed01 дойдёт до fastSpeed01.
    private _wantsFastForward(state: HeroMotionAnimationState) {
        return state.fastIntent
            || state.speed01 >= Math.max(0.05, this._profile.fastSpeed01 ?? 0.68);
    }

    private _resolveGroundRole(state: HeroMotionAnimationState): CharacterAnimationRole {
        const isMoving = state.moving
            || state.speed01 >= 0.035
            || state.movingForward
            || state.movingBackward
            || state.strafeLeft
            || state.strafeRight;

        if (!state.grounded) {
            const takeoffRole = this._getMotionSyncTakeoffRole();
            if (state.takingOff && this._hasReadyRole(takeoffRole)) return takeoffRole;
            if (state.airImpulse && this._hasReadyRole("fly_impulse")) return "fly_impulse";
            if (state.rising && this._hasReadyRole("rise")) return "rise";
            if (state.diving && this._hasReadyRole("dive")) return "dive";
            if (this._wantsFastForward(state) && this._hasRole("fly_forward_fast")) {
                return "fly_forward_fast";
            }
            if (this._hasRole("fly_forward")) return "fly_forward";
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

        const landRole = this._getMotionSyncLandRole();
        if (state.landed && this._hasReadyRole(landRole)) return landRole;
        const syncedLandRole = this._resolveLandingSyncRole(state);
        if (syncedLandRole) return syncedLandRole;
        if (!isMoving) {
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

        if (state.turnLeft && this._hasRole("turn_left")) return "turn_left";
        if (state.turnRight && this._hasRole("turn_right")) return "turn_right";

        if (this._wantsFastForward(state) && this._hasRole("fly_forward_fast")) {
            return "fly_forward_fast";
        }

        if (this._hasRole("fly_forward")) return "fly_forward";
        return this._profile.defaultRole;
    }

    private _resolveClip(role: CharacterAnimationRole, forceNextVariant = false) {
        const clips = this._profile.roleMap[role] ?? this._profile.roleMap[this._profile.defaultRole] ?? [];
        if (!clips.length) return { clip: "", variantIndex: -1 };
        if (clips.length === 1) return { clip: clips[0], variantIndex: 0 };

        const current = this._variantCursor.get(role) ?? -1;
        const next = forceNextVariant || role !== this._activeRole
            ? (current + 1) % clips.length
            : Math.max(0, current);
        return { clip: clips[next], variantIndex: next };
    }

    private _findTransition(fromRole: CharacterAnimationRole, toRole: CharacterAnimationRole) {
        return this._profile.transitions?.find((transition) => (
            this._transitionRoleMatches(transition.from, fromRole)
            && this._transitionRoleMatches(transition.to, toRole)
        )) ?? null;
    }

    private _transitionRoleMatches(
        source: CharacterAnimationRole | CharacterAnimationRole[],
        role: CharacterAnimationRole,
    ) {
        return Array.isArray(source) ? source.includes(role) : source === role;
    }

    private _startTransition(
        fromRole: CharacterAnimationRole,
        toRole: CharacterAnimationRole,
        transition: CharacterAnimationTransition,
    ) {
        const clips = transition.clips.filter((clip) => typeof clip === "string" && !!clip);
        if (!clips.length) return false;

        const fade = Math.max(
            0.01,
            Number(transition.fade)
                || this._rule(toRole).fade
                || this._profile.defaultFade
                || 0.35,
        );
        this._pending = null;
        this._transition = {
            fromRole,
            toRole,
            clips,
            index: 0,
            fade,
        };
        this._activateTransitionClip();
        return true;
    }

    private _activateTransitionClip() {
        const transition = this._transition;
        const clip = transition?.clips[transition.index] ?? "";
        if (!transition || !clip) return;

        this._activeRole = transition.toRole;
        this._activeClip = clip;
        this._roleElapsed = 0;
        this._lastActionCycleTime = 0;
        this._target.setActionTimeScale?.(1);
        this._target.setAction(clip, transition.fade, true, false);
    }

    private _updateActiveTransition(desiredRole: CharacterAnimationRole, delta: number) {
        const transition = this._transition;
        if (!transition) return;

        if (desiredRole !== transition.toRole && this._retargetActiveTransition(desiredRole)) {
            return;
        }

        const state = this._target.getActionState?.() ?? null;
        if (!state || state.name !== this._activeClip) {
            this._finishActiveTransition();
            return;
        }

        const duration = Math.max(0.0001, state.duration);
        const reachedClipEnd = state.time >= duration - Math.max(0.001, delta * 0.5);
        if (!reachedClipEnd) return;

        if (transition.index + 1 < transition.clips.length) {
            transition.index++;
            this._activateTransitionClip();
            return;
        }
        this._finishActiveTransition();
    }

    private _retargetActiveTransition(desiredRole: CharacterAnimationRole) {
        const transition = this._transition;
        if (!transition) return false;

        const sameSource = this._findTransition(transition.fromRole, desiredRole);
        if (sameSource && this._canRetargetTransitionPrefix(transition, sameSource)) {
            transition.toRole = desiredRole;
            transition.clips = sameSource.clips.slice();
            transition.fade = Math.max(
                0.01,
                Number(sameSource.fade)
                    || this._rule(desiredRole).fade
                    || this._profile.defaultFade
                    || 0.35,
            );
            this._activeRole = desiredRole;
            return false;
        }

        const redirected = this._findTransition(transition.toRole, desiredRole);
        if (redirected) {
            return this._startTransition(transition.toRole, desiredRole, redirected);
        }

        this._transition = null;
        const next = this._resolveClip(desiredRole, true);
        if (next.clip) {
            this._activate(desiredRole, next.clip, next.variantIndex);
        }
        return true;
    }

    private _canRetargetTransitionPrefix(
        active: ActiveAnimationTransition,
        candidate: CharacterAnimationTransition,
    ) {
        if (candidate.clips.length <= active.index) return false;
        for (let i = 0; i <= active.index; i++) {
            if (candidate.clips[i] !== active.clips[i]) return false;
        }
        return true;
    }

    private _finishActiveTransition() {
        const transition = this._transition;
        if (!transition) return;
        const role = transition.toRole;
        this._transition = null;
        const next = this._resolveClip(role, false);
        if (!next.clip) return;
        this._activate(role, next.clip, next.variantIndex);
    }

    private _hasRole(role: CharacterAnimationRole) {
        return !!this._profile.roleMap[role]?.length;
    }

    private _hasReadyRole(role: CharacterAnimationRole) {
        return this._hasRole(role) && this._canSelectRole(role);
    }

    private _canSelectRole(role: CharacterAnimationRole) {
        if (role === this._activeRole || this._pending?.role === role) return true;
        const cooldown = Math.max(0, this._rule(role).retriggerCooldown ?? 0);
        if (cooldown <= 0) return true;
        return this._time - (this._lastTriggerAt.get(role) ?? -Infinity) >= cooldown;
    }

    private _queueOrActivate(role: CharacterAnimationRole, clip: string, variantIndex: number) {
        if (!this._activeClip || !this._activeRole) {
            this._activate(role, clip, variantIndex);
            return;
        }

        if (role === this._activeRole && clip === this._activeClip) {
            this._pending = null;
            return;
        }

        if (this._shouldInterrupt(role)) {
            this._activate(role, clip, variantIndex);
            return;
        }

        this._pending = { role, clip, variantIndex };
    }

    private _updatePendingTarget(state: HeroMotionAnimationState) {
        if (this._pending && this._shouldCancelLandingTarget(this._pending.role, state)) {
            this._pending = null;
            this._target.setActionTimeScale?.(1);
        }

        if (
            this._pending?.role === this._getMotionSyncLandRole()
            && this._rule(this._pending.role).oneShot === true
            && !state.moving
            && !state.takingOff
            && !state.flying
        ) {
            return;
        }

        const role = this._resolveRole(state);
        const shouldRotateIdle = role === "idle"
            && this._roleElapsed >= Math.max(0.1, this._profile.idleVariantEvery ?? 4.5);
        const shouldRotateRole = !shouldRotateIdle
            && role === this._activeRole
            && this._roleElapsed >= this._roleVariantEvery(role);
        const next = this._resolveClip(role, shouldRotateIdle || shouldRotateRole);

        if (!next.clip || (role === this._activeRole && next.clip === this._activeClip && !shouldRotateIdle && !shouldRotateRole)) {
            this._pending = null;
            return;
        }

        if (this._shouldInterrupt(role)) {
            this._activate(role, next.clip, next.variantIndex);
            return;
        }

        this._pending = { role, clip: next.clip, variantIndex: next.variantIndex };
    }

    private _activate(role: CharacterAnimationRole, clip: string, variantIndex: number) {
        const rule = this._rule(role);
        const fade = Math.max(0.01, this._fadeOverride ?? rule.fade ?? this._profile.defaultFade ?? 0.35);

        this._transition = null;
        this._activeRole = role;
        this._activeClip = clip;
        this._roleElapsed = 0;
        this._pending = null;
        this._lastActionCycleTime = 0;
        this._lastTriggerAt.set(role, this._time);
        if (variantIndex >= 0) {
            this._variantCursor.set(role, variantIndex);
        }
        this._target.setActionTimeScale?.(1);
        this._target.setAction(clip, fade, true, this._shouldLoop(role));
        this._syncRuntime();
    }

    private _updatePendingTransition(delta: number) {
        this._motionSyncScaleActive = false;
        const state = this._target.getActionState?.();
        if (!state || !this._activeClip || state.name !== this._activeClip) {
            this._lastActionCycleTime = 0;
            if (this._pending) {
                this._activate(this._pending.role, this._pending.clip, this._pending.variantIndex);
            }
            this._syncRuntime();
            return;
        }

        if (this._pending && this._shouldStartLandingNow(this._pending.role)) {
            this._target.setActionTimeScale?.(1);
            this._activate(this._pending.role, this._pending.clip, this._pending.variantIndex);
            this._syncRuntime();
            return;
        }

        const duration = Math.max(0.0001, state.duration);
        const cycleTime = state.loop ? state.time % duration : Math.min(state.time, duration);
        const crossedLoopEnd = state.loop && cycleTime + 0.0001 < this._lastActionCycleTime;
        const reachedClipEnd = !state.loop && state.time >= duration - Math.max(0.001, delta * 0.5);

        if (this._pending && (crossedLoopEnd || reachedClipEnd)) {
            this._target.setActionTimeScale?.(1);
            this._activate(this._pending.role, this._pending.clip, this._pending.variantIndex);
            this._syncRuntime();
            return;
        }

        this._applyPendingFastFinish(state, duration, cycleTime);
        this._lastActionCycleTime = cycleTime;
        this._syncRuntime(state);
    }

    private _rule(role: CharacterAnimationRole) {
        return this._profile.rules?.[role] ?? {};
    }

    private _shouldInterrupt(role: CharacterAnimationRole) {
        if (this._shouldInterruptLandingBeforeContact(role)) return true;
        if (this._shouldStartLandingNow(role)) return true;

        const interrupt = this._rule(role).interrupt;
        if (interrupt === "immediate") return true;
        if (interrupt !== true) return false;
        return !this._isActiveOneShot();
    }

    private _shouldInterruptLandingBeforeContact(role: CharacterAnimationRole) {
        const landRole = this._getMotionSyncLandRole();
        if (this._activeRole !== landRole || role === landRole || !this._isFlightMotionRole(role)) return false;
        const state = this._lastMotionState;
        if (!this._shouldCancelLandingTarget(landRole, state)) return false;

        // Явная команда игрока (Space/forward/boost) отменяет посадку сразу,
        // не дожидаясь контактной точки и конца land-клипа.
        if (state && this._isExplicitFlightCommand(state)) return true;

        const action = this._target.getActionState?.() ?? null;
        if (!action || action.name !== this._activeClip) return true;

        const duration = Math.max(0.0001, action.duration);
        const contactTime = this._getLandLeadTime(landRole);
        const actionTime = action.loop ? action.time % duration : Math.min(action.time, duration);
        return actionTime < contactTime;
    }

    private _isExplicitFlightCommand(state: HeroMotionAnimationState) {
        return state.takingOff
            || state.airImpulse
            || state.boosting
            || (state.hasMoveInput && state.moving);
    }

    // Срочный старт посадки: касание уже произошло или прогноз time_to_land меньше
    // lead land-клипа + land_now_t. Land стартует сразу с обычным fade роли,
    // не дожидаясь конца текущего fly/brake loop — smooth fast-finish уже не успеет.
    private _shouldStartLandingNow(role: CharacterAnimationRole | null | undefined) {
        if (role !== this._getMotionSyncLandRole() || !this._isMotionSyncEnabled()) return false;
        if (role === this._activeRole) return false;
        const state = this._lastMotionState;
        if (!state) return false;
        if (state.landed) return true;
        if (state.grounded && !state.moving && !state.takingOff) return true;
        if (this._isExplicitFlightCommand(state)) return false;
        if (!state.landingPredicted || !Number.isFinite(state.timeToLanding)) return false;
        return state.timeToLanding <= this._getLandLeadTime(role) + this._transitionOptions.motionSyncLandNowT;
    }

    private _shouldCancelLandingTarget(role: CharacterAnimationRole, state: HeroMotionAnimationState | null) {
        if (role !== this._getMotionSyncLandRole() || !state) return false;
        if (state.landed) return false;
        if (this._isExplicitFlightCommand(state)) return true;
        if (state.landingPredicted) return false;
        return state.rising || state.moving || state.flying;
    }

    private _isFlightMotionRole(role: CharacterAnimationRole) {
        return role === "takeoff"
            || role === "takeoff_alt"
            || role === "fly_forward"
            || role === "fly_forward_fast"
            || role === "fly_glide"
            || role === "fly_long"
            || role === "fly_impulse"
            || role === "turn_left"
            || role === "turn_left_alt"
            || role === "turn_right"
            || role === "turn_right_alt"
            || role === "strafe_left"
            || role === "strafe_right"
            || role === "rise"
            || role === "dive"
            || role === "brake";
    }

    private _isActiveOneShot() {
        return !!this._transition
            || (!!this._activeRole && this._rule(this._activeRole).oneShot === true);
    }

    private _shouldLoop(role: CharacterAnimationRole) {
        const rule = this._rule(role);
        return rule.oneShot === true ? false : rule.loop !== false;
    }

    private _applyPendingFastFinish(state: CharacterAnimationActionState, duration: number, cycleTime: number) {
        if (this._applyLandingSyncTimeScale(state, duration, cycleTime)) return;
        if (this._applyTakeoffSyncTimeScale(state, duration)) return;

        if (!this._pending || !state.loop || !this._transitionOptions.fastFinishEnabled) {
            this._target.setActionTimeScale?.(1);
            return;
        }

        if (this._pending.role === this._activeRole) {
            this._target.setActionTimeScale?.(1);
            return;
        }

        const rule = this._rule(this._pending.role);
        if (rule.fastFinish === false) {
            this._target.setActionTimeScale?.(1);
            return;
        }

        const remaining = Math.max(0, duration - cycleTime);
        const minRemaining = this._transitionOptions.fastFinishMinRemaining;
        const speed = remaining > minRemaining
            ? this._transitionOptions.fastFinishSpeed
            : 1;
        this._target.setActionTimeScale?.(speed);
    }

    private _resolveLandingSyncRole(state: HeroMotionAnimationState): CharacterAnimationRole | null {
        if (!this._isMotionSyncEnabled()) return null;
        if (!state.landingPredicted || !Number.isFinite(state.timeToLanding)) return null;
        if (state.takingOff || state.airImpulse || state.rising) return null;

        const role = this._getMotionSyncLandRole();
        if (!this._hasReadyRole(role)) return null;

        const action = this._target.getActionState?.() ?? null;
        const activeRemaining = this._getActionRemaining(action);
        const landLead = this._getLandLeadTime(role);
        const leadMargin = this._transitionOptions.motionSyncLeadMargin;
        return state.timeToLanding <= activeRemaining + landLead + leadMargin ? role : null;
    }

    private _applyLandingSyncTimeScale(
        action: CharacterAnimationActionState,
        duration: number,
        cycleTime: number,
    ) {
        const motionState = this._lastMotionState;
        if (!motionState || !this._isMotionSyncEnabled()) return false;
        const landRole = this._getMotionSyncLandRole();

        if (this._activeRole === landRole && !action.loop) {
            return this._applyLandContactTimeScale(action, duration, motionState);
        }

        // Smooth fast-finish перед посадкой: текущий loop ускоряется и для pending land,
        // и для pending brake, если landing уже предсказан — вместо жёсткого interrupt.
        const pendingRole = this._pending?.role ?? null;
        const isLandPending = pendingRole === landRole;
        const isBrakePending = pendingRole === "brake";
        if (!isLandPending && !isBrakePending) return false;
        if (!motionState.landingPredicted || !Number.isFinite(motionState.timeToLanding)) return false;

        const landLead = isLandPending ? this._getLandLeadTime(landRole) : 0;
        const activeRemaining = action.loop ? Math.max(0, duration - cycleTime) : this._getActionRemaining(action);
        const desiredActiveTime = Math.max(0.04, motionState.timeToLanding - landLead);
        const maxScale = this._transitionOptions.motionSyncLandTimeScaleMax;
        const scale = activeRemaining > desiredActiveTime
            ? Math.max(1, Math.min(maxScale, activeRemaining / desiredActiveTime))
            : 1;

        this._target.setActionTimeScale?.(scale);
        this._runtime.sync_scale = scale;
        this._motionSyncScaleActive = scale > 1.0001;
        return this._motionSyncScaleActive;
    }

    // Активный land-клип мягко подгоняется так, чтобы его точка контакта
    // (land_at) совпала с прогнозом реального касания time_to_land.
    private _applyLandContactTimeScale(
        action: CharacterAnimationActionState,
        duration: number,
        motionState: HeroMotionAnimationState,
    ) {
        if (!motionState.landingPredicted || !Number.isFinite(motionState.timeToLanding)) return false;

        const contactTime = duration * this._transitionOptions.motionSyncLandContactAt;
        const remainingToContact = contactTime - Math.min(action.time, duration);
        if (remainingToContact <= 0.001) return false;

        const scale = this._clampSyncScale(
            remainingToContact / Math.max(0.04, motionState.timeToLanding),
            this._transitionOptions.motionSyncLandTimeScaleMax,
        );
        this._target.setActionTimeScale?.(scale);
        this._runtime.sync_scale = scale;
        this._motionSyncScaleActive = Math.abs(scale - 1) > 0.0001;
        return this._motionSyncScaleActive;
    }

    // Стартовый sync: takeoff-клип масштабируется так, чтобы его точка начала
    // движения (start_at) совпала с концом физической стадии Start.
    private _applyTakeoffSyncTimeScale(action: CharacterAnimationActionState, duration: number) {
        const motionState = this._lastMotionState;
        if (!motionState || !this._isMotionSyncEnabled()) return false;
        if (this._activeRole !== this._getMotionSyncTakeoffRole() || action.loop) return false;

        const startRemaining = motionState.timeToMotionStart;
        if (!Number.isFinite(startRemaining) || startRemaining <= 0.001) return false;

        const startMotionTime = duration * this._transitionOptions.motionSyncStartMotionAt;
        const remainingToMotion = startMotionTime - Math.min(action.time, duration);
        if (remainingToMotion <= 0.001) return false;

        const scale = this._clampSyncScale(remainingToMotion / Math.max(0.04, startRemaining));
        this._target.setActionTimeScale?.(scale);
        this._runtime.sync_scale = scale;
        this._motionSyncScaleActive = Math.abs(scale - 1) > 0.0001;
        return this._motionSyncScaleActive;
    }

    private _clampSyncScale(value: number, maxScaleOption = this._transitionOptions.motionSyncTimeScaleMax) {
        const maxScale = Math.max(1, maxScaleOption);
        return Math.max(1 / maxScale, Math.min(maxScale, value));
    }

    private _getMotionSyncLandRole(): CharacterAnimationRole {
        return this._profile.motionSync?.landRole ?? "land";
    }

    private _getMotionSyncTakeoffRole(): CharacterAnimationRole {
        return this._profile.motionSync?.takeoffRole ?? "takeoff";
    }

    private _isMotionSyncEnabled() {
        return this._transitionOptions.motionSyncEnabled && this._profile.motionSync?.enabled === true;
    }

    private _getLandLeadTime(role: CharacterAnimationRole) {
        const duration = this._getRoleDuration(role);
        return duration * this._transitionOptions.motionSyncLandContactAt;
    }

    private _getRoleDuration(role: CharacterAnimationRole) {
        const next = this._resolveClip(role, false);
        if (next.clip) {
            const duration = this._target.getActionDuration?.(next.clip);
            if (Number.isFinite(duration) && Number(duration) > 0) return Number(duration);
        }

        const clips = this._profile.roleMap[role] ?? [];
        for (const clip of clips) {
            const duration = this._target.getActionDuration?.(clip);
            if (Number.isFinite(duration) && Number(duration) > 0) return Number(duration);
        }
        return 0;
    }

    private _getActionRemaining(state: CharacterAnimationActionState | null) {
        if (!state) return 0;
        const duration = Math.max(0.0001, state.duration);
        if (!state.loop) return Math.max(0, duration - state.time);

        const cycleTime = state.time % duration;
        return Math.max(0, duration - cycleTime);
    }

    private _roleVariantEvery(role: CharacterAnimationRole) {
        const value = this._profile.roleVariantEvery?.[role];
        return Number.isFinite(value) && Number(value) > 0 ? Number(value) : Infinity;
    }

    private _syncRuntime(state: CharacterAnimationActionState | null = this._target.getActionState?.() ?? null) {
        this._runtime.active_role = this._activeRole ?? "";
        this._runtime.active_clip = this._activeClip;
        this._runtime.pending_role = this._pending?.role ?? "";
        this._runtime.pending_clip = this._pending?.clip ?? "";
        this._runtime.phase = this._transition ? "transition" : "role";
        this._runtime.transition_from = this._transition?.fromRole ?? "";
        this._runtime.transition_to = this._transition?.toRole ?? "";
        this._runtime.transition_step = this._transition ? this._transition.index + 1 : 0;
        this._runtime.transition_steps = this._transition?.clips.length ?? 0;
        this._runtime.loop = state?.loop ? 1 : 0;
        this._runtime.one_shot = this._isActiveOneShot() ? 1 : 0;
        this._runtime.clip_time = state?.time ?? 0;
        this._runtime.clip_duration = state?.duration ?? 0;
        this._runtime.time_scale = state?.timeScale ?? 1;
        const syncRole = this._getMotionSyncLandRole();
        const motionState = this._lastMotionState;
        this._runtime.sync_time_to_land = motionState?.timeToLanding ?? Infinity;
        this._runtime.sync_time_to_motion = motionState?.timeToMotionStart ?? 0;
        this._runtime.sync_land_duration = this._getRoleDuration(syncRole);
        this._runtime.sync_land_lead = this._getLandLeadTime(syncRole);
        this._runtime.sync_active_remain = this._getActionRemaining(state);
        this._runtime.sync_landing = this._isMotionSyncEnabled() && motionState?.landingPredicted ? 1 : 0;
        this._runtime.sync_land_now = this._shouldStartLandingNow(syncRole) ? 1 : 0;
        this._runtime.sync_scale = state?.timeScale ?? this._runtime.sync_scale;
    }
}
