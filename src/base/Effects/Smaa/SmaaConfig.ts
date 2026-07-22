export type SmaaConfig = {
    enabled: boolean;
};

export function createSmaaConfigDefaults(): SmaaConfig {
    return {
        enabled: false,
    };
}

export function normalizeSmaaConfig(input: Partial<SmaaConfig> | null | undefined): SmaaConfig {
    return {
        enabled: input?.enabled === true,
    };
}

export function normalizeSmaaConfigInPlace(target: SmaaConfig) {
    Object.assign(target, normalizeSmaaConfig(target));
    return target;
}
