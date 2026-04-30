import { CharacterAnimationProfile, CharacterAnimationRole } from "./CharacterProfile";
import { HeroMotionAnimationState } from "../Hero/HeroMotionTypes";

export type CharacterAnimationTarget = {
    setAction(name: string, fade?: number, reset?: boolean, loop?: boolean): void;
    getActionState?(): CharacterAnimationActionState | null;
};

export type CharacterAnimationActionState = {
    name: string;
    time: number;
    duration: number;
    loop: boolean;
};

type PendingAnimation = {
    role: CharacterAnimationRole;
    clip: string;
    variantIndex: number;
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

    reset() {
        this._activeRole = null;
        this._activeClip = "";
        this._roleElapsed = 0;
        this._time = 0;
        this._pending = null;
        this._lastActionCycleTime = 0;
        this._variantCursor.clear();
        this._lastTriggerAt.clear();
    }

    update(state: HeroMotionAnimationState, delta: number) {
        const dt = Math.max(0, delta);
        this._time += dt;
        this._roleElapsed += dt;

        this._updatePendingTransition(dt);
        if (this._pending) {
            this._updatePendingTarget(state);
            return;
        }

        const role = this._resolveRole(state);
        const shouldRotateIdle = role === "idle"
            && this._roleElapsed >= Math.max(0.1, this._profile.idleVariantEvery ?? 4.5);
        const shouldRotateRole = !shouldRotateIdle
            && role === this._activeRole
            && this._roleElapsed >= this._roleVariantEvery(role);
        const next = this._resolveClip(role, shouldRotateIdle || shouldRotateRole);
        const clip = next.clip;

        if (!clip || (role === this._activeRole && clip === this._activeClip && !shouldRotateIdle && !shouldRotateRole)) {
            return;
        }

        this._queueOrActivate(role, clip, next.variantIndex);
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
    }

    private _resolveRole(state: HeroMotionAnimationState): CharacterAnimationRole {
        if (!state.canFly) {
            return this._resolveGroundRole(state);
        }

        if (state.grounded) {
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

        if (state.takingOff && this._hasRole("takeoff")) return "takeoff";
        if (state.airImpulse && this._hasRole("fly_impulse")) return "fly_impulse";
        if (state.diving && this._hasRole("dive")) return "dive";
        if (state.rising && this._hasRole("rise")) return "rise";
        if (state.turnLeft && this._hasRole("turn_left")) return "turn_left";
        if (state.turnRight && this._hasRole("turn_right")) return "turn_right";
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
        const movingThreshold = 0.035;
        const isMoving = state.speed01 >= movingThreshold
            || state.movingForward
            || state.movingBackward
            || state.strafeLeft
            || state.strafeRight;

        if (!state.grounded) {
            if (state.takingOff && this._hasRole("takeoff")) return "takeoff";
            if (state.airImpulse && this._hasRole("fly_impulse")) return "fly_impulse";
            if (state.rising && this._hasRole("rise")) return "rise";
            if (state.diving && this._hasRole("dive")) return "dive";
            if (state.speed01 >= Math.max(0.05, this._profile.fastSpeed01 ?? 0.68) && this._hasRole("fly_forward_fast")) {
                return "fly_forward_fast";
            }
            if (this._hasRole("fly_forward")) return "fly_forward";
            return this._hasRole("idle") ? "idle" : this._profile.defaultRole;
        }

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

    private _queueOrActivate(role: CharacterAnimationRole, clip: string, variantIndex: number) {
        if (!this._activeClip || !this._activeRole) {
            this._activate(role, clip, variantIndex);
            return;
        }

        if (role === this._activeRole && clip === this._activeClip) {
            this._pending = null;
            return;
        }

        this._pending = { role, clip, variantIndex };
    }

    private _updatePendingTarget(state: HeroMotionAnimationState) {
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
        if (variantIndex >= 0) {
            this._variantCursor.set(role, variantIndex);
        }
        this._target.setAction(clip, fade, true, rule.loop !== false);
    }

    private _updatePendingTransition(delta: number) {
        const state = this._target.getActionState?.();
        if (!state || !this._activeClip || state.name !== this._activeClip) {
            this._lastActionCycleTime = 0;
            if (this._pending) {
                this._activate(this._pending.role, this._pending.clip, this._pending.variantIndex);
            }
            return;
        }

        const duration = Math.max(0.0001, state.duration);
        const cycleTime = state.loop ? state.time % duration : Math.min(state.time, duration);
        const crossedLoopEnd = state.loop && cycleTime + 0.0001 < this._lastActionCycleTime;
        const reachedClipEnd = !state.loop && state.time >= duration - Math.max(0.001, delta * 0.5);

        if (this._pending && (crossedLoopEnd || reachedClipEnd)) {
            this._activate(this._pending.role, this._pending.clip, this._pending.variantIndex);
            return;
        }

        this._lastActionCycleTime = cycleTime;
    }

    private _rule(role: CharacterAnimationRole) {
        return this._profile.rules?.[role] ?? {};
    }

    private _roleVariantEvery(role: CharacterAnimationRole) {
        const value = this._profile.roleVariantEvery?.[role];
        return Number.isFinite(value) && Number(value) > 0 ? Number(value) : Infinity;
    }
}
