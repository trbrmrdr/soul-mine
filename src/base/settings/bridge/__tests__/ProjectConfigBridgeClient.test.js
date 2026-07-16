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
    ProjectConfigBridgeClient,
    SOULMINE_CONFIG_PROTOCOL,
    SOULMINE_REMOTE_CONTROL_ROUTE,
    createUnrealRemoteControlSocketFactory,
} = require("../index.ts");

class FakeSocket {
    constructor() {
        this.sent = [];
        this.listeners = new Map();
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
        this.emit("close", {});
    }

    emit(type, event) {
        (this.listeners.get(type) || []).forEach((listener) => listener(event));
    }

    receive(message) {
        this.emit("message", { data: JSON.stringify(message) });
    }
}

function createHarness() {
    const socket = new FakeSocket();
    const events = [];
    const client = new ProjectConfigBridgeClient({
        url: "ws://127.0.0.1:33790",
        sessionToken: "test-token",
        clientId: "browser-1",
        socketFactory: () => socket,
    });
    client.subscribe((event) => events.push(event));
    client.connect();
    socket.emit("open", {});
    return { client, socket, events };
}

function message(type, fields = {}) {
    return {
        protocol: SOULMINE_CONFIG_PROTOCOL,
        type,
        messageId: `server:${type}`,
        ...fields,
    };
}

test("handshake sends the token and waits for an authoritative snapshot", () => {
    const { client, socket } = createHarness();
    assert.deepEqual(socket.sent[0], {
        protocol: SOULMINE_CONFIG_PROTOCOL,
        type: "bridge.hello",
        messageId: "browser-1:msg:1",
        clientId: "browser-1",
        sessionToken: "test-token",
    });

    socket.receive(message("bridge.hello.ack", {
        sessionId: "session-7",
        projectId: "sun-fly",
        revision: 12,
        manifest: [],
    }));

    assert.equal(client.state.connection, "ready");
    assert.equal(client.state.revision, 12);
    assert.equal(socket.sent[1].type, "config.snapshot.get");
});

test("patch uses the authoritative revision and serializes writes until ack", () => {
    const { client, socket, events } = createHarness();
    socket.receive(message("bridge.hello.ack", {
        sessionId: "session-7",
        projectId: "sun-fly",
        revision: 12,
        manifest: [],
    }));
    socket.receive(message("config.snapshot", {
        snapshot: { projectId: "sun-fly", revision: 12, owners: {} },
    }));

    const change = {
        ownerId: "sunfly.cloud-field",
        op: "replace",
        path: "/sky_time/hour",
        value: 18.5,
    };
    const mutationId = client.proposePatch([change]);
    const proposal = socket.sent.at(-1);
    assert.equal(proposal.baseRevision, 12);
    assert.equal(proposal.mutationId, mutationId);
    assert.equal(client.state.revision, 12);
    assert.throws(() => client.proposePatch([change]), /authoritative response/);

    socket.receive(message("config.patch.applied", {
        mutationId,
        previousRevision: 12,
        revision: 13,
        changes: [{ ...change, value: 18.5 }],
    }));

    assert.equal(client.state.revision, 13);
    assert.equal(client.state.pendingMutations, 0);
    assert.ok(events.some((event) => event.type === "applied"));
});

test("stale rejection does not apply the draft and requests a new snapshot", () => {
    const { client, socket, events } = createHarness();
    socket.receive(message("bridge.hello.ack", {
        sessionId: "session-7",
        projectId: "sun-fly",
        revision: 3,
        manifest: [],
    }));
    const mutationId = client.proposePatch([{
        ownerId: "sunfly.cloud-field",
        op: "replace",
        path: "/sky_time/hour",
        value: 7,
    }]);
    const sentBeforeReject = socket.sent.length;

    socket.receive(message("config.patch.rejected", {
        mutationId,
        revision: 4,
        code: "STALE_REVISION",
    }));

    assert.equal(client.state.revision, 4);
    assert.equal(client.state.lastError, "STALE_REVISION");
    assert.equal(socket.sent.length, sentBeforeReject + 1);
    assert.equal(socket.sent.at(-1).type, "config.snapshot.get");
    assert.ok(events.some((event) => event.type === "rejected"));
});

test("invalid server payload is contained and never changes revision", () => {
    const { client, socket } = createHarness();
    socket.receive({ protocol: "wrong", type: "config.changed", messageId: "bad" });
    assert.equal(client.state.revision, null);
    assert.match(client.state.lastError, /^INVALID_MESSAGE:/);

    socket.receive(message("bridge.hello.ack", {
        sessionId: "missing-manifest",
        projectId: "sun-fly",
        revision: 2,
    }));
    assert.equal(client.state.connection, "connecting");
    assert.equal(client.state.revision, null);
    assert.match(client.state.lastError, /manifest is invalid/);
});

test("Unreal Remote Control adapter wraps the inner protocol route", () => {
    const rawSocket = new FakeSocket();
    const socketFactory = createUnrealRemoteControlSocketFactory(() => rawSocket);
    const client = new ProjectConfigBridgeClient({
        url: "ws://127.0.0.1:30020",
        sessionToken: "test-token",
        clientId: "browser-rc",
        socketFactory,
    });
    client.connect();
    rawSocket.emit("open", {});

    assert.equal(rawSocket.sent[0].MessageName, SOULMINE_REMOTE_CONTROL_ROUTE);
    assert.equal(rawSocket.sent[0].Parameters.type, "bridge.hello");
    assert.equal(rawSocket.sent[0].Id, "browser-rc:msg:1");

    rawSocket.receive({
        Parameters: message("bridge.hello.ack", {
            sessionId: "session-rc",
            projectId: "sun-fly",
            revision: 2,
            manifest: [],
        }),
    });
    assert.equal(client.state.connection, "ready");
    assert.equal(client.state.revision, 2);
    assert.equal(rawSocket.sent.at(-1).Parameters.type, "config.snapshot.get");
});

test("out-of-order change is not applied and forces snapshot resync", () => {
    const { client, socket, events } = createHarness();
    socket.receive(message("bridge.hello.ack", {
        sessionId: "session-gap",
        projectId: "sun-fly",
        revision: 3,
        manifest: [],
    }));
    const sentBeforeGap = socket.sent.length;
    socket.receive(message("config.changed", {
        previousRevision: 5,
        revision: 6,
        changes: [{
            ownerId: "sunfly.cloud-field",
            op: "replace",
            path: "/sky_time/hour",
            value: 20,
        }],
    }));

    assert.equal(client.state.revision, 6);
    assert.equal(client.state.lastError, "REVISION_GAP");
    assert.equal(socket.sent.length, sentBeforeGap + 1);
    assert.equal(socket.sent.at(-1).type, "config.snapshot.get");
    assert.equal(events.some((event) => event.type === "changed"), false);
});
