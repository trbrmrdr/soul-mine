import * as THREE from "three";
import { damp } from "../CorridorTypes";

const SECTOR_COUNT = 8;
const SECTOR_STEP = Math.PI * 2 / SECTOR_COUNT;
const HALF_SECTOR_STEP = SECTOR_STEP * 0.5;
const DIAGONAL = Math.SQRT1_2;

/** `+u = вправо`, `+v = вверх`; input adapter не должен менять этот контракт. */
const SECTOR_DIRECTIONS = new Float32Array([
    1, 0,
    DIAGONAL, DIAGONAL,
    0, 1,
    -DIAGONAL, DIAGONAL,
    -1, 0,
    -DIAGONAL, -DIAGONAL,
    0, -1,
    DIAGONAL, -DIAGONAL,
]);

export type SectorFieldMode = "local" | "route";

export type SectorFieldSettings = {
    deadzone: number;
    /** Дополнительный угол удержания текущего сектора, radians. */
    angularHysteresis: number;
    /** Минимальное время между переключениями соседних секторов. */
    switchCooldown: number;
    localResponse: number;
    routeResponse: number;
    releaseResponse: number;
};

export const DEFAULT_SECTOR_FIELD_SETTINGS: SectorFieldSettings = {
    deadzone: 0.16,
    angularHysteresis: THREE.MathUtils.degToRad(7),
    switchCooldown: 0.09,
    localResponse: 10,
    routeResponse: 4.5,
    releaseResponse: 6,
};

export type SectorFieldRadii = {
    localU: number;
    localV: number;
    routeU: number;
    routeV: number;
};

export type SectorChannelSnapshot = {
    sector: number;
    candidateSector: number;
    cooldownRemaining: number;
    inputMagnitude: number;
    desiredU: number;
    desiredV: number;
    targetU: number;
    targetV: number;
    active: boolean;
    revision: number;
};

export type SectorFieldSnapshot = {
    mode: SectorFieldMode;
    inputU: number;
    inputV: number;
    inputMagnitude: number;
    readonly local: SectorChannelSnapshot;
    readonly route: SectorChannelSnapshot;
    revision: number;
};

/**
 * Один восьмисекторный quantizer для local dodge и E route-edit. Каналы имеют
 * независимые target/cooldown, поэтому переключение режима не переносит
 * sector snap из управления героем в управление будущим route.
 */
export class SectorField {
    readonly snapshot: SectorFieldSnapshot;

    private readonly _settings: SectorFieldSettings = { ...DEFAULT_SECTOR_FIELD_SETTINGS };

    constructor(settings: Partial<SectorFieldSettings> = {}) {
        this.snapshot = {
            mode: "local",
            inputU: 0,
            inputV: 0,
            inputMagnitude: 0,
            local: createChannelSnapshot(),
            route: createChannelSnapshot(),
            revision: 0,
        };
        this.applySettings(settings);
    }

    applySettings(settings: Partial<SectorFieldSettings>) {
        if (Number.isFinite(settings.deadzone)) {
            this._settings.deadzone = THREE.MathUtils.clamp(settings.deadzone as number, 0, 0.95);
        }
        if (Number.isFinite(settings.angularHysteresis)) {
            this._settings.angularHysteresis = THREE.MathUtils.clamp(
                settings.angularHysteresis as number,
                0,
                HALF_SECTOR_STEP,
            );
        }
        if (Number.isFinite(settings.switchCooldown)) {
            this._settings.switchCooldown = Math.max(0, settings.switchCooldown as number);
        }
        if (Number.isFinite(settings.localResponse)) {
            this._settings.localResponse = Math.max(0, settings.localResponse as number);
        }
        if (Number.isFinite(settings.routeResponse)) {
            this._settings.routeResponse = Math.max(0, settings.routeResponse as number);
        }
        if (Number.isFinite(settings.releaseResponse)) {
            this._settings.releaseResponse = Math.max(0, settings.releaseResponse as number);
        }
        return this;
    }

    reset() {
        resetChannel(this.snapshot.local);
        resetChannel(this.snapshot.route);
        this.snapshot.inputU = 0;
        this.snapshot.inputV = 0;
        this.snapshot.inputMagnitude = 0;
        this.snapshot.mode = "local";
        this.snapshot.revision += 1;
        return this;
    }

