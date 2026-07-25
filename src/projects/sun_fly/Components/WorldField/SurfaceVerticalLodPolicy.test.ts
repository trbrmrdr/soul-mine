import {
    createSurfaceVerticalLodConfig,
    resolveSurfaceVerticalLod,
    surfaceVerticalDistanceCells,
    type SurfaceVerticalLod,
} from "./SurfaceVerticalLodPolicy";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

const CELL = 5;

// ── B.4: вертикальная метрика — |дистанция|, а не «высота над поверхностью» ──
function testDistanceMetricIsSymmetric() {
    const surfaceY = 12.3;
    // Камера сверху и снизу на одной дистанции даёт одно значение в клетках.
    for (const distance of [0, 1, 7.5, 30, 74.9, 75.1, 200.5]) {
        const above = surfaceVerticalDistanceCells(surfaceY + distance, surfaceY, CELL);
        const below = surfaceVerticalDistanceCells(surfaceY - distance, surfaceY, CELL);
        assert(Math.abs(above - below) < 1e-9,
            `distance metric must be symmetric at ${distance} wu`);
        assert(Math.abs(above - distance / CELL) < 1e-9,
            `distance in cells = |D| / cellSize at ${distance} wu`);
    }
}

// ── tier(D) === tier(−D) для порогов и внутри полосы гистерезиса ─────────────
function testTierSymmetryAcrossSurface() {
    const config = { ...createSurfaceVerticalLodConfig(), enabled: true };
    const surfaceY = 40;
    // Дистанции в клетках вокруг factory-порогов 6/15/40 и границ гистерезиса
    // (0.35): точные границы, чуть внутри/снаружи, глубоко в каждой зоне.
    const distancesCells = [
        0, 3, 5.6, 5.9, 6, 6.2, 6.4, 10,
        14.6, 14.9, 15, 15.4, 25,
        39.6, 40, 40.4, 60,
    ];
    for (const distanceCells of distancesCells) {
        const distanceWorld = distanceCells * CELL;
        // Свежий resolve с одинакового прежнего tier для обеих сторон.
        for (const previous of ["near", "fit", "far", "off"] as SurfaceVerticalLod[]) {
            const tierAbove = resolveSurfaceVerticalLod(
                surfaceVerticalDistanceCells(surfaceY + distanceWorld, surfaceY, CELL),
                previous,
                config,
            );
            const tierBelow = resolveSurfaceVerticalLod(
                surfaceVerticalDistanceCells(surfaceY - distanceWorld, surfaceY, CELL),
                previous,
                config,
            );
            assertEqual(tierBelow, tierAbove,
                `tier(D) === tier(−D) at ${distanceCells} cells from previous=${previous}`);
        }
    }
}

// ── Гистерезис сохраняется: пороги по |D| с прежним Schmitt-поведением ───────
function testHysteresisOnDistance() {
    const config = { ...createSurfaceVerticalLodConfig(), enabled: true };
    // Подъём чуть за near_end (6 + 0.2 < 6 + 0.35) — tier остаётся near.
    assertEqual(resolveSurfaceVerticalLod(6.2, "near", config), "near",
        "inside hysteresis band keeps the previous tier");
    // За полосой гистерезиса — переключение.
    assertEqual(resolveSurfaceVerticalLod(6.4, "near", config), "fit",
        "beyond hysteresis switches the tier");
    // Симметрично из-под поверхности (та же |D| в клетках) — то же поведение.
    assertEqual(
        resolveSurfaceVerticalLod(
            surfaceVerticalDistanceCells(-6.2 * CELL, 0, CELL),
            "near",
            config,
        ),
        "near",
        "hysteresis works identically below the surface",
    );
}

testDistanceMetricIsSymmetric();
testTierSymmetryAcrossSurface();
testHysteresisOnDistance();

console.log("SurfaceVerticalLodPolicy distance metric tests passed");
