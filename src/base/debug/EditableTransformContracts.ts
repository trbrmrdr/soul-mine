import type { Object3D } from "three";

export type EditableTransformOperation = "move" | "rotate" | "scale";

export type EditableTransformValueKind =
    | "world-position"
    | "framed-local-offset"
    | "local-euler"
    | "uniform-radius"
    | "xyz-extents";

export type EditableTransformSpace = "local" | "world";
export type EditableTransformAxis = "x" | "y" | "z";

export type EditableTransformMetadata = Readonly<{
    id: string;
    label: string;
    operation: EditableTransformOperation;
    valueKind: EditableTransformValueKind;
    space: EditableTransformSpace;
    axes: readonly EditableTransformAxis[];
    frame: string;
    anchor: string;
    live: true;
    commit: "drag-end";
    debugGate: string;
    color: string;
}>;

export type EditableTransformAdapter = {
    metadata: EditableTransformMetadata;
    object: Object3D;
    onBegin?: () => void;
    onInput?: (axis: string | null) => void;
    onCommit?: () => void;
    onEnd?: () => void;
};

export type EditableTransformInteractionState = Readonly<{
    activeId: string | null;
    axis: string | null;
    dragging: boolean;
    interacting: boolean;
}>;

