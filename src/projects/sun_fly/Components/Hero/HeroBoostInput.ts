export const shouldStartBoostFromExplicitInput = (
    inputChanged: boolean,
    reverseBrake: boolean,
) => inputChanged && !reverseBrake;

export const shouldStartBoostFromForwardDoubleTap = (
    inputChanged: boolean,
    pressTime: number,
    previousPressTime: number,
    doubleTapMs: number,
    reverseBrake: boolean,
) => inputChanged
    && !reverseBrake
    && pressTime - previousPressTime <= Math.max(0, doubleTapMs);
