import { planWorldFieldWindow, reconcileWorldFieldWindow } from "./WorldFieldWindowReuse";

function assert(condition: boolean, label: string) {
    if (!condition) throw new Error(label);
}

const windowSize = 5;
const chunkSize = 10;
const getKey = (x: number, z: number) => `${x}:${z}`;
const getWindowCoords = (fieldX: number, fieldZ: number) => {
    const centerX = Math.round(fieldX / chunkSize);
    const centerZ = Math.round(fieldZ / chunkSize);
    const radius = Math.floor(windowSize * 0.5);
    const coords: Array<{ chunkX: number; chunkZ: number }> = [];
    for (let z = -radius; z <= radius; z++) {
        for (let x = -radius; x <= radius; x++) {
            coords.push({ chunkX: centerX + x, chunkZ: centerZ + z });
        }
    }
    return { centerX, centerZ, coords };
};

type Cell = { readonly key: string; readonly generation: number };
let generation = 0;
const build = (x: number, z: number): Cell => ({
    key: getKey(x, z),
    generation: ++generation,
});

function reconcile(previous: ReadonlyMap<string, Cell>, centerX: number, centerZ: number) {
    const layout = getWindowCoords(centerX, centerZ);
    return reconcileWorldFieldWindow(
        previous,
        layout.coords,
        true,
        getKey,
        build,
    );
}

const initial = reconcile(new Map(), 0, 0);
assert(initial.enteringCount === 25, "initial window builds every cell");

const crossedXLayout = getWindowCoords(10, 0);
const purePlan = planWorldFieldWindow(initial.active, crossedXLayout.coords, true, getKey);
assert(purePlan.retained.size === 20, "pure plan retains overlap without build");
assert(purePlan.entering.length === 5, "pure plan reports one entering row");
assert(purePlan.leaving.size === 5, "pure plan reports one leaving row");
purePlan.retained.forEach((cell, key) => {
    assert(initial.active.get(key) === cell, `pure plan keeps canonical identity ${key}`);
});
purePlan.entering.forEach(coord => {
    assert(!initial.active.has(getKey(coord.chunkX, coord.chunkZ)), "entering cell has no relabelled previous chunk");
});

const invalidatedPlan = planWorldFieldWindow(initial.active, crossedXLayout.coords, false, getKey);
assert(invalidatedPlan.retained.size === 0, "data revision invalidates retained chunks");
assert(invalidatedPlan.entering.length === 25, "data revision requests every desired chunk");
assert(invalidatedPlan.leaving.size === 25, "data revision retires every previous chunk");

// Continuous movement inside the same centered cell does not change topology.
const sameCellLayoutA = getWindowCoords(1, -2);
const sameCellLayoutB = getWindowCoords(4.9, -4.9);
assert(
    sameCellLayoutA.centerX === sameCellLayoutB.centerX
    && sameCellLayoutA.centerZ === sameCellLayoutB.centerZ,
    "within-cell center is stable",
);
const generationBeforeSameCell = generation;
const sameCell = reconcile(initial.active, 4.9, -4.9);
assert(sameCell.retainedCount === 25, "within-cell reconcile retains full topology");
assert(sameCell.enteringCount === 0, "within-cell reconcile builds no records");
assert(sameCell.leavingCount === 0, "within-cell reconcile retires no records");
assert(generation === generationBeforeSameCell, "within-cell movement performs no build");

const crossedX = reconcile(initial.active, 10, 0);
assert(crossedX.retainedCount === 20, "one X boundary retains N*(N-1)");
assert(crossedX.enteringCount === 5, "one X boundary enters one row");
assert(crossedX.leavingCount === 5, "one X boundary leaves one row");
crossedX.active.forEach((cell, key) => {
    const previous = initial.active.get(key);
    if (previous) assert(previous === cell, `retained identity ${key}`);
});

let fiveCellWindow = initial.active;
for (let cellX = 1; cellX <= 5; cellX++) {
    const next = reconcile(fiveCellWindow, cellX * chunkSize, 0);
    assert(next.retainedCount === 20, `cell ${cellX} retains overlap`);
    assert(next.enteringCount === 5, `cell ${cellX} enters one row`);
    assert(next.leavingCount === 5, `cell ${cellX} leaves one row`);
    fiveCellWindow = next.active;
}
assert(fiveCellWindow.size === 25, "five-cell travel keeps bounded window");
assert(
    new Set(Array.from(fiveCellWindow.values()).map(cell => cell.key)).size === 25,
    "stable keys remain unique after five cells",
);

console.log("WorldField window reuse tests passed");
