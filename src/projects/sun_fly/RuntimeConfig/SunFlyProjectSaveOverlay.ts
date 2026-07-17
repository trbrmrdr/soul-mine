type ConfigRecord = Record<string, unknown>;

function isConfigRecord(value: unknown): value is ConfigRecord {
    return value != null && typeof value === "object" && !Array.isArray(value);
}

function cloneConfigValue(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => cloneConfigValue(item));
    if (!isConfigRecord(value)) return value;

    const clone: ConfigRecord = {};
    Object.keys(value).forEach((key) => {
        clone[key] = cloneConfigValue(value[key]);
    });
    return clone;
}

function overlayDefinedRecord(current: ConfigRecord, saved: ConfigRecord): ConfigRecord {
    const result = cloneConfigValue(current) as ConfigRecord;
    Object.keys(saved).forEach((key) => {
        const savedValue = saved[key];
        // Project Save is only a partial value overlay for the schema owned by
        // the current runtime. Old saves may still contain removed fields; they
        // must not resurrect those fields or make the whole save unsupported.
        if (savedValue === undefined || !Object.prototype.hasOwnProperty.call(current, key)) return;

        const currentValue = current[key];
        result[key] = isConfigRecord(currentValue) && isConfigRecord(savedValue)
            ? overlayDefinedRecord(currentValue, savedValue)
            : cloneConfigValue(savedValue);
    });
    return result;
}

/**
 * Накладывает частичный Project Save на актуальную runtime-схему.
 * Объекты объединяются рекурсивно, массивы заменяются целиком, а undefined
 * означает отсутствие значения в старом save и не удаляет текущее поле.
 * Поля, которых больше нет в актуальной runtime-схеме, отбрасываются.
 */
export function overlayDefinedProjectSaveConfig<T extends ConfigRecord>(
    current: T,
    saved: unknown,
): T {
    if (!isConfigRecord(saved)) return cloneConfigValue(current) as T;
    return overlayDefinedRecord(current, saved) as T;
}
