import { DoubleSide, LineBasicMaterial, MeshBasicMaterial, MeshPhongMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import * as THREE from 'three';
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial";
import { makeGradientAndLight } from "./Effects/Graidents/andLight";

// import vertexSource from './../Effects/vertex.glsl';
// import fragmentSource from './../Effects/fragment.glsl';

// import { LineMaterial } from '../../../libs/three.js/examples/jsm/lines/LineMaterial.js';

export const textures = {
    noise: new THREE.TextureLoader().load("/assets/noise.png"),
    noise_mat_: new THREE.TextureLoader().load("/assets/noise_metal.jpeg"),
    noise_mat: new THREE.TextureLoader().load("/assets/noise_metal_2.jpeg")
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
            derivatives: true,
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


            noiseMap: { value: textures.noise },
            backMap: { value: textures.noise_mat },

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


const width_plane = 50;
const RESOLUTION = 1000

const px = width_plane / RESOLUTION

const dw = width_plane * 0.2;

export { width_plane, material, px, dw, RESOLUTION };