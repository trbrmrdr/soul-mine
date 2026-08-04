import { shouldReplaceWorldFieldPendingWindow } from "./WorldFieldPendingWindowPolicy";

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

const stableRequest = {
    hasPendingWindow: true,
    force: false,
    pendingGenerationFingerprint: "terrain-a",
    nextGenerationFingerprint: "terrain-a",
    requestedTravelRevision: 4,
    focusTravelRevision: 4,
};

assert(
    !shouldReplaceWorldFieldPendingWindow(stableRequest),
    "continuous focus motion must finish the current atomic window",
);
assert(
    shouldReplaceWorldFieldPendingWindow({ ...stableRequest, hasPendingWindow: false }),
    "an idle scheduler must request the latest focus window",
);
assert(
    shouldReplaceWorldFieldPendingWindow({ ...stableRequest, force: true }),
    "an explicit rebuild must replace the pending window",
);
assert(
    shouldReplaceWorldFieldPendingWindow({
        ...stableRequest,
        nextGenerationFingerprint: "terrain-b",
    }),
    "a content revision must replace stale generation work",
);
assert(
    shouldReplaceWorldFieldPendingWindow({
        ...stableRequest,
        focusTravelRevision: stableRequest.focusTravelRevision + 1,
    }),
    "teleport, reset, mode conversion, or rebase must replace stale travel work",
);

console.log("WorldField pending-window policy tests passed");

