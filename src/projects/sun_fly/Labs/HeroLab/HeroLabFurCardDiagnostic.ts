import * as THREE from "three";

import {
    collectExpandedTriangleStripCardRuns,
    reconstructNonIndexedQuadSourceIds,
} from "./HeroLabQuadCardTopology";

type FurSide = "left" | "right";

type FurCardVertex = {
    sourceId: number;
    position: THREE.Vector3;
};

export type HeroLabFurCard = {
    meshName: string;
    side: FurSide;
    roots: [FurCardVertex, FurCardVertex];
    tips: [FurCardVertex, FurCardVertex];
    center: THREE.Vector3;
};

export type HeroLabFurCardDiagnostic = {
    target: string;
    targetMeshes: string[];
    targetTopology: string[];
    triangles: number;
    components: number;
    cardCount: number;
    nonCardComponents: number;
    leftCards: number;
    rightCards: number;
    bodyCenter: THREE.Vector3;
    bodySize: THREE.Vector3;
    cards: HeroLabFurCard[];
};

export type HeroLabFurCardDiagnosticOptions = {
    target: string;
    assetId: string;
    filename?: string;
};

type MeshTopology = {
    attributeIds: Int32Array;
    sourceIds: Int32Array;
    sourceToAttribute: Map<number, number>;
    triangleCount: number;
};

type Component = {
    sourceIds: number[];
    triangles: number;
};

const ROOT_COLOR = "#ff453a";
const TIP_COLOR = "#3b82f6";
const CARD_COLOR = "rgba(226, 232, 240, 0.20)";

/**
 * Reads the real indexed topology of the selected fur meshes. If UV draft has
 * already converted a mesh to non-indexed geometry, `heroLabSourceVertexIds`
 * restores the original connectivity instead of assuming every six vertices
 * form one card.
 */
