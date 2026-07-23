import * as THREE from "three";

import {
    collectExpandedTriangleStripCardRuns,
    reconstructNonIndexedQuadSourceIds,
} from "./HeroLabQuadCardTopology";

type FurSide = "left" | "right";

export type HeroLabFurBodyRegion =
    | "head"
    | "neck"
    | "body_left"
    | "body_right"
    | "front_left"
    | "front_right"
    | "rear_left"
    | "rear_right"
    | "tail";

type FurCardVertex = {
    sourceId: number;
    position: THREE.Vector3;
};

export type HeroLabFurCard = {
    meshName: string;
    side: FurSide;
    bodyRegion: HeroLabFurBodyRegion;
    dominantBone: string;
    dominantBoneWeight: number;
    triangles: number;
    vertices: FurCardVertex[];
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
    regionCounts: Record<HeroLabFurBodyRegion, number>;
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
const CARD_FILL = "rgba(226, 232, 240, 0.28)";
const CARD_STROKE = "rgba(226, 232, 240, 0.74)";
const BODY_REGION_ORDER: HeroLabFurBodyRegion[] = [
    "head",
    "neck",
    "body_left",
    "body_right",
    "front_left",
    "front_right",
    "rear_left",
    "rear_right",
    "tail",
];
const BODY_REGION_LABELS: Record<HeroLabFurBodyRegion, string> = {
    head: "Голова и морда",
    neck: "Шея",
    body_left: "Корпус — левая сторона",
    body_right: "Корпус — правая сторона",
    front_left: "Передняя лапа — левая",
    front_right: "Передняя лапа — правая",
    rear_left: "Задняя лапа — левая",
    rear_right: "Задняя лапа — правая",
    tail: "Хвост",
};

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
            const firstEdge = vertices.slice(0, 2) as [FurCardVertex, FurCardVertex];
            const lastEdge = vertices.slice(-2) as [FurCardVertex, FurCardVertex];
            const firstDistance = edgeBodyDistance(firstEdge, bodyCenter, bodyExtent);
            const lastDistance = edgeBodyDistance(lastEdge, bodyCenter, bodyExtent);
            const roots = orderEdge(firstDistance <= lastDistance ? firstEdge : lastEdge);
            const tips = pairTipEdge(roots, firstDistance <= lastDistance ? lastEdge : firstEdge);
            const center = vertices.reduce(
                (sum, vertex) => sum.add(vertex.position),
                new THREE.Vector3(),
            ).multiplyScalar(1 / vertices.length);
            const binding = readDominantSkinBinding(mesh, topology, component.sourceIds);
            const side = inferAnatomicalSide(binding.boneName, center, bodyCenter);
            cards.push({
                meshName: mesh.name || "unnamed mesh",
                side,
                bodyRegion: classifyBodyRegion(binding.boneName, side),
                dominantBone: binding.boneName,
                dominantBoneWeight: binding.weight,
                triangles: component.triangles,
                vertices,
                roots,
                tips,
                center,
            });
        });
    });

    const leftCards = cards.reduce((sum, card) => sum + (card.side === "left" ? 1 : 0), 0);
    const regionCounts = createEmptyRegionCounts();
    cards.forEach((card) => regionCounts[card.bodyRegion]++);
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
        regionCounts,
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
    const canvas = renderCardAtlasCanvas(diagnostic, options.assetId);
    const blob = await canvasToBlob(canvas);
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = options.filename || `${safeFilename(options.assetId)}-fur-card-atlas.png`;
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

function edgeBodyDistance(
    edge: [FurCardVertex, FurCardVertex],
    center: THREE.Vector3,
    extent: THREE.Vector3,
) {
    return edge.reduce(
        (sum, vertex) => sum + ellipsoidDistanceSq(vertex.position, center, extent),
        0,
    ) / edge.length;
}

