import * as THREE from "three";

export type HeroLabReconstructedQuadTopology = {
    sourceIds: Int32Array;
    cardCount: number;
    pairedTriangles: number;
};

export type HeroLabStripCardComponent = {
    sourceIds: number[];
    triangles: number;
};

type TriangleRecord = {
    occurrences: [number, number, number];
    keys: [string, string, string];
};

type SharedEdge = {
    triangles: number[];
    fromOccurrence: number;
    toOccurrence: number;
};

/**
 * GLTF mode TRIANGLE_STRIP is expanded by GLTFLoader into an ordinary triangle
 * list. Degenerate triangles remain as separators between the short ribbon
 * strips used for Cheetah fur. Splitting at those separators restores the
 * authored card/strand boundaries (usually 4 triangles / 6 vertices).
 */
export function collectExpandedTriangleStripCardRuns(
    sourceIds: ArrayLike<number>,
): HeroLabStripCardComponent[] | null {
    const runs: HeroLabStripCardComponent[] = [];
    let currentIds = new Set<number>();
    let currentTriangles = 0;
    let degenerateTriangles = 0;
    let nonDegenerateTriangles = 0;
    const flush = () => {
        if (currentTriangles > 0) {
            runs.push({
                sourceIds: [...currentIds],
                triangles: currentTriangles,
            });
        }
        currentIds = new Set<number>();
        currentTriangles = 0;
    };

    for (let i = 0; i + 2 < sourceIds.length; i += 3) {
        const a = Number(sourceIds[i]);
        const b = Number(sourceIds[i + 1]);
        const c = Number(sourceIds[i + 2]);
        if (a === b || a === c || b === c) {
            degenerateTriangles++;
            flush();
            continue;
        }
        nonDegenerateTriangles++;
        currentTriangles++;
        currentIds.add(a);
        currentIds.add(b);
        currentIds.add(c);
    }
    flush();

    if (runs.length === 0 || degenerateTriangles < Math.max(4, nonDegenerateTriangles * 0.15)) {
        return null;
    }
    const shortRibbonRuns = runs.reduce(
        (sum, run) => sum + (run.triangles <= 8 ? 1 : 0),
        0,
    );
    return shortRibbonRuns / runs.length >= 0.8 ? runs : null;
}

/**
 * Rebuilds disconnected quad-card connectivity for a non-indexed triangle
 * stream. The two triangles of a card share their diagonal in position space;
 * pairing by that edge is stable even when the triangles are not consecutive.
 *
 * Every unmatched occurrence keeps a unique source id. A matched pair gets
 * four private source ids, so cards which touch at their roots cannot merge
 * into one large connected component.
 */
export function reconstructNonIndexedQuadSourceIds(
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
): HeroLabReconstructedQuadTopology {
    const count = position.count;
    const sourceIds = new Int32Array(count);
    for (let occurrence = 0; occurrence < count; occurrence++) {
        sourceIds[occurrence] = occurrence;
    }

    const triangles: Array<TriangleRecord | null> = [];
    const edges = new Map<string, SharedEdge>();
    for (let occurrence = 0; occurrence + 2 < count; occurrence += 3) {
        const triangleIndex = triangles.length;
        const occurrences: [number, number, number] = [
            occurrence,
            occurrence + 1,
            occurrence + 2,
        ];
        const keys: [string, string, string] = [
            positionKey(position, occurrence),
            positionKey(position, occurrence + 1),
            positionKey(position, occurrence + 2),
        ];
        if (new Set(keys).size !== 3) {
            triangles.push(null);
            continue;
        }
        triangles.push({ occurrences, keys });
        addEdge(edges, keys[0], keys[1], occurrences[0], occurrences[1], triangleIndex);
        addEdge(edges, keys[1], keys[2], occurrences[1], occurrences[2], triangleIndex);
        addEdge(edges, keys[2], keys[0], occurrences[2], occurrences[0], triangleIndex);
    }

    const candidates = [...edges.values()]
        .filter((edge) => edge.triangles.length === 2)
        .map((edge) => {
            const first = triangles[edge.triangles[0]];
            const second = triangles[edge.triangles[1]];
            const distinctPositions = first && second
                ? new Set([...first.keys, ...second.keys]).size
                : 0;
            return {
                ...edge,
                distinctPositions,
                lengthSq: occurrenceDistanceSq(
                    position,
                    edge.fromOccurrence,
                    edge.toOccurrence,
                ),
            };
        })
        .filter((candidate) => candidate.distinctPositions === 4)
        // A card diagonal is longer than either short attachment edge. This
        // also keeps pairing deterministic when several cards share a root.
        .sort((a, b) => (
            b.lengthSq - a.lengthSq
            || a.triangles[0] - b.triangles[0]
            || a.triangles[1] - b.triangles[1]
        ));

    const usedTriangles = new Set<number>();
    let nextSourceId = count;
    let cardCount = 0;
    candidates.forEach((candidate) => {
        const [firstIndex, secondIndex] = candidate.triangles;
        if (usedTriangles.has(firstIndex) || usedTriangles.has(secondIndex)) return;
        const first = triangles[firstIndex];
        const second = triangles[secondIndex];
        if (!first || !second) return;

        const idsByPosition = new Map<string, number>();
        [...first.keys, ...second.keys].forEach((key) => {
            if (!idsByPosition.has(key)) idsByPosition.set(key, nextSourceId++);
        });
        [first, second].forEach((triangle) => {
            triangle.occurrences.forEach((occurrence, index) => {
                sourceIds[occurrence] = idsByPosition.get(triangle.keys[index])!;
            });
        });
        usedTriangles.add(firstIndex);
        usedTriangles.add(secondIndex);
        cardCount++;
    });

    return {
        sourceIds,
        cardCount,
        pairedTriangles: usedTriangles.size,
    };
}

function addEdge(
    edges: Map<string, SharedEdge>,
    fromKey: string,
    toKey: string,
    fromOccurrence: number,
    toOccurrence: number,
    triangleIndex: number,
) {
    const key = fromKey < toKey
        ? `${fromKey}\u001f${toKey}`
        : `${toKey}\u001f${fromKey}`;
    const edge = edges.get(key);
    if (edge) {
        edge.triangles.push(triangleIndex);
        return;
    }
    edges.set(key, {
        triangles: [triangleIndex],
        fromOccurrence,
        toOccurrence,
    });
}

function positionKey(
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    occurrence: number,
) {
    return [
        quantize(position.getX(occurrence)),
        quantize(position.getY(occurrence)),
        quantize(position.getZ(occurrence)),
    ].join("|");
}

function occurrenceDistanceSq(
    position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    from: number,
    to: number,
) {
    const x = position.getX(from) - position.getX(to);
    const y = position.getY(from) - position.getY(to);
    const z = position.getZ(from) - position.getZ(to);
    return x * x + y * y + z * z;
}

function quantize(value: number) {
    return Math.round(value * 100000);
}