export function analyzeHeroLabFurCards(
    scene: THREE.Object3D,
    target: string,
): HeroLabFurCardDiagnostic {
    const targetPattern = compileTargetPattern(target);
    scene.updateWorldMatrix(true, true);

    const sceneInverse = scene.matrixWorld.clone().invert();
    const bodyBounds = collectBodyBounds(scene, sceneInverse, targetPattern);
    const targetBounds = new THREE.Box3();
    const targetMeshes: string[] = [];
    const targetTopology: string[] = [];
    const meshEntries: Array<{
        mesh: THREE.Mesh;
        topology: MeshTopology;
        components: Component[];
        matrixToScene: THREE.Matrix4;
    }> = [];
    let triangles = 0;
    let componentCount = 0;

    scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
        if (!targetPattern.test(mesh.name || "")) return;

        const topology = readMeshTopology(mesh.geometry);
        const components = collectComponents(topology);
        const matrixToScene = sceneInverse.clone().multiply(mesh.matrixWorld);
        targetMeshes.push(mesh.name || "unnamed mesh");
        const savedSourceIds = mesh.geometry.userData?.heroLabSourceVertexIds as ArrayLike<number> | undefined;
        targetTopology.push([
            mesh.name || "unnamed mesh",
            `position=${mesh.geometry.attributes.position.count}`,
            `index=${mesh.geometry.index?.count ?? 0}`,
            `saved=${savedSourceIds?.length ?? 0}`,
            `unique=${new Set(topology.sourceIds).size}`,
            `cards=${mesh.geometry.userData?.heroLabQuadCardCount ?? 0}`,
            `reconstructed=${mesh.geometry.userData?.heroLabReconstructedCardCount ?? 0}`,
        ].join(" "));
        triangles += topology.triangleCount;
        componentCount += components.length;
        meshEntries.push({ mesh, topology, components, matrixToScene });
        unionMeshBounds(targetBounds, mesh, matrixToScene);
    });

    if (targetMeshes.length === 0) {
        throw new Error(`No mesh matches fur target /${target || "(empty)"}/i`);
    }

    const referenceBounds = bodyBounds.isEmpty() ? targetBounds : bodyBounds;
    const bodyCenter = referenceBounds.getCenter(new THREE.Vector3());
    const bodySize = referenceBounds.getSize(new THREE.Vector3());
    const minimumExtent = Math.max(1e-4, bodySize.length() * 0.0125);
    const bodyExtent = bodySize.clone().multiplyScalar(0.5);
    bodyExtent.set(
        Math.max(minimumExtent, bodyExtent.x),
        Math.max(minimumExtent, bodyExtent.y),
        Math.max(minimumExtent, bodyExtent.z),
    );

    const cards: HeroLabFurCard[] = [];
    let nonCardComponents = 0;
    meshEntries.forEach(({ mesh, topology, components, matrixToScene }) => {
        components.forEach((component) => {
            // Cheetah fur is authored as short TRIANGLE_STRIP ribbons separated
            // by degenerate triangles. Most cards contain 2-5 real triangles
            // and therefore 4-7 ordered vertices; single triangles stay in the
            // non-card statistic.
            const isCard = component.triangles >= 2
                && component.triangles <= 5
                && component.sourceIds.length === component.triangles + 2;
            if (!isCard) {
                nonCardComponents++;
                return;
            }
            const vertices = component.sourceIds.map((sourceId) => ({
                sourceId,
                position: readVertexPosition(
                    mesh,
                    topology.sourceToAttribute.get(sourceId) ?? 0,
                    matrixToScene,
                ),
            }));
            const sorted = vertices.slice().sort((a, b) => (
                ellipsoidDistanceSq(a.position, bodyCenter, bodyExtent)
                - ellipsoidDistanceSq(b.position, bodyCenter, bodyExtent)
            ));
            const roots = orderEdge(sorted.slice(0, 2) as [FurCardVertex, FurCardVertex]);
            const unorderedTips = sorted.slice(-2) as [FurCardVertex, FurCardVertex];
            const tips = pairTipEdge(roots, unorderedTips);
            const center = vertices.reduce(
                (sum, vertex) => sum.add(vertex.position),
                new THREE.Vector3(),
            ).multiplyScalar(0.25);
            cards.push({
                meshName: mesh.name || "unnamed mesh",
                side: center.x < bodyCenter.x ? "left" : "right",
                roots,
                tips,
                center,
            });
        });
    });

    const leftCards = cards.reduce((sum, card) => sum + (card.side === "left" ? 1 : 0), 0);
    return {
        target,
        targetMeshes: [...new Set(targetMeshes)],
        targetTopology,
        triangles,
        components: componentCount,
        cardCount: cards.length,
        nonCardComponents,
        leftCards,
        rightCards: cards.length - leftCards,
        bodyCenter,
        bodySize,
        cards,
    };
}

export async function downloadHeroLabFurCardDiagnostic(
    scene: THREE.Object3D,
    options: HeroLabFurCardDiagnosticOptions,
) {
    const diagnostic = analyzeHeroLabFurCards(scene, options.target);
    if (diagnostic.cards.length === 0) {
        throw new Error([
            "Matched fur meshes contain no recoverable TRIANGLE_STRIP cards",
            `${diagnostic.triangles} triangles`,
            `${diagnostic.components} components`,
            diagnostic.targetMeshes.join(", "),
            diagnostic.targetTopology.join("; "),
        ].join(" · "));
    }
    const canvas = renderDiagnosticCanvas(diagnostic, options.assetId);
    const blob = await canvasToBlob(canvas);
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = options.filename || `${safeFilename(options.assetId)}-fur-roots-tips.png`;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    return diagnostic;
}

function compileTargetPattern(target: string) {
    try {
        return new RegExp(target.trim() || "fur|feather|wing", "i");
    } catch {
        return /fur|feather|wing/i;
    }
}

function collectBodyBounds(
    scene: THREE.Object3D,
    sceneInverse: THREE.Matrix4,
    targetPattern: RegExp,
) {
    const bounds = new THREE.Box3();
    scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry?.attributes?.position) return;
        if (targetPattern.test(mesh.name || "")) return;
        const matrixToScene = sceneInverse.clone().multiply(mesh.matrixWorld);
        unionMeshBounds(bounds, mesh, matrixToScene);
    });
    return bounds;
}

function unionMeshBounds(bounds: THREE.Box3, mesh: THREE.Mesh, matrixToScene: THREE.Matrix4) {
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox) return;
    const meshBounds = geometry.boundingBox.clone().applyMatrix4(matrixToScene);
    bounds.union(meshBounds);
}