function readDominantSkinBinding(
    mesh: THREE.Mesh,
    topology: MeshTopology,
    sourceIds: number[],
) {
    const geometry = mesh.geometry;
    const skinIndex = geometry.getAttribute("skinIndex");
    const skinWeight = geometry.getAttribute("skinWeight");
    const skeleton = (mesh as THREE.SkinnedMesh).isSkinnedMesh
        ? (mesh as THREE.SkinnedMesh).skeleton
        : null;
    if (!skinIndex || !skinWeight || !skeleton) {
        return { boneName: "", weight: 0 };
    }

    const totals = new Map<number, number>();
    let totalWeight = 0;
    sourceIds.forEach((sourceId) => {
        const attributeId = topology.sourceToAttribute.get(sourceId);
        if (attributeId == null) return;
        for (let channel = 0; channel < Math.min(4, skinWeight.itemSize); channel++) {
            const weight = readAttributeComponent(skinWeight, attributeId, channel);
            if (!(weight > 0)) continue;
            const joint = Math.round(readAttributeComponent(skinIndex, attributeId, channel));
            totals.set(joint, (totals.get(joint) ?? 0) + weight);
            totalWeight += weight;
        }
    });
    const dominant = [...totals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!dominant) return { boneName: "", weight: 0 };
    return {
        boneName: skeleton.bones[dominant[0]]?.name ?? `joint_${dominant[0]}`,
        weight: totalWeight > 0 ? dominant[1] / totalWeight : 0,
    };
}

function readAttributeComponent(
    attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
    index: number,
    component: number,
) {
    if (component === 0) return attribute.getX(index);
    if (component === 1) return attribute.getY(index);
    if (component === 2) return attribute.getZ(index);
    return attribute.getW(index);
}

function inferAnatomicalSide(
    boneName: string,
    center: THREE.Vector3,
    bodyCenter: THREE.Vector3,
): FurSide {
    let localName = boneName.toLowerCase().replace(/^cat[\s_]*/, "");
    localName = localName.replace(/^muscle[\s_]*/, "");
    const sidePrefix = localName.match(/^([lr])(?=$|[\s_]|up|fore|thigh|horse|calf|leg|face|pect|shoulder|nose|eye|ear|lip|brow|cheek|toe|foot|hand|finger)/)?.[1];
    if (sidePrefix === "l") return "left";
    if (sidePrefix === "r") return "right";

    // В этой Cheetah-модели CAT L находится на +X, CAT R — на -X.
    // Это запасной путь для центральных Spine/Belly/Tail-костей, у которых
    // анатомическая сторона не закодирована в имени.
    return center.x >= bodyCenter.x ? "left" : "right";
}

function classifyBodyRegion(
    boneName: string,
    side: FurSide,
): HeroLabFurBodyRegion {
    const name = boneName.toLowerCase();
    if (/tail|ponytail/.test(name)) return "tail";
    if (/head|jaw|eye|eyelid|ear|nose|lip|brow|cheek|face|tongue/.test(name)) return "head";
    if (/neck/.test(name)) return "neck";
    if (/thigh|calf|horse|foot|toe|leg/.test(name)) return `rear_${side}`;
    if (/clav|shoulder|upperarm|uparm|forearm|foretwist|arm|elbow|hand|finger/.test(name)) {
        return `front_${side}`;
    }
    return `body_${side}`;
}

