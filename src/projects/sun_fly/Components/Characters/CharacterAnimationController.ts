import { CharacterAnimationProfile, CharacterAnimationRole } from "./CharacterProfile";
import { HeroMotionAnimationState } from "../Hero/HeroMotionTypes";

export type CharacterAnimationTarget = {
    setAction(name: string, fade?: number, reset?: boolean, loop?: boolean): void;
    setActionTimeScale?(scale: number): void;
    getActionState?(): CharacterAnimationActionState | null;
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

export type CharacterAnimationTransitionOptions = {
    fastFinishEnabled?: boolean;
    fastFinishSpeed?: number;
    fastFinishMinRemaining?: number;
};

export type CharacterAnimationRuntime = {
    active_role: string;
    active_clip: string;
    pending_role: string;
    pending_clip: string;
    loop: number;
    one_shot: number;
    clip_time: number;
    clip_duration: number;
    time_scale: number;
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
    private _lastActionCycleTime = 0;
    private _transitionOptions: Required<CharacterAnimationTransitionOptions> = {
        fastFinishEnabled: false,
        fastFinishSpeed: 1,
        fastFinishMinRemaining: 0.18,
    };
    private readonly _runtime: CharacterAnimationRuntime = {
        active_role: "",
        active_clip: "",
        pending_role: "",
        pending_clip: "",
        loop: 0,
        one_shot: 0,
        clip_time: 0,
        clip_duration: 0,
        time_scale: 1,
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
        this._transitionOptions.fastFinishEnabled = options.fastFinishEnabled === true;
        this._transitionOptions.fastFinishSpeed = Number.isFinite(speed)
            ? Math.max(1, Math.min(8, speed))
            : 1;
        this._transitionOptions.fastFinishMinRemaining = Number.isFinite(minRemaining)
            ? Math.max(0, Math.min(5, minRemaining))
            : 0.18;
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
        this._lastActionCycleTime = 0;
        this._variantCursor.clear();
        this._lastTriggerAt.clear();
        this._target.setActionTimeScale?.(1);
        this._syncRuntime();
    }

    update(state: HeroMotionAnimationState, delta: number) {
        const dt = Math.max(0, delta);
        this._time += dt;
        this._roleElapsed += dt;

        if (this._pending) {
            this._updatePendingTarget(state);
        }
        this._updatePendingTransition(dt);
        if (this._pending) {
            this._syncRuntime();
            return;
        }
        this._target.setActionTimeScale?.(1);

        const role = this._resolveRole(state);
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

        if (state.landed && this._hasReadyRole("land")) return "land";
        if (state.takingOff && this._hasReadyRole("takeoff")) return "takeoff";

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

        if (state.speed01 >= Math.max(0.05, this._profile.fastSpeed01 ?? 0.68) && this._hasRole("fly_forward_fast")) {
            return "fly_forward_fast";
        }

        if (this._hasRole("fly_forward")) return "fly_forward";
        return this._profile.defaultRole;
    }

    private _resolveGroundRole(state: HeroMotionAnimationState): CharacterAnimationRole {
        const isMoving = state.moving
            || state.speed01 >= 0.035
            || state.movingForward
            || state.movingBackward
            || state.strafeLeft
            || state.strafeRight;

        if (!state.grounded) {
            if (state.takingOff && this._hasReadyRole("takeoff")) return "takeoff";
            if (state.airImpulse && this._hasReadyRole("fly_impulse")) return "fly_impulse";
            if (state.rising && this._hasReadyRole("rise")) return "rise";
            if (state.diving && this._hasReadyRole("dive")) return "dive";
            if (state.speed01 >= Math.max(0.05, this._profile.fastSpeed01 ?? 0.68) && this._hasRole("fly_forward_fast")) {
                return "fly_forward_fast";
            }
            if (this._hasRole("fly_forward")) return "fly_forward";
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

        if (state.landed && this._hasReadyRole("land")) return "land";
        if (!isMoving) {
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

        if (state.turnLeft && this._hasRole("turn_left")) return "turn_left";
        if (state.turnRight && this._hasRole("turn_right")) return "turn_right";

        if (state.speed01 >= Math.max(0.05, this._profile.fastSpeed01 ?? 0.68) && this._hasRole("fly_forward_fast")) {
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
        if (
            this._pending?.role === "land"
            && this._rule("land").oneShot === true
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
        const state = this._target.getActionState?.();
        if (!state || !this._activeClip || state.name !== this._activeClip) {
            this._lastActionCycleTime = 0;
            if (this._pending) {
                this._activate(this._pending.role, this._pending.clip, this._pending.variantIndex);
            }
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
        const interrupt = this._rule(role).interrupt;
        if (interrupt === "immediate") return true;
        if (interrupt !== true) return false;
        return !this._isActiveOneShot();
    }

    private _isActiveOneShot() {
        return !!this._activeRole && this._rule(this._activeRole).oneShot === true;
    }

    private _shouldLoop(role: CharacterAnimationRole) {
        const rule = this._rule(role);
        return rule.oneShot === true ? false : rule.loop !== false;
    }

    private _applyPendingFastFinish(state: CharacterAnimationActionState, duration: number, cycleTime: number) {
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

    private _roleVariantEvery(role: CharacterAnimationRole) {
        const value = this._profile.roleVariantEvery?.[role];
        return Number.isFinite(value) && Number(value) > 0 ? Number(value) : Infinity;
    }

    private _syncRuntime(state: CharacterAnimationActionState | null = this._target.getActionState?.() ?? null) {
        this._runtime.active_role = this._activeRole ?? "";
        this._runtime.active_clip = this._activeClip;
        this._runtime.pending_role = this._pending?.role ?? "";
        this._runtime.pending_clip = this._pending?.clip ?? "";
        this._runtime.loop = state?.loop ? 1 : 0;
        this._runtime.one_shot = this._isActiveOneShot() ? 1 : 0;
        this._runtime.clip_time = state?.time ?? 0;
        this._runtime.clip_duration = state?.duration ?? 0;
        this._runtime.time_scale = state?.timeScale ?? 1;
    }
}
