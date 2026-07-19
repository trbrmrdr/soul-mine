import {
    BufferAttribute,
    BufferGeometry,
    ColorRepresentation,
    ConeGeometry,
    CylinderGeometry,
    DoubleSide,
    DynamicDrawUsage,
    Euler,
    Group,
    LineBasicMaterial,
    LineSegments,
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    OctahedronGeometry,
    PlaneGeometry,
    Quaternion,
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

export type DebugArcGaugeOptions = {
    color: ColorRepresentation;
    innerRadius?: number;
    outerRadius?: number;
    /** Сегментов на радиан окна (плотность дуги). */
    segmentsPerRadian?: number;
    maxTicks?: number;
};

/**
 * Знаковая угловая дуга в произвольной плоскости: окно [minAngle..maxAngle] радиан
 * вокруг нулевой метки (локальная ось +Y), заполнение растёт от нуля в сторону знака
 * значения, белая игла — текущий угол, target-маркер — целевой, тики — опорные углы.
 * Плоскость задаёт кватернион (локальная XY-плоскость дуги).
 */
export class DebugArcGauge extends Group {
    private readonly _inner: number;
    private readonly _outer: number;
    private readonly _midRadius: number;
    private readonly _segmentsPerRadian: number;
    private _minAngle = 0;
    private _maxAngle = 0;
    private _posSegments = 0;
    private _negSegments = 0;
    private _backGeometry: RingGeometry | null = null;
    private _posFillGeometry: RingGeometry | null = null;
    private _negFillGeometry: RingGeometry | null = null;
    private readonly _back: Mesh;
    private readonly _posFill: Mesh;
    private readonly _negFill: Mesh;
    private readonly _zeroMark: Mesh;
    private readonly _needle: Mesh;
    private readonly _target: Mesh;
    private readonly _ticks: Mesh[] = [];

    constructor(options: DebugArcGaugeOptions) {
        super();
        this._inner = options.innerRadius ?? 0.82;
        this._outer = options.outerRadius ?? 1;
        this._midRadius = (this._inner + this._outer) * 0.5;
        this._segmentsPerRadian = Math.max(4, options.segmentsPerRadian ?? 22);

        this._back = markDebugMesh(new Mesh(undefined, makeDebugMaterial(options.color, 0.16)));
        this._posFill = markDebugMesh(new Mesh(undefined, makeDebugMaterial(options.color, 0.62)));
        this._negFill = markDebugMesh(new Mesh(undefined, makeDebugMaterial(options.color, 0.62)));
        this._zeroMark = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial(options.color, 0.9)));
        this._needle = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial("#ffffff", 0.95)));
        this._target = markDebugMesh(new Mesh(_unitPlaneGeometry, makeDebugMaterial(options.color, 0.95)));
        this.add(this._back, this._posFill, this._negFill, this._zeroMark, this._needle, this._target);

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
        (this._posFill.material as MeshBasicMaterial).color.set(color);
        (this._negFill.material as MeshBasicMaterial).color.set(color);
        (this._zeroMark.material as MeshBasicMaterial).color.set(color);
        (this._target.material as MeshBasicMaterial).color.set(color);
        this._ticks.forEach((tick) => (tick.material as MeshBasicMaterial).color.set(color));
    }

    /** Плоскость дуги: локальная XY после кватерниона; ноль окна — вдоль локальной +Y. */
    setPose(center: Vector3, quaternion: Quaternion, radius: number) {
        this.position.copy(center);
        this.quaternion.copy(quaternion);
        this.scale.setScalar(Math.max(0.0001, radius));
    }

    /** Пересобирает геометрию только при изменении окна. */
    setRange(minAngle: number, maxAngle: number) {
        const min = Math.min(0, minAngle);
        const max = Math.max(0, maxAngle);
        if (Math.abs(min - this._minAngle) < 0.0001 && Math.abs(max - this._maxAngle) < 0.0001) return;
        this._minAngle = min;
        this._maxAngle = max;
        this._disposeArcGeometries();

        // Локальный угол a (от +Y к +X) → theta кольца: theta = π/2 − a.
        const span = Math.max(0.001, max - min);
        const backSegments = Math.max(4, Math.round(span * this._segmentsPerRadian));
        this._backGeometry = new RingGeometry(this._inner, this._outer, backSegments, 1, Math.PI * 0.5 - max, span);
        this._back.geometry = this._backGeometry;

        this._posSegments = Math.max(1, Math.round(Math.max(0.001, max) * this._segmentsPerRadian));
        this._posFillGeometry = new RingGeometry(this._inner, this._outer, this._posSegments, 1, Math.PI * 0.5 - max, Math.max(0.001, max));
        this._posFill.geometry = this._posFillGeometry;

        this._negSegments = Math.max(1, Math.round(Math.max(0.001, -min) * this._segmentsPerRadian));
        this._negFillGeometry = new RingGeometry(this._inner, this._outer, this._negSegments, 1, Math.PI * 0.5, Math.max(0.001, -min));
        this._negFill.geometry = this._negFillGeometry;
    }

    /** value/target/ticks — углы в радианах внутри окна; target null скрывает маркер. */
    setValue(value: number, target: number | null, ticks: readonly number[] = []) {
        const clamped = Math.max(this._minAngle, Math.min(this._maxAngle, value));
        if (clamped >= 0) {
            const n = Math.round(clamp01(this._maxAngle > 0 ? clamped / this._maxAngle : 0) * this._posSegments);
            // Сегменты у нуля лежат в конце ленты theta: рисуем последние n.
            this._posFill.visible = n > 0;
            this._posFillGeometry?.setDrawRange((this._posSegments - n) * 6, n * 6);
            this._negFill.visible = false;
        } else {
            const n = Math.round(clamp01(this._minAngle < 0 ? clamped / this._minAngle : 0) * this._negSegments);
            this._negFill.visible = n > 0;
            this._negFillGeometry?.setDrawRange(0, n * 6);
            this._posFill.visible = false;
        }

        this._placeAngleMark(this._zeroMark, 0, 0.2, 1.04);
        this._placeAngleMark(this._needle, clamped, 0.3, 1.24);
        this._placeAngleMark(this._target, target, 0.24, 1.12);
        for (let i = 0; i < this._ticks.length; i++) {
            this._placeAngleMark(this._ticks[i], i < ticks.length ? ticks[i] : null, 0.18, 1.02);
        }
    }

    private _placeAngleMark(mesh: Mesh, angle: number | null, width: number, lengthK: number) {
        if (angle == null || !Number.isFinite(angle)) {
            mesh.visible = false;
            return;
        }
        mesh.visible = true;
        const a = Math.max(this._minAngle, Math.min(this._maxAngle, angle));
        const thickness = (this._outer - this._midRadius) * width * 2;
        const markLength = (this._outer - this._inner) * lengthK;
        mesh.position.set(
            Math.sin(a) * (this._midRadius - markLength * 0.5),
            Math.cos(a) * (this._midRadius - markLength * 0.5),
            0.002,
        );
        mesh.scale.set(thickness, markLength, 1);
        mesh.rotation.set(0, 0, -a);
    }

    private _disposeArcGeometries() {
        this._backGeometry?.dispose();
        this._posFillGeometry?.dispose();
        this._negFillGeometry?.dispose();
        this._backGeometry = null;
        this._posFillGeometry = null;
        this._negFillGeometry = null;
    }

    dispose() {
        this._disposeArcGeometries();
        disposeMeshMaterial(this._back);
        disposeMeshMaterial(this._posFill);
        disposeMeshMaterial(this._negFill);
        disposeMeshMaterial(this._zeroMark);
        disposeMeshMaterial(this._needle);
        disposeMeshMaterial(this._target);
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

// ---------------------------------------------------------------------------
// Примитивы Debug Gizmo Contract: point / bounds / path.
// Те же инварианты: юнит-геометрии создаются один раз на модуль, на кадр меняются
// только transform/scale/drawRange, материалы depthTest:false / renderOrder 990.
// ---------------------------------------------------------------------------

function makeDebugLineMaterial(color: ColorRepresentation, opacity: number) {
    return new LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthTest: false,
        depthWrite: false,
    });
}

