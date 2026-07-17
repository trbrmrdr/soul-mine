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

export type ConfigBridgeRetryScheduler = (
    callback: () => void,
    delayMs: number,
) => () => void;

const DEFAULT_RETRY_INITIAL_DELAY_MS = 250;
const DEFAULT_RETRY_MAX_DELAY_MS = 5000;
const MAXIMUM_CLIENT_ID_LENGTH = 128;
const MAXIMUM_SESSION_NONCE_LENGTH = 64;
let fallbackNonceSequence = 0;

function scheduleRetry(callback: () => void, delayMs: number) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
}

export function createConfigBridgeSessionNonce() {
    const cryptoApi = typeof globalThis !== "undefined"
        ? (globalThis as any).crypto
        : null;
    if (cryptoApi?.getRandomValues) {
        const bytes = new Uint8Array(12);
        cryptoApi.getRandomValues(bytes);
        return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
    }

    fallbackNonceSequence += 1;
    return [
        Date.now().toString(36),
        fallbackNonceSequence.toString(36),
        Math.random().toString(36).slice(2, 14),
    ].join("-");
}

function normalizeIdentifier(value: string, label: string, maximumLength: number) {
    const normalized = value.trim();
    if (!normalized
        || normalized.length > maximumLength
        || !/^[A-Za-z0-9._-]+$/.test(normalized)) {
        throw new Error(`${label} must use 1..${maximumLength} safe identifier characters`);
    }
    return normalized;
}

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
    sessionNonce?: string;
    retryScheduler?: ConfigBridgeRetryScheduler;
    retryInitialDelayMs?: number;
    retryMaxDelayMs?: number;
};

