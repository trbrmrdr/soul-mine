import {
    ColorRepresentation,
    ConeGeometry,
    CylinderGeometry,
    DoubleSide,
    Euler,
    Group,
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    PlaneGeometry,
    RingGeometry,
    Vector3,
} from "three";

// Общие world-debug примитивы Soulmine.
// Каждый gizmo создаёт геометрию один раз и на кадр меняет только transform/scale/drawRange,
// поэтому его можно обновлять каждый кадр без GC-мусора. Скрытый gizmo не должен обновляться.

const DEBUG_GIZMO_RENDER_ORDER = 990;

// Юнит-геометрии с pivot в основании: масштаб по Y задаёт длину.
const _unitShaftGeometry = new CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
const _unitHeadGeometry = new ConeGeometry(1, 1, 8).translate(0, 0.5, 0);
const _unitPlaneGeometry = new PlaneGeometry(1, 1).translate(0, 0.5, 0);

const _tmpDirection = new Vector3();
const _tmpBasis = new Matrix4();
const _tmpNormal = new Vector3();
const _tmpEuler = new Euler();

function makeDebugMaterial(color: ColorRepresentation, opacity: number) {
    return new MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
        side: DoubleSide,
    });
}

function markDebugMesh(mesh: Mesh) {
    mesh.renderOrder = DEBUG_GIZMO_RENDER_ORDER;
    mesh.frustumCulled = false;
    return mesh;
}

function disposeMeshMaterial(mesh: Mesh) {
    const material = mesh.material as Material | Material[];
    if (Array.isArray(material)) {
        material.forEach((it) => it.dispose());
        return;
    }
    material.dispose();
}

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value));
}

/**
 * Стрелка силы: тусклое основание показывает полную длину вектора,
 * яркое заполнение растёт по progress (функция плавности фазы), конус — направление.
 */
export class DebugFillArrow extends Group {
    private readonly _shaft: Mesh;
    private readonly _fill: Mesh;
    private readonly _head: Mesh;

    constructor(color: ColorRepresentation) {
        super();
        this._shaft = markDebugMesh(new Mesh(_unitShaftGeometry, makeDebugMaterial(color, 0.26)));
        this._fill = markDebugMesh(new Mesh(_unitShaftGeometry, makeDebugMaterial(color, 0.95)));
        this._head = markDebugMesh(new Mesh(_unitHeadGeometry, makeDebugMaterial(color, 0.95)));
        this.add(this._shaft, this._fill, this._head);
    }

    setColor(color: ColorRepresentation) {
        (this._shaft.material as MeshBasicMaterial).color.set(color);
        (this._fill.material as MeshBasicMaterial).color.set(color);
        (this._head.material as MeshBasicMaterial).color.set(color);
    }

    /** direction — полный вектор (не нормированный); progress 0..1 — заполнение вдоль вектора. */
    set(from: Vector3, direction: Vector3, radius: number, progress: number) {
        const length = direction.length();
        if (length <= 0.000001 || radius <= 0) {
            this.visible = false;
            return;
        }
        this.visible = true;
        _tmpDirection.copy(direction).multiplyScalar(1 / length);

        const headLength = Math.min(length * 0.34, Math.max(radius * 3.4, 0.018));
        const shaftLength = Math.max(0.0001, length - headLength);

        this.position.copy(from);
        this.quaternion.setFromUnitVectors(DebugFillArrow._up, _tmpDirection);

        this._shaft.scale.set(radius, shaftLength, radius);
        const fillLength = shaftLength * clamp01(progress);
        this._fill.visible = fillLength > 0.0001;
        this._fill.scale.set(radius * 1.45, Math.max(0.0001, fillLength), radius * 1.45);
        this._head.position.set(0, shaftLength, 0);
        this._head.scale.set(radius * 2.6, headLength, radius * 2.6);
    }

    dispose() {
        disposeMeshMaterial(this._shaft);
        disposeMeshMaterial(this._fill);
        disposeMeshMaterial(this._head);
        this.removeFromParent();
    }

    private static readonly _up = new Vector3(0, 1, 0);
}

