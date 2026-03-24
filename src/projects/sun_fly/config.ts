import { DoubleSide, LineBasicMaterial, MeshBasicMaterial, MeshPhongMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import * as THREE from 'three';
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial";
import { makeGradientAndLight } from "./Effects/Graidents/andLight";
import { addTexture } from "../../base/TextureLoader";
import options from "./options";
import { WorldChunkConfig } from "./Components/WorldField/WorldFieldGenerator";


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
    width_plane?: number | null// 100,
    RESOLUTION?: number | null// 100 * 50,
    CNT_PARTICLES_t?: number | null// 100 * 100,
    CNT_PARTICLES_b?: number | null// 100 * 100,
    CNT_PARTICLES_GRASS?: number | null// 100 * 100 * 14,
    px?: number | null// -1,
    DR?: number | null// 200,
    width_plane_half?: number | null// -1
}
var conf_many = {
    width_plane: 100,
    RESOLUTION: 100 * 50,
    CNT_PARTICLES_t: 100 * 100,
    CNT_PARTICLES_b: 100 * 100,
    CNT_PARTICLES_GRASS: 100 * 100 * 14,


    px: -1,
    DR: 200,
    width_plane_half: -1
}

let world_chunk_config: WorldChunkConfig = {
    enabled: true,
    windowMode: "1x1",
    chunkSize: conf_many.width_plane,
    chunkResolution: 128,
    autoRebuild: false,
    debugShowGrid: false,
    debugShowCenterChunk: true,
    debugShowLocalBounds: true,
    debugShowSamples: false,
    debugShowStartPoints: false,
}


//@ts-ignore
conf_many = options.init().Read("-conf_many", conf_many, true);
//@ts-ignore
world_chunk_config = options.init().Read("-world_chunk_config", world_chunk_config, true);

export function setSizeMany(conf: ConfMany = null) {

    console.log("-set size plane", conf);

    conf_many.RESOLUTION = conf?.RESOLUTION || conf_many.RESOLUTION;
    conf_many.width_plane = conf?.width_plane || conf_many.width_plane;
    conf_many.CNT_PARTICLES_t = conf?.CNT_PARTICLES_t || conf_many.CNT_PARTICLES_t//conf_many.width_plane * conf_many.width_plane;
    conf_many.CNT_PARTICLES_b = conf?.CNT_PARTICLES_b || conf_many.CNT_PARTICLES_b//conf_many.width_plane * conf_many.width_plane;
    conf_many.CNT_PARTICLES_GRASS = conf?.CNT_PARTICLES_GRASS || conf_many.CNT_PARTICLES_GRASS//conf_many.width_plane * conf_many.width_plane * 14;

    conf_many.width_plane_half = conf_many.width_plane * 0.5;

    conf_many.px = conf_many.width_plane / conf_many.RESOLUTION;
    conf_many = options.Set("-conf_many", conf_many);
}

export function saveWorldChunkConfig() {
    world_chunk_config = options.Set("-world_chunk_config", world_chunk_config);
    return world_chunk_config;
}


setSizeMany()
// const width_plane = 30;
// const RESOLUTION = 300

// const width_plane = 40;
// const RESOLUTION = 600;







export { conf_many, material };
export { world_chunk_config };
