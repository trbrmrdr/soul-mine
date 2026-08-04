export type WorldFieldPendingWindowPolicyInput = {
    readonly hasPendingWindow: boolean;
    readonly force: boolean;
    readonly pendingGenerationFingerprint: string;
    readonly nextGenerationFingerprint: string;
    readonly requestedTravelRevision: number;
    readonly focusTravelRevision: number;
};

/**
 * Continuous focus-cell motion is coalesced while an atomic data window is in
 * flight. Replacing that request every cell can live-lock slower devices: the
 * entering shell never completes, so production keeps publishing the old
 * window. Content changes and explicit travel discontinuities still replace
 * the request immediately.
 */
export function shouldReplaceWorldFieldPendingWindow(
    input: WorldFieldPendingWindowPolicyInput,
) {
    if (!input.hasPendingWindow) return true;
    if (input.force) return true;
    if (input.pendingGenerationFingerprint !== input.nextGenerationFingerprint) return true;
    return input.requestedTravelRevision !== input.focusTravelRevision;
}

