import { Matrix4, Quaternion, Vector3 } from "three";

import type {
    DebugGizmoAnchor,
    DebugGizmoOwnerSnapshot,
    DebugGizmoSpace,
    DebugGizmoVec3,
} from "./DebugGizmoContracts";

// Чистая математика разрешения пространств Debug Gizmo Contract.
// Все функции пишут результат в out-параметры и используют модульные scratch-буферы:
// ноль аллокаций на вызов, поэтому их можно звать каждый кадр по каждому датуму.
// Возврат false = датум в этом пространстве сейчас не разрешим и должен быть скрыт
// (MAP_2D в сцене не рисуется; CHUNK_LOCAL без chunkBasis скрыт честно, без догадок).

/** Базис активной камеры; заполняется один раз за кадр из camera.matrixWorld. */
export type DebugGizmoCameraBasis = {
    readonly position: Vector3;
    readonly right: Vector3;
    readonly up: Vector3;
    /** Направление взгляда камеры (в сцену). */
    readonly forward: Vector3;
};

export function createDebugGizmoCameraBasis(): DebugGizmoCameraBasis {
    return {
        position: new Vector3(),
        right: new Vector3(1, 0, 0),
        up: new Vector3(0, 1, 0),
        forward: new Vector3(0, 0, -1),
    };
}

/** Снимает position/right/up/forward из world-матрицы камеры (камера смотрит вдоль -Z). */
export function syncDebugGizmoCameraBasis(matrixWorld: Matrix4, out: DebugGizmoCameraBasis) {
    const e = matrixWorld.elements;
    out.position.set(e[12], e[13], e[14]);
    out.right.set(e[0], e[1], e[2]).normalize();
    out.up.set(e[4], e[5], e[6]).normalize();
    out.forward.set(-e[8], -e[9], -e[10]).normalize();
}

const _up = new Vector3(0, 1, 0);
const _basisMatrix = new Matrix4();
const _basisX = new Vector3();
const _basisY = new Vector3();
const _basisZ = new Vector3();
const _spaceQuat = new Quaternion();
const _offset = new Vector3();

/**
 * Кватернион пространства датума → world. Для CHUNK_LOCAL решётка осевая,
 * поэтому кватернион единичный; масштаб клетки применяется в position/direction.
 */
export function resolveDebugGizmoQuaternion(
    space: DebugGizmoSpace,
    snapshot: DebugGizmoOwnerSnapshot,
    camera: DebugGizmoCameraBasis,
    out: Quaternion,
): boolean {
    switch (space) {
        case "WORLD":
        case "CHUNK_LOCAL":
            out.identity();
            return true;
        case "OWNER_LOCAL": {
            const orientation = snapshot.orientation;
            if (orientation) {
                out.set(orientation.x, orientation.y, orientation.z, orientation.w);
                return true;
            }
            out.setFromAxisAngle(_up, snapshot.yaw ?? 0);
            return true;
        }
        case "OWNER_YAW":
            out.setFromAxisAngle(_up, snapshot.yaw ?? 0);
            return true;
        case "CAMERA_BILLBOARD":
            // Плоскость экрана: X — вправо, Y — вверх, Z — к камере.
            _basisZ.copy(camera.forward).multiplyScalar(-1);
            _basisMatrix.makeBasis(camera.right, camera.up, _basisZ);
            out.setFromRotationMatrix(_basisMatrix);
            return true;
        case "SURFACE_TANGENT": {
            // Y — нормаль поверхности; Z — проекция курса владельца на касательную плоскость.
            const normal = snapshot.surfaceNormal;
            if (normal) {
                _basisY.set(normal.x, normal.y, normal.z);
                if (_basisY.lengthSq() <= 0.000001) _basisY.copy(_up);
                _basisY.normalize();
            } else {
                _basisY.copy(_up);
            }
            const yaw = snapshot.yaw ?? 0;
            _basisZ.set(Math.sin(yaw), 0, Math.cos(yaw));
            _basisZ.addScaledVector(_basisY, -_basisZ.dot(_basisY));
            if (_basisZ.lengthSq() <= 0.000001) {
                // Курс совпал с нормалью: берём запасную ось X.
                _basisZ.set(1, 0, 0).addScaledVector(_basisY, -_basisY.x);
            }
            _basisZ.normalize();
            _basisX.crossVectors(_basisY, _basisZ);
            _basisMatrix.makeBasis(_basisX, _basisY, _basisZ);
            out.setFromRotationMatrix(_basisMatrix);
            return true;
        }
        case "MAP_2D":
        default:
            return false;
    }
}

