import * as THREE from 'three';

import { BackSide, BoxGeometry, DoubleSide, Group, Material, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Texture } from "three";
import options from '../options';
import { Vecor3Copy } from '../../../helper/Easing';
import { hexToVec4Color, setUniformV4Array } from '../../../helper/ThreeHelper';
import { addTexture } from '../../../base/TextureLoader';


const bigWidth = 10000

export class SkyBox extends Group {

    shaderMat = new ShaderMaterial({
        side: BackSide,
        uniforms: {
            uTime: { value: 4.5 },
            uMainColor: { value: new THREE.Vector4() },
            iChannel0: {
                value: addTexture('noise', './assets/color-noise.png'),
            },
        },

        vertexShader: `
    
        varying vec2 vUv;
        varying vec3 vPosition;
        void main() {
            vUv = uv;
            vPosition = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position , 1.0 );
        }
        `,
        fragmentShader: require("./shaders/SkyBox/fragment.glsl"),
    });

    materials: Material[] = []
    skyboxMesh: Mesh = new Mesh(
        new THREE.SphereGeometry(bigWidth),
        this.shaderMat
    );


    constructor() {
        super()

        this.skyboxMesh.userData.bloom = false;

        this.add(this.skyboxMesh);
        // this.skyboxMesh.layers.set(1);
        return;

        //const ft =
        this.materials.push(this.shaderMat);
        //const bk =
        this.materials.push(this.shaderMat);
        //const up =
        this.materials.push(this.shaderMat);
        //const dn =
        // this.materials.push(this.shaderMat);
        this.materials.push(new MeshBasicMaterial({ side: DoubleSide, color: "#00FFFF" }));
        //const rt =
        this.materials.push(this.shaderMat);
        //const lf =
        this.materials.push(this.shaderMat);




    }

    startT = 0
    update(delta: number) {

        this.startT += delta;

        //@ts-ignore
        this.shaderMat.uniforms.uTime.value = this.startT

        this.shaderMat.uniforms.uMainColor.value = hexToVec4Color(options.base.backColor, 1.);

        // this.skyboxMesh.rotation.x += 0.05 * delta;
        // this.skyboxMesh.rotation.y += 0.05 * delta;

    }

}