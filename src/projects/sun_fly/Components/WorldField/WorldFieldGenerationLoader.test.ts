import {
    WorldFieldGenerationLoader,
    type WorldFieldGenerationLoaderApi,
} from "./WorldFieldGenerationLoader";

const assert = (condition: unknown, message: string) => {
    if (!condition) throw new Error(message);
};

type Call = { kind: "start" | "progress" | "done"; id: string; value?: number };
const lastCall = (items: readonly Call[]) => items[items.length - 1];
const calls: Call[] = [];
const api: WorldFieldGenerationLoaderApi = {
    backgroundStart: (id) => calls.push({ kind: "start", id }),
    backgroundProgress: (id, _label, value) => calls.push({ kind: "progress", id, value }),
    backgroundDone: (id) => calls.push({ kind: "done", id }),
};
const loader = new WorldFieldGenerationLoader({
    taskId: "test.world-generation",
    getApi: () => api,
});

loader.update({ revision: 1, pending: 0, completed: 0, total: 0 });
assert(calls.length === 0, "empty queue must not register a loader task");

loader.update({ revision: 1, pending: 3, completed: 1, total: 4 });
assert(loader.active, "non-empty queue must start its lifecycle");
assert(calls[0]?.kind === "start", "non-empty queue must call backgroundStart first");
assert(calls[1]?.kind === "progress" && calls[1].value === 0.25,
    "initial progress must be published");

const callsBeforeRegression = calls.length;
loader.update({ revision: 1, pending: 3, completed: 0, total: 4 });
assert(loader.progress === 0.25, "progress must not regress within a revision");
assert(calls.length === callsBeforeRegression, "regressive progress must not be republished");

loader.update({ revision: 1, pending: 2, completed: 2, total: 4 });
assert(loader.progress === 0.5, "advancing progress must be retained");
assert(lastCall(calls)?.kind === "progress" && lastCall(calls)?.value === 0.5,
    "advancing progress must be published");

loader.update({ revision: 2, pending: 5, completed: 0, total: 5 });
const revisionTail = calls.slice(-3);
assert(revisionTail[0]?.kind === "done"
    && revisionTail[1]?.kind === "start"
    && revisionTail[2]?.kind === "progress",
    "revision replacement must finish and restart the same lifecycle without leaking");
assert(revisionTail.every(call => call.id === "test.world-generation"),
    "revision replacement must retain one stable task id");
assert(loader.progress === 0, "a new revision may restart progress at zero");

loader.update({ revision: 2, pending: 0, completed: 5, total: 5 });
assert(lastCall(calls)?.kind === "done", "empty queue must call backgroundDone");
const callsAfterEmpty = calls.length;
loader.disable();
assert(calls.length === callsAfterEmpty, "repeated finish must not leak duplicate done calls");

loader.update({ revision: 3, pending: 1, completed: 0, total: 1 });
loader.update({ revision: 3, pending: 1, completed: 0, total: 1, enabled: false });
assert(lastCall(calls)?.kind === "done", "disabled generation must finish its loader task");

loader.update({ revision: 4, pending: 1, completed: 0, total: 1 });
loader.dispose();
assert(lastCall(calls)?.kind === "done", "dispose must finish its loader task");
const callsAfterDispose = calls.length;
loader.update({ revision: 5, pending: 1, completed: 0, total: 1 });
assert(calls.length === callsAfterDispose, "disposed adapter must ignore later updates");

const noApiLoader = new WorldFieldGenerationLoader({ getApi: () => undefined });
noApiLoader.update({ revision: "no-api", pending: 1, completed: 0, total: 1 });
noApiLoader.update({ revision: "no-api", pending: 0, completed: 1, total: 1 });
noApiLoader.dispose();

const throwingLoader = new WorldFieldGenerationLoader({
    getApi: () => ({
        backgroundStart: () => { throw new Error("start failed"); },
        backgroundProgress: () => { throw new Error("progress failed"); },
        backgroundDone: () => { throw new Error("done failed"); },
    }),
});
throwingLoader.update({ revision: "throwing", pending: 1, completed: 0, total: 1 });
throwingLoader.disable();

const lateCalls: Call[] = [];
let lateApi: WorldFieldGenerationLoaderApi | undefined;
const lateLoader = new WorldFieldGenerationLoader({ getApi: () => lateApi });
lateLoader.update({ revision: "late", pending: 2, completed: 0, total: 2 });
lateApi = {
    backgroundStart: (id) => lateCalls.push({ kind: "start", id }),
    backgroundProgress: (id, _label, value) => lateCalls.push({ kind: "progress", id, value }),
    backgroundDone: (id) => lateCalls.push({ kind: "done", id }),
};
lateLoader.update({ revision: "late", pending: 1, completed: 1, total: 2 });
assert(lateCalls[0]?.kind === "start" && lateCalls[1]?.value === 0,
    "late loader installation must attach without creating another lifecycle");
assert(lateCalls[2]?.kind === "progress" && lateCalls[2]?.value === 0.5,
    "late loader installation must publish current monotonic progress");
lateLoader.dispose();
assert(lastCall(lateCalls)?.kind === "done", "late-attached task must finish normally");

console.log("WorldField generation loader tests passed");
