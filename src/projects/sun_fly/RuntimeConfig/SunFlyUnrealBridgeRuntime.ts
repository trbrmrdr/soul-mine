import {
    ProjectConfigBridgeClient,
    SOULMINE_CONFIG_PROTOCOL,
    SOULMINE_REMOTE_CONTROL_ROUTE,
    UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX,
    createUnrealRemoteControlSocketFactory,
    type ConfigBridgeSocketFactory,
} from "../../../base/settings/bridge";
import type { CloudField } from "../Components/CloudField/CloudField";
import { SunFlyUnrealConfigProjection } from "./SunFlyUnrealConfigProjection";

export const SUNFLY_UNREAL_BRIDGE_SESSION_STORAGE_KEY =
    "soulmine.sunfly.unreal-bridge-session.v1";

type SunFlyUnrealBridgeStorage = {
    getItem(key: string): string | null;
};

type SunFlyUnrealCloudField = Pick<
    CloudField,
    "config" | "setSkyTimeHourDraftHandler"
>;

export type SunFlyUnrealBridgeSessionDescriptor = {
    schema: "soulmine.sunfly.bridge-session";
    version: 1;
    state: "ready";
    editorOnly: true;
    protocol: typeof SOULMINE_CONFIG_PROTOCOL;
    projectId: "sun-fly";
    sessionId: string;
    sessionToken: string;
    host: "127.0.0.1";
    port: number;
    endpoint: string;
    allowedOrigin: string;
    outerEnvelope: {
        messageNameField: "MessageName";
        messageName: typeof SOULMINE_REMOTE_CONTROL_ROUTE;
        parametersField: "Parameters";
        idField: "Id";
        idType: "int32";
        idMinimum: 1;
        idMaximum: typeof UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX;
    };
};

export type SunFlyUnrealBridgeRuntime = {
    readonly client: ProjectConfigBridgeClient;
    readonly projection: SunFlyUnrealConfigProjection;
    readonly descriptor: SunFlyUnrealBridgeSessionDescriptor;
    dispose(): void;
};

type StartSunFlyUnrealBridgeRuntimeOptions = {
    cloudField: SunFlyUnrealCloudField;
    refreshGui?: () => void;
    storage?: SunFlyUnrealBridgeStorage | null;
    browserOrigin?: string;
    socketFactory?: ConfigBridgeSocketFactory;
};

function requireRecord(value: unknown, label: string): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error(`${label} должен быть JSON-объектом`);
    }
    return value as Record<string, unknown>;
}

function requireExact<T>(
    value: unknown,
    expected: T,
    label: string,
): asserts value is T {
    if (value !== expected) {
        throw new Error(`${label} не соответствует контракту Unreal bridge`);
    }
}

function requireSafeText(value: unknown, label: string, maximumLength = 256) {
    if (typeof value !== "string"
        || value.length < 1
        || value.length > maximumLength
        || /[\u0000-\u001f]/.test(value)) {
        throw new Error(`${label} имеет недопустимый формат`);
    }
    return value;
}

/**
 * Проверяет descriptor до того, как секрет попадёт в WebSocket handshake.
 * Первый срез намеренно разрешает только loopback и origin текущей вкладки.
 */
export function parseSunFlyUnrealBridgeSessionDescriptor(
    serialized: string,
    browserOrigin: string,
): SunFlyUnrealBridgeSessionDescriptor {
    let parsed: unknown;
    try {
        parsed = JSON.parse(serialized);
    } catch {
        throw new Error("Unreal bridge descriptor содержит некорректный JSON");
    }

    const descriptor = requireRecord(parsed, "Unreal bridge descriptor");
    requireExact(descriptor.schema, "soulmine.sunfly.bridge-session", "descriptor.schema");
    requireExact(descriptor.version, 1, "descriptor.version");
    requireExact(descriptor.state, "ready", "descriptor.state");
    requireExact(descriptor.editorOnly, true, "descriptor.editorOnly");
    requireExact(descriptor.protocol, SOULMINE_CONFIG_PROTOCOL, "descriptor.protocol");
    requireExact(descriptor.projectId, "sun-fly", "descriptor.projectId");
    requireExact(descriptor.host, "127.0.0.1", "descriptor.host");

    const sessionId = requireSafeText(descriptor.sessionId, "descriptor.sessionId", 128);
    const sessionToken = requireSafeText(descriptor.sessionToken, "descriptor.sessionToken", 64);
    if (!/^[0-9a-f]{64}$/i.test(sessionToken)) {
        throw new Error("descriptor.sessionToken должен быть 256-bit hex token");
    }

    const port = Number(descriptor.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error("descriptor.port должен быть TCP-портом 1..65535");
    }

    const allowedOrigin = requireSafeText(
        descriptor.allowedOrigin,
        "descriptor.allowedOrigin",
        512,
    );
    if (!browserOrigin || allowedOrigin !== browserOrigin) {
        throw new Error("descriptor.allowedOrigin не совпадает с origin текущей вкладки");
    }

    const endpointText = requireSafeText(descriptor.endpoint, "descriptor.endpoint", 512);
    let endpoint: URL;
    try {
        endpoint = new URL(endpointText);
    } catch {
        throw new Error("descriptor.endpoint содержит некорректный URL");
    }
    if (endpoint.protocol !== "ws:"
        || endpoint.hostname !== "127.0.0.1"
        || Number(endpoint.port) !== port
        || endpoint.username
        || endpoint.password
        || (endpoint.pathname !== "" && endpoint.pathname !== "/")
        || endpoint.search
        || endpoint.hash) {
        throw new Error("descriptor.endpoint должен быть чистым loopback ws://127.0.0.1:<port>");
    }

    const envelope = requireRecord(descriptor.outerEnvelope, "descriptor.outerEnvelope");
    requireExact(envelope.messageNameField, "MessageName", "outerEnvelope.messageNameField");
    requireExact(envelope.messageName, SOULMINE_REMOTE_CONTROL_ROUTE, "outerEnvelope.messageName");
    requireExact(envelope.parametersField, "Parameters", "outerEnvelope.parametersField");
    requireExact(envelope.idField, "Id", "outerEnvelope.idField");
    requireExact(envelope.idType, "int32", "outerEnvelope.idType");
    requireExact(envelope.idMinimum, 1, "outerEnvelope.idMinimum");
    requireExact(
        envelope.idMaximum,
        UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX,
        "outerEnvelope.idMaximum",
    );

    return {
        schema: "soulmine.sunfly.bridge-session",
        version: 1,
        state: "ready",
        editorOnly: true,
        protocol: SOULMINE_CONFIG_PROTOCOL,
        projectId: "sun-fly",
        sessionId,
        sessionToken,
        host: "127.0.0.1",
        port,
        endpoint: endpointText,
        allowedOrigin,
        outerEnvelope: {
            messageNameField: "MessageName",
            messageName: SOULMINE_REMOTE_CONTROL_ROUTE,
            parametersField: "Parameters",
            idField: "Id",
            idType: "int32",
            idMinimum: 1,
            idMaximum: UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX,
        },
    };
}

