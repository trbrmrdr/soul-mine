import { DoubleSide, LineBasicMaterial, MeshBasicMaterial, MeshPhongMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import * as THREE from 'three';
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial";
import { makeGradientAndLight } from "./Effects/Graidents/andLight";
import { addTexture } from "../../base/TextureLoader";
import options from "./options";
import { normalizeMorphMeshLodConfig } from "./Components/MorphMesh/MorphMeshLodConfig";

// import vertexSource from './../Effects/vertex.glsl';
// import fragmentSource from './../Effects/fragment.glsl';

// import { LineMaterial } from '../../../libs/three.js/examples/jsm/lines/LineMaterial.js';

export const textures_old = {
    noise: addTexture('noise', "/assets/noise.png"),
    // noise_mat_: new THREE.TextureLoader().load("/assets/noise_metal.jpeg"),
    noise_mat: addTexture('noise_mat', "/assets/noise_metal_2.jpeg")
};

const material = {
    whiteLine: new LineBasicMaterial({ color: 0xffffff, linewidth: 10, transparent: true }),
    spline: new LineBasicMaterial({
        // color: randInt(0x000000, 0xffffff), 
        color: new THREE.Color("#ff0000"),
        linewidth: 10,

        linecap: 'butt'
    }),


    lineMat: new LineMaterial({

        //@ts-ignore
        color: new THREE.Color("#ff0000"),
        linewidth: 0.002, // in world units with size attenuation, pixels otherwise
        vertexColors: false,

        //resolution:  // to be set by renderer, eventually
        dashed: false,
        alphaToCoverage: true,

    }),

    gradientLine: new LineBasicMaterial({
        // color: randInt(0x000000, 0xffffff), 
        color: 0x00ff00,
        linewidth: 10,
        side: DoubleSide,
        linecap: 'butt'
    }),


    mountain_test: new MeshPhysicalMaterial({
        side: DoubleSide,
        transmission: 0.3,
        transparent: true,
        color: new THREE.Color("#59ff00")
    }),

    mountain_: makeGradientAndLight(),


    mountain: new ShaderMaterial({
        extensions: {
            // derivatives: true,
        },

        // depthTest:false,
        // lights: true,
        // depthWrite: false,
        // depthTest: true,

        defines: {
            STANDARD: '',
            PHYSICAL: '',
        },

        uniforms: {



            ...THREE.ShaderLib.physical.uniforms,

            typeFb2: { value: false },
            iterFbn_2: { value: 1 },
            speedNoise_2: { value: 1.0 },

            u_time: { value: 0.0 },
            speedNoise: { value: 0.0 },
            iterFbn: { value: 0 },
            colorsTS: { value: 0 },
            colors: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
            colorsP: { value: [0, 0, 0, 0, 0, 0] },

            gradientStart: { value: new Vector2() },
            gradientEnd: { value: new Vector2() },
            typeColor: { value: 0 },
            transparent: { value: 0.0 },


            noiseMap: { value: textures_old.noise },
            backMap: { value: textures_old.noise_mat },

            noiseRes: { value: new Vector2(256., 256.) },

        },
        vertexShader: require('./Effects/Graidents/vertex.glsl'),
        // vertexShader: THREE.ShaderChunk.meshphysical_vert,
        // vertexShader: meshphysical_vert,
        fragmentShader: require('./Effects/Graidents/fragment.glsl'),
        // fragmentShader: meshphysical_frag,
        side: DoubleSide,

        transparent: true,
        // wireframe: true
    }),


    mountain_0: new MeshPhongMaterial({
        transparent: true,
        side: DoubleSide,
        color: 0x00ff00,
        wireframe: true
    }),

    mountain_debug: new MeshPhongMaterial({
        transparent: true,
        side: DoubleSide,
        color: 0x00ff00,
        // wireframe:true
    }),

    debugBasic: new MeshBasicMaterial({
        side: DoubleSide,
        color: 0x00ff00,
        transparent: true,
        wireframe: true,
        opacity: 0.8
    })
}



interface ConfMany {
    // Legacy-прокси. Реальный размер главного сектора теперь живёт в chunkConfig.chunkSize.
    width_plane?: number | null;
    CNT_PARTICLES_t?: number | null;
    CNT_PARTICLES_b?: number | null;
    CNT_PARTICLES_GRASS?: number | null;
    CNT_PARTICLES_GRASS_OUT?: number | null;
    px?: number | null;
    DR?: number | null;
    width_plane_half?: number | null;
}
var conf_many = {
    width_plane: 100,

    CNT_PARTICLES_t: 100 * 100,
    CNT_PARTICLES_b: 100 * 100,
    CNT_PARTICLES_GRASS: 100 * 100 * 14,
    CNT_PARTICLES_GRASS_OUT: 100 * 100 * 4,

    DR: 200,
    width_plane_half: -1
}

const CH_SIZE_LIMITS = {
    min: 1,
    max: 31,
    fallback: 3,
};

export const WORLD_DATA_WINDOW_LIMITS = {
    min: 1,
    max: 97,
    fallback: 3,
} as const;

const normalizeInt = (value: unknown, fallback: number, min = 1, max = Number.POSITIVE_INFINITY) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(n)));
}

