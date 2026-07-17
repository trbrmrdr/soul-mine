const UINT32_RANGE = 0x100000000;

export type SeedValue = number | string;

/** Deterministic, serializable PRNG used only by world/route construction. */
export class SeededRandom {
    private _state = 0;

    constructor(seed: SeedValue = 1) {
        this.reset(seed);
    }

    reset(seed: SeedValue) {
        this._state = normalizeSeed(seed);
        return this;
    }

    get state() { return this._state >>> 0; }

    nextUint32() {
        // Mulberry32: compact, deterministic across JS engines and sufficient for layout generation.
        let value = this._state = (this._state + 0x6d2b79f5) >>> 0;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return (value ^ (value >>> 14)) >>> 0;
    }

    next() {
        return this.nextUint32() / UINT32_RANGE;
    }

    range(minimum: number, maximum: number) {
        const min = Number.isFinite(minimum) ? minimum : 0;
        const max = Number.isFinite(maximum) ? maximum : min;
        return min + (max - min) * this.next();
    }

    integer(minimum: number, maximumExclusive: number) {
        const min = Math.ceil(Number.isFinite(minimum) ? minimum : 0);
        const max = Math.floor(Number.isFinite(maximumExclusive) ? maximumExclusive : min + 1);
        if (max <= min) return min;
        return min + Math.floor(this.next() * (max - min));
    }

    signed() {
        return this.next() * 2 - 1;
    }
}

export function normalizeSeed(seed: SeedValue) {
    if (typeof seed === "number") {
        if (!Number.isFinite(seed)) return 1;
        const normalized = Math.floor(seed) >>> 0;
        return normalized === 0 ? 1 : normalized;
    }

    let hash = 2166136261;
    for (let index = 0; index < seed.length; index += 1) {
        hash ^= seed.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    hash >>>= 0;
    return hash === 0 ? 1 : hash;
}

export function deriveSeed(seed: SeedValue, salt: number | string) {
    let hash = normalizeSeed(seed);
    const saltHash = normalizeSeed(salt);
    hash ^= saltHash + 0x9e3779b9 + ((hash << 6) >>> 0) + (hash >>> 2);
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    hash = (hash ^ (hash >>> 16)) >>> 0;
    return hash === 0 ? 1 : hash;
}
