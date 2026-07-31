import { DebugMapInteractionController } from "./DebugMapInteractionController";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

type Listener = (event: any) => void;

class FakeEventTarget {
    private readonly _listeners = new Map<string, Set<Listener>>();

    addEventListener(type: string, listener: Listener) {
        let listeners = this._listeners.get(type);
        if (!listeners) {
            listeners = new Set();
            this._listeners.set(type, listeners);
        }
        listeners.add(listener);
    }

    removeEventListener(type: string, listener: Listener) {
        this._listeners.get(type)?.delete(listener);
    }

    dispatch(type: string, event: any) {
        this._listeners.get(type)?.forEach(listener => listener(event));
    }
}

class FakeElement extends FakeEventTarget {
    readonly dataset: Record<string, string> = {};
    private readonly _captures = new Set<number>();
    body: FakeElement | null = null;
    panel: FakeElement | null = null;

    closest(selector: string) {
        if (selector === ".sun-fly-debug-map-body") return this.body;
        if (selector === ".sun-fly-debug-map-panel") return this.panel;
        return null;
    }

    getBoundingClientRect() {
        return { width: 200, height: 200 };
    }

    setPointerCapture(pointerId: number) {
        this._captures.add(pointerId);
    }

    hasPointerCapture(pointerId: number) {
        return this._captures.has(pointerId);
    }

    releasePointerCapture(pointerId: number) {
        this._captures.delete(pointerId);
    }
}

function pointerEvent(
    target: FakeElement,
    pointerId: number,
    clientX: number,
    clientY: number,
) {
    return {
        target,
        pointerId,
        pointerType: "mouse",
        button: 0,
        clientX,
        clientY,
        preventDefault() {},
        stopPropagation() {},
    };
}

const fakeWindow = new FakeEventTarget();
const fakeDocument = new FakeEventTarget() as FakeEventTarget & { hidden: boolean };
fakeDocument.hidden = false;
(globalThis as any).window = fakeWindow;
(globalThis as any).document = fakeDocument;
(globalThis as any).Element = FakeElement;

const stack = new FakeElement();
const body = new FakeElement();
const panel = new FakeElement();
body.body = body;
body.panel = panel;
panel.dataset.coordinateSpace = "world-xz";

let travelActive = false;
let queuedDistance = 0;
let cancelCount = 0;

const controller = new DebugMapInteractionController({
    element: stack as unknown as HTMLElement,
    getTool: () => "travel",
    getWorldSize: () => 20,
    getZoom: () => 1,
    setZoom: () => {},
    panMap: () => {},
    queueTravel: (x, z) => {
        queuedDistance += Math.hypot(x, z);
    },
    setTravelActive: active => {
        travelActive = active;
    },
    cancelTravelPending: () => {
        cancelCount += 1;
    },
    commitView: () => {},
});

stack.dispatch("pointerdown", pointerEvent(body, 7, 10, 10));
stack.dispatch("pointermove", pointerEvent(body, 7, 40, 10));

assert(travelActive, "travel pointer becomes active");
assert(queuedDistance > 0, "pointer movement queues travel");
assert(stack.hasPointerCapture(7), "stack owns pointer capture before release");

fakeWindow.dispatch("pointerup", pointerEvent(body, 7, 40, 10));

assert(cancelCount === 1, "window release explicitly cancels pending travel");
assert(!travelActive, "window release clears active travel state");
assert(!stack.hasPointerCapture(7), "window release clears pointer capture");

controller.cancel();
assert(cancelCount === 2, "neutral controller cancel remains an idempotent terminal");

controller.dispose();

console.log("DebugMapInteractionController tests passed");