function markDebugLine(line: LineSegments) {
    line.renderOrder = DEBUG_GIZMO_RENDER_ORDER;
    line.frustumCulled = false;
    return line;
}

function buildWireGeometry(points: readonly number[][], edges: readonly number[]) {
    const positions = new Float32Array(edges.length * 3);
    for (let i = 0; i < edges.length; i++) {
        const p = points[edges[i]];
        positions[i * 3] = p[0];
        positions[i * 3 + 1] = p[1];
        positions[i * 3 + 2] = p[2];
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    return geometry;
}

function buildCircleWirePoints(segments: number, plane: "xy" | "xz" | "yz") {
    const points: number[][] = [];
    for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        if (plane === "xy") points.push([c, s, 0]);
        else if (plane === "xz") points.push([c, 0, s]);
        else points.push([0, c, s]);
    }
    return points;
}

function buildCircleEdges(segments: number, offset: number) {
    const edges: number[] = [];
    for (let i = 0; i < segments; i++) {
        edges.push(offset + i, offset + ((i + 1) % segments));
    }
    return edges;
}

const WIRE_CIRCLE_SEGMENTS = 32;

// Куб с полуразмером 1: scale задаёт extents напрямую.
const _unitBoxWireGeometry = buildWireGeometry(
    [
        [-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1],
        [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1],
    ],
    [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7],
);

