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

const { runLauncherTransitionTimeline } = require("../LauncherTransitionTiming.ts");

function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}

async function flushPromises() {
    await Promise.resolve();
    await Promise.resolve();
}

async function flushUntil(predicate, message) {
    for (let attempt = 0; attempt < 20; attempt++) {
        if (predicate()) return;
        await Promise.resolve();
    }
    assert.fail(message);
}

function createTerminalCallbacks(events) {
    return {
        finishInbound: async (target) => {
            events.push(`inbound:${target}`);
        },
        prepareLive: async (target) => {
            events.push(`prepare-live:${target}`);
        },
        handoffToLive: async (target) => {
            events.push(`handoff-live:${target}`);
        },
    };
}

test("outbound стартует до real load, а minimum cover — только после outbound", async () => {
    const events = [];
    const outbound = createDeferred();
    const target = createDeferred();
    const cover = createDeferred();

    const finished = runLauncherTransitionTimeline({
        startOutbound: () => {
            events.push("outbound:start");
            return { finished: outbound.promise };
        },
        waitForTarget: () => {
            events.push("target:wait");
            return target.promise;
        },
        waitForMinimumCover: () => {
            events.push("cover:wait");
            return cover.promise;
        },
        ...createTerminalCallbacks(events),
    });

    assert.deepEqual(events, ["outbound:start", "target:wait"]);

    target.resolve("B");
    await flushPromises();
    assert.deepEqual(events, ["outbound:start", "target:wait"]);

    outbound.resolve();
    await flushPromises();
    assert.deepEqual(events, ["outbound:start", "target:wait", "cover:wait"]);

    cover.resolve();
    await finished;
    assert.deepEqual(events, [
        "outbound:start",
        "target:wait",
        "cover:wait",
        "inbound:B",
        "prepare-live:B",
        "handoff-live:B",
    ]);
});

test("fast load не запускает inbound до outbound и minimum cover", async () => {
    const events = [];
    const outbound = createDeferred();
    const cover = createDeferred();

    const finished = runLauncherTransitionTimeline({
        startOutbound: () => {
            events.push("outbound:start");
            return { finished: outbound.promise };
        },
        waitForTarget: async () => {
            events.push("target:fast-ready");
            return "B-fast";
        },
        waitForMinimumCover: () => {
            events.push("cover:wait");
            return cover.promise;
        },
        ...createTerminalCallbacks(events),
    });

    await flushPromises();
    assert.deepEqual(events, ["outbound:start", "target:fast-ready"]);

    outbound.resolve();
    await flushPromises();
    assert.deepEqual(events, ["outbound:start", "target:fast-ready", "cover:wait"]);

    cover.resolve();
    await finished;
    assert.deepEqual(events.slice(3), [
        "inbound:B-fast",
        "prepare-live:B-fast",
        "handoff-live:B-fast",
    ]);
});

test("slow load использует уже завершённый cover без второй задержки", async () => {
    const events = [];
    const target = createDeferred();
    const cover = createDeferred();

    const finished = runLauncherTransitionTimeline({
        startOutbound: () => {
            events.push("outbound:start");
            return { finished: Promise.resolve() };
        },
        waitForTarget: () => {
            events.push("target:slow-wait");
            return target.promise;
        },
        waitForMinimumCover: () => {
            events.push("cover:wait");
            return cover.promise;
        },
        ...createTerminalCallbacks(events),
    });

    await flushPromises();
    assert.deepEqual(events, ["outbound:start", "target:slow-wait", "cover:wait"]);

    cover.resolve();
    await flushPromises();
    assert.equal(events.some((event) => event.startsWith("inbound:")), false);

    target.resolve("B-slow");
    await finished;
    assert.equal(events.filter((event) => event === "cover:wait").length, 1);
    assert.deepEqual(events.slice(3), [
        "inbound:B-slow",
        "prepare-live:B-slow",
        "handoff-live:B-slow",
    ]);
});

