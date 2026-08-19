import type { RawShaderMaterial, Vector4 } from "three";

import { WATER_WAKE_CAPACITY_MAX } from "./WaterConfig";

/**
 * След героя на воде: кольцевой буфер контактов в canonical data-field XZ
 * (адрес переживает WORLD_SCROLL). История живёт здесь, а не у Hero (MOVEMENT_RULES
 * §7): герой лишь публикует факт контакта. Никаких текстур/RTT — точки уходят
 * в uniform-массивы (≤ 32 × 2 vec4), shader считает кольца/пену сам.
 */
export class WaterWake {
    capacity = WATER_WAKE_CAPACITY_MAX;
    /** Число живых точек после последнего update. */
    liveCount = 0;
    /** Bounding circle живых точек в field XZ (cx, cz, r). */
    boundsX = 0;
    boundsZ = 0;
    boundsRadius = 0;

    private readonly _fieldX = new Float32Array(WATER_WAKE_CAPACITY_MAX);
    private readonly _fieldZ = new Float32Array(WATER_WAKE_CAPACITY_MAX);
    private readonly _birth = new Float32Array(WATER_WAKE_CAPACITY_MAX);
    private readonly _strength = new Float32Array(WATER_WAKE_CAPACITY_MAX);
    private readonly _radius = new Float32Array(WATER_WAKE_CAPACITY_MAX);
    private readonly _alive = new Uint8Array(WATER_WAKE_CAPACITY_MAX);
    private _head = 0;
    private _hasLast = false;
    private _lastX = 0;
    private _lastZ = 0;
    private _lastTime = -Infinity;

    setCapacity(capacity: number) {
        const next = Math.max(1, Math.min(WATER_WAKE_CAPACITY_MAX, Math.round(capacity)));
        if (next === this.capacity) return;
        this.capacity = next;
        this.clear();
    }

    /** Полная очистка (телепорт, выключение, смена ёмкости). */
    clear() {
        this._alive.fill(0);
        this._head = 0;
        this._hasLast = false;
        this._lastTime = -Infinity;
        this.liveCount = 0;
        this.boundsRadius = 0;
    }

    /** true — предыдущая точка есть и новая дальше teleportDistance. */
    isTeleport(fieldX: number, fieldZ: number, teleportDistance: number) {
        if (!this._hasLast) return false;
        const dx = fieldX - this._lastX;
        const dz = fieldZ - this._lastZ;
        return dx * dx + dz * dz > teleportDistance * teleportDistance;
    }

    /**
     * Пробует записать точку контакта; отклоняет, если с прошлой не прошло
     * `spacing` по расстоянию или `intervalS` по времени. Возвращает true при записи.
     */
    tryAdd(fieldX: number, fieldZ: number, radius: number, strength: number, now: number, spacing: number, intervalS: number) {
        if (this._hasLast) {
            const dx = fieldX - this._lastX;
            const dz = fieldZ - this._lastZ;
            if (dx * dx + dz * dz < spacing * spacing) return false;
            if (now - this._lastTime < intervalS) return false;
        }
        const slot = this._head;
        this._head = (this._head + 1) % this.capacity;
        this._fieldX[slot] = fieldX;
        this._fieldZ[slot] = fieldZ;
        this._birth[slot] = now;
        this._strength[slot] = Math.max(0, Math.min(1, strength));
        this._radius[slot] = Math.max(0.01, radius);
        this._alive[slot] = 1;
        this._hasLast = true;
        this._lastX = fieldX;
        this._lastZ = fieldZ;
        this._lastTime = now;
        return true;
    }

    /**
     * Гасит мёртвые точки, считает bounding circle и пишет uniforms.
     * ringReach — запас радиуса круга: фронт кольца + ширина пакета.
     */
    update(material: RawShaderMaterial, now: number, lifeS: number, ringSpeed: number, packetWidth: number) {
        const u = material.uniforms;
        const a = u.uWakeA.value as Vector4[];
        const b = u.uWakeB.value as Vector4[];
        let live = 0;
        let sumX = 0;
        let sumZ = 0;
        for (let i = 0; i < this.capacity; i++) {
            if (!this._alive[i]) continue;
            if (now - this._birth[i] >= lifeS) {
                this._alive[i] = 0;
                continue;
            }
            live++;
            sumX += this._fieldX[i];
            sumZ += this._fieldZ[i];
        }
        this.liveCount = live;
        if (live === 0) {
            u.uWakeCount.value = 0;
            (u.uWakeBounds.value as Vector4).set(0, 0, 0, 0);
            this.boundsRadius = 0;
            return;
        }
        const cx = sumX / live;
        const cz = sumZ / live;
        let maxReach = 0;
        let write = 0;
        for (let i = 0; i < this.capacity; i++) {
            if (!this._alive[i]) continue;
            const dx = this._fieldX[i] - cx;
            const dz = this._fieldZ[i] - cz;
            const age = now - this._birth[i];
            const reach = Math.sqrt(dx * dx + dz * dz) + this._radius[i] + ringSpeed * age + packetWidth * 2;
            if (reach > maxReach) maxReach = reach;
            a[write].set(this._fieldX[i], this._fieldZ[i], this._birth[i], this._strength[i]);
            b[write].set(this._radius[i], 0, 0, 0);
            write++;
        }
        u.uWakeCount.value = write;
        this.boundsX = cx;
        this.boundsZ = cz;
        this.boundsRadius = maxReach;
        (u.uWakeBounds.value as Vector4).set(cx, cz, maxReach, 1);
    }

    /** Обход живых точек (для D). */
    forEachLive(visit: (fieldX: number, fieldZ: number, radius: number, birth: number, strength: number) => void) {
        for (let i = 0; i < this.capacity; i++) {
            if (!this._alive[i]) continue;
            visit(this._fieldX[i], this._fieldZ[i], this._radius[i], this._birth[i], this._strength[i]);
        }
    }
}