    update(
        delta: number,
        inputU: number,
        inputV: number,
        mode: SectorFieldMode,
        radii: SectorFieldRadii,
    ) {
        const dt = THREE.MathUtils.clamp(Number.isFinite(delta) ? delta : 0, 0, 0.1);
        const safeInputU = THREE.MathUtils.clamp(Number.isFinite(inputU) ? inputU : 0, -1, 1);
        const safeInputV = THREE.MathUtils.clamp(Number.isFinite(inputV) ? inputV : 0, -1, 1);
        const rawMagnitude = Math.min(1, Math.sqrt(safeInputU * safeInputU + safeInputV * safeInputV));
        const magnitude = rawMagnitude <= this._settings.deadzone
            ? 0
            : (rawMagnitude - this._settings.deadzone) / Math.max(0.0001, 1 - this._settings.deadzone);

        this.snapshot.mode = mode;
        this.snapshot.inputU = safeInputU;
        this.snapshot.inputV = safeInputV;
        this.snapshot.inputMagnitude = magnitude;

        if (mode === "route") {
            this._releaseChannel(this.snapshot.local, dt);
            this._updateChannel(
                this.snapshot.route,
                dt,
                safeInputU,
                safeInputV,
                magnitude,
                Math.max(0, radii.routeU),
                Math.max(0, radii.routeV),
                this._settings.routeResponse,
            );
        } else {
            this._releaseChannel(this.snapshot.route, dt);
            this._updateChannel(
                this.snapshot.local,
                dt,
                safeInputU,
                safeInputV,
                magnitude,
                Math.max(0, radii.localU),
                Math.max(0, radii.localV),
                this._settings.localResponse,
            );
        }
        this.snapshot.revision += 1;
        return this.snapshot;
    }

    private _updateChannel(
        channel: SectorChannelSnapshot,
        delta: number,
        inputU: number,
        inputV: number,
        magnitude: number,
        radiusU: number,
        radiusV: number,
        response: number,
    ) {
        channel.active = true;
        channel.inputMagnitude = magnitude;
        channel.cooldownRemaining = Math.max(0, channel.cooldownRemaining - delta);
        if (magnitude <= 0) {
            channel.sector = -1;
            channel.candidateSector = -1;
            channel.cooldownRemaining = 0;
            channel.desiredU = 0;
            channel.desiredV = 0;
            channel.targetU = damp(channel.targetU, 0, this._settings.releaseResponse, delta);
            channel.targetV = damp(channel.targetV, 0, this._settings.releaseResponse, delta);
            channel.revision += 1;
            return;
        }

        const inputAngle = Math.atan2(inputV, inputU);
        const nearestSector = normalizeSector(Math.round(inputAngle / SECTOR_STEP));
        channel.candidateSector = nearestSector;
        if (channel.sector < 0) {
            channel.sector = nearestSector;
            channel.cooldownRemaining = this._settings.switchCooldown;
        } else {
            const currentAngle = channel.sector * SECTOR_STEP;
            const angleFromCurrent = Math.abs(shortestAngle(inputAngle - currentAngle));
            const leftCurrentSector = angleFromCurrent > HALF_SECTOR_STEP + this._settings.angularHysteresis;
            if (leftCurrentSector && nearestSector !== channel.sector && channel.cooldownRemaining <= 0) {
                channel.sector = nearestSector;
                channel.cooldownRemaining = this._settings.switchCooldown;
            }
        }

        const directionOffset = channel.sector * 2;
        channel.desiredU = SECTOR_DIRECTIONS[directionOffset] * radiusU * magnitude;
        channel.desiredV = SECTOR_DIRECTIONS[directionOffset + 1] * radiusV * magnitude;
        channel.targetU = damp(channel.targetU, channel.desiredU, response, delta);
        channel.targetV = damp(channel.targetV, channel.desiredV, response, delta);
        channel.revision += 1;
    }

    private _releaseChannel(channel: SectorChannelSnapshot, delta: number) {
        channel.active = false;
        channel.inputMagnitude = 0;
        channel.candidateSector = -1;
        channel.sector = -1;
        channel.cooldownRemaining = 0;
        channel.desiredU = 0;
        channel.desiredV = 0;
        channel.targetU = damp(channel.targetU, 0, this._settings.releaseResponse, delta);
        channel.targetV = damp(channel.targetV, 0, this._settings.releaseResponse, delta);
        channel.revision += 1;
    }
}

function createChannelSnapshot(): SectorChannelSnapshot {
    return {
        sector: -1,
        candidateSector: -1,
        cooldownRemaining: 0,
        inputMagnitude: 0,
        desiredU: 0,
        desiredV: 0,
        targetU: 0,
        targetV: 0,
        active: false,
        revision: 0,
    };
}

function resetChannel(channel: SectorChannelSnapshot) {
    channel.sector = -1;
    channel.candidateSector = -1;
    channel.cooldownRemaining = 0;
    channel.inputMagnitude = 0;
    channel.desiredU = 0;
    channel.desiredV = 0;
    channel.targetU = 0;
    channel.targetV = 0;
    channel.active = false;
    channel.revision += 1;
}

function normalizeSector(value: number) {
    return ((value % SECTOR_COUNT) + SECTOR_COUNT) % SECTOR_COUNT;
}

function shortestAngle(angle: number) {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}
