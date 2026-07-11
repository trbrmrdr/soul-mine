// Dev-шим для headless-проверок (?forceRaf=1): скрытая вкладка замораживает
// requestAnimationFrame, BaseApp дополнительно паузит рендер по
// visibilityState/hasFocus, а таймеры окна Chrome троттлит до ~1/с. Шим ведёт
// rAF от Worker-тикера (воркеры не троттлятся) и маскирует вкладку под
// видимую/сфокусированную. Только для снятия camera trace; без query-параметра
// ни на что не влияет.
export function installDevRafShimFromQuery() {
    if (typeof window === "undefined") return;
    if (!window.location.search.includes("forceRaf=1")) return;

    let nextHandle = 1;
    const handles = new Map<number, FrameRequestCallback>();

    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
        const handle = nextHandle++;
        handles.set(handle, cb);
        return handle;
    };
    window.cancelAnimationFrame = (handle: number) => {
        handles.delete(handle);
    };

    const workerSrc = "setInterval(function(){ postMessage(0); }, 16);";
    const worker = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: "text/javascript" })));
    worker.onmessage = () => {
        if (handles.size === 0) return;
        const pending = Array.from(handles.values());
        handles.clear();
        const now = performance.now();
        for (const cb of pending) cb(now);
    };

    document.hasFocus = () => true;
    try {
        Object.defineProperty(document, "visibilityState", {
            get: () => "visible",
            configurable: true,
        });
    } catch (_e) { /* не критично: BaseApp увидит hidden и запаузится */ }
}
