/** Минимальный browser-storage contract без привязки к конкретному runtime. */
export interface StorageLike {
    readonly length: number;
    key(index: number): string | null;
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/** Реестр известных project/lab namespace конкретного host-приложения. */
export interface StorageNamespaceRegistry {
    read(): readonly string[];
    write(namespaces: readonly string[]): void;
}

/**
 * Все browser capabilities ProjectSettingsManager получает через этот port.
 * Package не владеет cookie, storage aliases или lifecycle конкретного host-а.
 */
export interface ProjectSettingsPlatform {
    localStorage: StorageLike | null;
    sessionStorage: StorageLike | null;
    projectSaveSelectionSessionPrefix: string;
    namespaceRegistry?: StorageNamespaceRegistry | null;
    confirm(message: string): boolean;
    alert(message: string): void;
    reload(): void;
}
