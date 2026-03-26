import * as THREE from "three";
import { Vector2 } from "three";
import PlaneGeometry from "../../../../helper/PLaneGeometry";

export type CustomPlaneTransitionEdge = "left" | "right" | "top" | "bottom";

type CustomPlaneGeometryOptions = {
    chunkSize: number;
    resolution: number;
    denseResolution?: number;
    transitionEdge?: CustomPlaneTransitionEdge | null;
};

export class CustomPlaneGeometry extends THREE.BufferGeometry {
    readonly normalStep: Vector2;

    constructor(options: CustomPlaneGeometryOptions) {
        super();

        const chunkSize = Math.max(1, Number(options.chunkSize) || 1);
        const resolution = Math.max(1, Math.floor(options.resolution));
        const denseResolution = Math.max(resolution, Math.floor(options.denseResolution ?? resolution));
        const transitionEdge = options.transitionEdge ?? null;

        const sourceGeometry = transitionEdge && denseResolution !== resolution
            ? CustomPlaneGeometry.createTransitionSectorGeometry(chunkSize, resolution, denseResolution, transitionEdge)
            : new PlaneGeometry(chunkSize, chunkSize, resolution, resolution, true);

        this.copy(sourceGeometry);
        this.normalStep = transitionEdge && denseResolution !== resolution
            ? CustomPlaneGeometry.getTransitionNormalStep(chunkSize, resolution, denseResolution, transitionEdge)
            : CustomPlaneGeometry.getRegularNormalStep(chunkSize, resolution);

        sourceGeometry.dispose();
    }

    static getTransitionEdge(x: number, z: number) {
        if (x === 1 && z === 0) return "left" as const;
        if (x === -1 && z === 0) return "right" as const;
        if (x === 0 && z === 1) return "bottom" as const;
        if (x === 0 && z === -1) return "top" as const;
        return null;
    }

    static getRegularNormalStep(chunkSize: number, resolution: number) {
        const step = chunkSize / Math.max(1, resolution);
        return new Vector2(step, step);
    }

    private static getTransitionNormalStep(
        chunkSize: number,
        resolution: number,
        denseResolution: number,
        edge: CustomPlaneTransitionEdge,
    ) {
        const centerStep = chunkSize / Math.max(1, denseResolution);
        const outerStep = chunkSize / Math.max(1, resolution);

        if (edge === "left" || edge === "right") {
            return new Vector2(Math.min(centerStep, outerStep), outerStep);
        }

        return new Vector2(outerStep, Math.min(centerStep, outerStep));
    }

    private static transformTransitionPoint(x: number, z: number, edge: CustomPlaneTransitionEdge) {
        if (edge === "right") return { x: -x, z };
        if (edge === "top") return { x: z, z: -x };
        if (edge === "bottom") return { x: -z, z: x };
        return { x, z };
    }

    private static needsFlipWinding(edge: CustomPlaneTransitionEdge) {
        return edge === "right";
    }

    private static flipTriangleWinding(indices: number[]) {
        for (let i = 0; i < indices.length; i += 3) {
            const tmp = indices[i + 1];
            indices[i + 1] = indices[i + 2];
            indices[i + 2] = tmp;
        }
    }

    private static buildAxisSamples(size: number, segments: number) {
        const safeSegments = Math.max(1, Math.floor(segments));
        const half = size * 0.5;
        const ret: number[] = [];
        for (let i = 0; i <= safeSegments; i++) {
            ret.push(-half + (size * i) / safeSegments);
        }
        return ret;
    }

    private static appendTransitionStripIndices(
        indices: number[],
        denseAxis: number[],
        denseIndices: number[],
        coarseAxis: number[],
        coarseIndices: number[],
    ) {
        const eps = 0.000001;
        let denseI = 0;
        let coarseI = 0;

        while (denseI < denseAxis.length - 1 || coarseI < coarseAxis.length - 1) {
            const nextDense = denseI < denseAxis.length - 1 ? denseAxis[denseI + 1] : Number.POSITIVE_INFINITY;
            const nextCoarse = coarseI < coarseAxis.length - 1 ? coarseAxis[coarseI + 1] : Number.POSITIVE_INFINITY;

            if (Math.abs(nextDense - nextCoarse) <= eps) {
                indices.push(denseIndices[denseI], denseIndices[denseI + 1], coarseIndices[coarseI]);
                indices.push(denseIndices[denseI + 1], coarseIndices[coarseI + 1], coarseIndices[coarseI]);
                denseI++;
                coarseI++;
                continue;
            }

            if (nextDense < nextCoarse) {
                indices.push(denseIndices[denseI], denseIndices[denseI + 1], coarseIndices[coarseI]);
                denseI++;
                continue;
            }

            indices.push(denseIndices[denseI], coarseIndices[coarseI + 1], coarseIndices[coarseI]);
            coarseI++;
        }
    }

    private static createTransitionSectorGeometry(
        chunkSize: number,
        outerResolution: number,
        centerResolution: number,
        edge: CustomPlaneTransitionEdge,
    ) {
        const half = chunkSize * 0.5;
        const coarseSegments = Math.max(1, Math.floor(outerResolution));
        const denseSegments = Math.max(coarseSegments, Math.floor(centerResolution));
        const coarseStep = chunkSize / coarseSegments;
        const denseAxis = CustomPlaneGeometry.buildAxisSamples(chunkSize, denseSegments);
        const coarseAxis = CustomPlaneGeometry.buildAxisSamples(chunkSize, coarseSegments);

        const geometry = new THREE.BufferGeometry();
        const positions: number[] = [];
        const normals: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];

        const pushVertex = (baseX: number, baseZ: number) => {
            const point = CustomPlaneGeometry.transformTransitionPoint(baseX, baseZ, edge);
            positions.push(point.x, 0, point.z);
            normals.push(0, 1, 0);
            uvs.push((point.x + half) / chunkSize, 1.0 - ((point.z + half) / chunkSize));
            return positions.length / 3 - 1;
        };

        const denseEdge = denseAxis.map(axis => pushVertex(-half, axis));
        const coarseColumns: number[][] = [];

        for (let column = 1; column <= coarseSegments; column++) {
            const x = -half + column * coarseStep;
            coarseColumns.push(coarseAxis.map(axis => pushVertex(x, axis)));
        }

        CustomPlaneGeometry.appendTransitionStripIndices(indices, denseAxis, denseEdge, coarseAxis, coarseColumns[0]);

        for (let column = 0; column < coarseColumns.length - 1; column++) {
            const leftColumn = coarseColumns[column];
            const rightColumn = coarseColumns[column + 1];
            for (let row = 0; row < coarseSegments; row++) {
                const a = leftColumn[row];
                const b = leftColumn[row + 1];
                const c = rightColumn[row + 1];
                const d = rightColumn[row];
                indices.push(a, b, d);
                indices.push(b, c, d);
            }
        }

        // Зеркалирование для right-сектора меняет handedness,
        // поэтому возвращаем общий winding обратно к фронту вверх.
        if (CustomPlaneGeometry.needsFlipWinding(edge)) {
            CustomPlaneGeometry.flipTriangleWinding(indices);
        }

        geometry.setIndex(indices);
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        return geometry;
    }
}
