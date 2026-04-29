import { CharacterAnimationProfile, CharacterAnimationRole } from "./CharacterProfile";
import { HeroMotionAnimationState } from "../Hero/HeroMotionTypes";

export type CharacterAnimationTarget = {
    setAction(name: string, fade?: number, reset?: boolean, loop?: boolean): void;
};

export class CharacterAnimationController {
    private _activeRole: CharacterAnimationRole | null = null;
    private _activeClip = "";
    private _roleElapsed = 0;
    private _lockedUntil = 0;
    private _time = 0;
    private _fadeOverride: number | null = null;
    private _variantCursor = new Map<CharacterAnimationRole, number>();
    private _lastTriggerAt = new Map<CharacterAnimationRole, number>();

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
        this._lockedUntil = 0;
        this._time = 0;
        this._variantCursor.clear();
        this._lastTriggerAt.clear();
    }

    update(state: HeroMotionAnimationState, delta: number) {
        const dt = Math.max(0, delta);
        this._time += dt;
        this._roleElapsed += dt;

        if (this._time < this._lockedUntil && this._activeRole) {
            return;
        }

        const role = this._resolveRole(state);
        const shouldRotateIdle = role === "idle"
            && this._roleElapsed >= Math.max(0.1, this._profile.idleVariantEvery ?? 4.5);
        const shouldRotateRole = !shouldRotateIdle
            && role === this._activeRole
            && this._roleElapsed >= this._roleVariantEvery(role);
        const clip = this._resolveClip(role, shouldRotateIdle || shouldRotateRole);

        if (!clip || (role === this._activeRole && clip === this._activeClip && !shouldRotateIdle && !shouldRotateRole)) {
            return;
        }

        this._activate(role, clip, shouldRotateIdle || shouldRotateRole);
    }

    playRole(role: CharacterAnimationRole) {
        const rule = this._rule(role);
        const lastTriggerAt = this._lastTriggerAt.get(role) ?? -Infinity;
        if (this._time - lastTriggerAt < Math.max(0, rule.retriggerCooldown ?? 0)) return;
        if (this._time < this._lockedUntil && role === this._activeRole) return;

        const clip = this._resolveClip(role, true);
        if (!clip) return;
        this._lastTriggerAt.set(role, this._time);
        this._activate(role, clip, true);
    }

    private _resolveRole(state: HeroMotionAnimationState): CharacterAnimationRole {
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

    private _resolveClip(role: CharacterAnimationRole, forceNextVariant = false) {
        const clips = this._profile.roleMap[role] ?? this._profile.roleMap[this._profile.defaultRole] ?? [];
        if (!clips.length) return "";
        if (clips.length === 1) return clips[0];

        const current = this._variantCursor.get(role) ?? -1;
        const next = forceNextVariant || role !== this._activeRole
            ? (current + 1) % clips.length
            : Math.max(0, current);
        this._variantCursor.set(role, next);
        return clips[next];
    }

    private _hasRole(role: CharacterAnimationRole) {
        return !!this._profile.roleMap[role]?.length;
    }

    private _activate(role: CharacterAnimationRole, clip: string, forceReset: boolean) {
        const rule = this._rule(role);
        const minDuration = Math.max(0, rule.minDuration ?? this._profile.defaultMinDuration ?? 0.18);
        const fade = Math.max(0.01, this._fadeOverride ?? rule.fade ?? this._profile.defaultFade ?? 0.35);

        this._activeRole = role;
        this._activeClip = clip;
        this._roleElapsed = 0;
        this._lockedUntil = this._time + minDuration;
        this._target.setAction(clip, fade, forceReset || !!rule.oneShot, rule.loop !== false);
    }

    private _rule(role: CharacterAnimationRole) {
        return this._profile.rules?.[role] ?? {};
    }

    private _roleVariantEvery(role: CharacterAnimationRole) {
        const value = this._profile.roleVariantEvery?.[role];
        return Number.isFinite(value) && Number(value) > 0 ? Number(value) : Infinity;
    }
}