// Сфера радиуса 1 из трёх ортогональных окружностей: non-uniform scale даёт эллипсоид.
const _unitSphereWireGeometry = (() => {
    const points = [
        ...buildCircleWirePoints(WIRE_CIRCLE_SEGMENTS, "xy"),
        ...buildCircleWirePoints(WIRE_CIRCLE_SEGMENTS, "xz"),
        ...buildCircleWirePoints(WIRE_CIRCLE_SEGMENTS, "yz"),
    ];
    const edges = [
        ...buildCircleEdges(WIRE_CIRCLE_SEGMENTS, 0),
        ...buildCircleEdges(WIRE_CIRCLE_SEGMENTS, WIRE_CIRCLE_SEGMENTS),
        ...buildCircleEdges(WIRE_CIRCLE_SEGMENTS, WIRE_CIRCLE_SEGMENTS * 2),
    ];
    return buildWireGeometry(points, edges);
})();

// Цилиндр: радиус 1 в XZ, полувысота 1 по Y; scale.x/z — радиусы, scale.y — полувысота.
const _unitCylinderWireGeometry = (() => {
    const bottom = buildCircleWirePoints(WIRE_CIRCLE_SEGMENTS, "xz").map((p) => [p[0], -1, p[2]]);
    const top = buildCircleWirePoints(WIRE_CIRCLE_SEGMENTS, "xz").map((p) => [p[0], 1, p[2]]);
    const points = [...bottom, ...top];
    const edges = [
        ...buildCircleEdges(WIRE_CIRCLE_SEGMENTS, 0),
        ...buildCircleEdges(WIRE_CIRCLE_SEGMENTS, WIRE_CIRCLE_SEGMENTS),
    ];
    const quarter = WIRE_CIRCLE_SEGMENTS / 4;
    for (let i = 0; i < 4; i++) {
        const k = i * quarter;
        edges.push(k, WIRE_CIRCLE_SEGMENTS + k);
    }
    return buildWireGeometry(points, edges);
})();

const _unitPointGeometry = new OctahedronGeometry(1, 0);

/** Точка-маркер (октаэдр): позиция + world-размер. */
export class DebugPointMark extends Group {
    private readonly _mesh: Mesh;

    constructor(color: ColorRepresentation) {
        super();
        this._mesh = markDebugMesh(new Mesh(_unitPointGeometry, makeDebugMaterial(color, 0.9)));
        this.add(this._mesh);
    }

    setColor(color: ColorRepresentation) {
        (this._mesh.material as MeshBasicMaterial).color.set(color);
    }

    set(position: Vector3, size: number) {
        if (!(size > 0)) {
            this.visible = false;
            return;
        }
        this.visible = true;
        this.position.copy(position);
        this.scale.setScalar(size);
    }

    dispose() {
        disposeMeshMaterial(this._mesh);
        this.removeFromParent();
    }
}

export type DebugBoundsShape = "box" | "sphere" | "cylinder";

/**
 * Wireframe-объём: box / sphere(эллипсоид) / cylinder на общих юнит-геометриях.
 * extents — полуразмеры по осям; rotation — ориентация объёма.
 */
export class DebugBoundsWire extends Group {
    private readonly _material: LineBasicMaterial;
    private readonly _box: LineSegments;
    private readonly _sphere: LineSegments;
    private readonly _cylinder: LineSegments;

    constructor(color: ColorRepresentation) {
        super();
        this._material = makeDebugLineMaterial(color, 0.8);
        this._box = markDebugLine(new LineSegments(_unitBoxWireGeometry, this._material));
        this._sphere = markDebugLine(new LineSegments(_unitSphereWireGeometry, this._material));
        this._cylinder = markDebugLine(new LineSegments(_unitCylinderWireGeometry, this._material));
        this._box.visible = false;
        this._sphere.visible = false;
        this._cylinder.visible = false;
        this.add(this._box, this._sphere, this._cylinder);
    }

    setColor(color: ColorRepresentation) {
        this._material.color.set(color);
    }

    set(center: Vector3, extents: Vector3, shape: DebugBoundsShape, rotation?: Quaternion | null) {
        const x = Math.abs(extents.x);
        const y = Math.abs(extents.y);
        const z = Math.abs(extents.z);
        if (x <= 0.000001 && y <= 0.000001 && z <= 0.000001) {
            this.visible = false;
            return;
        }
        this.visible = true;
        this.position.copy(center);
        if (rotation) this.quaternion.copy(rotation);
        else this.quaternion.identity();
        this.scale.set(Math.max(0.000001, x), Math.max(0.000001, y), Math.max(0.000001, z));

        this._box.visible = shape === "box";
        this._sphere.visible = shape === "sphere";
        this._cylinder.visible = shape === "cylinder";
    }

