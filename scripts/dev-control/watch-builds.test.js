const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const test = require("node:test");

const { ROOT } = require("./manifest.js");
const { ReleaseBuildController, loadReleaseBuildManifest } = require("./release-builds.js");
const { WATCH_EVENT_PREFIX, WatchBuildController } = require("./watch-builds.js");

function createFakeProcessHarness() {
    const children = [];
    const spawnCalls = [];
    const signals = [];
    let alive = 0;
    let maxAlive = 0;
    return {
        children,
        spawnCalls,
        signals,
        get alive() { return alive; },
        get maxAlive() { return maxAlive; },
        spawnProcess(command, args, options) {
            const child = new EventEmitter();
            child.pid = 73000 + children.length;
            child.stdout = new PassThrough();
            child.stderr = new PassThrough();
            child.closed = false;
            children.push(child);
            spawnCalls.push({ command, args, options });
            alive++;
            maxAlive = Math.max(maxAlive, alive);
            return child;
        },
        terminateProcess(child, signal) {
            signals.push({ pid: child.pid, signal });
            queueMicrotask(() => {
                if (child.closed) return;
                child.closed = true;
                alive--;
                child.stdout.end();
                child.stderr.end();
                child.emit("close", 0, signal);
            });
        },
    };
}

function createWatchController(harness, overrides = {}) {
    return new WatchBuildController({
        root: ROOT,
        manifest: loadReleaseBuildManifest(),
        sessionId: "watch-test",
        spawnProcess: harness.spawnProcess.bind(harness),
        terminateProcess: harness.terminateProcess.bind(harness),
        ...overrides,
    });
}

function emitWorkerEvent(child, type, details = {}) {
    child.stdout.write(`${WATCH_EVENT_PREFIX}${JSON.stringify({ type, at: Date.now(), ...details })}\n`);
}

test("WATCH BUILD не стартует при создании контроллера и показывает только два project action", () => {
    const harness = createFakeProcessHarness();
    const controller = createWatchController(harness);
    const state = controller.createState();

    assert.equal(harness.spawnCalls.length, 0);
    assert.equal(state.status, "stopped");
    assert.deepEqual(state.candidates.map((candidate) => candidate.actionId), ["sun-fly", "corn-flight"]);
    assert.deepEqual(state.candidates.map((candidate) => candidate.output), [
        "public/projects/sun-fly/sun-fly.js",
        "public/projects/corn-flight/corn-flight.js",
    ]);
});

test("WATCH BUILD отклоняет launcher и произвольный action вне жёсткого whitelist", async () => {
    const harness = createFakeProcessHarness();
    const controller = createWatchController(harness);

    await assert.rejects(async () => controller.activate("launcher"), (error) => error.statusCode === 404);
    await assert.rejects(async () => controller.activate("deploy"), (error) => error.statusCode === 404);
    assert.equal(harness.spawnCalls.length, 0);
});

test("WATCH BUILD чисто переключает единственный incremental watcher", async () => {
    const harness = createFakeProcessHarness();
    const completed = [];
    const controller = createWatchController(harness, {
        onBuildFinished: (actionId) => completed.push(actionId),
    });

    await controller.activate("sun-fly");
    assert.equal(harness.children.length, 1);
    assert.equal(controller.createState().activeActionId, "sun-fly");
    assert.equal(harness.spawnCalls[0].args.at(-1), "sun-fly");
    assert.equal(harness.spawnCalls[0].options.env.SOULMINE_WATCH_DEBOUNCE_MS, "450");

    emitWorkerEvent(harness.children[0], "ready");
    emitWorkerEvent(harness.children[0], "build-start");
    emitWorkerEvent(harness.children[0], "build-success");
    assert.equal(controller.createState().status, "watching");
    assert.equal(controller.createState().buildCount, 1);
    assert.deepEqual(completed, ["sun-fly"]);

    emitWorkerEvent(harness.children[0], "build-start");
    emitWorkerEvent(harness.children[0], "build-error");
    assert.equal(controller.createState().status, "error");
    assert.equal(controller.createState().pid, harness.children[0].pid, "ошибка компиляции не останавливает watcher");
    emitWorkerEvent(harness.children[0], "build-start");
    emitWorkerEvent(harness.children[0], "build-success");
    assert.equal(controller.createState().status, "watching");
    assert.equal(controller.createState().buildCount, 3);
    assert.deepEqual(completed, ["sun-fly", "sun-fly"]);

    await controller.activate("sun-fly");
    assert.equal(harness.children.length, 1, "повторное включение не создаёт второй процесс");

    await controller.activate("corn-flight");
    assert.equal(harness.children.length, 2);
    let switchedState = controller.createState();
    assert.equal(switchedState.activeActionId, "corn-flight");
    assert.equal(switchedState.buildCount, 0, "новая сцена не наследует счётчик предыдущего watcher");
    assert.equal(switchedState.candidates.find((candidate) => candidate.actionId === "sun-fly").buildCount, 3);
    assert.equal(switchedState.candidates.find((candidate) => candidate.actionId === "corn-flight").buildCount, 0);
    assert.equal(harness.maxAlive, 1, "новый watcher стартует только после close предыдущего");
    assert.deepEqual(harness.signals.map((entry) => entry.signal), ["SIGTERM"]);

    emitWorkerEvent(harness.children[1], "ready");
    emitWorkerEvent(harness.children[1], "build-start");
    emitWorkerEvent(harness.children[1], "build-success");
    switchedState = controller.createState();
    assert.equal(switchedState.lastBuildActionId, "corn-flight");
    assert.equal(switchedState.candidates.find((candidate) => candidate.actionId === "sun-fly").buildCount, 3);
    assert.equal(switchedState.candidates.find((candidate) => candidate.actionId === "corn-flight").buildCount, 1);

    await controller.stop();
    assert.equal(controller.createState().status, "stopped");
    assert.equal(controller.createState().activeActionId, null);
    assert.equal(harness.alive, 0);
});

test("одноразовая release-сборка и WATCH BUILD взаимно блокируют друг друга", async () => {
    const watchHarness = createFakeProcessHarness();
    const releaseHarness = createFakeProcessHarness();
    let releaseController = null;
    const watchController = createWatchController(watchHarness, {
        getActiveReleaseJob: () => releaseController?.activeActionId || null,
    });
    releaseController = new ReleaseBuildController({
        root: ROOT,
        manifest: loadReleaseBuildManifest(),
        sessionId: "release-test",
        spawnProcess: releaseHarness.spawnProcess.bind(releaseHarness),
        getBlockingJob: () => watchController.getBlockingJob(),
    });

    await watchController.activate("sun-fly");
    assert.throws(() => releaseController.run("corn-flight"), (error) => error.statusCode === 409);
    await watchController.stop();

    releaseController.run("corn-flight");
    await assert.rejects(watchController.activate("sun-fly"), (error) => error.statusCode === 409);
    assert.equal(watchHarness.children.length, 1, "заблокированная активация не создаёт новый watcher");
});