export const normalizeChSize = (value: unknown, fallback: number = CH_SIZE_LIMITS.fallback): number => {
    const parsed = Number(value);
    let next = Number.isFinite(parsed) ? Math.floor(parsed) : fallback;
    next = Math.max(CH_SIZE_LIMITS.min, Math.min(CH_SIZE_LIMITS.max, next));
    if (next % 2 === 0) {
        next = Math.min(CH_SIZE_LIMITS.max, next + 1);
        if (next % 2 === 0) next = Math.max(CH_SIZE_LIMITS.min, next - 1);
    }
    return next;
}

export const normalizeWorldDataWindowSize = (
    value: unknown,
    fallback: number = WORLD_DATA_WINDOW_LIMITS.fallback,
): number => {
    const parsed = Number(value);
    let next = Number.isFinite(parsed) ? Math.floor(parsed) : fallback;
    next = Math.max(WORLD_DATA_WINDOW_LIMITS.min, Math.min(WORLD_DATA_WINDOW_LIMITS.max, next));
    if (next % 2 === 0) {
        next = Math.min(WORLD_DATA_WINDOW_LIMITS.max, next + 1);
        if (next % 2 === 0) next = Math.max(WORLD_DATA_WINDOW_LIMITS.min, next - 1);
    }
    return next;
}

export const normalizeWindowMode = (mode: unknown, fallback: number = CH_SIZE_LIMITS.fallback): number => {
    return normalizeChSize(mode, fallback);
}

export const windowModeToSize = (mode: unknown) => normalizeChSize(mode);

export const getLegacyChunkSize = (fallback = 100) => {
    return normalizeInt(conf_many.width_plane, fallback, 1, 100000);
}

const getStoredWorldChunkConfig = () => {
    return (options.Get("-world_chunk_config", {}) ?? {}) as Record<string, any>;
}

const getStoredMorphMeshConfig = () => {
    return (options.Get("morphMesh_config", {}) ?? {}) as Record<string, any>;
}

export const getChunkMainSize = (fallback = getLegacyChunkSize()) => {
    const chunkConfig = getStoredWorldChunkConfig();
    return normalizeInt(chunkConfig.chunkSize, fallback, 1, 100000);
}

