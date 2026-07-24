import {
    Euler,
    Matrix4,
    Quaternion,
    Vector3,
} from "three";

import type { HeroCameraActorExclusionConfig } from "./HeroCameraConfig";

export type HeroCameraActorVolumeSource = "ROOT" | "BONES";
export type HeroCameraActorEditorMode = "OFF" | "MOVE" | "ROTATE" | "SCALE";

export type HeroCameraActorFrameProvider = {
    resolveRootFrame: (
        outPosition: Vector3,
        outQuaternion: Quaternion,
    ) => boolean;
    resolveBoneFrame: (
        id: string,
        outPosition: Vector3,
        outQuaternion: Quaternion,
    ) => boolean;
};

/**
 * Единственная runtime-форма Actor Exclusion. Root и Bone Volume не являются
 * двумя collision-режимами: они только выбирают frame одной и той же формы.
 */
export type HeroCameraResolvedActorVolume = {
    center: Vector3;
    quaternion: Quaternion;
    radius: Vector3;
    source: HeroCameraActorVolumeSource;
    reason: string | null;
    startPoint: Vector3;
    endPoint: Vector3;
    hasBoneEndpoints: boolean;
};

export function createHeroCameraResolvedActorVolume(): HeroCameraResolvedActorVolume {
    return {
        center: new Vector3(),
        quaternion: new Quaternion(),
        radius: new Vector3(0.001, 0.001, 0.001),
        source: "ROOT",
        reason: null,
        startPoint: new Vector3(),
        endPoint: new Vector3(),
        hasBoneEndpoints: false,
    };
}

/**
 * Разрешает frame Actor Volume без мутации model/bone. Две кости задают
 * продольную Y-ось и midpoint; недостающий roll стабильно берётся из
 * root-frame модели, а не из вращения отдельной кости. Если frame костей ещё
 * недоступен, та же самая форма остаётся на root-frame.
 */
export class HeroCameraActorVolumeResolver {
    readonly volume = createHeroCameraResolvedActorVolume();

    private readonly _rootOrigin = new Vector3();
    private readonly _rootQuaternion = new Quaternion();
    private readonly _baseOrigin = new Vector3();
    private readonly _baseQuaternion = new Quaternion();
    private readonly _boneQuaternionScratch = new Quaternion();
    private readonly _axisX = new Vector3();
    private readonly _axisY = new Vector3();
    private readonly _axisZ = new Vector3();
    private readonly _reference = new Vector3();
    private readonly _rotationEuler = new Euler(0, 0, 0, "XYZ");
    private readonly _rotationQuaternion = new Quaternion();
    private readonly _basisMatrix = new Matrix4();
    private readonly _rebaseWorldCenter = new Vector3();
    private readonly _rebaseWorldQuaternion = new Quaternion();
    private readonly _rebaseInverseQuaternion = new Quaternion();
    private readonly _rebaseLocalQuaternion = new Quaternion();

    constructor(private readonly _provider: HeroCameraActorFrameProvider | null) {}

    resolve(
        config: HeroCameraActorExclusionConfig,
        fallbackOrigin: Vector3,
        fallbackQuaternion: Quaternion,
    ) {
        if (!config.enable) return null;

        this._resolveRootFrame(fallbackOrigin, fallbackQuaternion);
        this._baseOrigin.copy(this._rootOrigin);
        this._baseQuaternion.copy(this._rootQuaternion);
        this.volume.source = "ROOT";
        this.volume.reason = null;
        this.volume.hasBoneEndpoints = false;

        const boneVolume = config.bone_volume;
        if (boneVolume.enable) {
            const startId = boneVolume.start_bone.trim();
            const endId = boneVolume.end_bone.trim();
            if (!startId || !endId) {
                this.volume.reason = "Select start and end bones; Root frame is active";
            } else if (startId === endId) {
                this.volume.reason = "Start and end bones must differ; Root frame is active";
            } else if (
                this._provider?.resolveBoneFrame(
                    startId,
                    this.volume.startPoint,
                    this._boneQuaternionScratch,
                ) === true
                && this._provider.resolveBoneFrame(
                    endId,
                    this.volume.endPoint,
                    this._boneQuaternionScratch,
                ) === true
                && this._resolveBoneBasis()
            ) {
                this._baseOrigin
                    .copy(this.volume.startPoint)
                    .add(this.volume.endPoint)
                    .multiplyScalar(0.5);
                this.volume.source = "BONES";
                this.volume.hasBoneEndpoints = true;
            } else {
                this.volume.reason = "Bone frame unavailable; Root frame is active";
            }
        }

        this.volume.center
            .copy(config.center_offset)
            .applyQuaternion(this._baseQuaternion)
            .add(this._baseOrigin);
        this._rotationEuler.set(
            config.rotation_offset.x,
            config.rotation_offset.y,
            config.rotation_offset.z,
            "XYZ",
        );
        this._rotationQuaternion.setFromEuler(this._rotationEuler);
        this.volume.quaternion
            .copy(this._baseQuaternion)
            .multiply(this._rotationQuaternion)
            .normalize();
        this.volume.radius.set(
            Math.max(0.001, config.radius.x),
            Math.max(0.001, config.radius.y),
            Math.max(0.001, config.radius.z),
        );
        return this.volume;
    }

