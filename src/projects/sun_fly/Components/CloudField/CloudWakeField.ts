import {
    ClampToEdgeWrapping,
    DataTexture,
    LinearFilter,
    RGBAFormat,
    UnsignedByteType,
    Vector2,
    Vector3,
} from "three";
import type { WorldField } from "../WorldField/WorldField";

// Phase 5d: wake-поле «тучи расходятся от героя».
// Chunk-aligned текстура следа в field-space по образцу GrassInteractionField,
// но радикально дешевле: маленькая RGBA8 (96² = 36 KB), CPU-затухание in-place,
// загрузка в GPU только пока след жив (герой в слое облаков или след ещё гаснет).
// CloudScreenPass вычитает след из плотности марша (uWakeTex в fieldXZ).

const WAKE_RESOLUTION = 96;
const WAKE_WINDOW_CHUNKS = 9;
const EPS = 0.004;

export type CloudWakeState = {
    texture: DataTexture;
    centerFieldX: number;
    centerFieldZ: number;
    sizeWorld: number;
    strength: number;
    stampFieldX: number;
    stampFieldZ: number;
    stampRadiusWorld: number;
};

export class CloudWakeField {
    readonly texture: DataTexture;

    // Live-мониторы для GUI (TWEAKPANE_INFO_RULES §3):
    // radius_world — реальный радиус штампа в world-единицах;
    // vertical_k — насколько герой «в слое» (0 вне слэба, 1 в центре);
    // stamping — пишется ли след прямо сейчас;
    // strength_max — максимальная сила следа в поле (видно растворение).
    readonly monitors = {
        radius_world: 0,
        vertical_k: 0,
        stamping: 0,
        strength_max: 0,
    };

    private readonly _strength = new Float32Array(WAKE_RESOLUTION * WAKE_RESOLUTION);
    private readonly _shiftTmp = new Float32Array(WAKE_RESOLUTION * WAKE_RESOLUTION);
    private readonly _data = new Uint8Array(WAKE_RESOLUTION * WAKE_RESOLUTION * 4);
    private readonly _heroField = new Vector2();
    private _centerChunkX: number | null = null;
    private _centerChunkZ: number | null = null;
    private _chunkSize = 1;
    private _alive = false;
    private _stampFieldX = 0;
    private _stampFieldZ = 0;
    private _stampRadiusWorld = 0;

    constructor() {
        this.texture = new DataTexture(this._data, WAKE_RESOLUTION, WAKE_RESOLUTION, RGBAFormat, UnsignedByteType);
        this.texture.wrapS = ClampToEdgeWrapping;
        this.texture.wrapT = ClampToEdgeWrapping;
        this.texture.magFilter = LinearFilter;
        this.texture.minFilter = LinearFilter;
        this.texture.flipY = false;
        this.texture.generateMipmaps = false;
    }

    get sizeWorld() {
        return WAKE_WINDOW_CHUNKS * this._chunkSize;
    }

    get centerFieldX() {
        return (this._centerChunkX ?? 0) * this._chunkSize;
    }

    get centerFieldZ() {
        return (this._centerChunkZ ?? 0) * this._chunkSize;
    }

    get alive() {
        return this._alive;
    }

    update(
        worldField: WorldField,
        delta: number,
        heroWorldPos: Vector3 | null,
        radiusWorld: number,
        slabCenterY: number,
        slabHalfHeight: number,
        // Ветровой дрейф облачного паттерна (elapsed × screen_wind × 8 × dir):
        // след хранится в cloud-anchored координатах и едет вместе с тучами.
        windDriftX: number,
        windDriftZ: number,
        // Время растворения следа, сек: fade = exp(-age / (close/3)).
        closeTime: number,
    ) {
        this._chunkSize = Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1);
        const dt = Math.max(0, Math.min(0.25, delta));
        const decayTau = Math.max(0.3, closeTime) / 3;
        this._stampRadiusWorld = 0;

        // Затухание in-place; когда след полностью погас — поле спит бесплатно.
        let maxStrength = 0;
        if (this._alive && dt > 0) {
            const decay = Math.exp(-dt / decayTau);
            for (let i = 0; i < this._strength.length; i++) {
                const v = this._strength[i] * decay;
                this._strength[i] = v < EPS ? 0 : v;
                if (v > maxStrength) maxStrength = v;
            }
        }

        let stamped = false;
        let verticalK = 0;
        if (heroWorldPos && radiusWorld > 0.001) {
            // Герой взаимодействует с облаками только внутри вертикального слэба
            // (с мягкой полосой в радиус взаимодействия).
            const verticalDist = Math.abs(heroWorldPos.y - slabCenterY);
            const verticalBand = slabHalfHeight + radiusWorld * 2;
            if (verticalDist < verticalBand) {
                verticalK = 1 - this._smoothstep(slabHalfHeight * 0.5, verticalBand, verticalDist);
                if (verticalK > 0.01) {
                    worldField.worldToFieldPosition(heroWorldPos, this._heroField);
                    // Cloud-anchored координаты: вычитаем текущий ветровой дрейф —
                    // ровно то же выражение прибавит шейдер при сэмпле.
                    this._heroField.x -= windDriftX;
                    this._heroField.y -= windDriftZ;
                    this._ensureWindow(this._heroField);
                    this._stamp(this._heroField, radiusWorld, verticalK);
                    this._stampFieldX = this._heroField.x;
                    this._stampFieldZ = this._heroField.y;
                    this._stampRadiusWorld = radiusWorld;
                    stamped = true;
                    maxStrength = 1;
                }
            }
        }