function readMeshTopology(geometry: THREE.BufferGeometry): MeshTopology {
    const index = geometry.index;
    if (index) {
        const count = index.count;
        const attributeIds = new Int32Array(count);
        const sourceIds = new Int32Array(count);
        const sourceToAttribute = new Map<number, number>();
        for (let occurrence = 0; occurrence < count; occurrence++) {
            const sourceId = index.getX(occurrence);
            attributeIds[occurrence] = sourceId;
            sourceIds[occurrence] = sourceId;
            if (!sourceToAttribute.has(sourceId)) sourceToAttribute.set(sourceId, sourceId);
        }
        return {
            attributeIds,
            sourceIds,
            sourceToAttribute,
            triangleCount: Math.floor(count / 3),
        };
    }

    const count = geometry.attributes.position.count;
    let savedSourceIds = geometry.userData?.heroLabSourceVertexIds as ArrayLike<number> | undefined;
    if (savedSourceIds?.length !== count) {
        const reconstructed = reconstructNonIndexedQuadSourceIds(geometry.attributes.position);
        savedSourceIds = reconstructed.sourceIds;
    }
    const attributeIds = new Int32Array(count);
    const sourceIds = new Int32Array(count);
    const sourceToAttribute = new Map<number, number>();
    const spatialIds = new Map<string, number>();
    let nextSpatialId = 0;
    for (let occurrence = 0; occurrence < count; occurrence++) {
        attributeIds[occurrence] = occurrence;
        let sourceId = Number(savedSourceIds?.[occurrence]);
        if (!Number.isInteger(sourceId) || sourceId < 0) {
            const position = geometry.attributes.position;
            const key = `${quantize(position.getX(occurrence))}|${quantize(position.getY(occurrence))}|${quantize(position.getZ(occurrence))}`;
            const known = spatialIds.get(key);
            sourceId = known ?? nextSpatialId++;
            if (known == null) spatialIds.set(key, sourceId);
        }
        sourceIds[occurrence] = sourceId;
        if (!sourceToAttribute.has(sourceId)) sourceToAttribute.set(sourceId, occurrence);
    }
    return {
        attributeIds,
        sourceIds,
        sourceToAttribute,
        triangleCount: Math.floor(count / 3),
    };
}

function collectComponents(topology: MeshTopology) {
    const stripRuns = collectExpandedTriangleStripCardRuns(topology.sourceIds);
    if (stripRuns) return stripRuns;

    let maxSourceId = 0;
    topology.sourceIds.forEach((sourceId) => {
        maxSourceId = Math.max(maxSourceId, sourceId);
    });
    const parent = new Int32Array(maxSourceId + 1);
    for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (value: number) => {
        let root = value;
        while (parent[root] !== root) root = parent[root];
        while (parent[value] !== value) {
            const next = parent[value];
            parent[value] = root;
            value = next;
        }
        return root;
    };
    const union = (a: number, b: number) => {
        const rootA = find(a);
        const rootB = find(b);
        if (rootA !== rootB) parent[rootB] = rootA;
    };

    for (let i = 0; i + 2 < topology.sourceIds.length; i += 3) {
        union(topology.sourceIds[i], topology.sourceIds[i + 1]);
        union(topology.sourceIds[i], topology.sourceIds[i + 2]);
    }

    const groups = new Map<number, Component>();
    topology.sourceToAttribute.forEach((_attributeId, sourceId) => {
        const root = find(sourceId);
        const component = groups.get(root) ?? { sourceIds: [], triangles: 0 };
        component.sourceIds.push(sourceId);
        groups.set(root, component);
    });
    for (let i = 0; i + 2 < topology.sourceIds.length; i += 3) {
        const root = find(topology.sourceIds[i]);
        const component = groups.get(root);
        if (component) component.triangles++;
    }
    return [...groups.values()];
}

function readVertexPosition(
    mesh: THREE.Mesh,
    attributeId: number,
    matrixToScene: THREE.Matrix4,
) {
    const position = new THREE.Vector3();
    const getVertexPosition = (mesh as any).getVertexPosition;
    if (typeof getVertexPosition === "function") {
        getVertexPosition.call(mesh, attributeId, position);
    } else {
        position.fromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute, attributeId);
    }
    return position.applyMatrix4(matrixToScene);
}