    /** Frame до authored center/rotation — нужен editable-helper. */
    resolveBaseFrame(
        config: HeroCameraActorExclusionConfig,
        fallbackOrigin: Vector3,
        fallbackQuaternion: Quaternion,
        outOrigin: Vector3,
        outQuaternion: Quaternion,
    ) {
        this.resolve(config, fallbackOrigin, fallbackQuaternion);
        outOrigin.copy(this._baseOrigin);
        outQuaternion.copy(this._baseQuaternion);
        return this.volume.source;
    }

    /**
     * Сохраняет фактический world-transform формы при смене source-frame.
     * Это важно при выборе второй кости: до полной пары authored offsets
     * принадлежат Root, после выбора — midpoint/оси Start→End. Без rebase те
     * же числа интерпретируются в другом frame и весь bound скачком уезжает.
     */
    rebaseAuthoredTransform(
        config: HeroCameraActorExclusionConfig,
        fromOrigin: Vector3,
        fromQuaternion: Quaternion,
        toOrigin: Vector3,
        toQuaternion: Quaternion,
    ) {
        this._rebaseWorldCenter
            .copy(config.center_offset)
            .applyQuaternion(fromQuaternion)
            .add(fromOrigin);
        this._rotationEuler.set(
            config.rotation_offset.x,
            config.rotation_offset.y,
            config.rotation_offset.z,
            "XYZ",
        );
        this._rotationQuaternion.setFromEuler(this._rotationEuler);
        this._rebaseWorldQuaternion
            .copy(fromQuaternion)
            .multiply(this._rotationQuaternion)
            .normalize();

        this._rebaseInverseQuaternion.copy(toQuaternion).invert();
        config.center_offset
            .copy(this._rebaseWorldCenter)
            .sub(toOrigin)
            .applyQuaternion(this._rebaseInverseQuaternion);
        this._rebaseLocalQuaternion
            .copy(this._rebaseInverseQuaternion)
            .multiply(this._rebaseWorldQuaternion)
            .normalize();
        this._rotationEuler.setFromQuaternion(this._rebaseLocalQuaternion, "XYZ");
        config.rotation_offset.set(
            this._rotationEuler.x,
            this._rotationEuler.y,
            this._rotationEuler.z,
        );
    }

    private _resolveRootFrame(fallbackOrigin: Vector3, fallbackQuaternion: Quaternion) {
        if (
            this._provider?.resolveRootFrame(
                this._rootOrigin,
                this._rootQuaternion,
            ) === true
        ) {
            this._rootQuaternion.normalize();
            return;
        }
        this._rootOrigin.copy(fallbackOrigin);
        this._rootQuaternion.copy(fallbackQuaternion).normalize();
    }

    private _resolveBoneBasis() {
        this._axisY
            .copy(this.volume.endPoint)
            .sub(this.volume.startPoint);
        if (this._axisY.lengthSq() <= 0.00000001) return false;
        this._axisY.normalize();

        // Две точки определяют продольную ось, но не roll. Берём стабильную
        // правую ось всей модели и проецируем её на поперечную плоскость:
        // authored twist отдельной кости больше не скручивает весь объём.
        this._reference.set(1, 0, 0).applyQuaternion(this._rootQuaternion);
        this._axisX
            .copy(this._reference)
            .addScaledVector(this._axisY, -this._reference.dot(this._axisY));
        if (this._axisX.lengthSq() <= 0.00000001) {
            this._reference.set(0, 0, 1).applyQuaternion(this._rootQuaternion);
            this._axisX
                .copy(this._reference)
                .addScaledVector(this._axisY, -this._reference.dot(this._axisY));
        }
        if (this._axisX.lengthSq() <= 0.00000001) {
            this._reference.set(1, 0, 0);
            if (Math.abs(this._reference.dot(this._axisY)) > 0.98) {
                this._reference.set(0, 0, 1);
            }
            this._axisX
                .copy(this._reference)
                .addScaledVector(this._axisY, -this._reference.dot(this._axisY));
        }
        this._axisX.normalize();
        this._axisZ.crossVectors(this._axisX, this._axisY).normalize();
        this._axisX.crossVectors(this._axisY, this._axisZ).normalize();
        this._basisMatrix.makeBasis(this._axisX, this._axisY, this._axisZ);
        this._baseQuaternion.setFromRotationMatrix(this._basisMatrix).normalize();
        return true;
    }
}

