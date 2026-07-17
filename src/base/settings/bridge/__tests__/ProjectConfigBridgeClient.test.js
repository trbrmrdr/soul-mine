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
    UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX,
    UnrealRemoteControlSocket,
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

class FakeRetryQueue {
    constructor() {
        this.tasks = [];
        this.schedule = (callback, delayMs) => {
            const task = { callback, delayMs, cancelled: false };
            this.tasks.push(task);
            return () => { task.cancelled = true; };
        };
    }

    runNext() {
        const task = this.tasks.shift();
        assert.ok(task, "expected a scheduled retry");
        if (!task.cancelled) task.callback();
        return task;
    }
}

function createHarness(overrides = {}) {
    const sockets = [];
    const retryQueue = new FakeRetryQueue();
    const events = [];
    const client = new ProjectConfigBridgeClient({
        url: "ws://127.0.0.1:33790",
        sessionToken: "test-token",
        clientId: "browser-1",
        sessionNonce: "run-1",
        retryScheduler: retryQueue.schedule,
        socketFactory: () => {
            const socket = new FakeSocket();
            sockets.push(socket);
            return socket;
        },
        ...overrides,
    });
    client.subscribe((event) => events.push(event));
    client.connect();
    const socket = sockets[0];
    socket.emit("open", {});
    return { client, socket, sockets, events, retryQueue };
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

test("invalid handshake payload restarts the socket and never changes revision", () => {
    const { client, socket, sockets, retryQueue } = createHarness();
    socket.receive({ protocol: "wrong", type: "config.changed", messageId: "bad" });
    assert.equal(client.state.revision, null);
    assert.match(client.state.lastError, /^INVALID_MESSAGE:/);
    assert.equal(retryQueue.tasks.length, 1);

    retryQueue.runNext();
    const replacementSocket = sockets[1];
    replacementSocket.emit("open", {});
    replacementSocket.receive(message("bridge.hello.ack", {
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
    assert.equal(rawSocket.sent[0].Id, 1);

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
    assert.equal(rawSocket.sent.at(-1).Id, 2);
});

test("Unreal transport Id cycles inside the positive int32 range", () => {
    const rawSocket = new FakeSocket();
    const socket = new UnrealRemoteControlSocket(
        "ws://127.0.0.1:30020",
        () => rawSocket,
        UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX,
    );
    socket.send(JSON.stringify({ type: "first" }));
    socket.send(JSON.stringify({ type: "second" }));

    assert.equal(rawSocket.sent[0].Id, UNREAL_REMOTE_CONTROL_TRANSPORT_ID_MAX);
    assert.equal(rawSocket.sent[1].Id, 1);
});

test("READ_ONLY retries hello on the same socket until PIE becomes writable", () => {
    const { client, socket, retryQueue } = createHarness();
    socket.receive(message("bridge.error", {
        code: "READ_ONLY",
        requestType: "bridge.hello",
        revision: 0,
    }));

    assert.equal(client.state.connection, "connecting");
    assert.equal(client.state.lastError, "READ_ONLY");
    assert.equal(retryQueue.tasks.length, 1);
    const firstDelay = retryQueue.runNext().delayMs;
    assert.equal(firstDelay, 250);
    assert.equal(socket.sent.at(-1).type, "bridge.hello");

    socket.receive(message("bridge.hello.ack", {
        sessionId: "session-after-pie",
        projectId: "sun-fly",
        revision: 1,
        manifest: [],
    }));
    assert.equal(client.state.connection, "ready");
    assert.equal(client.state.lastError, null);
    assert.equal(socket.sent.at(-1).type, "config.snapshot.get");
});

test("fatal handshake errors stop reconnect until a fresh descriptor is used", () => {
    const { client, socket, retryQueue } = createHarness();
    socket.receive(message("bridge.error", { code: "AUTH_FAILED" }));

    assert.equal(client.state.connection, "error");
    assert.equal(client.state.lastError, "AUTH_FAILED");
    assert.equal(retryQueue.tasks.length, 0);
});

test("mutation ids remain unique across browser sessions with the same client label", () => {
    const first = createHarness({ sessionNonce: "tab-a" });
    const second = createHarness({ sessionNonce: "tab-b" });
    for (const harness of [first, second]) {
        harness.socket.receive(message("bridge.hello.ack", {
            sessionId: "shared-editor-session",
            projectId: "sun-fly",
            revision: 4,
            manifest: [],
        }));
    }
    const changes = [{
        ownerId: "sunfly.cloud-field",
        op: "replace",
        path: "/sky_time/hour",
        value: 12,
    }];

    const firstMutation = first.client.proposePatch(changes);
    const secondMutation = second.client.proposePatch(changes);
    assert.notEqual(firstMutation, secondMutation);
    assert.match(firstMutation, /:tab-a:1$/);
    assert.match(secondMutation, /:tab-b:1$/);
});

test("supported ping detects revision drift and requests an authoritative snapshot", () => {
    const { client, socket } = createHarness();
    socket.receive(message("bridge.hello.ack", {
        sessionId: "session-ping",
        projectId: "sun-fly",
        revision: 9,
        manifest: [],
    }));
    client.ping();
    assert.equal(socket.sent.at(-1).type, "bridge.ping");
    assert.equal(socket.sent.at(-1).projectId, "sun-fly");

    socket.receive(message("bridge.pong", {
        sessionId: "session-ping",
        projectId: "sun-fly",
        revision: 10,
    }));
    assert.equal(client.state.revision, 10);
    assert.equal(client.state.lastError, "REVISION_GAP");
    assert.equal(socket.sent.at(-1).type, "config.snapshot.get");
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