function ellipsoidDistanceSq(
    point: THREE.Vector3,
    center: THREE.Vector3,
    extent: THREE.Vector3,
) {
    const x = (point.x - center.x) / extent.x;
    const y = (point.y - center.y) / extent.y;
    const z = (point.z - center.z) / extent.z;
    return x * x + y * y + z * z;
}

function orderEdge(edge: [FurCardVertex, FurCardVertex]): [FurCardVertex, FurCardVertex] {
    const delta = edge[1].position.clone().sub(edge[0].position);
    const axis = dominantAxis(delta);
    return edge[0].position.getComponent(axis) <= edge[1].position.getComponent(axis)
        ? edge
        : [edge[1], edge[0]];
}

function pairTipEdge(
    roots: [FurCardVertex, FurCardVertex],
    tips: [FurCardVertex, FurCardVertex],
): [FurCardVertex, FurCardVertex] {
    const direct = roots[0].position.distanceToSquared(tips[0].position)
        + roots[1].position.distanceToSquared(tips[1].position);
    const crossed = roots[0].position.distanceToSquared(tips[1].position)
        + roots[1].position.distanceToSquared(tips[0].position);
    return direct <= crossed ? tips : [tips[1], tips[0]];
}

function dominantAxis(vector: THREE.Vector3) {
    const values = [Math.abs(vector.x), Math.abs(vector.y), Math.abs(vector.z)];
    return values[1] > values[0] && values[1] >= values[2]
        ? 1
        : values[2] > values[0] && values[2] > values[1] ? 2 : 0;
}

function renderDiagnosticCanvas(diagnostic: HeroLabFurCardDiagnostic, assetId: string) {
    const width = 2048;
    const height = 1440;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");

    context.fillStyle = "#090d14";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#f8fafc";
    context.font = "600 32px system-ui, sans-serif";
    context.fillText(`${assetId} · fur card roots / tips`, 54, 54);
    context.font = "18px system-ui, sans-serif";
    context.fillStyle = "#aab6c5";
    context.fillText(
        `${diagnostic.cardCount.toLocaleString()} strip cards · ${diagnostic.triangles.toLocaleString()} expanded triangles · target /${diagnostic.target}/i`,
        54,
        88,
    );
    context.fillText(
        "Heuristic: the two vertices closest to the non-fur body ellipsoid are roots; the other two are tips.",
        54,
        116,
    );
    drawLegend(context, 1510, 72);

    const left = diagnostic.cards.filter((card) => card.side === "left");
    const right = diagnostic.cards.filter((card) => card.side === "right");
    const margin = 48;
    const gap = 24;
    const top = 150;
    const panelWidth = (width - margin * 2 - gap) * 0.5;
    const panelHeight = (height - top - margin - gap) * 0.5;
    renderPanel(context, {
        x: margin,
        y: top,
        width: panelWidth,
        height: panelHeight,
        title: `Left · local X− · side view (${left.length.toLocaleString()})`,
        cards: left,
        project: (point) => [point.z, point.y],
    });
    renderPanel(context, {
        x: margin + panelWidth + gap,
        y: top,
        width: panelWidth,
        height: panelHeight,
        title: `Right · local X+ · side view (${right.length.toLocaleString()})`,
        cards: right,
        project: (point) => [point.z, point.y],
    });
    renderPanel(context, {
        x: margin,
        y: top + panelHeight + gap,
        width: panelWidth,
        height: panelHeight,
        title: "Left · top view",
        cards: left,
        project: (point) => [point.z, point.x],
    });
    renderPanel(context, {
        x: margin + panelWidth + gap,
        y: top + panelHeight + gap,
        width: panelWidth,
        height: panelHeight,
        title: "Right · top view",
        cards: right,
        project: (point) => [point.z, point.x],
    });
    return canvas;
}

type DiagnosticPanel = {
    x: number;
    y: number;
    width: number;
    height: number;
    title: string;
    cards: HeroLabFurCard[];
    project: (point: THREE.Vector3) => [number, number];
};

