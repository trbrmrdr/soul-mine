import type { ConfigBridgeSocket, ConfigBridgeSocketFactory } from "./ProjectConfigBridgeClient";

export const SOULMINE_REMOTE_CONTROL_ROUTE = "soulmine.config.v1";
export const UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX = 2147483647;

type RawWebSocket = {
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: "open" | "close" | "error" | "message", listener: (event: any) => void): void;
};

type RawWebSocketFactory = (url: string) => RawWebSocket;

/**
 * Adapts the browser protocol to Unreal WebRemoteControl's required outer
 * MessageName/Parameters envelope. A registered custom route receives Parameters
 * and sends the inner protocol response back to the same client.
 */
export class UnrealRemoteControlSocket implements ConfigBridgeSocket {
    private readonly _socket: RawWebSocket;
    private _nextTransportId: number;

    constructor(
        url: string,
        rawSocketFactory: RawWebSocketFactory,
        initialTransportId = 1,
    ) {
        if (!Number.isSafeInteger(initialTransportId)
            || initialTransportId < 1
            || initialTransportId > UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX) {
            throw new Error("Unreal Remote Control transport Id must be a positive int32");
        }
        this._socket = rawSocketFactory(url);
        this._nextTransportId = initialTransportId;
    }

    send(data: string) {
        const innerMessage = JSON.parse(data);
        const transportId = this._nextTransportId;
        this._nextTransportId = transportId === UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX
            ? 1
            : transportId + 1;
        this._socket.send(JSON.stringify({
            MessageName: SOULMINE_REMOTE_CONTROL_ROUTE,
            Parameters: innerMessage,
            Id: transportId,
        }));
    }

    close(code?: number, reason?: string) {
        this._socket.close(code, reason);
    }

    addEventListener(
        type: "open" | "close" | "error" | "message",
        listener: (event: any) => void,
    ) {
        if (type !== "message") {
            this._socket.addEventListener(type, listener);
            return;
        }
        this._socket.addEventListener("message", (event) => {
            if (typeof event?.data !== "string") {
                listener(event);
                return;
            }
            try {
                const outer = JSON.parse(event.data);
                const inner = outer?.Parameters?.protocol
                    ? outer.Parameters
                    : outer?.ResponseBody?.protocol
                        ? outer.ResponseBody
                        : outer;
                listener({ ...event, data: JSON.stringify(inner) });
            } catch {
                listener(event);
            }
        });
    }
}

export function createUnrealRemoteControlSocketFactory(
    rawSocketFactory: RawWebSocketFactory = (url) => new WebSocket(url),
): ConfigBridgeSocketFactory {
    return (url) => new UnrealRemoteControlSocket(url, rawSocketFactory);
}