test("Preview simulated load не задерживает старт outbound", async () => {
    const events = [];
    const outbound = createDeferred();
    const simulatedLoad = createDeferred();
    const cover = createDeferred();

    const finished = runLauncherTransitionTimeline({
        startOutbound: () => {
            events.push("preview:outbound:start");
            return { finished: outbound.promise };
        },
        waitForTarget: () => {
            events.push("preview:simulated-load:start");
            return simulatedLoad.promise;
        },
        waitForMinimumCover: () => {
            events.push("preview:cover:start");
            return cover.promise;
        },
        ...createTerminalCallbacks(events),
    });

    assert.deepEqual(events, [
        "preview:outbound:start",
        "preview:simulated-load:start",
    ]);

    outbound.resolve();
    await flushPromises();
    assert.deepEqual(events, [
        "preview:outbound:start",
        "preview:simulated-load:start",
        "preview:cover:start",
    ]);
    assert.equal(events.some((event) => event.startsWith("inbound:")), false);

    cover.resolve();
    await flushPromises();
    assert.equal(events.some((event) => event.startsWith("inbound:")), false);

    simulatedLoad.resolve("Preview-B");
    await finished;
    assert.deepEqual(events.slice(3), [
        "inbound:Preview-B",
        "prepare-live:Preview-B",
        "handoff-live:Preview-B",
    ]);
});

test("inbound, prepare-live и handoff завершаются строго последовательно", async () => {
    const events = [];
    const inbound = createDeferred();
    const prepareLive = createDeferred();
    const outboundHandle = { finished: Promise.resolve(), id: "outbound-A" };

    const finished = runLauncherTransitionTimeline({
        startOutbound: () => outboundHandle,
        waitForTarget: async () => "B",
        waitForMinimumCover: async () => undefined,
        finishInbound: async (target, outbound) => {
            events.push(["inbound:start", target, outbound]);
            await inbound.promise;
            events.push(["inbound:end", target, outbound]);
        },
        prepareLive: async (target, outbound) => {
            events.push(["prepare-live:start", target, outbound]);
            await prepareLive.promise;
            events.push(["prepare-live:end", target, outbound]);
        },
        handoffToLive: async (target, outbound) => {
            events.push(["handoff-live", target, outbound]);
        },
    });

    await flushPromises();
    assert.deepEqual(events.map(([event]) => event), ["inbound:start"]);

    inbound.resolve();
    await flushPromises();
    assert.deepEqual(events.map(([event]) => event), [
        "inbound:start",
        "inbound:end",
        "prepare-live:start",
    ]);

    prepareLive.resolve();
    assert.equal(await finished, "B");
    assert.deepEqual(events.map(([event]) => event), [
        "inbound:start",
        "inbound:end",
        "prepare-live:start",
        "prepare-live:end",
        "handoff-live",
    ]);
    events.forEach(([, target, outbound]) => {
        assert.equal(target, "B");
        assert.equal(outbound, outboundHandle);
    });
});

test("pause release и live handoff идут после frozen B в безопасном порядке", async () => {
    const events = [];
    const liveFrame = createDeferred();

    const ownedTimeline = async () => {
        try {
            await runLauncherTransitionTimeline({
                startOutbound: () => {
                    events.push("outbound:start");
                    return { finished: Promise.resolve() };
                },
                waitForTarget: async () => {
                    events.push("target:B-ready-paused");
                    return "B";
                },
                waitForMinimumCover: async () => {
                    events.push("cover:ready");
                },
                finishInbound: async () => {
                    events.push("inbound:frozen-B");
                },
                prepareLive: async () => {
                    events.push("live-frame:registered");
                    events.push("target-pause:release");
                    await liveFrame.promise;
                    events.push("live-frame:confirmed");
                },
                handoffToLive: async () => {
                    events.push("overlay:fade-to-live");
                },
            });
        } finally {
            events.push("source-pause:release");
        }
    };

    const finished = ownedTimeline();
    await flushUntil(
        () => events.includes("target-pause:release"),
        "prepareLive не дошёл до release B",
    );
    assert.deepEqual(events, [
        "outbound:start",
        "target:B-ready-paused",
        "cover:ready",
        "inbound:frozen-B",
        "live-frame:registered",
        "target-pause:release",
    ]);

    liveFrame.resolve();
    await finished;
    assert.deepEqual(events, [
        "outbound:start",
        "target:B-ready-paused",
        "cover:ready",
        "inbound:frozen-B",
        "live-frame:registered",
        "target-pause:release",
        "live-frame:confirmed",
        "overlay:fade-to-live",
        "source-pause:release",
    ]);
});
