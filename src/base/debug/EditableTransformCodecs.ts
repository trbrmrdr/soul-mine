import { Euler, Object3D, Quaternion, Vector3 } from "three";

import type {
    EditableTransformOperation,
    EditableTransformValueKind,
} from "./EditableTransformContracts";

export type EditableTransformFrame = {
    readonly origin: Vector3;
    readonly quaternion: Quaternion;
};

export type EditableTransformVectorCodec = Readonly<{
    operation: EditableTransformOperation;
    valueKind: Exclude<EditableTransformValueKind, "uniform-radius">;
    write: (object: Object3D, frame: EditableTransformFrame, value: Vector3) => void;
    read: (
        object: Object3D,
        frame: EditableTransformFrame,
        out: Vector3,
        axis?: string | null,
    ) => Vector3;
}>;

export type EditableTransformScalarCodec = Readonly<{
    operation: "scale";
    valueKind: "uniform-radius";
    write: (object: Object3D, frame: EditableTransformFrame, value: number) => void;
    read: (object: Object3D, frame: EditableTransformFrame, axis?: string | null) => number;
}>;

export function createEditableTransformFrame(): EditableTransformFrame {
    return {
        origin: new Vector3(),
        quaternion: new Quaternion(),
    };
}

abstract class EditableTransformCodecBase {
    protected readonly _worldPosition = new Vector3();
    protected readonly _worldQuaternion = new Quaternion();
    protected readonly _worldScale = new Vector3();
    protected readonly _parentQuaternion = new Quaternion();
    protected readonly _parentScale = new Vector3(1, 1, 1);

    protected writeWorldPose(
        object: Object3D,
        position: Vector3,
        quaternion: Quaternion,
        scale: Vector3,
    ) {
        const parent = object.parent;
        if (parent) {
            parent.updateWorldMatrix(true, false);
            object.position.copy(position);
            parent.worldToLocal(object.position);
            parent.getWorldQuaternion(this._parentQuaternion);
            object.quaternion
                .copy(this._parentQuaternion)
                .invert()
                .multiply(quaternion)
                .normalize();
            parent.getWorldScale(this._parentScale);
            object.scale.set(
                safeScaleRatio(scale.x, this._parentScale.x),
                safeScaleRatio(scale.y, this._parentScale.y),
                safeScaleRatio(scale.z, this._parentScale.z),
            );
        } else {
            object.position.copy(position);
            object.quaternion.copy(quaternion);
            object.scale.copy(scale);
        }
        object.updateMatrixWorld(true);
    }
}

class WorldPositionCodec extends EditableTransformCodecBase implements EditableTransformVectorCodec {
    readonly operation = "move" as const;
    readonly valueKind = "world-position" as const;
    private readonly _unitScale = new Vector3(1, 1, 1);

    write(object: Object3D, frame: EditableTransformFrame, value: Vector3) {
        this.writeWorldPose(object, value, frame.quaternion, this._unitScale);
    }

    read(object: Object3D, _frame: EditableTransformFrame, out: Vector3) {
        return object.getWorldPosition(out);
    }
}

class FramedLocalOffsetCodec extends EditableTransformCodecBase implements EditableTransformVectorCodec {
    readonly operation = "move" as const;
    readonly valueKind = "framed-local-offset" as const;
    private readonly _unitScale = new Vector3(1, 1, 1);

    write(object: Object3D, frame: EditableTransformFrame, value: Vector3) {
        this._worldPosition.copy(value).applyQuaternion(frame.quaternion).add(frame.origin);
        this.writeWorldPose(object, this._worldPosition, frame.quaternion, this._unitScale);
    }

    read(object: Object3D, frame: EditableTransformFrame, out: Vector3) {
        object.getWorldPosition(out);
        return out.sub(frame.origin).applyQuaternion(
            this._worldQuaternion.copy(frame.quaternion).invert(),
        );
    }
}

