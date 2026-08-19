import {
    BufferGeometry,
    ClampToEdgeWrapping,
    HalfFloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    NearestFilter,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
} from "three";
import { EXRLoader } from "three/examples/jsm/loaders/EXRLoader";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";

/**
 * Ассеты VAT-роз False Earth (Ming-Jyun Hung, MIT —
 * public/assets/roses/false-earth/LICENSE.momentchan-false-earth.txt): два
 * mesh-а (LOD0 Rose / LOD1 RoseLowPoly) с UV1-адресом вершины в VAT-текстуре и
 * vertex-color маркировкой частей (лепесток 0.7 / стебель 0 / лист 1), position
 * EXR (кадр = столбец, RGB = локальная позиция) и oct-encoded нормали, текстуры
 * лепестка. Загружается один раз (кэш модуля), только когда `source =
 * false_earth_vat` включён.
 */

export const ROSES_VAT_ASSET_ROOT = "./assets/roses/false-earth/";

export type RosesVatMeta = {
    frameCount: number;
    textureWidth: number;
    textureHeight: number;
    padding?: number;
    compressNormal?: boolean;
    textures: { position: string; normal: string };
    glb?: string;
};

export type RosesVatLodAssets = {
    meta: RosesVatMeta;
    geometry: BufferGeometry;
    posTex: Texture;
    nrmTex: Texture;
};

export type RosesVatAssets = {
    high: RosesVatLodAssets;
    low: RosesVatLodAssets;
    petalDiffuse: Texture;
    petalNormal: Texture;
    outline: Texture;
    /** Максимальная высота розы в VAT-единицах по всем кадрам (полное раскрытие) — для масштаба в метры. */
    maxHeightUnits: number;
};

let assetsPromise: Promise<RosesVatAssets> | null = null;
let assetsResult: RosesVatAssets | null = null;

export function getLoadedRosesVatAssets() {
    return assetsResult;
}

/** Первая вершинная геометрия glTF-сцены (Rose.glb содержит один mesh). */
function extractGeometry(scene: { traverse: (cb: (o: any) => void) => void }) {
    let geometry: BufferGeometry | null = null;
    scene.traverse((object) => {
        if (!geometry && (object as Mesh).isMesh) geometry = (object as Mesh).geometry as BufferGeometry;
    });
    if (!geometry) throw new Error("RosesVatAssets: в glb нет mesh");
    return geometry;
}

/** Максимум Y по всем texel-ам position-текстуры (Float32/Uint16 half). */
function measureMaxHeight(texture: Texture) {
    const image = texture.image as { data?: ArrayLike<number>; width: number; height: number } | undefined;
    const data = image?.data;
    if (!data) return 1;
    let max = 0;
    const isHalf = texture.type === HalfFloatType;
    for (let i = 1; i < data.length; i += 4) {
        const raw = data[i];
        const y = isHalf ? halfToFloat(raw) : raw;
        if (y > max) max = y;
    }
    return max > 1e-6 ? max : 1;
}

function halfToFloat(h: number) {
    const s = (h & 0x8000) >> 15;
    const e = (h & 0x7c00) >> 10;
    const f = h & 0x03ff;
    if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    if (e === 0x1f) return f ? NaN : (s ? -Infinity : Infinity);
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}

async function loadLod(metaFile: string): Promise<RosesVatLodAssets> {
    const meta = await (await fetch(ROSES_VAT_ASSET_ROOT + metaFile)).json() as RosesVatMeta;
    const glbFile = meta.glb ?? metaFile.replace("_meta.json", ".glb");
    const [gltf, posTex, nrmTex] = await Promise.all([
        new GLTFLoader().loadAsync(ROSES_VAT_ASSET_ROOT + glbFile),
        new EXRLoader().setDataType(HalfFloatType).loadAsync(ROSES_VAT_ASSET_ROOT + meta.textures.position),
        new TextureLoader().loadAsync(ROSES_VAT_ASSET_ROOT + meta.textures.normal),
    ]);
    // Кадр = столбец: линейная фильтрация даёт плавную интерполяцию между кадрами.
    posTex.minFilter = LinearFilter;
    posTex.magFilter = LinearFilter;
    posTex.wrapS = ClampToEdgeWrapping;
    posTex.wrapT = ClampToEdgeWrapping;
    posTex.generateMipmaps = false;
    posTex.needsUpdate = true;
    nrmTex.minFilter = LinearFilter;
    nrmTex.magFilter = LinearFilter;
    nrmTex.wrapS = ClampToEdgeWrapping;
    nrmTex.wrapT = ClampToEdgeWrapping;
    // flipY у PNG остаётся дефолтным (true), как в оригинале: EXR (DataTexture) не
    // флипается, PNG — да; так VAT-раскладка совпадает с False Earth.
    nrmTex.generateMipmaps = false;
    nrmTex.needsUpdate = true;
    return { meta, geometry: extractGeometry(gltf.scene), posTex, nrmTex };
}

async function loadColorTexture(file: string, srgb: boolean) {
    const texture = await new TextureLoader().loadAsync(ROSES_VAT_ASSET_ROOT + file);
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    if (srgb) texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
}

/** Загрузка (кэшируется на модуль): meta → glb + EXR + нормали для двух LOD + текстуры лепестка. */
export function loadRosesVatAssets(): Promise<RosesVatAssets> {
    if (assetsPromise) return assetsPromise;
    assetsPromise = (async () => {
        const [high, low, petalDiffuse, petalNormal, outline] = await Promise.all([
            loadLod("Rose_meta.json"),
            loadLod("RoseLowPoly_meta.json"),
            loadColorTexture("Rose_Petal_Diff.png", true),
            loadColorTexture("Rose_Petal_Normal.png", false),
            loadColorTexture("Rose_Outline.png", false),
        ]);
        const maxHeightUnits = Math.max(measureMaxHeight(high.posTex), 1e-3);
        const result: RosesVatAssets = { high, low, petalDiffuse, petalNormal, outline, maxHeightUnits };
        assetsResult = result;
        return result;
    })();
    assetsPromise.catch(() => { assetsPromise = null; });
    return assetsPromise;
}

/** Освобождение GPU-ресурсов не делаем: ассеты общие на приложение и живут до перезагрузки. */
export const ROSES_VAT_NEAREST = NearestFilter;