/** Pure endpoint projection for the oriented ellipsoid. */
export class HeroCameraActorVolumeProjector {
    private readonly _local = new Vector3();
    private readonly _localDirection = new Vector3();
    private readonly _inverseQuaternion = new Quaternion();

    projectPoint(
        point: Vector3,
        volume: HeroCameraResolvedActorVolume | null,
        preferredDirection: Vector3 | null = null,
    ) {
        if (!volume) return false;
        const { radius } = volume;
        if (radius.x <= 0.0001 || radius.y <= 0.0001 || radius.z <= 0.0001) {
            return false;
        }

        this._inverseQuaternion.copy(volume.quaternion).invert();
        this._local
            .copy(point)
            .sub(volume.center)
            .applyQuaternion(this._inverseQuaternion);
        const normalizedSq = this._normalizedSq(this._local, radius);
        if (normalizedSq >= 1) return false;

        // Camera collision должна сохранять сторону пользовательского spring
        // arm. Радиальная проекция от центра эллипсоида имеет сингулярность:
        // когда орбита проходит через центр большого actor volume, направление
        // мгновенно меняет знак и камера телепортируется на противоположную
        // сторону. Если solver передал направление плеча, продолжаем луч в
        // эту же сторону до выхода из эллипсоида — результат непрерывен.
        if (preferredDirection && preferredDirection.lengthSq() > 0.00000001) {
            this._localDirection
                .copy(preferredDirection)
                .applyQuaternion(this._inverseQuaternion)
                .normalize();
            if (this._projectAlongDirection(this._local, this._localDirection, radius)) {
                point
                    .copy(this._local)
                    .applyQuaternion(volume.quaternion)
                    .add(volume.center);
                return true;
            }
        }

        // Сохраняем локальную высоту и выталкиваем по XZ-сечению. Это избегает
        // вертикального прыжка для legacy-вызова без направления spring arm.
        const normalizedY = this._local.y / radius.y;
        const sectionK = Math.sqrt(Math.max(0, 1 - normalizedY * normalizedY));
        const planarNorm = Math.hypot(
            this._local.x / radius.x,
            this._local.z / radius.z,
        );
        if (planarNorm > 0.000001 && sectionK > 0.000001) {
            const scale = (sectionK + 0.0001) / planarNorm;
            this._local.x *= scale;
            this._local.z *= scale;
        } else if (sectionK > 0.000001) {
            // В точном центре нет направления в поперечном XZ-сечении. +Z
            // frame-а даёт стабильную сторону и не зависит от ground clamp.
            this._local.x = 0;
            this._local.z = radius.z * (sectionK + 0.0001);
        } else {
            this._local.set(0, Math.sign(this._local.y || 1) * radius.y * 1.0001, 0);
        }

        point
            .copy(this._local)
            .applyQuaternion(volume.quaternion)
            .add(volume.center);
        return true;
    }

    isAtLimit(point: Vector3, volume: HeroCameraResolvedActorVolume | null) {
        if (!volume) return false;
        this._inverseQuaternion.copy(volume.quaternion).invert();
        this._local
            .copy(point)
            .sub(volume.center)
            .applyQuaternion(this._inverseQuaternion);
        return this._normalizedSq(this._local, volume.radius) <= 1.01;
    }

    private _normalizedSq(local: Vector3, radius: Vector3) {
        const x = local.x / Math.max(0.0001, radius.x);
        const y = local.y / Math.max(0.0001, radius.y);
        const z = local.z / Math.max(0.0001, radius.z);
        return x * x + y * y + z * z;
    }

    private _projectAlongDirection(
        localPoint: Vector3,
        localDirection: Vector3,
        radius: Vector3,
    ) {
        const px = localPoint.x / radius.x;
        const py = localPoint.y / radius.y;
        const pz = localPoint.z / radius.z;
        const dx = localDirection.x / radius.x;
        const dy = localDirection.y / radius.y;
        const dz = localDirection.z / radius.z;
        const a = dx * dx + dy * dy + dz * dz;
        if (a <= 0.0000000001) return false;
        const b = 2 * (px * dx + py * dy + pz * dz);
        const c = px * px + py * py + pz * pz - 1;
        const discriminant = Math.max(0, b * b - 4 * a * c);
        const exitT = (-b + Math.sqrt(discriminant)) / (2 * a);
        if (!Number.isFinite(exitT) || exitT < 0) return false;
        const padding = Math.max(
            0.0001,
            Math.min(radius.x, radius.y, radius.z) * 0.0001,
        );
        localPoint.addScaledVector(localDirection, exitT + padding);
        return true;
    }
}
