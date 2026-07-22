// Изоляционные профили для AI-агентов (Claude Code, Codex и любых других).
//
// Агент кладёт JSON в tmp/agent-profiles/<name>.json (папка раздаётся только
// dev-сервером и не попадает ни в git, ни в Project Save Catalog) и открывает
// приложение с ?agent_profile=<name>. Применение к запускаемому проекту:
//   1. storage-namespace проекта очищается и сеется bundled-дефолтами
//      (обычный reset-путь) — профильный запуск детерминирован и не наследует
//      хвосты предыдущей агентской сессии; чужие namespace origin'а не трогаем;
//   2. patch-значения профиля глубоко сливаются поверх посеянных значений.
//
// Порядок загрузки не гарантирован: options.init() может выполниться и до, и
// после fetch профиля (module-scope init, ленивые бандлы). Поэтому BaseOptions
// регистрирует «хост» (read/write/reset своего namespace), а применение
// происходит в тот момент, когда готовы ОБА: профиль и хост. Общее состояние
// живёт на globalThis — это защищает и от дублирования модуля между чанками.
//
// Профиль — это НЕ пользовательское сохранение: он не появляется в
// Base → Tools → Saves. Несколько агентов могут использовать один dev-target,
// но каждый открывает уникальный профиль в отдельном browser context
// (сам query-параметр не изолирует localStorage одного origin; см. AGENTS.md).
//
// Формат файла:
// {
//   "description": "необязательное описание",
//   "storage": {
//     "<относительный storage-ключ>": { ...частичный patch... }
//   }
// }
// Объекты сливаются рекурсивно, массивы и примитивы заменяются целиком.
// Строковое значение трактуется как raw JSON (формат Project Save snapshot).

export type AgentSessionProfile = {
    name: string;
    description: string;
    storage: Record<string, unknown>;
};

export type AgentProfileHost = {
    /** Storage-namespace проекта (BaseOptions.mainKey). */
    namespace: string;
    read: (key: string, def: unknown) => unknown;
    write: (key: string, value: unknown) => void;
    /** Обычный reset-путь проекта: очистка namespace + посев bundled-дефолтов. */
    resetAndSeed: () => void;
    /** Перечитать базовые конфиги класса options после применения патчей. */
    refresh?: () => void;
};

type AgentProfileMarker = {
    name: string | null;
    state: "loading" | "loaded" | "applied" | "error";
    keys: string[];
    appliedNamespaces: string[];
    error: string | null;
};

type AgentProfileRuntimeState = {
    loadPromise: Promise<AgentSessionProfile | null> | null;
    activeProfile: AgentSessionProfile | null;
    hosts: Map<string, AgentProfileHost>;
    appliedNamespaces: Set<string>;
    missingPrepareWarned: boolean;
};

const QUERY_PARAM = "agent_profile";
const PROFILE_BASE_PATH = "/agent-profiles";
const PROFILE_NAME_PATTERN = /^[a-z0-9._-]+$/i;
const RUNTIME_STATE_KEY = "__AGENT_PROFILE_RUNTIME__";

// Состояние на globalThis: один источник истины даже при двух копиях модуля
// в разных бандлах/чанках одной страницы.
function runtimeState(): AgentProfileRuntimeState {
    const holder = globalThis as Record<string, any>;
    if (!holder[RUNTIME_STATE_KEY]) {
        const initial: AgentProfileRuntimeState = {
            loadPromise: null,
            activeProfile: null,
            hosts: new Map<string, AgentProfileHost>(),
            appliedNamespaces: new Set<string>(),
            missingPrepareWarned: false,
        };
        holder[RUNTIME_STATE_KEY] = initial;
    }
    return holder[RUNTIME_STATE_KEY];
}

function publishMarker(patch: Partial<AgentProfileMarker>) {
    if (typeof window === "undefined") return;
    const current: AgentProfileMarker = (window as any).__AGENT_PROFILE__ ?? {
        name: getAgentSessionProfileName(),
        state: "loading",
        keys: [],
        appliedNamespaces: [],
        error: null,
    };
    (window as any).__AGENT_PROFILE__ = { ...current, ...patch };
}

export function getAgentSessionProfileName(): string | null {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get(QUERY_PARAM);
    const name = String(raw || "").trim().replace(/\.json$/i, "");
    return name || null;
}

