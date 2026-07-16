import {
    SOULMINE_CONFIG_PROTOCOL,
    parseConfigBridgeServerMessage,
    serializeConfigBridgeMessage,
    type ConfigBridgeClientMessage,
    type ConfigBridgeServerMessage,
    type ConfigOwnerChange,
    type ConfigOwnerManifestEntry,
    type ConfigSnapshot,
} from "./ProjectConfigProtocol";

export interface ConfigBridgeSocket {
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: "open" | "close" | "error" | "message", listener: (event: any) => void): void;
}

export type ConfigBridgeSocketFactory = (url: string) => ConfigBridgeSocket;

export type ConfigBridgeConnection = "idle" | "connecting" | "ready" | "closed" | "error";

export type ConfigBridgeClientState = {
    connection: ConfigBridgeConnection;
    revision: number | null;
    sessionId: string | null;
    manifest: ConfigOwnerManifestEntry[];
    snapshot: ConfigSnapshot | null;
    pendingMutations: number;
    lastError: string | null;
};

export type ConfigBridgeClientEvent =
    | { type: "state"; state: ConfigBridgeClientState }
    | { type: "snapshot"; snapshot: ConfigSnapshot }
    | { type: "applied"; message: Extract<ConfigBridgeServerMessage, { type: "config.patch.applied" }> }
    | { type: "rejected"; message: Extract<ConfigBridgeServerMessage, { type: "config.patch.rejected" }> }
    | { type: "changed"; message: Extract<ConfigBridgeServerMessage, { type: "config.changed" }> };

type ConfigBridgeClientOptions = {
    url: string;
    sessionToken: string;
    socketFactory: ConfigBridgeSocketFactory;
    clientId?: string;
};

export class ProjectConfigBridgeClient {
    private readonly _url: string;
    private readonly _sessionToken: string;
    private readonly _socketFactory: ConfigBridgeSocketFactory;
    private readonly _clientId: string;
    private readonly _listeners = new Set<(event: ConfigBridgeClientEvent) => void>();
    private readonly _pendingMutations = new Map<string, string>();
    private _socket: ConfigBridgeSocket | null = null;
    private _messageSequence = 0;
    private _mutationSequence = 0;
    private _state: ConfigBridgeClientState = {
        connection: "idle",
        revision: null,
        sessionId: null,
        manifest: [],
        snapshot: null,
        pendingMutations: 0,
        lastError: null,
    };

    constructor(options: ConfigBridgeClientOptions) {
        this._url = options.url;
        this._sessionToken = options.sessionToken;
        this._socketFactory = options.socketFactory;
        this._clientId = options.clientId || "sunfly-browser";
    }

    get state(): Readonly<ConfigBridgeClientState> {
        return this._state;
    }

    subscribe(listener: (event: ConfigBridgeClientEvent) => void) {
        this._listeners.add(listener);
        listener({ type: "state", state: this._state });
        return () => this._listeners.delete(listener);
    }

    connect() {
        if (this._socket) throw new Error("Config bridge is already connected or connecting");
        this._setState({ connection: "connecting", lastError: null });
        const socket = this._socketFactory(this._url);
        this._socket = socket;
        socket.addEventListener("open", () => {
            this._send({
                protocol: SOULMINE_CONFIG_PROTOCOL,
                type: "bridge.hello",
                messageId: this._nextMessageId(),
                clientId: this._clientId,
                sessionToken: this._sessionToken,
            });
        });
        socket.addEventListener("message", (event) => this._handleMessage(event?.data));
        socket.addEventListener("error", () => {
            this._setState({ connection: "error", lastError: "SOCKET_ERROR" });
        });
        socket.addEventListener("close", () => {
            this._socket = null;
            this._pendingMutations.clear();
            this._setState({ connection: "closed", pendingMutations: 0 });
        });
    }

    close() {
        this._socket?.close(1000, "client-close");
    }

