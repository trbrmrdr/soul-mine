export type LauncherOutboundHandle = {
    finished: Promise<unknown>;
};

export type LauncherTransitionTimelineOptions<
    TTarget,
    TOutbound extends LauncherOutboundHandle = LauncherOutboundHandle,
> = {
    startOutbound: () => TOutbound;
    waitForTarget: () => Promise<TTarget> | TTarget;
    waitForMinimumCover: () => Promise<unknown> | unknown;
    finishInbound: (target: TTarget, outbound: TOutbound) => Promise<unknown> | unknown;
    prepareLive: (target: TTarget, outbound: TOutbound) => Promise<unknown> | unknown;
    handoffToLive: (target: TTarget, outbound: TOutbound) => Promise<unknown> | unknown;
};

/**
 * Запускает исходящую фазу и ожидание B одновременно. Последующие стадии
 * намеренно последовательны: frozen B, первый подтверждённый live-frame и Fade.
 */
export async function runLauncherTransitionTimeline<
    TTarget,
    TOutbound extends LauncherOutboundHandle = LauncherOutboundHandle,
>(
    options: LauncherTransitionTimelineOptions<TTarget, TOutbound>,
) {
    const outbound = options.startOutbound();
    const targetReady = options.waitForTarget();
    await outbound.finished;
    const coverReady = options.waitForMinimumCover();
    const [, target] = await Promise.all([coverReady, targetReady]);
    await options.finishInbound(target, outbound);
    await options.prepareLive(target, outbound);
    await options.handoffToLive(target, outbound);
    return target;
}
