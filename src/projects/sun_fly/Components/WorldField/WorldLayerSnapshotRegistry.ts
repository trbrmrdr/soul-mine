import type {
    WorldLayerSnapshot,
    WorldLayerSnapshotProvider,
} from "./WorldLayerSnapshot";

export type WorldLayerSnapshotProviderVisitor = (
    provider: WorldLayerSnapshotProvider,
    snapshot: Readonly<WorldLayerSnapshot>,
) => void;

type RegistryEntry = {
    readonly key: string;
    readonly provider: WorldLayerSnapshotProvider;
};

function makeWorldLayerRegistryKey(ownerId: string, layerId: string) {
    return `${ownerId}\u0000${layerId}`;
}

/**
 * Маленький runtime-каталог production providers. Он не обновляет owners и не
 * кеширует копии snapshots: Chunks, Debug Map и World Map читают один объект
 * непосредственно у владельца. Регистрация выполняется только integration owner.
 */
export class WorldLayerSnapshotRegistry {
    private readonly _entries: RegistryEntry[] = [];
    private readonly _entriesByKey = new Map<string, RegistryEntry>();

    get size() {
        return this._entries.length;
    }

    register(provider: WorldLayerSnapshotProvider) {
        const snapshot = provider.getWorldLayerSnapshot();
        const key = makeWorldLayerRegistryKey(snapshot.ownerId, snapshot.layerId);
        const previous = this._entriesByKey.get(key);
        if (previous) this._removeEntry(previous);

        const entry: RegistryEntry = { key, provider };
        this._entriesByKey.set(key, entry);
        this._entries.push(entry);

        let active = true;
        return () => {
            if (!active) return;
            active = false;
            if (this._entriesByKey.get(key) === entry) this._removeEntry(entry);
        };
    }

    get(ownerId: string, layerId: string) {
        return this._entriesByKey.get(makeWorldLayerRegistryKey(ownerId, layerId))?.provider ?? null;
    }

    forEach(visit: WorldLayerSnapshotProviderVisitor) {
        for (let i = 0; i < this._entries.length; i++) {
            const provider = this._entries[i].provider;
            visit(provider, provider.getWorldLayerSnapshot());
        }
    }

    clear() {
        this._entries.length = 0;
        this._entriesByKey.clear();
    }

    private _removeEntry(entry: RegistryEntry) {
        this._entriesByKey.delete(entry.key);
        const index = this._entries.indexOf(entry);
        if (index >= 0) this._entries.splice(index, 1);
    }
}
