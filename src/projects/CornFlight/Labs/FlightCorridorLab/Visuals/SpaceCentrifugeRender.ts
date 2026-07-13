import * as THREE from "three";
import type { CorridorSample } from "../Corridor";

export type SpaceCentrifugeRenderOptions = {
    count?: number;
    axialSpan?: number;
    minScale?: number;
    maxScale?: number;
    seed?: number;
};

export type SpaceCentrifugeFrame = Pick<
    CorridorSample,
    "position" | "tangent" | "up" | "right" | "radiusU" | "radiusV"
>;

/**
 * Игровое поле низкополигональных астероидов вокруг локального corridor frame.
 * Слоты детерминированы, а per-frame меняются только instance matrices.
 */
export class SpaceCentrifugeRender extends THREE.Group {
    readonly mesh: THREE.InstancedMesh<THREE.IcosahedronGeometry, THREE.MeshStandardMaterial>;

    private readonly _capacity: number;
    private _activeCount: number;
    private readonly _axialSpan: number;
    private readonly _slotAxial: Float32Array;
    private readonly _slotAngle: Float32Array;
    private readonly _slotRadius: Float32Array;
    private readonly _slotAngularSpeed: Float32Array;
    private readonly _slotDrift: Float32Array;
    private readonly _slotScale: Float32Array;
    private readonly _slotSpin: Float32Array;
    private readonly _slotPhase: Float32Array;
    private readonly _slotAxis: Float32Array;
    private readonly _matrix = new THREE.Matrix4();
    private readonly _basisMatrix = new THREE.Matrix4();
    private readonly _position = new THREE.Vector3();
    private readonly _scale = new THREE.Vector3();
    private readonly _spinAxis = new THREE.Vector3();
    private readonly _frameQuaternion = new THREE.Quaternion();
    private readonly _spinQuaternion = new THREE.Quaternion();
    private readonly _quaternion = new THREE.Quaternion();
    private readonly _color = new THREE.Color();

    constructor(options: SpaceCentrifugeRenderOptions = {}) {
        super();
        this.name = "corn-flight-space-centrifuge";
        this._capacity = Math.max(1, Math.floor(options.count ?? 48));
        this._activeCount = this._capacity;
        this._axialSpan = Math.max(100, options.axialSpan ?? 1800);
        this._slotAxial = new Float32Array(this._capacity);
        this._slotAngle = new Float32Array(this._capacity);
        this._slotRadius = new Float32Array(this._capacity);
        this._slotAngularSpeed = new Float32Array(this._capacity);
        this._slotDrift = new Float32Array(this._capacity);
        this._slotScale = new Float32Array(this._capacity);
        this._slotSpin = new Float32Array(this._capacity);
        this._slotPhase = new Float32Array(this._capacity);
        this._slotAxis = new Float32Array(this._capacity * 3);

        const geometry = createAsteroidGeometry();
        const material = new THREE.MeshStandardMaterial({
            color: "#8796b8",
            emissive: "#11182f",
            emissiveIntensity: 0.32,
            roughness: 0.9,
            metalness: 0.08,
            flatShading: true,
        });
        this.mesh = new THREE.InstancedMesh(geometry, material, this._capacity);
        this.mesh.name = "corn-flight-space-centrifuge-asteroids";
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = false;
        this.mesh.receiveShadow = false;
        this.mesh.renderOrder = 22;
        this.add(this.mesh);

        this._initializeSlots(
            Number.isFinite(options.seed) ? Math.floor(options.seed as number) : 0x52f15e,
            Math.max(1, options.minScale ?? 14),
            Math.max(1, options.maxScale ?? 54),
        );
        this.visible = false;
    }