/** Направление из пространства датума в world (для векторов, extents, осей). */
export function resolveDebugGizmoDirection(
    space: DebugGizmoSpace,
    snapshot: DebugGizmoOwnerSnapshot,
    camera: DebugGizmoCameraBasis,
    value: DebugGizmoVec3,
    out: Vector3,
): boolean {
    if (space === "WORLD") {
        out.set(value.x, value.y, value.z);
        return true;
    }
    if (space === "CHUNK_LOCAL") {
        const basis = snapshot.chunkBasis;
        if (!basis || !(basis.cellSize > 0)) return false;
        out.set(value.x, value.y, value.z).multiplyScalar(basis.cellSize);
        return true;
    }
    if (!resolveDebugGizmoQuaternion(space, snapshot, camera, _spaceQuat)) return false;
    out.set(value.x, value.y, value.z).applyQuaternion(_spaceQuat);
    return true;
}

/** Точка из пространства датума в world. */
export function resolveDebugGizmoPosition(
    space: DebugGizmoSpace,
    snapshot: DebugGizmoOwnerSnapshot,
    camera: DebugGizmoCameraBasis,
    value: DebugGizmoVec3,
    out: Vector3,
): boolean {
    switch (space) {
        case "WORLD":
            out.set(value.x, value.y, value.z);
            return true;
        case "CHUNK_LOCAL": {
            const basis = snapshot.chunkBasis;
            if (!basis || !(basis.cellSize > 0)) return false;
            out.set(
                basis.origin.x + value.x * basis.cellSize,
                basis.origin.y + value.y * basis.cellSize,
                basis.origin.z + value.z * basis.cellSize,
            );
            return true;
        }
        case "SURFACE_TANGENT": {
            if (!resolveDebugGizmoQuaternion(space, snapshot, camera, _spaceQuat)) return false;
            const base = snapshot.surfacePoint ?? snapshot.origin;
            out.set(value.x, value.y, value.z).applyQuaternion(_spaceQuat);
            out.x += base.x;
            out.y += base.y;
            out.z += base.z;
            return true;
        }
        case "OWNER_LOCAL":
        case "OWNER_YAW":
        case "CAMERA_BILLBOARD": {
            if (!resolveDebugGizmoQuaternion(space, snapshot, camera, _spaceQuat)) return false;
            const origin = snapshot.origin;
            out.set(value.x, value.y, value.z).applyQuaternion(_spaceQuat);
            out.x += origin.x;
            out.y += origin.y;
            out.z += origin.z;
            return true;
        }
        case "MAP_2D":
        default:
            return false;
    }
}

/** Раскладка billboard-стека шкал; значения уже в world units (масштаб — забота renderer-а). */
export type DebugGizmoStackLayout = {
    readonly sideOffset: number;
    readonly step: number;
    readonly verticalOffset: number;
};

/**
 * Базовая точка датума по его anchor-политике. Датумы с собственными координатами
 * (point/bounds/path и origin у vector) разрешаются через resolveDebugGizmoPosition,
 * anchor даёт точку для шкал/дуг/стрелок без собственного origin.
 */
export function resolveDebugGizmoAnchor(
    anchor: DebugGizmoAnchor,
    space: DebugGizmoSpace,
    snapshot: DebugGizmoOwnerSnapshot,
    camera: DebugGizmoCameraBasis,
    stack: DebugGizmoStackLayout,
    out: Vector3,
): boolean {
    switch (anchor.kind) {
        case "owner_origin": {
            const origin = snapshot.origin;
            out.set(origin.x, origin.y, origin.z);
            return applyAnchorOffset(anchor.offset, space, snapshot, camera, out);
        }
        case "world_point":
            out.set(0, 0, 0);
            return true;
        case "surface_point": {
            const base = snapshot.surfacePoint ?? snapshot.origin;
            out.set(base.x, base.y, base.z);
            return applyAnchorOffset(anchor.offset, space, snapshot, camera, out);
        }
        case "chunk_cell": {
            const basis = snapshot.chunkBasis;
            if (!basis) return false;
            out.set(basis.origin.x, basis.origin.y, basis.origin.z);
            return true;
        }
        case "screen_stack": {
            const origin = snapshot.origin;
            out.set(origin.x, origin.y, origin.z)
                .addScaledVector(camera.right, stack.sideOffset + anchor.slot * stack.step)
                .addScaledVector(camera.up, stack.verticalOffset);
            return true;
        }
        case "map_uv":
        default:
            return false;
    }
}

function applyAnchorOffset(
    offset: DebugGizmoVec3 | undefined,
    space: DebugGizmoSpace,
    snapshot: DebugGizmoOwnerSnapshot,
    camera: DebugGizmoCameraBasis,
    out: Vector3,
): boolean {
    if (!offset) return true;
    if (!resolveDebugGizmoDirection(space, snapshot, camera, offset, _offset)) return false;
    out.add(_offset);
    return true;
}
