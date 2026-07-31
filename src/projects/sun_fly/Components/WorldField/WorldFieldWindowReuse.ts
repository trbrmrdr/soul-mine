export type WorldFieldWindowCoord = {
    readonly chunkX: number;
    readonly chunkZ: number;
};

export type WorldFieldWindowReuseResult<T> = {
    readonly active: Map<string, T>;
    readonly retainedCount: number;
    readonly enteringCount: number;
    readonly leavingCount: number;
};

/**
 * Shell-only reconcile for an already enumerated window. Overlap keeps exact
 * object identity; only entering coordinates call `build`.
 */
export function reconcileWorldFieldWindow<T>(
    previous: ReadonlyMap<string, T>,
    coords: readonly WorldFieldWindowCoord[],
    canReuse: boolean,
    getKey: (chunkX: number, chunkZ: number) => string,
    build: (chunkX: number, chunkZ: number) => T,
): WorldFieldWindowReuseResult<T> {
    const active = new Map<string, T>();
    const nextKeys = new Set<string>();
    let retainedCount = 0;
    let enteringCount = 0;

    coords.forEach(({ chunkX, chunkZ }) => {
        const key = getKey(chunkX, chunkZ);
        nextKeys.add(key);
        const retained = canReuse ? previous.get(key) ?? null : null;
        const chunk = retained ?? build(chunkX, chunkZ);
        if (retained) retainedCount += 1;
        else enteringCount += 1;
        active.set(key, chunk);
    });

    let leavingCount = 0;
    previous.forEach((_chunk, key) => {
        if (!canReuse || !nextKeys.has(key)) leavingCount += 1;
    });

    return {
        active,
        retainedCount,
        enteringCount,
        leavingCount,
    };
}

