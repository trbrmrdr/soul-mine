type SegmentedValue = string | number | boolean;

type SegmentedOption = {
    text: string;
    value: SegmentedValue;
};

const AUTO_MIN_OPTIONS = 2;
const AUTO_MAX_OPTIONS = 4;
const FORCED_MAX_OPTIONS = 6;

function isSegmentedValue(value: unknown): value is SegmentedValue {
    if (typeof value === "number") return Number.isFinite(value);
    return typeof value === "string" || typeof value === "boolean";
}

function readSegmentedOptions(options: unknown, valueType: string): SegmentedOption[] | null {
    const entries: Array<{ text: unknown; value: unknown }> = Array.isArray(options)
        ? options.map((entry) => ({
            text: entry && typeof entry === "object" ? (entry as any).text : undefined,
            value: entry && typeof entry === "object" ? (entry as any).value : undefined,
        }))
        : options && typeof options === "object"
            ? Object.entries(options as Record<string, unknown>).map(([text, value]) => ({ text, value }))
            : [];

    if (entries.length === 0) return null;

    const result: SegmentedOption[] = [];
    for (const entry of entries) {
        const text = typeof entry.text === "string" ? entry.text.trim() : "";
        if (!text || !isSegmentedValue(entry.value) || typeof entry.value !== valueType) return null;
        if (result.some((option) => option.value === entry.value)) return null;
        result.push({ text, value: entry.value });
    }
    return result;
}

function labelsFitSingleRow(options: SegmentedOption[]) {
    const count = options.length;
    const maxLabelLength = count === 2 ? 18 : count === 3 ? 12 : 9;
    const maxTotalLength = count === 2 ? 32 : count === 3 ? 30 : 28;
    return options.every((option) => option.text.length <= maxLabelLength)
        && options.reduce((sum, option) => sum + option.text.length, 0) <= maxTotalLength;
}

/**
 * Converts compact static list inputs to the shared radio-grid view while
 * preserving the original model binding and change events.
 */
export function resolveTweakpaneSegmentedInputParams(
    model: Record<string, any>,
    key: string,
    params: Record<string, any> | undefined,
    path: string,
): Record<string, any> | undefined {
    if (!params || (!("segmented" in params) && !("options" in params))) return params;

    const { segmented, ...cleanParams } = params;
    if (segmented === false || cleanParams.view !== undefined || cleanParams.options === undefined) {
        return segmented === undefined ? params : cleanParams;
    }

    const currentValue = model?.[key];
    if (!isSegmentedValue(currentValue)) return cleanParams;

    const options = readSegmentedOptions(cleanParams.options, typeof currentValue);
    if (!options || !options.some((option) => option.value === currentValue)) return cleanParams;

    const isForced = segmented === true;
    const countFits = options.length >= AUTO_MIN_OPTIONS
        && options.length <= (isForced ? FORCED_MAX_OPTIONS : AUTO_MAX_OPTIONS);
    if (!countFits || (!isForced && !labelsFitSingleRow(options))) return cleanParams;

    const { options: _listOptions, ...baseParams } = cleanParams;
    return {
        ...baseParams,
        view: "radiogrid",
        // Radio group name remains the v1 DOM contract; TP-menu is the public
        // module name, while existing automation may still address this value.
        groupName: `soulmine-segment:${path}`,
        size: [options.length, 1],
        cells: (x: number) => ({
            title: options[x].text,
            value: options[x].value,
        }),
    };
}
