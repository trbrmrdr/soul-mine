function clamp01(value: number) {
    return Math.max(0, Math.min(1, value));
}

export type Curve4 = [number, number, number, number];

export const CURVE_PRESETS = {
    ease_in_out: [0.42, 0.0, 0.58, 1.0] as Curve4,
    ease_out: [0.00, 0.0, 0.58, 1.0] as Curve4,
    ease_in: [0.42, 0.0, 1.00, 1.0] as Curve4,
    linear: [0.00, 0.0, 1.00, 1.0] as Curve4,
    jump_arc: [0.20, 0.8, 0.22, 1.0] as Curve4,
    dive_arc: [0.35, 0.0, 0.75, 1.0] as Curve4,
} as const;

export type CurvePresetName = keyof typeof CURVE_PRESETS | "custom";

function cubicPoint(p0: number, p1: number, p2: number, p3: number, t: number) {
    const omt = 1 - t;
    return (omt * omt * omt * p0)
        + (3 * omt * omt * t * p1)
        + (3 * omt * t * t * p2)
        + (t * t * t * p3);
}

function solveTForX(x: number, curve: Curve4) {
    const x1 = clamp01(curve[0]);
    const x2 = clamp01(curve[2]);

    // Допуск обязан быть много меньше покадрового шага по кривой (~1e-3 при
    // мировых масштабах героя): грубый ранний выход давал ±10% шума скорости
    // на каждом кадре у потребителей evalCurve (прыжок, dive, air lift).
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 48; i++) {
        const tx = cubicPoint(0, x1, x2, 1, t);
        if (Math.abs(tx - x) <= 0.0000001) {
            return t;
        }
        if (tx < x) {
            lo = t;
        } else {
            hi = t;
        }
        t = (lo + hi) * 0.5;
    }
    return t;
}

export function evalCurve(curve: Curve4, t01: number) {
    const x = clamp01(t01);
    const y1 = clamp01(curve[1]);
    const y2 = clamp01(curve[3]);
    const solvedT = solveTForX(x, curve);
    return clamp01(cubicPoint(0, y1, y2, 1, solvedT));
}

export function cloneCurve(curve: Curve4): Curve4 {
    return [curve[0], curve[1], curve[2], curve[3]];
}

export function curveFromUnknown(value: unknown, fallback: Curve4): Curve4 {
    if (Array.isArray(value) && value.length >= 4) {
        const x1 = Number(value[0]);
        const y1 = Number(value[1]);
        const x2 = Number(value[2]);
        const y2 = Number(value[3]);
        if ([x1, y1, x2, y2].every((it) => Number.isFinite(it))) {
            return [x1, y1, x2, y2];
        }
    }

    if (value && typeof value === "object") {
        const obj = value as any;
        if (typeof obj.toObject === "function") {
            return curveFromUnknown(obj.toObject(), fallback);
        }
        const x1 = Number(obj.x1);
        const y1 = Number(obj.y1);
        const x2 = Number(obj.x2);
        const y2 = Number(obj.y2);
        if ([x1, y1, x2, y2].every((it) => Number.isFinite(it))) {
            return [x1, y1, x2, y2];
        }
    }

    return cloneCurve(fallback);
}
