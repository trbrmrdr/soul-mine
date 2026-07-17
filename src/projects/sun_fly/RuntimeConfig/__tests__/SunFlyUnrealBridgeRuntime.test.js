const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const {
    SOULMINE_CONFIG_PROTOCOL,
    createUnrealRemoteControlSocketFactory,
} = require("../../../../base/settings/bridge/index.ts");
const {
    SUNFLY_UNREAL_BRIDGE_SESSION_STORAGE_KEY,
    parseSunFlyUnrealBridgeSessionDescriptor,
    startSunFlyUnrealBridgeRuntime,
} = require("../SunFlyUnrealBridgeRuntime.ts");

class FakeSocket {
    constructor() {
        this.sent = [];
        this.listeners = new Map();
        this.closeCalls = 0;
    }

    addEventListener(type, listener) {
        const listeners = this.listeners.get(type) || [];
        listeners.push(listener);
        this.listeners.set(type, listeners);
    }

    send(data) {
        this.sent.push(JSON.parse(data));
    }

    close() {
        this.closeCalls += 1;
        this.emit("close", {});
    }

    emit(type, event) {
        (this.listeners.get(type) || []).forEach((listener) => listener(event));
    }

    receive(parameters) {
        this.emit("message", {
            data: JSON.stringify({ Parameters: parameters }),
        });
    }
}

function createDescriptor(overrides = {}) {
    return {
        schema: "soulmine.sunfly.bridge-session",
        version: 1,
        state: "ready",
        editorOnly: true,
        protocol: SOULMINE_CONFIG_PROTOCOL,
        projectId: "sun-fly",
        sessionId: "editor-session-1",
        sessionToken: "a".repeat(64),
        host: "127.0.0.1",
        port: 30020,
        endpoint: "ws://127.0.0.1:30020",
        allowedOrigin: "http://localhost:3379",
        outerEnvelope: {
            messageNameField: "MessageName",
            messageName: "soulmine.config.v1",
            parametersField: "Parameters",
            idField: "Id",
            idType: "int32",
            idMinimum: 1,
            idMaximum: 2147483647,
        },
        ...overrides,
    };
}

function serverMessage(type, fields = {}) {
    return {
        protocol: SOULMINE_CONFIG_PROTOCOL,
        type,
        messageId: `server:${type}`,
        ...fields,
    };
}

test("descriptor parser accepts only the declared local Unreal session", () => {
    const parsed = parseSunFlyUnrealBridgeSessionDescriptor(
        JSON.stringify(createDescriptor()),
        "http://localhost:3379",
    );
    assert.equal(parsed.endpoint, "ws://127.0.0.1:30020");
    assert.equal(parsed.sessionToken.length, 64);

    assert.throws(() => parseSunFlyUnrealBridgeSessionDescriptor(
        JSON.stringify(createDescriptor()),
        "http://localhost:3380",
    ), /allowedOrigin/);
    assert.throws(() => parseSunFlyUnrealBridgeSessionDescriptor(
        JSON.stringify(createDescriptor({ endpoint: "ws://127.0.0.1:30020/remote" })),
        "http://localhost:3379",
    ), /loopback/);
    assert.throws(() => parseSunFlyUnrealBridgeSessionDescriptor(
        JSON.stringify(createDescriptor({ sessionToken: "short" })),
        "http://localhost:3379",
    ), /256-bit/);
});

test("runtime remains inert when the current tab has no explicit descriptor", () => {
    let socketCreations = 0;
    const cloudField = {
        config: { sky_time: { hour: 3 } },
        setSkyTimeHourDraftHandler() {},
    };
    const runtime = startSunFlyUnrealBridgeRuntime({
        cloudField,
        storage: { getItem: () => null },
        browserOrigin: "http://localhost:3379",
        socketFactory: () => {
            socketCreations += 1;
            return new FakeSocket();
        },
    });

    assert.equal(runtime, null);
    assert.equal(socketCreations, 0);
});

test("runtime handoff projects Unreal values and sends browser drafts", () => {
    const descriptor = createDescriptor();
    const rawSocket = new FakeSocket();
    let connectedUrl = null;
    let draftHandler = null;
    let refreshes = 0;
    const cloudField = {
        config: { sky_time: { hour: 3 } },
        setSkyTimeHourDraftHandler(handler) {
            draftHandler = handler;
        },
    };
    const storage = {
        getItem(key) {
            assert.equal(key, SUNFLY_UNREAL_BRIDGE_SESSION_STORAGE_KEY);
            return JSON.stringify(descriptor);
        },
    };
    const socketFactory = createUnrealRemoteControlSocketFactory((url) => {
        connectedUrl = url;
        return rawSocket;
    });

    const runtime = startSunFlyUnrealBridgeRuntime({
        cloudField,
        storage,
        browserOrigin: "http://localhost:3379",
        socketFactory,
        refreshGui: () => { refreshes += 1; },
    });
    assert.ok(runtime);
    assert.equal(connectedUrl, descriptor.endpoint);
    assert.equal(typeof draftHandler, "function");

    rawSocket.emit("open", {});
    assert.equal(rawSocket.sent[0].Id, 1);
    assert.equal(rawSocket.sent[0].Parameters.type, "bridge.hello");
    assert.equal(rawSocket.sent[0].Parameters.sessionToken, descriptor.sessionToken);

    cloudField.config.sky_time.hour = 21;
    assert.equal(draftHandler(21), true);
    assert.equal(cloudField.config.sky_time.hour, 3);

    rawSocket.receive(serverMessage("bridge.hello.ack", {
        sessionId: descriptor.sessionId,
        projectId: "sun-fly",
        revision: 7,
        manifest: [],
    }));
    assert.equal(rawSocket.sent[1].Id, 2);
    assert.equal(rawSocket.sent[1].Parameters.type, "config.snapshot.get");

    rawSocket.receive(serverMessage("config.snapshot", {
        snapshot: {
            projectId: "sun-fly",
            revision: 7,
            owners: {
                "sunfly.cloud-field": { sky_time: { hour: 16.34 } },
            },
        },
    }));
    assert.equal(cloudField.config.sky_time.hour, 16.34);

    cloudField.config.sky_time.hour = 18.507;
    assert.equal(draftHandler(18.507), true);
    assert.equal(cloudField.config.sky_time.hour, 16.34);
    assert.equal(rawSocket.sent[2].Id, 3);
    assert.equal(rawSocket.sent[2].Parameters.type, "config.patch.propose");
    assert.equal(rawSocket.sent[2].Parameters.changes[0].value, 18.507);
    assert.ok(refreshes >= 3);

    runtime.dispose();
    assert.equal(draftHandler, null);
    assert.equal(rawSocket.closeCalls, 1);
});