function readConfiguredDescriptor(
    storage: SunFlyUnrealBridgeStorage | null,
    browserOrigin: string,
) {
    if (!storage) return null;
    let serialized: string | null;
    try {
        serialized = storage.getItem(SUNFLY_UNREAL_BRIDGE_SESSION_STORAGE_KEY);
    } catch {
        console.warn("[SunFlyUnrealBridge] sessionStorage недоступен; bridge выключен");
        return null;
    }
    if (!serialized) return null;

    try {
        return parseSunFlyUnrealBridgeSessionDescriptor(serialized, browserOrigin);
    } catch (error) {
        console.warn(`[SunFlyUnrealBridge] bridge выключен: ${String(error)}`);
        return null;
    }
}

function readDefaultBrowserStorage(browserWindow: Window | null) {
    if (!browserWindow) return null;
    try {
        return browserWindow.sessionStorage;
    } catch {
        console.warn("[SunFlyUnrealBridge] sessionStorage недоступен; bridge выключен");
        return null;
    }
}

/**
 * Подключает Unreal-authoritative конфигурацию только при явном descriptor в
 * sessionStorage. Без descriptor обычный SunFly не создаёт WebSocket и не меняет UI.
 */
export function startSunFlyUnrealBridgeRuntime(
    options: StartSunFlyUnrealBridgeRuntimeOptions,
): SunFlyUnrealBridgeRuntime | null {
    const browserWindow = typeof window !== "undefined" ? window : null;
    const storage = options.storage === undefined
        ? readDefaultBrowserStorage(browserWindow)
        : options.storage;
    const browserOrigin = options.browserOrigin
        ?? browserWindow?.location?.origin
        ?? "";
    const descriptor = readConfiguredDescriptor(storage, browserOrigin);
    if (!descriptor) return null;

    const refreshGui = options.refreshGui || (() => undefined);
    const initialHour = Number(options.cloudField.config.sky_time.hour);
    const client = new ProjectConfigBridgeClient({
        url: descriptor.endpoint,
        sessionToken: descriptor.sessionToken,
        socketFactory: options.socketFactory || createUnrealRemoteControlSocketFactory(),
    });
    const projection = new SunFlyUnrealConfigProjection({
        client,
        cloudFieldConfig: options.cloudField.config,
        refreshGui,
    });
    projection.attach();

    let disposed = false;
    options.cloudField.setSkyTimeHourDraftHandler((draftHour) => {
        if (disposed) return false;
        if (projection.authoritativeHour == null) {
            if (Number.isFinite(initialHour)) {
                options.cloudField.config.sky_time.hour = initialHour;
                refreshGui();
            }
            return true;
        }
        try {
            projection.proposeSkyTimeHourDraft(draftHour);
        } catch (error) {
            // Во время reconnect draft уже возвращён к последнему authoritative value.
            console.warn(`[SunFlyUnrealBridge] изменение отложено: ${String(error)}`);
        }
        return true;
    });
    client.connect();

    return {
        client,
        projection,
        descriptor,
        dispose() {
            if (disposed) return;
            disposed = true;
            options.cloudField.setSkyTimeHourDraftHandler(null);
            projection.detach();
            client.close();
        },
    };
}