export class ProjectConfigBridgeClient {
    private readonly _url: string;
    private readonly _sessionToken: string;
    private readonly _socketFactory: ConfigBridgeSocketFactory;
    private readonly _clientId: string;
    private readonly _sessionNonce: string;
    private readonly _retryScheduler: ConfigBridgeRetryScheduler;
    private readonly _retryInitialDelayMs: number;
    private readonly _retryMaxDelayMs: number;
    private readonly _listeners = new Set<(event: ConfigBridgeClientEvent) => void>();
    private readonly _pendingMutations = new Map<string, string>();
    private _socket: ConfigBridgeSocket | null = null;
    private _cancelRetry: (() => void) | null = null;
    private _wantsConnection = false;
    private _retryAttempt = 0;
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
        this._sessionNonce = normalizeIdentifier(
            options.sessionNonce || createConfigBridgeSessionNonce(),
            "Config bridge session nonce",
            MAXIMUM_SESSION_NONCE_LENGTH,
        );
        this._clientId = normalizeIdentifier(
            options.clientId || `sunfly-browser-${this._sessionNonce}`,
            "Config bridge clientId",
            MAXIMUM_CLIENT_ID_LENGTH,
        );
        this._retryScheduler = options.retryScheduler || scheduleRetry;
        this._retryInitialDelayMs = Math.max(
            1,
            Number(options.retryInitialDelayMs) || DEFAULT_RETRY_INITIAL_DELAY_MS,
        );
        this._retryMaxDelayMs = Math.max(
            this._retryInitialDelayMs,
            Number(options.retryMaxDelayMs) || DEFAULT_RETRY_MAX_DELAY_MS,
        );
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
        if (this._wantsConnection || this._socket || this._cancelRetry) {
            throw new Error("Config bridge is already connected or connecting");
        }
        this._wantsConnection = true;
        this._retryAttempt = 0;
        this._setHandshakeState(null);
        this._openSocket();
    }

    close() {
        this._wantsConnection = false;
        this._cancelScheduledRetry();
        const socket = this._socket;
        this._socket = null;
        this._pendingMutations.clear();
        this._setState({
            connection: "closed",
            revision: null,
            sessionId: null,
            manifest: [],
            snapshot: null,
            pendingMutations: 0,
            lastError: null,
        });
        try {
            socket?.close(1000, "client-close");
        } catch {
            // Socket уже мог перейти в CLOSED между пользовательским действием и close().
        }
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

    ping() {
        this._assertReady();
        this._send({
            protocol: SOULMINE_CONFIG_PROTOCOL,
            type: "bridge.ping",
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

        const mutationId = `${this._clientId}:${this._sessionNonce}:${++this._mutationSequence}`;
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

    private _openSocket() {
        if (!this._wantsConnection || this._socket) return;

        let socket: ConfigBridgeSocket;
        try {
            socket = this._socketFactory(this._url);
        } catch {
            this._setHandshakeState("SOCKET_OPEN_FAILED");
            this._scheduleRetry(() => this._openSocket());
            return;
        }

        this._socket = socket;
        socket.addEventListener("open", () => {
            if (this._socket !== socket || !this._wantsConnection) return;
            this._sendHello();
        });
        socket.addEventListener("message", (event) => {
            if (this._socket !== socket || !this._wantsConnection) return;
            this._handleMessage(event?.data);
        });
        socket.addEventListener("error", () => {
            if (this._socket !== socket || !this._wantsConnection) return;
            this._restartSocket("SOCKET_ERROR");
        });
        socket.addEventListener("close", () => {
            if (this._socket !== socket) return;
            this._socket = null;
            if (!this._wantsConnection) return;
            this._setHandshakeState("SOCKET_CLOSED");
            this._scheduleRetry(() => this._openSocket());
        });
    }

    private _sendHello() {
        try {
            this._send({
                protocol: SOULMINE_CONFIG_PROTOCOL,
                type: "bridge.hello",
                messageId: this._nextMessageId(),
                clientId: this._clientId,
                sessionToken: this._sessionToken,
            });
        } catch {
            this._restartSocket("HELLO_SEND_FAILED");
        }
    }

    private _retryHello(code: string) {
        if (!this._wantsConnection) return;
        this._setHandshakeState(code);
        this._scheduleRetry(() => {
            if (this._socket) {
                this._sendHello();
            } else {
                this._openSocket();
            }
        });
    }

    private _restartSocket(code: string) {
        if (!this._wantsConnection) return;
        const socket = this._socket;
        this._socket = null;
        try {
            socket?.close(1012, "bridge-reconnect");
        } catch {
            // Закрытие является best-effort: новый socket всё равно создаётся отдельно.
        }
        this._setHandshakeState(code);
        this._scheduleRetry(() => this._openSocket());
    }

    private _stopWithError(code: string) {
        this._wantsConnection = false;
        this._cancelScheduledRetry();
        const socket = this._socket;
        this._socket = null;
        try {
            socket?.close(1008, "bridge-auth-error");
        } catch {
            // Fatal handshake уже отражён в state; повторное закрытие не требуется.
        }
        this._pendingMutations.clear();
        this._setState({
            connection: "error",
            revision: null,
            sessionId: null,
            manifest: [],
            snapshot: null,
            pendingMutations: 0,
            lastError: code,
        });
    }

    private _setHandshakeState(lastError: string | null) {
        this._pendingMutations.clear();
        this._setState({
            connection: "connecting",
            revision: null,
            sessionId: null,
            manifest: [],
            snapshot: null,
            pendingMutations: 0,
            lastError,
        });
    }

    private _scheduleRetry(action: () => void) {
        if (!this._wantsConnection || this._cancelRetry) return;
        const exponent = Math.min(this._retryAttempt, 16);
        const delayMs = Math.min(
            this._retryMaxDelayMs,
            this._retryInitialDelayMs * (2 ** exponent),
        );
        this._retryAttempt += 1;
        this._cancelRetry = this._retryScheduler(() => {
            this._cancelRetry = null;
            if (this._wantsConnection) action();
        }, delayMs);
    }

    private _cancelScheduledRetry() {
        this._cancelRetry?.();
        this._cancelRetry = null;
    }

    private _handleMessage(raw: unknown) {
        let message: ConfigBridgeServerMessage;
        try {
            message = parseConfigBridgeServerMessage(raw);
        } catch (error) {
            const code = `INVALID_MESSAGE: ${String(error)}`;
            if (this._state.connection === "connecting") {
                this._restartSocket(code);
            } else {
                this._setState({ lastError: code });
            }
            return;
        }

        if (message.type === "bridge.hello.ack") {
            this._cancelScheduledRetry();
            this._retryAttempt = 0;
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

        if (message.type === "bridge.pong") {
            if (message.sessionId !== this._state.sessionId) {
                this._restartSocket("SESSION_MISMATCH");
                return;
            }
            if (this._state.revision !== message.revision) {
                this._setState({ revision: message.revision, lastError: "REVISION_GAP" });
                this.requestSnapshot();
            } else {
                this._setState({ lastError: null });
            }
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
            if (message.code === "STALE_REVISION") {
                this.requestSnapshot();
            } else if (message.code === "READ_ONLY") {
                this._retryHello(message.code);
            }
            return;
        }

        if (message.type === "config.changed") {
            if (!this._acceptRevisionTransition(message.previousRevision, message.revision)) return;
            this._setState({ revision: message.revision });
            this._emit({ type: "changed", message });
            return;
        }

        if (message.type === "bridge.error") {
            if (message.code === "READ_ONLY") {
                this._retryHello(message.code);
                return;
            }
            if (this._state.connection === "connecting") {
                if (message.code === "AUTH_FAILED"
                    || message.code === "PROTOCOL_MISMATCH"
                    || message.code === "PROJECT_MISMATCH") {
                    this._stopWithError(message.code);
                } else {
                    this._restartSocket(message.code);
                }
                return;
            }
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