    requestSnapshot() {
        this._assertReady();
        this._send({
            protocol: SOULMINE_CONFIG_PROTOCOL,
            type: "config.snapshot.get",
            messageId: this._nextMessageId(),
            projectId: "sun-fly",
        });
    }

    proposePatch(changes: ConfigOwnerChange[]) {
        this._assertReady();
        if (this._state.revision == null) throw new Error("Config bridge has no authoritative revision");
        if (this._pendingMutations.size > 0) {
            throw new Error("Wait for the authoritative response before proposing another patch");
        }
        if (!Array.isArray(changes) || changes.length === 0) {
            throw new Error("Config patch requires at least one change");
        }

        const mutationId = `${this._clientId}:${++this._mutationSequence}`;
        const messageId = this._nextMessageId();
        this._pendingMutations.set(mutationId, messageId);
        this._setState({ pendingMutations: this._pendingMutations.size });
        this._send({
            protocol: SOULMINE_CONFIG_PROTOCOL,
            type: "config.patch.propose",
            messageId,
            mutationId,
            projectId: "sun-fly",
            baseRevision: this._state.revision,
            changes,
        });
        return mutationId;
    }

    private _handleMessage(raw: unknown) {
        let message: ConfigBridgeServerMessage;
        try {
            message = parseConfigBridgeServerMessage(raw);
        } catch (error) {
            this._setState({ lastError: `INVALID_MESSAGE: ${String(error)}` });
            return;
        }

        if (message.type === "bridge.hello.ack") {
            this._setState({
                connection: "ready",
                revision: message.revision,
                sessionId: message.sessionId,
                manifest: [...message.manifest],
                lastError: null,
            });
            this.requestSnapshot();
            return;
        }

        if (message.type === "config.snapshot") {
            this._setState({ revision: message.snapshot.revision, snapshot: message.snapshot });
            this._emit({ type: "snapshot", snapshot: message.snapshot });
            return;
        }

        if (message.type === "config.patch.applied") {
            this._pendingMutations.delete(message.mutationId);
            if (!this._acceptRevisionTransition(message.previousRevision, message.revision)) {
                this._setState({ pendingMutations: this._pendingMutations.size });
                return;
            }
            this._setState({
                revision: message.revision,
                pendingMutations: this._pendingMutations.size,
                lastError: null,
            });
            this._emit({ type: "applied", message });
            return;
        }

        if (message.type === "config.patch.rejected") {
            this._pendingMutations.delete(message.mutationId);
            this._setState({
                revision: message.revision,
                pendingMutations: this._pendingMutations.size,
                lastError: message.code,
            });
            this._emit({ type: "rejected", message });
            if (message.code === "STALE_REVISION") this.requestSnapshot();
            return;
        }

        if (message.type === "config.changed") {
            if (!this._acceptRevisionTransition(message.previousRevision, message.revision)) return;
            this._setState({ revision: message.revision });
            this._emit({ type: "changed", message });
            return;
        }

        if (message.type === "bridge.error") {
            this._setState({ lastError: message.code });
        }
    }

    private _send(message: ConfigBridgeClientMessage) {
        if (!this._socket) throw new Error("Config bridge socket is not connected");
        this._socket.send(serializeConfigBridgeMessage(message));
    }

    private _acceptRevisionTransition(previousRevision: number, revision: number) {
        if (this._state.revision == null || previousRevision === this._state.revision) return true;
        this._setState({ revision, lastError: "REVISION_GAP" });
        if (this._state.connection === "ready") this.requestSnapshot();
        return false;
    }

    private _assertReady() {
        if (this._state.connection !== "ready") {
            throw new Error("Config bridge handshake is not ready");
        }
    }

    private _nextMessageId() {
        return `${this._clientId}:msg:${++this._messageSequence}`;
    }

    private _setState(patch: Partial<ConfigBridgeClientState>) {
        this._state = { ...this._state, ...patch };
        this._emit({ type: "state", state: this._state });
    }

    private _emit(event: ConfigBridgeClientEvent) {
        this._listeners.forEach((listener) => listener(event));
    }
}