class LocalEulerCodec extends EditableTransformCodecBase implements EditableTransformVectorCodec {
    readonly operation = "rotate" as const;
    readonly valueKind = "local-euler" as const;
    private readonly _euler = new Euler(0, 0, 0, "XYZ");
    private readonly _localQuaternion = new Quaternion();
    private readonly _unitScale = new Vector3(1, 1, 1);

    write(object: Object3D, frame: EditableTransformFrame, value: Vector3) {
        this._euler.set(value.x, value.y, value.z, "XYZ");
        this._worldQuaternion
            .copy(frame.quaternion)
            .multiply(this._localQuaternion.setFromEuler(this._euler))
            .normalize();
        this.writeWorldPose(object, frame.origin, this._worldQuaternion, this._unitScale);
    }

    read(object: Object3D, frame: EditableTransformFrame, out: Vector3) {
        object.getWorldQuaternion(this._worldQuaternion);
        this._localQuaternion
            .copy(frame.quaternion)
            .invert()
            .multiply(this._worldQuaternion)
            .normalize();
        this._euler.setFromQuaternion(this._localQuaternion, "XYZ");
        return out.set(this._euler.x, this._euler.y, this._euler.z);
    }
}

class UniformRadiusCodec extends EditableTransformCodecBase implements EditableTransformScalarCodec {
    readonly operation = "scale" as const;
    readonly valueKind = "uniform-radius" as const;
    private readonly _scale = new Vector3(1, 1, 1);

    write(object: Object3D, frame: EditableTransformFrame, value: number) {
        const radius = safeExtent(value);
        this._scale.setScalar(radius);
        this.writeWorldPose(object, frame.origin, frame.quaternion, this._scale);
    }

    read(object: Object3D, _frame: EditableTransformFrame, axis: string | null = null) {
        object.getWorldScale(this._worldScale);
        const normalizedAxis = String(axis || "").toUpperCase();
        if (normalizedAxis.includes("X") && !normalizedAxis.includes("Y") && !normalizedAxis.includes("Z")) {
            return safeExtent(this._worldScale.x);
        }
        if (normalizedAxis.includes("Y") && !normalizedAxis.includes("X") && !normalizedAxis.includes("Z")) {
            return safeExtent(this._worldScale.y);
        }
        if (normalizedAxis.includes("Z") && !normalizedAxis.includes("X") && !normalizedAxis.includes("Y")) {
            return safeExtent(this._worldScale.z);
        }
        return safeExtent((this._worldScale.x + this._worldScale.y + this._worldScale.z) / 3);
    }
}

class XyzExtentsCodec extends EditableTransformCodecBase implements EditableTransformVectorCodec {
    readonly operation = "scale" as const;
    readonly valueKind = "xyz-extents" as const;

    write(object: Object3D, frame: EditableTransformFrame, value: Vector3) {
        this._worldScale.set(
            safeExtent(value.x),
            safeExtent(value.y),
            safeExtent(value.z),
        );
        this.writeWorldPose(object, frame.origin, frame.quaternion, this._worldScale);
    }

    read(object: Object3D, _frame: EditableTransformFrame, out: Vector3) {
        object.getWorldScale(out);
        return out.set(safeExtent(out.x), safeExtent(out.y), safeExtent(out.z));
    }
}

function safeExtent(value: number) {
    return Math.max(0.001, Number.isFinite(value) ? Math.abs(value) : 0.001);
}

function safeScaleRatio(value: number, parentValue: number) {
    const denominator = Math.abs(parentValue) > 0.0000001 ? parentValue : 1;
    return value / denominator;
}

export function createWorldPositionCodec(): EditableTransformVectorCodec {
    return new WorldPositionCodec();
}

export function createFramedLocalOffsetCodec(): EditableTransformVectorCodec {
    return new FramedLocalOffsetCodec();
}

export function createLocalEulerCodec(): EditableTransformVectorCodec {
    return new LocalEulerCodec();
}

export function createUniformRadiusCodec(): EditableTransformScalarCodec {
    return new UniformRadiusCodec();
}

export function createXyzExtentsCodec(): EditableTransformVectorCodec {
    return new XyzExtentsCodec();
}

