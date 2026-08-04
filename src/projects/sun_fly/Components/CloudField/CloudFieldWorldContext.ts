import { Vector2, Vector3 } from "three";
import type { ShaderMaterial, Texture } from "three";
import type { WorldField } from "../WorldField/WorldField";

/**
 * Узкий world-port CloudField: ровно то, что читают CloudField и CloudScreenPass
 * из мира — origin/сдвиг, height-текстура по demand, field-преобразования и
 * границы поверхности. Concrete WorldField компоненты облаков не импортируют.
 */
export interface CloudFieldWorldContext {
    readonly origin: Vector3;
    readonly amplitude: number;
    readonly chunkConfig: { readonly enabled: boolean; readonly chunkSize: number };
    readonly chunkDebug: { readonly surfaceMin: number; readonly surfaceMax: number };
    readonly activeChunks: { readonly size: number };
    readonly heightTexture: Texture | null;
    readonly heightTextureSize: number;
    readonly heightTexturePx: number;
    isGroundHeightMaskEnabled(): boolean;
    getFieldShiftWorld(mult?: number, out?: Vector3): Vector3;
    setSurfaceTextureDemand(consumerId: string, active: boolean): void;
    bindMaterialUniforms(material: ShaderMaterial): void;
    worldToFieldXZ(worldX: number, worldZ: number, out: Vector2): Vector2;
    worldToFieldPosition(posWorld: Vector3, out: Vector2): Vector2;
    getDataWindowCenterField(out?: Vector2): Vector2;
    dataFieldToWorldPosition(fieldX: number, fieldZ: number, y?: number, out?: Vector3): Vector3;
    getHeightTextureCenterWorld(y?: number, out?: Vector3): Vector3;
}

export type CloudFieldWorldInput = CloudFieldWorldContext | null | undefined;

/**
 * Нулевой мир для лабораторий: небо/солнце/верхние облака работают, height-данных
 * нет — island-underside остаётся недоступным со штатной причиной у владельца.
 */
export const CLOUD_FIELD_STATIC_WORLD_CONTEXT: CloudFieldWorldContext = {
    origin: new Vector3(0, 0, 0),
    amplitude: 0,
    chunkConfig: { enabled: false, chunkSize: 5 },
    chunkDebug: { surfaceMin: 0, surfaceMax: 0 },
    activeChunks: { size: 0 },
    heightTexture: null,
    heightTextureSize: 0,
    heightTexturePx: 0,
    isGroundHeightMaskEnabled: () => false,
    getFieldShiftWorld: (_mult = 1, out = new Vector3()) => out.set(0, 0, 0),
    setSurfaceTextureDemand: () => undefined,
    bindMaterialUniforms: () => undefined,
    worldToFieldXZ: (worldX, worldZ, out) => out.set(worldX, worldZ),
    worldToFieldPosition: (posWorld, out) => out.set(posWorld.x, posWorld.z),
    getDataWindowCenterField: (out = new Vector2()) => out.set(0, 0),
    dataFieldToWorldPosition: (fieldX, fieldZ, y = 0, out = new Vector3()) => out.set(fieldX, y, fieldZ),
    getHeightTextureCenterWorld: (y = 0, out = new Vector3()) => out.set(0, y, 0),
};

export function resolveCloudFieldWorldContext(input: CloudFieldWorldInput): CloudFieldWorldContext {
    return input ?? CLOUD_FIELD_STATIC_WORLD_CONTEXT;
}

// Compile-time контроль: production WorldField обязан удовлетворять порту.
// Type-only import стирается при сборке — runtime-связи с WorldField нет.
type AssertWorldFieldMatchesPort = WorldField extends CloudFieldWorldContext ? true : never;
export const CLOUD_FIELD_WORLD_PORT_OK: AssertWorldFieldMatchesPort = true;