export type DebugSectorGaugeOptions = {
    color: ColorRepresentation;
    innerRadius?: number;
    outerRadius?: number;
    arc?: number;
    segments?: number;
    maxTicks?: number;
};

/**
 * Плоский сектор-шкала (обрезанный сектор кольца): заполнение по доле 0..1,
 * тики — пороги, маркер — текущее сырое значение. Ложится горизонтально вокруг точки.
 */
export class DebugSectorGauge extends Group {
    private readonly _arc: number;
    private readonly _segments: number;
    private readonly _midRadius: number;
    private readonly _thetaStart: number;
    private readonly _back: Mesh;
    private readonly _fill: Mesh;
    private readonly _marker: Mesh;
    private readonly _ticks: Mesh[] = [];
    private readonly _fillGeometry: RingGeometry;
    private readonly _backGeometry: RingGeometry;

    constructor(options: DebugSectorGaugeOptions) {
        super();
        const inner = options.innerRadius ?? 0.74;
        const outer = options.outerRadius ?? 1;
        this._arc = options.arc ?? Math.PI * 0.66;
        this._segments = options.segments ?? 48;
        this._midRadius = (inner + outer) * 0.5;
        // Сектор центрируется на локальную ось +Y плоскости кольца.
        this._thetaStart = Math.PI * 0.5 - this._arc * 0.5;

        this._backGeometry = new RingGeometry(inner, outer, this._segments, 1, this._thetaStart, this._arc);
        this._fillGeometry = new RingGeometry(inner, outer, this._segments, 1, this._thetaStart, this._arc);
        this._back = markDebugMesh(new Mesh(this._backGeometry, makeDebugMaterial(options.color, 0.16)));
        this._fill = markDebugMesh(new Mesh(this._fillGeometry, makeDebugMaterial(options.color, 0.62)));
        this._marker = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial("#ffffff", 0.95)));
        this.add(this._back, this._fill, this._marker);

        const maxTicks = Math.max(0, options.maxTicks ?? 4);
        for (let i = 0; i < maxTicks; i++) {
            const tick = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial(options.color, 0.8)));
            tick.visible = false;
            this._ticks.push(tick);
            this.add(tick);
        }
    }

    setColor(color: ColorRepresentation) {
        (this._back.material as MeshBasicMaterial).color.set(color);
        (this._fill.material as MeshBasicMaterial).color.set(color);
        this._ticks.forEach((tick) => (tick.material as MeshBasicMaterial).color.set(color));
    }

    /** Горизонтальная укладка: сектор лежит в XZ, центр дуги смотрит вдоль yaw. */
    setPose(center: Vector3, yaw: number, radius: number) {
        this.position.copy(center);
        this.scale.setScalar(Math.max(0.0001, radius));
        this.quaternion.setFromEuler(_tmpEuler.set(-Math.PI * 0.5, yaw + Math.PI, 0, "YXZ"));
    }

    /** fraction — заполнение 0..1; markerT — позиция маркера 0..1 (null скрывает); ticks — пороги 0..1. */
    setValue(fraction: number, markerT: number | null, ticks: readonly number[] = []) {
        const fillSegments = Math.round(clamp01(fraction) * this._segments);
        this._fill.visible = fillSegments > 0;
        this._fillGeometry.setDrawRange(0, fillSegments * 6);

        this._placeRadialMark(this._marker, markerT, 0.34, 1.18);
        for (let i = 0; i < this._ticks.length; i++) {
            this._placeRadialMark(this._ticks[i], i < ticks.length ? ticks[i] : null, 0.22, 1.06);
        }
    }

    private _placeRadialMark(mesh: Mesh, t: number | null, width: number, lengthK: number) {
        if (t == null || !Number.isFinite(t)) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        const angle = this._thetaStart + clamp01(t) * this._arc;
        const thickness = (1 - this._midRadius) * width;
        const markLength = (1 - this._midRadius) * 2 * lengthK;
        // Плоская метка поперёк кольца: pivot-plane растёт из середины кольца наружу.
        mesh.position.set(
            Math.cos(angle) * (this._midRadius - markLength * 0.5),
            Math.sin(angle) * (this._midRadius - markLength * 0.5),
            0.002,
        );
        mesh.scale.set(thickness, markLength, 1);
        mesh.rotation.set(0, 0, angle - Math.PI * 0.5);
    }

    dispose() {
        this._backGeometry.dispose();
        this._fillGeometry.dispose();
        disposeMeshMaterial(this._back);
        disposeMeshMaterial(this._fill);
        disposeMeshMaterial(this._marker);
        this._ticks.forEach((tick) => disposeMeshMaterial(tick));
        this.removeFromParent();
    }
}