export function hasAgentSessionProfileRequest(): boolean {
    return getAgentSessionProfileName() != null;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (value == null || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

// Строки из формата Project Save snapshot ("ключ" → raw JSON-строка) приводим
// к объектам, чтобы копия значения из saves/v01.json работала без правок.
function normalizePatchValue(value: unknown): unknown {
    if (typeof value !== "string") return value;
    const text = value.trim();
    if (!text.startsWith("{") && !text.startsWith("[")) return value;
    try {
        return JSON.parse(text);
    } catch (_error) {
        return value;
    }
}

function deepMergePatch(base: unknown, patch: unknown): unknown {
    if (!isPlainObject(base) || !isPlainObject(patch)) return patch;
    const out: Record<string, unknown> = { ...base };
    Object.keys(patch).forEach((key) => {
        out[key] = deepMergePatch(base[key], patch[key]);
    });
    return out;
}

function parseProfileDocument(name: string, data: unknown): AgentSessionProfile {
    if (!isPlainObject(data)) {
        throw new Error(`Профиль "${name}" должен быть JSON-объектом.`);
    }
    const storage = (data as { storage?: unknown }).storage;
    if (!isPlainObject(storage)) {
        throw new Error(
            `Профиль "${name}": обязательное поле "storage" должно быть объектом `
            + `{ "<storage-ключ>": { ...patch... } }.`,
        );
    }
    return {
        name,
        description: String((data as { description?: unknown }).description || ""),
        storage: storage as Record<string, unknown>,
    };
}

function applyProfileToHost(state: AgentProfileRuntimeState, host: AgentProfileHost) {
    const profile = state.activeProfile;
    if (!profile || state.appliedNamespaces.has(host.namespace)) return;

    // Детерминированная база: namespace очищается и сеется заново, затем патчи.
    host.resetAndSeed();
    const appliedKeys: string[] = [];
    Object.entries(profile.storage).forEach(([key, rawPatch]) => {
        const patch = normalizePatchValue(rawPatch);
        const base = host.read(key, null);
        host.write(key, deepMergePatch(base, patch));
        appliedKeys.push(key);
    });
    host.refresh?.();

    state.appliedNamespaces.add(host.namespace);
    publishMarker({
        state: "applied",
        appliedNamespaces: Array.from(state.appliedNamespaces),
    });
    console.info(
        `[AgentProfile] Профиль "${profile.name}" применён к namespace "${host.namespace}": `
        + appliedKeys.join(", "),
    );
}

/**
 * Регистрация из BaseOptions.init: хост описывает, как читать/писать/сбрасывать
 * storage своего namespace. Если профиль уже загружен — применяется сразу;
 * если ещё грузится — будет применён по завершении prepare.
 */
export function registerAgentProfileHost(host: AgentProfileHost) {
    const state = runtimeState();
    state.hosts.set(host.namespace, host);
    applyProfileToHost(state, host);

    // Диагностика: параметр в URL есть, а prepare никто не вызвал (entry без
    // поддержки, например лаборатория) — предупредить один раз, с задержкой,
    // чтобы не ловить легитимный случай «prepare начнётся после init».
    if (hasAgentSessionProfileRequest() && !state.loadPromise && !state.missingPrepareWarned) {
        state.missingPrepareWarned = true;
        setTimeout(() => {
            if (!runtimeState().loadPromise) {
                console.warn(
                    "[AgentProfile] В URL есть ?agent_profile, но этот entry не вызвал "
                    + "prepareAgentSessionProfile() — профиль не применён (см. AGENTS.md).",
                );
            }
        }, 3000);
    }
}

/**
 * Загружает профиль из query-параметра. Идемпотентна: повторные вызовы
 * возвращают тот же promise. Поддержанные entry await'ят её до конструирования
 * приложения; уже зарегистрированные хосты получают профиль сразу по загрузке.
 */
export function prepareAgentSessionProfile(): Promise<AgentSessionProfile | null> {
    const state = runtimeState();
    if (state.loadPromise) return state.loadPromise;

    state.loadPromise = (async () => {
        const name = getAgentSessionProfileName();
        if (!name) return null;

        publishMarker({ name, state: "loading" });
        if (!PROFILE_NAME_PATTERN.test(name)) {
            const error = new Error(
                `Недопустимое имя agent-профиля "${name}": разрешены [a-z0-9._-].`,
            );
            publishMarker({ state: "error", error: error.message });
            throw error;
        }

        const url = `${PROFILE_BASE_PATH}/${name}.json`;
        let payload: unknown;
        try {
            const response = await fetch(url, { cache: "no-store" });
            if (!response.ok) {
                throw new Error(`HTTP ${response.status} для ${url}`);
            }
            payload = await response.json();
        } catch (cause) {
            const error = new Error(
                `Не удалось загрузить agent-профиль "${name}" (${url}). `
                + `Файл должен лежать в tmp/agent-profiles/ и сервер должен быть dev-сборкой. `
                + `Причина: ${cause instanceof Error ? cause.message : String(cause)}`,
            );
            publishMarker({ state: "error", error: error.message });
            throw error;
        }

        const profile = parseProfileDocument(name, payload);
        state.activeProfile = profile;
        publishMarker({
            name,
            state: "loaded",
            keys: Object.keys(profile.storage),
            error: null,
        });
        console.info(
            `[AgentProfile] Профиль "${name}" загружен: `
            + `${Object.keys(profile.storage).length} storage-ключ(ей).`,
        );

        // Хосты, чей init уже прошёл, получают профиль немедленно.
        state.hosts.forEach((host) => applyProfileToHost(state, host));
        return profile;
    })();

    return state.loadPromise;
}
