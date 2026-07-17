const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../../..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function createRuntimeHarness() {
    const listeners = new Map();
    const timers = new Map();
    const frames = [];
    let timerSequence = 0;

    const progressPath = { style: {} };
    const progressSvg = {
        attributes: new Map(),
        setAttribute(name, value) {
            this.attributes.set(name, String(value));
        },
    };
    const countNode = { textContent: "" };
    const resourcesNode = {
        children: [],
        textContent: "",
        appendChild(child) {
            this.children.push(child);
            return child;
        },
    };
    const selectorNodes = new Map([
        [".soulmine-loader-progress", progressPath],
        [".soulmine-loader-mark", progressSvg],
        [".soulmine-loader-count", countNode],
        [".soulmine-loader-resources", resourcesNode],
    ]);
    const layer = {
        id: "",
        dataset: {},
        style: {},
        innerHTML: "",
        querySelector(selector) {
            return selectorNodes.get(selector) || null;
        },
    };
    const documentElement = {
        child: null,
        appendChild(child) {
            this.child = child;
            return child;
        },
    };
    let createdRoot = false;
    const document = {
        readyState: "loading",
        documentElement,
        createElement(tagName) {
            if (!createdRoot && tagName === "div") {
                createdRoot = true;
                return layer;
            }
            return {
                tagName: String(tagName).toUpperCase(),
                className: "",
                textContent: "",
                title: "",
            };
        },
    };

    const window = {
        location: {
            href: "http://example.test/lab/",
            hostname: "example.test",
        },
        isSecureContext: false,
        setTimeout(callback, delay = 0) {
            const id = ++timerSequence;
            timers.set(id, { callback, delay: Number(delay) || 0 });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        },
        setInterval() {
            throw new Error("Loader must not create an independent progress interval");
        },
        clearInterval() {},
        requestAnimationFrame(callback) {
            frames.push(callback);
            return frames.length;
        },
        addEventListener(type, callback) {
            listeners.set(type, callback);
        },
    };

    const context = vm.createContext({
        console: { info() {}, warn() {}, error() {} },
        document,
        navigator: {},
        URL,
        window,
    });
    vm.runInContext(read("public/runtime/soulmine-loader.js"), context, {
        filename: "soulmine-loader.js",
    });

    return {
        layer,
        listeners,
        progressPath,
        progressSvg,
        window,
        flushFrames() {
            while (frames.length > 0) {
                frames.shift()(0);
            }
        },
        runTimer(delay) {
            const entry = [...timers.entries()].find(([, timer]) => timer.delay === delay);
            assert.ok(entry, `Expected a pending ${delay}ms timer`);
            timers.delete(entry[0]);
            entry[1].callback();
        },
    };
}

test("standalone loader проходит конечный critical → compact → ready lifecycle", () => {
    const harness = createRuntimeHarness();
    const loader = harness.window.SoulmineLoader;

    assert.equal(harness.layer.dataset.state, "critical");
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "0");

    harness.flushFrames();
    assert.equal(harness.layer.dataset.state, "compact");
    assert.equal(harness.layer.dataset.active, "true");

    harness.listeners.get("load")();
    assert.equal(harness.layer.dataset.state, "compact");
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "100");
    harness.runTimer(520);
    assert.equal(harness.layer.dataset.state, "ready");

    loader.backgroundStart("world-model", "world.glb");
    assert.equal(harness.layer.dataset.state, "compact");
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "0");
    loader.backgroundProgress("world-model", "world.glb", 0.5);
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "50");
    loader.backgroundDone("world-model");
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "100");
    harness.runTimer(520);
    assert.equal(harness.layer.dataset.state, "ready");

    loader.criticalStart("renderer", "renderer");
    assert.equal(harness.layer.dataset.state, "critical");
    loader.criticalProgress("renderer", "renderer", 0.25);
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "25");
    loader.criticalDone("renderer");
    assert.equal(harness.layer.dataset.state, "compact");
    assert.equal(harness.progressSvg.attributes.get("aria-valuenow"), "100");
    harness.runTimer(520);
    assert.equal(loader.getStatus().viewState, "ready");
});

test("standalone infinity использует только фактический процент без runner", () => {
    const script = read("public/runtime/soulmine-loader.js");
    const style = read("public/runtime/soulmine-loader.css");

    assert.doesNotMatch(script, /setInterval|gentlyAdvanceProgress/);
    assert.doesNotMatch(style, /soulmine-loader-travel|animation:\s*[^;]*infinite/);
    assert.match(script, /strokeDasharray = filled\.toFixed\(2\)/);
    assert.match(script, /strokeDashoffset = state\.progress >= 0\.999/);
    assert.match(style, /stroke-dasharray 360ms/);
    assert.match(style, /stroke-dashoffset 360ms/);
});

test("launcher loader не добавляет второй blocking fade поверх scene transition", () => {
    const launcher = read("src/index.ts");
    const style = read("styles/loader.scss");
    const show = launcher.indexOf("function showProjectLoader(");
    const compact = launcher.indexOf("function enterProjectLoaderCompact(", show);
    const hide = launcher.indexOf("async function hideProjectLoader(", compact);
    const settle = launcher.indexOf("PROJECT_LOADER_PROGRESS_SETTLE_MS", hide);
    const ready = launcher.indexOf('setProjectLoaderState("ready")', hide);

    assert.match(launcher, /previousProject \? "compact" : "critical"/);
    assert.match(launcher, /void enterProjectLoaderCompact\(\)/);
    assert.ok(show >= 0 && compact > show && hide > compact);
    assert.ok(settle > hide && ready > hide);
    assert.doesNotMatch(launcher, /classList\.add\("hide"\)/);
    assert.doesNotMatch(style, /@keyframes\s+hide|\.hide\s*\{/);
    assert.match(style, /#loader\[data-state="compact"\]/);
    assert.match(style, /#loader\[data-state="ready"\]/);
});