export const applyLowMemoryWorldFallback = () => {
    const morphConfig = getStoredMorphMeshConfig();
    const chunkConfig = getStoredWorldChunkConfig();
    const currentChunkResolution = normalizeInt(chunkConfig.chunkResolution, 128, 8, 4096);
    const currentChunkWindow = normalizeWorldDataWindowSize(chunkConfig.ch_size, WORLD_DATA_WINDOW_LIMITS.fallback);
    let nextLod = normalizeMorphMeshLodConfig(
        morphConfig.lod && typeof morphConfig.lod === "object" ? morphConfig.lod : null,
    );
    let nextChunkResolution = currentChunkResolution;
    let nextChunkWindow = currentChunkWindow;
    let morphChanged = false;
    let chunkChanged = false;
    let reason = "";

    const reduceResolution = (value: number, floor: number, factor: number) => {
        return Math.max(floor, Math.min(value - 1, Math.floor(value * factor)));
    };

    const representation = morphConfig.representation && typeof morphConfig.representation === "object"
        ? morphConfig.representation as Record<string, any>
        : null;
    const representationForced = representation?.mode != null && representation.mode !== "auto";

    if (representationForced) {
        morphConfig.representation = {
            ...(representation ?? {}),
            schema_version: Number.isFinite(Number(representation?.schema_version))
                ? representation!.schema_version
                : 1,
            mode: "auto",
        };
        reason = "reset Morph representation mode to auto";
        morphChanged = true;
    } else if (nextLod.far_resolution > 2) {
        nextLod.far_resolution = reduceResolution(nextLod.far_resolution, 2, 0.75);
        reason = `reduce Morph far_resolution to ${nextLod.far_resolution}`;
        morphChanged = true;
    } else if (nextLod.mid_resolution > nextLod.far_resolution) {
        nextLod.mid_resolution = reduceResolution(nextLod.mid_resolution, nextLod.far_resolution, 0.8);
        reason = `reduce Morph mid_resolution to ${nextLod.mid_resolution}`;
        morphChanged = true;
    } else if (nextLod.near_resolution > nextLod.mid_resolution) {
        nextLod.near_resolution = reduceResolution(nextLod.near_resolution, nextLod.mid_resolution, 0.85);
        reason = `reduce Morph near_resolution to ${nextLod.near_resolution}`;
        morphChanged = true;
    } else if (nextLod.far_window > nextLod.mid_window + 2) {
        nextLod.far_window -= 2;
        reason = `reduce Morph far_window to ${nextLod.far_window}`;
        morphChanged = true;
    } else if (nextLod.mid_window > nextLod.near_window + 2) {
        nextLod.mid_window -= 2;
        reason = `reduce Morph mid_window to ${nextLod.mid_window}`;
        morphChanged = true;
    } else if (nextLod.near_window > 1) {
        nextLod.near_window -= 2;
        reason = `reduce Morph near_window to ${nextLod.near_window}`;
        morphChanged = true;
    } else if (nextChunkResolution > 24) {
        nextChunkResolution = Math.max(24, Math.floor(nextChunkResolution * 0.85));
        reason = "reduce chunkResolution";
        chunkChanged = true;
    } else if (nextChunkWindow > CH_SIZE_LIMITS.min) {
        nextChunkWindow = Math.max(CH_SIZE_LIMITS.min, nextChunkWindow - 2);
        reason = `reduce chunk ch_size to ${nextChunkWindow}`;
        chunkChanged = true;
    }

    if (!reason) {
        return {
            changed: false,
            reason: "fallback exhausted",
            lod: nextLod,
            chunkResolution: currentChunkResolution,
            chunkWindow: currentChunkWindow,
        };
    }

    nextLod = normalizeMorphMeshLodConfig(nextLod);
    morphConfig.lod = nextLod;
    if (morphChanged) options.Set("morphMesh_config", morphConfig);

    if (chunkChanged) {
        chunkConfig.chunkResolution = nextChunkResolution;
        chunkConfig.ch_size = nextChunkWindow;
        options.Set("-world_chunk_config", chunkConfig);
    }

    conf_many.width_plane = getChunkMainSize();
    conf_many.width_plane_half = conf_many.width_plane * 0.5;
    conf_many = options.Set("-conf_many", conf_many);

    return {
        changed: true,
        reason,
        lod: nextLod,
        chunkResolution: nextChunkResolution,
        chunkWindow: nextChunkWindow,
    };
}

//@ts-ignore
conf_many = options.init().Read("-conf_many", conf_many, true);

export function setSizeMany(conf: ConfMany = null) {
    console.log("-set size plane", conf);

    if (conf?.CNT_PARTICLES_t != null) conf_many.CNT_PARTICLES_t = normalizeInt(conf.CNT_PARTICLES_t, conf_many.CNT_PARTICLES_t, 1, 100000000);
    if (conf?.CNT_PARTICLES_b != null) conf_many.CNT_PARTICLES_b = normalizeInt(conf.CNT_PARTICLES_b, conf_many.CNT_PARTICLES_b, 1, 100000000);
    if (conf?.CNT_PARTICLES_GRASS != null) conf_many.CNT_PARTICLES_GRASS = normalizeInt(conf.CNT_PARTICLES_GRASS, conf_many.CNT_PARTICLES_GRASS, 1, 100000000);
    if (conf?.CNT_PARTICLES_GRASS_OUT != null) conf_many.CNT_PARTICLES_GRASS_OUT = normalizeInt(conf.CNT_PARTICLES_GRASS_OUT, conf_many.CNT_PARTICLES_GRASS_OUT, 0, 100000000);
    if (conf?.DR != null) conf_many.DR = normalizeInt(conf.DR, conf_many.DR, 1, 100000000);

    // Legacy width_plane остаётся тонким мостом к общему размеру чанка.
    if (conf?.width_plane != null) {
        const chunkConfig = getStoredWorldChunkConfig();
        const nextSize = normalizeInt(conf.width_plane, getChunkMainSize(), 1, 100000);
        chunkConfig.chunkSize = nextSize;
        options.Set("-world_chunk_config", chunkConfig);
        conf_many.width_plane = nextSize;
    } else {
        conf_many.width_plane = getChunkMainSize(conf_many.width_plane);
    }

    conf_many.width_plane_half = conf_many.width_plane * 0.5;
    conf_many = options.Set("-conf_many", conf_many);
}
setSizeMany()
// const width_plane = 30;
export { conf_many, material };