export type DebugBarGaugeOptions = {
    color: ColorRepresentation;
    maxTicks?: number;
};

/**
 * Линейка-шкала по образцу grass height meter: подложка полной шкалы,
 * заполнение по доле 0..1, белый маркер-указатель текущего значения и тики порогов.
 */
export class DebugBarGauge extends Group {
    private readonly _back: Mesh;
    private readonly _fill: Mesh;
    private readonly _marker: Mesh;
    private readonly _ticks: Mesh[] = [];
    private _height = 1;
    private _width = 0.03;

    constructor(options: DebugBarGaugeOptions) {
        super();
        this._back = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial(options.color, 0.2)));
        this._fill = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial(options.color, 0.85)));
        this._marker = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial("#ffffff", 0.95)));
        this.add(this._back, this._fill, this._marker);

        const maxTicks = Math.max(0, options.maxTicks ?? 4);
        for (let i = 0; i < maxTicks; i++) {
            const tick = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial(options.color, 0.7)));
            tick.visible = false;
            this._ticks.push(tick);
            this.add(tick);
        }
    }

    setColor(color: ColorRepresentation) {
        (this._back.material as MeshBasicMaterial).color.set(color);
        (this._fill.material as MeshBasicMaterial).color.set(color);
        this._ticks.forEach((tick) => (tick.material as MeshBasicMaterial).color.set(color));
    }

    setFillOpacity(opacity: number) {
        (this._fill.material as MeshBasicMaterial).opacity = clamp01(opacity);
    }

    /** Позиция низа шкалы + billboard-оси (right/up), размер шкалы. */
    setPose(bottomCenter: Vector3, right: Vector3, up: Vector3, height: number, width: number) {
        this._height = Math.max(0.0001, height);
        this._width = Math.max(0.0001, width);
        this.position.copy(bottomCenter);
        _tmpNormal.copy(right).cross(up);
        _tmpBasis.makeBasis(right, up, _tmpNormal);
        this.quaternion.setFromRotationMatrix(_tmpBasis);
        this._back.scale.set(this._width, this._height, 1);
    }

    /** fillK — заполнение 0..1; markerT — маркер 0..1 (null скрывает); ticks — пороги 0..1. */
    setValue(fillK: number, markerT: number | null, ticks: readonly number[] = []) {
        const fillHeight = this._height * clamp01(fillK);
        this._fill.visible = fillHeight > 0.0001;
        this._fill.scale.set(this._width * 0.56, Math.max(0.0001, fillHeight), 1);
        this._fill.position.z = 0.001;

        this._placeMark(this._marker, markerT, 1.7, 0.0026, 0.002);
        for (let i = 0; i < this._ticks.length; i++) {
            this._placeMark(this._ticks[i], i < ticks.length ? ticks[i] : null, 1.3, 0.0018, 0.0015);
        }
    }

    private _placeMark(mesh: Mesh, t: number | null, widthK: number, thickness: number, z: number) {
        if (t == null || !Number.isFinite(t)) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        mesh.scale.set(this._width * widthK, thickness, 1);
        mesh.position.set(0, this._height * clamp01(t) - thickness * 0.5, z);
    }

    dispose() {
        disposeMeshMaterial(this._back);
        disposeMeshMaterial(this._fill);
        disposeMeshMaterial(this._marker);
        this._ticks.forEach((tick) => disposeMeshMaterial(tick));
        this.removeFromParent();
    }
}