function createEmptyRegionCounts(): Record<HeroLabFurBodyRegion, number> {
    return {
        head: 0,
        neck: 0,
        body_left: 0,
        body_right: 0,
        front_left: 0,
        front_right: 0,
        rear_left: 0,
        rear_right: 0,
        tail: 0,
    };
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

type AtlasPoint = readonly [number, number];

type AtlasCard = {
    source: HeroLabFurCard;
    polygon: AtlasPoint[];
    roots: [AtlasPoint, AtlasPoint];
    tips: [AtlasPoint, AtlasPoint];
    width: number;
    height: number;
    size: number;
    aspect: number;
};

type AtlasGroup = {
    key: string;
    label: string;
    cards: AtlasCard[];
};

const ATLAS_WIDTH = 4096;
const ATLAS_COLUMNS = 96;
const ATLAS_MARGIN = 56;
const ATLAS_HEADER_HEIGHT = 176;
const ATLAS_GROUP_HEADER_HEIGHT = 24;
const ATLAS_CELL_SIZE = 41;
const ATLAS_CELL_PADDING = 5;

/**
 * Produces a real card atlas rather than a projection back onto the animal.
 * Every recovered strip keeps its authored vertex order, is flattened in its
 * own plane, and is co-oriented from the body root (red, bottom) to the outer
 * tip (blue, top). Cards are grouped by authored skin binding/body region;
 * cells use one shared physical scale so their real size differences remain
 * visible without inventing arbitrary small/medium/large families.
 */
export function renderHeroLabFurCardAtlasCanvas(
    diagnostic: HeroLabFurCardDiagnostic,
    assetId: string,
) {
    return renderCardAtlasCanvas(diagnostic, assetId);
}

function renderCardAtlasCanvas(diagnostic: HeroLabFurCardDiagnostic, assetId: string) {
    const atlasCards = diagnostic.cards.map(flattenCardToAtlas);
    const groups = groupAtlasCards(atlasCards);
    const groupRows = groups.reduce(
        (sum, group) => sum + Math.ceil(group.cards.length / ATLAS_COLUMNS),
        0,
    );
    const width = ATLAS_WIDTH;
    const height = ATLAS_HEADER_HEIGHT
        + groups.length * ATLAS_GROUP_HEADER_HEIGHT
        + groupRows * ATLAS_CELL_SIZE
        + ATLAS_MARGIN;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("2D canvas is unavailable");

    context.fillStyle = "#090d14";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#f8fafc";
    context.font = "600 32px system-ui, sans-serif";
    context.fillText(`${assetId} · карты полигональной шерсти по частям тела`, ATLAS_MARGIN, 48);
    context.font = "18px system-ui, sans-serif";
    context.fillStyle = "#aab6c5";
    context.fillText(
        `${diagnostic.cardCount.toLocaleString()} ленточных карт · ${diagnostic.triangles.toLocaleString()} развёрнутых треугольников · цель /${diagnostic.target}/i`,
        ATLAS_MARGIN,
        82,
    );
    context.fillText(
        "Единый физический масштаб · части тела определены по skin-весам костей · каждая карта отделена от соседних.",
        ATLAS_MARGIN,
        112,
    );
    context.fillText(
        "Нижний торец у тела — КРАСНЫЙ · внешний кончик волоса — СИНИЙ.",
        ATLAS_MARGIN,
        140,
    );
    drawAtlasLegend(context, 3080, 74);

    const robustSize = percentile(atlasCards.map((card) => card.size), 0.96) || 1;
    const cellInnerSize = ATLAS_CELL_SIZE - ATLAS_CELL_PADDING * 2;
    const sharedScale = cellInnerSize / robustSize;
    let y = ATLAS_HEADER_HEIGHT;
    groups.forEach((group) => {
        context.fillStyle = "#111927";
        context.fillRect(ATLAS_MARGIN, y, width - ATLAS_MARGIN * 2, ATLAS_GROUP_HEADER_HEIGHT - 2);
        context.fillStyle = "#dbe7f5";
        context.font = "600 13px system-ui, sans-serif";
        context.fillText(group.label, ATLAS_MARGIN + 8, y + 16);
        y += ATLAS_GROUP_HEADER_HEIGHT;

        group.cards.forEach((card, index) => {
            const column = index % ATLAS_COLUMNS;
            const row = Math.floor(index / ATLAS_COLUMNS);
            drawAtlasCardCell(
                context,
                card,
                ATLAS_MARGIN + column * ATLAS_CELL_SIZE,
                y + row * ATLAS_CELL_SIZE,
                sharedScale,
                (row + column) % 2 === 0,
            );
        });
        y += Math.ceil(group.cards.length / ATLAS_COLUMNS) * ATLAS_CELL_SIZE;
    });
    return canvas;
}

function flattenCardToAtlas(card: HeroLabFurCard): AtlasCard {
    const rootMid = card.roots[0].position.clone().add(card.roots[1].position).multiplyScalar(0.5);
    const tipMid = card.tips[0].position.clone().add(card.tips[1].position).multiplyScalar(0.5);
    const vertical = tipMid.clone().sub(rootMid);
    if (vertical.lengthSq() < 1e-12) vertical.set(0, 1, 0);
    vertical.normalize();

    const horizontal = card.roots[1].position.clone().sub(card.roots[0].position);
    horizontal.addScaledVector(vertical, -horizontal.dot(vertical));
    if (horizontal.lengthSq() < 1e-12) {
        const fallback = card.vertices
            .map((vertex) => vertex.position.clone().sub(rootMid))
            .sort((a, b) => b.lengthSq() - a.lengthSq())[0] ?? new THREE.Vector3(1, 0, 0);
        horizontal.copy(fallback).addScaledVector(vertical, -fallback.dot(vertical));
    }
    if (horizontal.lengthSq() < 1e-12) {
        horizontal.crossVectors(vertical, Math.abs(vertical.y) < 0.9
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(1, 0, 0));
    }
    horizontal.normalize();

    const project = (point: THREE.Vector3): AtlasPoint => {
        const relative = point.clone().sub(rootMid);
        return [relative.dot(horizontal), relative.dot(vertical)];
    };
    const ordered = card.vertices.map((vertex) => project(vertex.position));
    const even = ordered.filter((_point, index) => index % 2 === 0);
    const odd = ordered.filter((_point, index) => index % 2 === 1).reverse();
    const polygon = [...even, ...odd];
    const roots = card.roots.map((vertex) => project(vertex.position)) as [AtlasPoint, AtlasPoint];
    const tips = card.tips.map((vertex) => project(vertex.position)) as [AtlasPoint, AtlasPoint];
    const points = [...polygon, ...roots, ...tips];
    const minX = Math.min(...points.map((point) => point[0]));
    const maxX = Math.max(...points.map((point) => point[0]));
    const minY = Math.min(...points.map((point) => point[1]));
    const maxY = Math.max(...points.map((point) => point[1]));
    const width = Math.max(1e-8, maxX - minX);
    const height = Math.max(1e-8, maxY - minY);
    return {
        source: card,
        polygon,
        roots,
        tips,
        width,
        height,
        size: Math.max(width, height),
        aspect: height / width,
    };
}

function groupAtlasCards(cards: AtlasCard[]) {
    const groups = new Map<string, AtlasGroup>();
    cards.forEach((card) => {
        const key = `${card.source.bodyRegion}:${card.source.triangles}`;
        const group = groups.get(key) ?? {
            key,
            label: "",
            cards: [],
        };
        group.cards.push(card);
        groups.set(key, group);
    });
    return [...groups.values()]
        .sort((a, b) => {
            const [regionA, trianglesA] = a.key.split(":") as [HeroLabFurBodyRegion, string];
            const [regionB, trianglesB] = b.key.split(":") as [HeroLabFurBodyRegion, string];
            return BODY_REGION_ORDER.indexOf(regionA) - BODY_REGION_ORDER.indexOf(regionB)
                || Number(trianglesA) - Number(trianglesB);
        })
        .map((group) => {
            const [bodyRegion, triangles] = group.key.split(":") as [HeroLabFurBodyRegion, string];
            group.cards.sort((a, b) => (
                a.source.dominantBone.localeCompare(b.source.dominantBone)
                || a.aspect - b.aspect
                || a.size - b.size
            ));
            group.label = `${BODY_REGION_LABELS[bodyRegion]} · ${triangleCountLabel(Number(triangles))} / ${Number(triangles) + 2} вершин · ${group.cards.length.toLocaleString()} карт · от узких к широким`;
            return group;
        });
}

function triangleCountLabel(count: number) {
    if (count === 1) return "1 треугольник";
    if (count >= 2 && count <= 4) return `${count} треугольника`;
    return `${count} треугольников`;
}

function drawAtlasCardCell(
    context: CanvasRenderingContext2D,
    card: AtlasCard,
    x: number,
    y: number,
    sharedScale: number,
    lightCell: boolean,
) {
    context.fillStyle = lightCell ? "#111927" : "#0d1521";
    context.fillRect(x, y, ATLAS_CELL_SIZE, ATLAS_CELL_SIZE);
    context.strokeStyle = "rgba(92, 114, 143, 0.24)";
    context.lineWidth = 0.6;
    context.strokeRect(x + 0.3, y + 0.3, ATLAS_CELL_SIZE - 0.6, ATLAS_CELL_SIZE - 0.6);

    const all = [...card.polygon, ...card.roots, ...card.tips];
    const centerX = (Math.min(...all.map((point) => point[0])) + Math.max(...all.map((point) => point[0]))) * 0.5;
    const centerY = (Math.min(...all.map((point) => point[1])) + Math.max(...all.map((point) => point[1]))) * 0.5;
    const capScale = Math.min(
        sharedScale,
        (ATLAS_CELL_SIZE - ATLAS_CELL_PADDING * 2) / Math.max(card.width, card.height),
    );
    const map = (point: AtlasPoint): AtlasPoint => [
        x + ATLAS_CELL_SIZE * 0.5 + (point[0] - centerX) * capScale,
        y + ATLAS_CELL_SIZE * 0.5 - (point[1] - centerY) * capScale,
    ];

    context.beginPath();
    card.polygon.forEach((point, index) => {
        const mapped = map(point);
        if (index === 0) context.moveTo(mapped[0], mapped[1]);
        else context.lineTo(mapped[0], mapped[1]);
    });
    context.closePath();
    context.fillStyle = CARD_FILL;
    context.fill();
    context.strokeStyle = CARD_STROKE;
    context.lineWidth = 0.8;
    context.stroke();

    context.strokeStyle = ROOT_COLOR;
    context.lineWidth = 1.65;
    drawLine(context, map(card.roots[0]), map(card.roots[1]));
    context.strokeStyle = TIP_COLOR;
    drawLine(context, map(card.tips[0]), map(card.tips[1]));

    context.fillStyle = card.source.side === "left" ? "#f59e0b" : "#22c55e";
    context.fillRect(x + 2, y + 2, 2, 2);
}

function percentile(values: number[], fraction: number) {
    if (values.length === 0) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const index = Math.max(0, Math.min(sorted.length - 1, Math.round((sorted.length - 1) * fraction)));
    return sorted[index];
}

function drawAtlasLegend(context: CanvasRenderingContext2D, x: number, y: number) {
    context.font = "16px system-ui, sans-serif";
    context.fillStyle = ROOT_COLOR;
    context.beginPath();
    context.arc(x, y, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#dbe7f5";
    context.fillText("корень / крепление к телу", x + 14, y + 6);
    context.fillStyle = TIP_COLOR;
    context.beginPath();
    context.arc(x, y + 28, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#dbe7f5";
    context.fillText("кончик / внешний торец", x + 14, y + 34);
    context.fillStyle = "#f59e0b";
    context.fillRect(x, y + 50, 8, 8);
    context.fillStyle = "#dbe7f5";
    context.fillText("левая сторона тела", x + 14, y + 59);
    context.fillStyle = "#22c55e";
    context.fillRect(x + 156, y + 50, 8, 8);
    context.fillStyle = "#dbe7f5";
    context.fillText("правая сторона тела", x + 170, y + 59);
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