        this.monitors.radius_world = radiusWorld;
        this.monitors.vertical_k = verticalK;
        this.monitors.stamping = stamped ? 1 : 0;
        this.monitors.strength_max = maxStrength;

        const nextAlive = stamped || maxStrength > EPS;
        if (nextAlive) {
            this._writeTexture();
        } else if (this._alive) {
            // Последний кадр гашения — очистить текстуру один раз.
            this._data.fill(0);
            this.texture.needsUpdate = true;
        }
        this._alive = nextAlive;
    }

    getState(strength: number): CloudWakeState | null {
        if (!this._alive || strength <= 0.001 || this._centerChunkX == null) return null;
        return {
            texture: this.texture,
            centerFieldX: this.centerFieldX,
            centerFieldZ: this.centerFieldZ,
            sizeWorld: this.sizeWorld,
            strength,
            stampFieldX: this._stampFieldX,
            stampFieldZ: this._stampFieldZ,
            stampRadiusWorld: this._stampRadiusWorld,
        };
    }

    reset() {
        this._strength.fill(0);
        this._data.fill(0);
        this.texture.needsUpdate = true;
        this._alive = false;
        this._stampRadiusWorld = 0;
    }

    dispose() {
        this.texture.dispose();
        this._alive = false;
    }

    // Окно выровнено по чанку героя; при пересечении границы контент сдвигается
    // на целое число текселей — след остаётся приколоченным к field-space.
    private _ensureWindow(heroField: Vector2) {
        const chunkX = Math.round(heroField.x / this._chunkSize);
        const chunkZ = Math.round(heroField.y / this._chunkSize);
        if (this._centerChunkX == null || this._centerChunkZ == null) {
            this._centerChunkX = chunkX;
            this._centerChunkZ = chunkZ;
            return;
        }
        if (chunkX === this._centerChunkX && chunkZ === this._centerChunkZ) return;

        const texelsPerChunk = WAKE_RESOLUTION / WAKE_WINDOW_CHUNKS;
        const shiftX = Math.round((chunkX - this._centerChunkX) * texelsPerChunk);
        const shiftZ = Math.round((chunkZ - this._centerChunkZ) * texelsPerChunk);
        this._centerChunkX = chunkX;
        this._centerChunkZ = chunkZ;

        if (Math.abs(shiftX) >= WAKE_RESOLUTION || Math.abs(shiftZ) >= WAKE_RESOLUTION) {
            this._strength.fill(0);
            return;
        }

        this._shiftTmp.fill(0);
        for (let z = 0; z < WAKE_RESOLUTION; z++) {
            const srcZ = z + shiftZ;
            if (srcZ < 0 || srcZ >= WAKE_RESOLUTION) continue;
            for (let x = 0; x < WAKE_RESOLUTION; x++) {
                const srcX = x + shiftX;
                if (srcX < 0 || srcX >= WAKE_RESOLUTION) continue;
                this._shiftTmp[z * WAKE_RESOLUTION + x] = this._strength[srcZ * WAKE_RESOLUTION + srcX];
            }
        }
        this._strength.set(this._shiftTmp);
    }

    private _stamp(heroField: Vector2, radiusWorld: number, strengthK: number) {
        if (this._centerChunkX == null || this._centerChunkZ == null) return;
        const size = this.sizeWorld;
        const texelWorld = size / WAKE_RESOLUTION;
        const localX = heroField.x - this.centerFieldX + size * 0.5;
        const localZ = heroField.y - this.centerFieldZ + size * 0.5;
        const centerTexX = localX / texelWorld;
        const centerTexZ = localZ / texelWorld;
        const radiusTex = Math.max(1, radiusWorld / texelWorld);
        const bboxMinX = Math.max(0, Math.floor(centerTexX - radiusTex));
        const bboxMaxX = Math.min(WAKE_RESOLUTION - 1, Math.ceil(centerTexX + radiusTex));
        const bboxMinZ = Math.max(0, Math.floor(centerTexZ - radiusTex));
        const bboxMaxZ = Math.min(WAKE_RESOLUTION - 1, Math.ceil(centerTexZ + radiusTex));

        for (let z = bboxMinZ; z <= bboxMaxZ; z++) {
            for (let x = bboxMinX; x <= bboxMaxX; x++) {
                const dx = (x + 0.5 - centerTexX) / radiusTex;
                const dz = (z + 0.5 - centerTexZ) / radiusTex;
                const d2 = dx * dx + dz * dz;
                if (d2 > 1) continue;
                // Мягкий гауссоподобный сплат.
                const splat = (1 - d2) * (1 - d2) * strengthK;
                const index = z * WAKE_RESOLUTION + x;
                if (splat > this._strength[index]) this._strength[index] = splat;
            }
        }
    }

    private _writeTexture() {
        for (let i = 0; i < this._strength.length; i++) {
            this._data[i * 4] = Math.min(255, Math.round(this._strength[i] * 255));
        }
        this.texture.needsUpdate = true;
    }

    private _smoothstep(edge0: number, edge1: number, x: number) {
        const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
        return t * t * (3 - 2 * t);
    }
}