    update(
        frame: SpaceCentrifugeFrame,
        elapsed: number,
        corridorCenter: THREE.Vector3 = frame.position,
        radiusScale = 1,
        axialScale = 1,
    ) {
        if (!this.visible) return 0;
        const time = Number.isFinite(elapsed) ? elapsed : 0;
        const scale = THREE.MathUtils.clamp(Number.isFinite(radiusScale) ? radiusScale : 1, 0.1, 4);
        const depthScale = THREE.MathUtils.clamp(Number.isFinite(axialScale) ? axialScale : 1, 0.1, 6);
        const radiusU = Math.max(20, frame.radiusU * scale);
        const radiusV = Math.max(20, frame.radiusV * scale);
        this._basisMatrix.makeBasis(frame.right, frame.up, frame.tangent);
        this._frameQuaternion.setFromRotationMatrix(this._basisMatrix).normalize();

        for (let index = 0; index < this._activeCount; index += 1) {
            const angle = this._slotAngle[index] + time * this._slotAngularSpeed[index];
            const axial = wrapCentered(
                this._slotAxial[index] + time * this._slotDrift[index],
                this._axialSpan,
            ) * depthScale;
            const radial = this._slotRadius[index];
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            this._position.copy(corridorCenter)
                .addScaledVector(frame.tangent, axial)
                .addScaledVector(frame.right, cos * radiusU * radial)
                .addScaledVector(frame.up, sin * radiusV * radial);

            const axisOffset = index * 3;
            this._spinAxis.set(
                this._slotAxis[axisOffset],
                this._slotAxis[axisOffset + 1],
                this._slotAxis[axisOffset + 2],
            );
            this._spinQuaternion.setFromAxisAngle(
                this._spinAxis,
                this._slotPhase[index] + time * this._slotSpin[index],
            );
            this._quaternion.copy(this._frameQuaternion).multiply(this._spinQuaternion);
            const asteroidScale = this._slotScale[index];
            this._scale.set(
                asteroidScale,
                asteroidScale * (0.72 + 0.22 * Math.abs(sin)),
                asteroidScale * (0.8 + 0.18 * Math.abs(cos)),
            );
            this._matrix.compose(this._position, this._quaternion, this._scale);
            this.mesh.setMatrixAt(index, this._matrix);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        return this._activeCount;
    }

    setVisible(visible: boolean) {
        this.visible = visible;
        return this;
    }

    setActiveCount(count: number) {
        this._activeCount = THREE.MathUtils.clamp(Math.round(count), 0, this._capacity);
        this.mesh.count = this._activeCount;
        return this;
    }

    dispose() {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
        this.clear();
    }

    private _initializeSlots(seed: number, minScale: number, maxScale: number) {
        let state = seed >>> 0;
        const random = () => {
            state = (state * 1664525 + 1013904223) >>> 0;
            return state / 0xffffffff;
        };
        const low = Math.min(minScale, maxScale);
        const high = Math.max(minScale, maxScale);
        for (let index = 0; index < this._capacity; index += 1) {
            this._slotAxial[index] = (random() - 0.5) * this._axialSpan;
            this._slotAngle[index] = random() * Math.PI * 2;
            this._slotRadius[index] = 0.58 + random() * 1.22;
            this._slotAngularSpeed[index] = (0.08 + random() * 0.19) * (random() < 0.5 ? -1 : 1);
            this._slotDrift[index] = 18 + random() * 42;
            this._slotScale[index] = THREE.MathUtils.lerp(low, high, Math.pow(random(), 1.55));
            this._slotSpin[index] = (0.18 + random() * 0.72) * (random() < 0.5 ? -1 : 1);
            this._slotPhase[index] = random() * Math.PI * 2;
            const axisOffset = index * 3;
            let axisX = random() * 2 - 1;
            let axisY = random() * 2 - 1;
            let axisZ = random() * 2 - 1;
            const axisLength = Math.hypot(axisX, axisY, axisZ) || 1;
            axisX /= axisLength;
            axisY /= axisLength;
            axisZ /= axisLength;
            this._slotAxis[axisOffset] = axisX;
            this._slotAxis[axisOffset + 1] = axisY;
            this._slotAxis[axisOffset + 2] = axisZ;

            this._color.setHSL(0.58 + random() * 0.09, 0.18 + random() * 0.22, 0.42 + random() * 0.24);
            this.mesh.setColorAt(index, this._color);
        }
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }
}

function createAsteroidGeometry() {
    const geometry = new THREE.IcosahedronGeometry(1, 0);
    const positions = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let index = 0; index < positions.count; index += 1) {
        const x = positions.getX(index);
        const y = positions.getY(index);
        const z = positions.getZ(index);
        const hash = Math.sin(x * 31.17 + y * 47.73 + z * 73.91) * 43758.5453;
        const radius = 0.78 + (hash - Math.floor(hash)) * 0.36;
        positions.setXYZ(index, x * radius, y * radius, z * radius);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    return geometry;
}

function wrapCentered(value: number, span: number) {
    return ((value + span * 0.5) % span + span) % span - span * 0.5;
}
