export type CharacterAnimationRole =
    | "idle"
    | "idle_alt"
    | "takeoff"
    | "takeoff_alt"
    | "fly_forward"
    | "fly_forward_fast"
    | "fly_glide"
    | "fly_long"
    | "fly_impulse"
    | "turn_left"
    | "turn_left_alt"
    | "turn_right"
    | "turn_right_alt"
    | "strafe_left"
    | "strafe_right"
    | "rise"
    | "dive"
    | "brake"
    | "land";

export type CharacterAnimationMap = Partial<Record<CharacterAnimationRole, string[]>>;

export type CharacterAnimationRule = {
    loop?: boolean;
    oneShot?: boolean;
    interrupt?: boolean | "immediate";
    fastFinish?: boolean;
    fade?: number;
    retriggerCooldown?: number;
};

export type CharacterMotionSyncProfile = {
    enabled?: boolean;
    landRole?: CharacterAnimationRole;
    takeoffRole?: CharacterAnimationRole;
    landContactAt?: number;
    startMotionAt?: number;
    syncTimeScaleMax?: number;
    landTimeScaleMax?: number;
    leadMargin?: number;
    landNowT?: number;
};

export type CharacterAnimationProfile = {
    defaultRole: CharacterAnimationRole;
    roleMap: CharacterAnimationMap;
    rules?: Partial<Record<CharacterAnimationRole, CharacterAnimationRule>>;
    motionSync?: CharacterMotionSyncProfile;
    idleVariantEvery?: number;
    roleVariantEvery?: Partial<Record<CharacterAnimationRole, number>>;
    flyLongAfter?: number;
    fastSpeed01?: number;
    defaultFade?: number;
    startRoleOnMove?: boolean;
};

export type CharacterConfigSeed = Record<string, unknown>;

export type CharacterProfile = {
    id: string;
    label: string;
    assetName: string;
    assetSrc: string;
    configSeed?: CharacterConfigSeed;
    animations: CharacterAnimationProfile;
};
