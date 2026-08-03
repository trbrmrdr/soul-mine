/** Общие операции над значениями для optional Project Save transitions. */
export type RuntimeConfigPath = Array<string | number>;

export function cloneConfigValue<T>(value: T): T {
    if (Array.isArray(value)) {
        return value.map((item) => cloneConfigValue(item)) as unknown as T;
    }
    if (value && typeof value === "object") {
        const out: Record<string, unknown> = {};
        Object.keys(value as Record<string, unknown>).forEach((key) => {
            const item = (value as Record<string, unknown>)[key];
            if (typeof item !== "function" && item !== undefined) out[key] = cloneConfigValue(item);
        });
        return out as T;
    }
    return value;
}

export function configValuesEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== typeof b || a == null || b == null) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
        return a.every((value, index) => configValuesEqual(value, b[index]));
    }
    if (typeof a === "object" && typeof b === "object") {
        const aKeys = Object.keys(a as Record<string, unknown>);
        const bKeys = Object.keys(b as Record<string, unknown>);
        if (aKeys.length !== bKeys.length) return false;
        return aKeys.every((key) => (
            Object.prototype.hasOwnProperty.call(b, key)
            && configValuesEqual(
                (a as Record<string, unknown>)[key],
                (b as Record<string, unknown>)[key],
            )
        ));
    }
    return false;
}

export function collectChangedConfigPaths(
    from: unknown,
    to: unknown,
    path: RuntimeConfigPath = [],
    out: RuntimeConfigPath[] = [],
) {
    if (configValuesEqual(from, to)) return out;

    if (Array.isArray(from) && Array.isArray(to) && from.length === to.length) {
        for (let index = 0; index < from.length; index += 1) {
            collectChangedConfigPaths(from[index], to[index], [...path, index], out);
        }
        return out;
    }

    if (
        from != null
        && to != null
        && typeof from === "object"
        && typeof to === "object"
        && !Array.isArray(from)
        && !Array.isArray(to)
    ) {
        const keys = Array.from(new Set([
            ...Object.keys(from as Record<string, unknown>),
            ...Object.keys(to as Record<string, unknown>),
        ])).sort();
        if (keys.length > 0) {
            keys.forEach((key) => collectChangedConfigPaths(
                (from as Record<string, unknown>)[key],
                (to as Record<string, unknown>)[key],
                [...path, key],
                out,
            ));
            return out;
        }
    }

    out.push(path);
    return out;
}

export function getConfigValueAtPath(root: unknown, path: RuntimeConfigPath) {
    let current = root as any;
    for (const segment of path) {
        if (current == null) return undefined;
        current = current[segment as any];
    }
    return current;
}

function replaceObjectInPlace(target: any, source: any) {
    if (Array.isArray(target) && Array.isArray(source)) {
        target.length = source.length;
        source.forEach((value, index) => {
            const current = target[index];
            if (
                current
                && value
                && typeof current === "object"
                && typeof value === "object"
                && Array.isArray(current) === Array.isArray(value)
            ) {
                replaceObjectInPlace(current, value);
            } else {
                target[index] = cloneConfigValue(value);
            }
        });
        return target;
    }

    if (target && source && typeof target === "object" && typeof source === "object") {
        Object.keys(target).forEach((key) => {
            if (!Object.prototype.hasOwnProperty.call(source, key)) delete target[key];
        });
        Object.keys(source).forEach((key) => {
            const current = target[key];
            const value = source[key];
            if (
                current
                && value
                && typeof current === "object"
                && typeof value === "object"
                && Array.isArray(current) === Array.isArray(value)
            ) {
                replaceObjectInPlace(current, value);
            } else {
                target[key] = cloneConfigValue(value);
            }
        });
        return target;
    }
    return cloneConfigValue(source);
}

export function replaceConfigInPlace(target: any, source: any) {
    return replaceObjectInPlace(target, source);
}

export function setConfigValueAtPath(root: any, path: RuntimeConfigPath, value: unknown) {
    if (path.length === 0) {
        replaceObjectInPlace(root, value);
        return;
    }
    let parent = root;
    for (let index = 0; index < path.length - 1; index += 1) {
        const segment = path[index];
        const nextSegment = path[index + 1];
        if (parent[segment as any] == null || typeof parent[segment as any] !== "object") {
            parent[segment as any] = typeof nextSegment === "number" ? [] : {};
        }
        parent = parent[segment as any];
    }
    const key = path[path.length - 1];
    const current = parent[key as any];
    if (
        current
        && value
        && typeof current === "object"
        && typeof value === "object"
        && Array.isArray(current) === Array.isArray(value)
    ) {
        replaceObjectInPlace(current, value);
    } else {
        parent[key as any] = cloneConfigValue(value);
    }
}

function srgbToLinear(value: number) {
    return value <= 0.04045
        ? value / 12.92
        : Math.pow((value + 0.055) / 1.055, 2.4);
}

function linearToSrgb(value: number) {
    return value <= 0.0031308
        ? value * 12.92
        : 1.055 * Math.pow(value, 1 / 2.4) - 0.055;
}

type ParsedHexColor = { rgb: [number, number, number]; alpha: number | null; digits: 3 | 4 | 6 | 8; };

function parseHexColor(value: unknown): ParsedHexColor | null {
    if (typeof value !== "string") return null;
    const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
    if (!match) return null;
    const digits = match[1].length as 3 | 4 | 6 | 8;
    const expanded = digits <= 4
        ? match[1].split("").map((digit) => `${digit}${digit}`).join("")
        : match[1];
    const rgb: [number, number, number] = [
        parseInt(expanded.slice(0, 2), 16) / 255,
        parseInt(expanded.slice(2, 4), 16) / 255,
        parseInt(expanded.slice(4, 6), 16) / 255,
    ];
    const alpha = expanded.length === 8 ? parseInt(expanded.slice(6, 8), 16) / 255 : null;
    return { rgb, alpha, digits };
}

function byteHex(value: number) {
    return Math.round(Math.max(0, Math.min(1, value)) * 255)
        .toString(16)
        .padStart(2, "0");
}

export function canInterpolateLinearRgb(from: unknown, to: unknown) {
    return parseHexColor(from) != null && parseHexColor(to) != null;
}

export function interpolateLinearRgb(from: unknown, to: unknown, t: number) {
    const a = parseHexColor(from);
    const b = parseHexColor(to);
    if (!a || !b) throw new Error("Only #RGB/#RGBA/#RRGGBB/#RRGGBBAA colors are supported");
    const k = Math.max(0, Math.min(1, Number(t) || 0));
    const rgb = a.rgb.map((value, index) => {
        const linearA = srgbToLinear(value);
        const linearB = srgbToLinear(b.rgb[index]);
        return linearToSrgb(linearA + (linearB - linearA) * k);
    });
    const includeAlpha = a.alpha != null || b.alpha != null;
    const alphaA = a.alpha ?? 1;
    const alphaB = b.alpha ?? 1;
    const alpha = alphaA + (alphaB - alphaA) * k;
    return `#${byteHex(rgb[0])}${byteHex(rgb[1])}${byteHex(rgb[2])}${includeAlpha ? byteHex(alpha) : ""}`;
}

export function interpolateConfigNumber(from: unknown, to: unknown, t: number) {
    const a = Number(from);
    const b = Number(to);
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
        throw new Error("Continuous config values must be finite numbers");
    }
    const k = Math.max(0, Math.min(1, Number(t) || 0));
    return a + (b - a) * k;
}

export function configPathToString(path: RuntimeConfigPath) {
    return path.map(String).join(".");
}
