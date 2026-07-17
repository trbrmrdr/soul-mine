export const SOULMINE_CONFIG_PROTOCOL = "soulmine.config.v1" as const;

export type ConfigOwnerChange = {
    ownerId: string;
    op: "replace";
    path: string;
    value: unknown;
};

export type ConfigOwnerManifestPath = {
    path: string;
    type: "number";
    minimum: number;
    maximum: number;
    step: number;
    capability: "continuous";
    initialValue?: number;
};

export type ConfigOwnerManifestEntry = {
    ownerId: string;
    storageKey?: string;
    ownerSchemaVersion?: number;
    paths: ConfigOwnerManifestPath[];
};

export type ConfigSnapshot = {
    projectId: "sun-fly";
    revision: number;
    owners: Record<string, unknown>;
};

export type ConfigBridgeClientMessage =
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "bridge.hello";
        messageId: string;
        clientId: string;
        sessionToken: string;
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "bridge.ping";
        messageId: string;
        projectId: "sun-fly";
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "config.snapshot.get";
        messageId: string;
        projectId: "sun-fly";
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "config.patch.propose";
        messageId: string;
        mutationId: string;
        projectId: "sun-fly";
        baseRevision: number;
        changes: ConfigOwnerChange[];
    };

export type ConfigBridgeServerMessage =
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "bridge.hello.ack";
        messageId: string;
        sessionId: string;
        projectId: "sun-fly";
        revision: number;
        manifest: ConfigOwnerManifestEntry[];
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "bridge.pong";
        messageId: string;
        sessionId: string;
        projectId: "sun-fly";
        revision: number;
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "config.snapshot";
        messageId: string;
        snapshot: ConfigSnapshot;
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "config.patch.applied";
        messageId: string;
        mutationId: string;
        previousRevision: number;
        revision: number;
        changes: ConfigOwnerChange[];
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "config.patch.rejected";
        messageId: string;
        mutationId: string;
        revision: number;
        code: string;
        message?: string;
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "config.changed";
        messageId: string;
        previousRevision: number;
        revision: number;
        changes: ConfigOwnerChange[];
    }
    | {
        protocol: typeof SOULMINE_CONFIG_PROTOCOL;
        type: "bridge.error";
        messageId: string;
        code: string;
        message?: string;
        requestType?: string;
        revision?: number;
    };

const SERVER_MESSAGE_TYPES = new Set([
    "bridge.hello.ack",
    "bridge.pong",
    "config.snapshot",
    "config.patch.applied",
    "config.patch.rejected",
    "config.changed",
    "bridge.error",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isRevision(value: unknown) {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function requireString(record: Record<string, unknown>, key: string) {
    if (typeof record[key] !== "string" || !record[key]) {
        throw new Error(`Config bridge ${key} is required`);
    }
}

function validateManifest(manifest: unknown[]) {
    manifest.forEach((rawOwner) => {
        if (!isRecord(rawOwner)) throw new Error("Config bridge manifest owner is invalid");
        requireString(rawOwner, "ownerId");
        if (!Array.isArray(rawOwner.paths)) {
            throw new Error("Config bridge manifest paths are invalid");
        }
        rawOwner.paths.forEach((rawPath) => {
            if (!isRecord(rawPath)
                || typeof rawPath.path !== "string"
                || !rawPath.path.startsWith("/")
                || rawPath.type !== "number"
                || typeof rawPath.minimum !== "number"
                || typeof rawPath.maximum !== "number"
                || typeof rawPath.step !== "number"
                || rawPath.capability !== "continuous") {
                throw new Error("Config bridge manifest path is invalid");
            }
        });
    });
}

function validateServerMessage(record: Record<string, unknown>) {
    if (record.type === "bridge.hello.ack") {
        requireString(record, "sessionId");
        if (record.projectId !== "sun-fly") throw new Error("Config bridge project mismatch");
        if (!isRevision(record.revision)) throw new Error("Config bridge revision is invalid");
        if (!Array.isArray(record.manifest)) throw new Error("Config bridge manifest is invalid");
        validateManifest(record.manifest);
        return;
    }
    if (record.type === "bridge.pong") {
        requireString(record, "sessionId");
        if (record.projectId !== "sun-fly") throw new Error("Config bridge project mismatch");
        if (!isRevision(record.revision)) throw new Error("Config bridge revision is invalid");
        return;
    }
    if (record.type === "config.snapshot") {
        if (!isRecord(record.snapshot)
            || record.snapshot.projectId !== "sun-fly"
            || !isRevision(record.snapshot.revision)
            || !isRecord(record.snapshot.owners)) {
            throw new Error("Config bridge snapshot is invalid");
        }
        return;
    }
    if (record.type === "config.patch.applied") {
        requireString(record, "mutationId");
        if (!isRevision(record.previousRevision) || !isRevision(record.revision)) {
            throw new Error("Config bridge applied revision is invalid");
        }
        if (Number(record.revision) < Number(record.previousRevision)) {
            throw new Error("Config bridge applied revision moves backwards");
        }
        if (!Array.isArray(record.changes)) throw new Error("Config bridge applied changes are invalid");
        return;
    }
    if (record.type === "config.patch.rejected") {
        requireString(record, "mutationId");
        requireString(record, "code");
        if (!isRevision(record.revision)) throw new Error("Config bridge rejected revision is invalid");
        return;
    }
    if (record.type === "config.changed") {
        if (!isRevision(record.previousRevision) || !isRevision(record.revision)) {
            throw new Error("Config bridge changed revision is invalid");
        }
        if (Number(record.revision) < Number(record.previousRevision)) {
            throw new Error("Config bridge changed revision moves backwards");
        }
        if (!Array.isArray(record.changes)) throw new Error("Config bridge changed changes are invalid");
        return;
    }
    if (record.type === "bridge.error") {
        requireString(record, "code");
        if (record.revision !== undefined && !isRevision(record.revision)) {
            throw new Error("Config bridge error revision is invalid");
        }
    }
}

export function parseConfigBridgeServerMessage(raw: unknown): ConfigBridgeServerMessage {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!value || typeof value !== "object") {
        throw new Error("Config bridge message must be an object");
    }
    const record = value as Record<string, unknown>;
    if (record.protocol !== SOULMINE_CONFIG_PROTOCOL) {
        throw new Error("Config bridge protocol mismatch");
    }
    if (typeof record.type !== "string" || !SERVER_MESSAGE_TYPES.has(record.type)) {
        throw new Error("Unsupported config bridge message type");
    }
    if (typeof record.messageId !== "string" || !record.messageId) {
        throw new Error("Config bridge messageId is required");
    }
    validateServerMessage(record);
    return record as ConfigBridgeServerMessage;
}

export function serializeConfigBridgeMessage(message: ConfigBridgeClientMessage) {
    return JSON.stringify(message);
}