    dispose() {
        // Юнит-геометрии общие для модуля и не освобождаются.
        this._material.dispose();
        this.removeFromParent();
    }
}

export type DebugPathForm = "polyline" | "loop" | "frustum";

const FRUSTUM_EDGES = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
const PATH_INITIAL_CAPACITY = 32;

/**
 * Полилиния/контур/frustum одним LineSegments. Точки пишутся потоково
 * (begin → setPoint → commit) в переиспользуемый буфер; аллокация происходит
 * только при росте capacity, не на кадр. Для form="frustum" ровно 8 точек:
 * near(4) затем far(4).
 */
export class DebugPathLine extends Group {
    private readonly _line: LineSegments;
    private readonly _material: LineBasicMaterial;
    private _geometry: BufferGeometry;
    private _positionAttr: BufferAttribute;
    private _points: Float32Array;
    private _capacityPoints = 0;
    private _pointCount = 0;
    private _form: DebugPathForm = "polyline";

    constructor(color: ColorRepresentation) {
        super();
        this._material = makeDebugLineMaterial(color, 0.85);
        this._points = new Float32Array(PATH_INITIAL_CAPACITY * 3);
        this._capacityPoints = PATH_INITIAL_CAPACITY;
        this._geometry = new BufferGeometry();
        this._positionAttr = new BufferAttribute(new Float32Array(PATH_INITIAL_CAPACITY * 2 * 3), 3);
        this._positionAttr.setUsage(DynamicDrawUsage);
        this._geometry.setAttribute("position", this._positionAttr);
        this._geometry.setDrawRange(0, 0);
        this._line = markDebugLine(new LineSegments(this._geometry, this._material));
        this.add(this._line);
    }

    setColor(color: ColorRepresentation) {
        this._material.color.set(color);
    }

    /** Начинает запись точек; расширяет буферы только при нехватке capacity. */
    begin(form: DebugPathForm, pointCount: number) {
        this._form = form;
        this._pointCount = Math.max(0, Math.floor(pointCount));
        if (this._pointCount > this._capacityPoints) {
            let next = Math.max(this._capacityPoints * 2, PATH_INITIAL_CAPACITY);
            while (next < this._pointCount) next *= 2;
            this._capacityPoints = next;
            this._points = new Float32Array(next * 3);
            const segmentVertices = Math.max(next * 2, FRUSTUM_EDGES.length);
            this._geometry.dispose();
            this._geometry = new BufferGeometry();
            this._positionAttr = new BufferAttribute(new Float32Array(segmentVertices * 3), 3);
            this._positionAttr.setUsage(DynamicDrawUsage);
            this._geometry.setAttribute("position", this._positionAttr);
            this._geometry.setDrawRange(0, 0);
            this._line.geometry = this._geometry;
        }
    }

    setPoint(index: number, x: number, y: number, z: number) {
        if (index < 0 || index >= this._pointCount) return;
        const i = index * 3;
        this._points[i] = x;
        this._points[i + 1] = y;
        this._points[i + 2] = z;
    }

    /** Собирает segment-буфер по форме и точкам; вызывать один раз после setPoint. */
    commit() {
        const n = this._pointCount;
        const target = this._positionAttr.array as Float32Array;
        let v = 0;
        if (this._form === "frustum") {
            if (n !== 8) {
                this.visible = false;
                this._geometry.setDrawRange(0, 0);
                return;
            }
            for (let i = 0; i < FRUSTUM_EDGES.length; i++) {
                const p = FRUSTUM_EDGES[i] * 3;
                target[v++] = this._points[p];
                target[v++] = this._points[p + 1];
                target[v++] = this._points[p + 2];
            }
        } else {
            const segments = this._form === "loop" ? n : n - 1;
            if (segments <= 0) {
                this.visible = false;
                this._geometry.setDrawRange(0, 0);
                return;
            }
            for (let i = 0; i < segments; i++) {
                const a = i * 3;
                const b = ((i + 1) % n) * 3;
                target[v++] = this._points[a];
                target[v++] = this._points[a + 1];
                target[v++] = this._points[a + 2];
                target[v++] = this._points[b];
                target[v++] = this._points[b + 1];
                target[v++] = this._points[b + 2];
            }
        }
        this.visible = v > 0;
        this._positionAttr.needsUpdate = true;
        this._geometry.setDrawRange(0, v / 3);
    }

    dispose() {
        this._geometry.dispose();
        this._material.dispose();
        this.removeFromParent();
    }
}
