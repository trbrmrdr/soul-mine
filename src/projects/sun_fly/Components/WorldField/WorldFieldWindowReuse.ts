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

export type WorldFieldWindowPlan<T> = {
    readonly retained: Map<string, T>;
    readonly entering: WorldFieldWindowCoord[];
    readonly leaving: Map<string, T>;
    readonly desiredKeys: Set<string>;
};

/**
 * Чистый topology-plan окна. Он ничего не генерирует и поэтому может быть
 * передан bounded queue без синхронного build в момент смены focus-cell.
 */
export function planWorldFieldWindow<T>(
    previous: ReadonlyMap<string, T>,
    coords: readonly WorldFieldWindowCoord[],
    canReuse: boolean,
    getKey: (chunkX: number, chunkZ: number) => string,
): WorldFieldWindowPlan<T> {
    const retained = new Map<string, T>();
    const entering: WorldFieldWindowCoord[] = [];
    const leaving = new Map<string, T>();
    const desiredKeys = new Set<string>();

    coords.forEach(({ chunkX, chunkZ }) => {
        const key = getKey(chunkX, chunkZ);
        if (desiredKeys.has(key)) return;
        desiredKeys.add(key);
        const previousChunk = canReuse ? previous.get(key) ?? null : null;
        if (previousChunk) {
            retained.set(key, previousChunk);
        } else {
            entering.push({ chunkX, chunkZ });
        }
    });

    previous.forEach((chunk, key) => {
        if (!canReuse || !desiredKeys.has(key)) leaving.set(key, chunk);
    });

    return { retained, entering, leaving, desiredKeys };
}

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
    const plan = planWorldFieldWindow(previous, coords, canReuse, getKey);
    const active = new Map<string, T>();

    coords.forEach(({ chunkX, chunkZ }) => {
        const key = getKey(chunkX, chunkZ);
        if (active.has(key)) return;
        const retained = plan.retained.get(key) ?? null;
        const chunk = retained ?? build(chunkX, chunkZ);
        active.set(key, chunk);
    });

    return {
        active,
        retainedCount: plan.retained.size,
        enteringCount: plan.entering.length,
        leavingCount: plan.leaving.size,
    };
}
