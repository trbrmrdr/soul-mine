export const CORN_FLIGHT_PROJECT_NAME = "Полёт туда";
export const CORN_FLIGHT_PROJECT_CONFIG_KEY = "corn_flight_project_config_v1";

export type CornFlightVariant = "classic" | "planetary";

export type CornFlightProjectConfig = {
    variant: CornFlightVariant;
};

export type CornFlightProjectStorage = {
    Get(key: string, fallback: unknown): unknown;
    Set(key: string, value: unknown): unknown;
};

export type CornFlightVariantChangeHandler = (variant: CornFlightVariant) => void | Promise<void>;

export function createCornFlightProjectConfig(): CornFlightProjectConfig {
    return { variant: "classic" };
}

export function normalizeCornFlightVariant(value: unknown): CornFlightVariant {
    return value === "planetary" ? "planetary" : "classic";
}

export function normalizeCornFlightProjectConfig(source: unknown): CornFlightProjectConfig {
    const value = source && typeof source === "object" && !Array.isArray(source)
        ? source as Partial<CornFlightProjectConfig>
        : {};
    return { variant: normalizeCornFlightVariant(value.variant) };
}

export function loadCornFlightProjectConfig(storage: CornFlightProjectStorage): CornFlightProjectConfig {
    const fallback = createCornFlightProjectConfig();
    const config = normalizeCornFlightProjectConfig(storage.Get(CORN_FLIGHT_PROJECT_CONFIG_KEY, fallback));
    storage.Set(CORN_FLIGHT_PROJECT_CONFIG_KEY, config);
    return config;
}

export function saveCornFlightProjectConfig(
    storage: CornFlightProjectStorage,
    config: CornFlightProjectConfig,
) {
    config.variant = normalizeCornFlightVariant(config.variant);
    storage.Set(CORN_FLIGHT_PROJECT_CONFIG_KEY, config);
}

export function readCornFlightVariantFromSearch(search: string): CornFlightVariant | null {
    const value = new URLSearchParams(search).get("variant");
    if (value !== "classic" && value !== "planetary") return null;
    return value;
}