function renderPanel(context: CanvasRenderingContext2D, panel: DiagnosticPanel) {
    context.fillStyle = "#111927";
    context.strokeStyle = "#263449";
    context.lineWidth = 1;
    roundRect(context, panel.x, panel.y, panel.width, panel.height, 14);
    context.fill();
    context.stroke();
    context.fillStyle = "#dbe7f5";
    context.font = "600 18px system-ui, sans-serif";
    context.fillText(panel.title, panel.x + 18, panel.y + 30);
    if (panel.cards.length === 0) return;

    const allPoints = panel.cards.flatMap((card) => [...card.roots, ...card.tips]);
    const projected = allPoints.map((vertex) => panel.project(vertex.position));
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    projected.forEach(([x, y]) => {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
    });
    const plotX = panel.x + 18;
    const plotY = panel.y + 48;
    const plotWidth = panel.width - 36;
    const plotHeight = panel.height - 66;
    const rangeX = Math.max(1e-6, maxX - minX);
    const rangeY = Math.max(1e-6, maxY - minY);
    const scale = Math.min(plotWidth / rangeX, plotHeight / rangeY) * 0.94;
    const offsetX = plotX + (plotWidth - rangeX * scale) * 0.5;
    const offsetY = plotY + (plotHeight - rangeY * scale) * 0.5;
    const map = (point: THREE.Vector3) => {
        const [x, y] = panel.project(point);
        return [
            offsetX + (x - minX) * scale,
            offsetY + plotHeight - (plotHeight - rangeY * scale) * 0.5 - (y - minY) * scale,
        ] as const;
    };

    context.save();
    context.beginPath();
    context.rect(plotX, plotY, plotWidth, plotHeight);
    context.clip();
    const alphaScale = Math.max(0.15, Math.min(0.72, 900 / panel.cards.length));
    panel.cards.forEach((card) => {
        const root0 = map(card.roots[0].position);
        const root1 = map(card.roots[1].position);
        const tip0 = map(card.tips[0].position);
        const tip1 = map(card.tips[1].position);
        context.globalAlpha = alphaScale;
        context.strokeStyle = CARD_COLOR;
        context.lineWidth = 0.8;
        drawLine(context, root0, tip0);
        drawLine(context, root1, tip1);
        context.globalAlpha = Math.min(1, alphaScale * 1.65);
        context.strokeStyle = ROOT_COLOR;
        context.lineWidth = 1.25;
        drawLine(context, root0, root1);
        context.strokeStyle = TIP_COLOR;
        drawLine(context, tip0, tip1);
        context.fillStyle = ROOT_COLOR;
        drawPoint(context, root0, 1.15);
        drawPoint(context, root1, 1.15);
        context.fillStyle = TIP_COLOR;
        drawPoint(context, tip0, 1.15);
        drawPoint(context, tip1, 1.15);
    });
    context.restore();
    context.globalAlpha = 1;
}

function drawLegend(context: CanvasRenderingContext2D, x: number, y: number) {
    context.font = "16px system-ui, sans-serif";
    context.fillStyle = ROOT_COLOR;
    context.beginPath();
    context.arc(x, y, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#dbe7f5";
    context.fillText("root / body attachment", x + 14, y + 6);
    context.fillStyle = TIP_COLOR;
    context.beginPath();
    context.arc(x, y + 28, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#dbe7f5";
    context.fillText("tip / outer edge", x + 14, y + 34);
}

function drawLine(
    context: CanvasRenderingContext2D,
    from: readonly [number, number],
    to: readonly [number, number],
) {
    context.beginPath();
    context.moveTo(from[0], from[1]);
    context.lineTo(to[0], to[1]);
    context.stroke();
}

function drawPoint(
    context: CanvasRenderingContext2D,
    point: readonly [number, number],
    radius: number,
) {
    context.beginPath();
    context.arc(point[0], point[1], radius, 0, Math.PI * 2);
    context.fill();
}

function roundRect(
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
}

function canvasToBlob(canvas: HTMLCanvasElement) {
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("PNG encoder returned an empty result"));
        }, "image/png");
    });
}

function quantize(value: number) {
    return Math.round(value * 100000);
}

function safeFilename(value: string) {
    return String(value || "asset").toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
}
