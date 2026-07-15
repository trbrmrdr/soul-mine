export type HandTrackingStatus =
    | "IDLE"
    | "STARTING"
    | "RUNNING"
    | "STOPPED"
    | "UNSUPPORTED"
    | "ERROR";

export type HandednessLabel = "Left" | "Right" | string;

export type HandTrackingLandmark = Readonly<{
    x: number;
    y: number;
    z: number;
    visibility?: number;
    presence?: number;
}>;

export type HandTrackingHandedness = Readonly<{
    label: HandednessLabel;
    score: number;
    index: number;
}>;

export type TrackedHand = Readonly<{
    landmarks: ReadonlyArray<HandTrackingLandmark>;
    worldLandmarks: ReadonlyArray<HandTrackingLandmark>;
    handedness: HandTrackingHandedness;
}>;

/**
 * Результат одного законченного inference. Все массивы принадлежат runtime и
 * заморожены, поэтому потребители могут безопасно разделять snapshot в кадре.
 */
export type HandTrackingFrame = Readonly<{
    sequence: number;
    timestampMs: number;
    mediaTimeSeconds: number;
    sourceWidth: number;
    sourceHeight: number;
    mirrored: boolean;
    inferenceMs: number;
    hands: ReadonlyArray<TrackedHand>;
}>;

export const HAND_LANDMARK_COUNT = 21;

export const HAND_LANDMARK_CONNECTIONS: ReadonlyArray<Readonly<[number, number]>> = Object.freeze([
    Object.freeze([0, 1]) as Readonly<[number, number]>,
    Object.freeze([1, 2]) as Readonly<[number, number]>,
    Object.freeze([2, 3]) as Readonly<[number, number]>,
    Object.freeze([3, 4]) as Readonly<[number, number]>,
    Object.freeze([0, 5]) as Readonly<[number, number]>,
    Object.freeze([5, 6]) as Readonly<[number, number]>,
    Object.freeze([6, 7]) as Readonly<[number, number]>,
    Object.freeze([7, 8]) as Readonly<[number, number]>,
    Object.freeze([5, 9]) as Readonly<[number, number]>,
    Object.freeze([9, 10]) as Readonly<[number, number]>,
    Object.freeze([10, 11]) as Readonly<[number, number]>,
    Object.freeze([11, 12]) as Readonly<[number, number]>,
    Object.freeze([9, 13]) as Readonly<[number, number]>,
    Object.freeze([13, 14]) as Readonly<[number, number]>,
    Object.freeze([14, 15]) as Readonly<[number, number]>,
    Object.freeze([15, 16]) as Readonly<[number, number]>,
    Object.freeze([13, 17]) as Readonly<[number, number]>,
    Object.freeze([17, 18]) as Readonly<[number, number]>,
    Object.freeze([18, 19]) as Readonly<[number, number]>,
    Object.freeze([19, 20]) as Readonly<[number, number]>,
    Object.freeze([17, 0]) as Readonly<[number, number]>,
]);

