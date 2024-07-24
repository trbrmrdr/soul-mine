import * as THREE from 'three';
import { BufferGeometry, Group } from "three"
import { addTexture, textures } from "../../../base/TextureLoader"
import options from "../options"
import { MorphMesh } from './MorphMesh';

export default class Particle extends Group {
    constructor() {
        super()
        this.setGeometry()
        this.setPoints()
    }


    geometry: BufferGeometry = null
    count: number = 20000
    points: THREE.Points

    material = new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        uniforms:
        {
            uTime: { value: 0 },
            uSize: { value: 25 },
            uProgressSpeed: { value: 0.005000 },
            uPerlinFrequency: { value: 0.17 },
            uPerlinMultiplier: { value: 1 },
            uMask: { value: addTexture("particleMask", "assets/sun_fly/particleMask.png") },


            elapsedS: { value: new THREE.Vector3() },
            time: { value: 0 },
            amplitude: { value: 0 },
            speed: { value: 0 },
            speed2: { value: 0 },
            frequency: { value: 0 },
            offset: { value: 0 },

        },
        vertexShader: `


        uniform sampler2D morphMesh;
        uniform float uTime;
uniform float uSize;
uniform float uProgressSpeed;
uniform float uPerlinFrequency;
uniform float uPerlinMultiplier;

attribute float aProgress;
attribute float aSize;
attribute float aAlpha;

varying float vAlpha;



uniform vec3 elapsedS;
uniform float time;
uniform float amplitude;
uniform float speed;
uniform float speed2;
uniform float frequency;
uniform float offset;

${require('./shaders/MorphMesh//noise.glsl')}
    ${require('./shaders/partials/perlin3d.glsl')}
    ${require('./shaders/partials/perlin4d.glsl')}

    ${require('./shaders/MorphMesh/displace.glsl')}
// #pragma glslify: perlin3d = require('../partials/perlin3d.glsl')

void main()
{
    float progress = mod(aProgress + uTime * uProgressSpeed, 1.0);

    vec4 modelPosition = modelMatrix * vec4(position, 1.0);
    modelPosition.y += progress * 10.0;
    // modelPosition.y += displace(modelPosition.xyz);
    modelPosition.x += perlin3d((modelPosition.xyz + vec3(0.0, - uTime * 0.01, 0.0)) * uPerlinFrequency) * uPerlinMultiplier;

    vec4 viewPosition = viewMatrix * modelPosition;
    gl_Position = projectionMatrix * viewPosition;

    // texture2D(morphMesh,

    gl_PointSize = uSize * aSize;
    gl_PointSize *= (1.0 / - viewPosition.z);

    vAlpha = aAlpha;
}`,
        fragmentShader: `
        uniform sampler2D uMask;

varying float vAlpha;

void main()
{
    float maskStrength = texture2D(uMask, gl_PointCoord).r;
    gl_FragColor = vec4(1.0, 1.0, 1.0, maskStrength * vAlpha);
}`
    })
    setGeometry() {
        if (this.geometry) {
            this.geometry.dispose()
        }

        this.geometry = new THREE.BufferGeometry()

        const positionArray = new Float32Array(this.count * 3)
        const progressArray = new Float32Array(this.count)
        const sizeArray = new Float32Array(this.count)
        const alphaArray = new Float32Array(this.count)

        for (let i = 0; i < this.count; i++) {
            positionArray[i * 3 + 0] = (Math.random() - 0.5) * 20
            positionArray[i * 3 + 1] = 0
            positionArray[i * 3 + 2] = (Math.random() - 0.5) * 10

            progressArray[i] = Math.random()

            sizeArray[i] = Math.random()

            alphaArray[i] = Math.random()
        }

        this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionArray, 3))
        this.geometry.setAttribute('aProgress', new THREE.Float32BufferAttribute(progressArray, 1))
        this.geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizeArray, 1))
        this.geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphaArray, 1))
    }

    initGUI() {

        const folderWaver = options.gui.addFolder({
            title: "Particle",
            expanded: false
        });

        // const update_uniform = () => { this.update_uniform() };

        // folderWaver.addInput(options.shaderMat, 'wirframe').on('change', (ev) => {
        //     this.shaderMat.wireframe = options.shaderMat.wirframe;
        //     update_uniform();
        // });
        // // folderWaver.addInput(options.shaderMat, 'diffuse').on('change', (ev) => {
        // //     this.shaderMat.uniforms.diffuse.value = new Color(ev.value);
        // //     update_uniform();
        // // })


        // folderWaver.addInput(options.shaderMat, 'dTime', { step: 0.001, min: -1, max: 100, }).on('change', update_uniform);
        // if (this.shaderMat.uniforms.metalness) {
        //     folderWaver.addInput(this.shaderMat.uniforms.metalness, 'value', { label: 'metalness', min: -1, max: 2 }).on('change', update_uniform);
        //     folderWaver.addInput(this.shaderMat.uniforms.roughness, 'value', { label: 'roughness', min: 0, max: 1 }).on('change', update_uniform);
        //     folderWaver.addInput(this.shaderMat.uniforms.amplitude, 'value', { label: 'amplitude', min: 0, max: 2 }).on('change', update_uniform);
        // }


        folderWaver.addInput(
            this.material.uniforms.uSize,
            'value',
            { label: 'uSize', min: 0, max: 200, step: 0.1 }
        )

        folderWaver.addInput(
            this.material.uniforms.uProgressSpeed,
            'value',
            { label: 'uProgressSpeed', min: 0, max: 0.005, step: 0.000001 }
        )

        folderWaver.addInput(
            this.material.uniforms.uPerlinFrequency,
            'value',
            { label: 'uPerlinFrequency', min: 0, max: 0.5, step: 0.01 }
        )

        folderWaver.addInput(
            this.material.uniforms.uPerlinMultiplier,
            'value',
            { label: 'uPerlinMultiplier', min: 0, max: 2, step: 0.1 }
        )

    }

    setPoints() {
        this.points = new THREE.Points(this.geometry, this.material)
        // this.points.position.y = - 5
        this.add(this.points)
    }

    once = true
    update(elapsed: number, morphMesh: MorphMesh, pos: THREE.Vector3 = null) {

        this.material.uniforms.elapsedS.value = morphMesh.mesh.material.uniforms.elapsedS.value;
        this.material.uniforms.time.value = morphMesh.mesh.material.uniforms.time.value;
        this.material.uniforms.amplitude.value = morphMesh.mesh.material.uniforms.amplitude.value;
        this.material.uniforms.speed.value = morphMesh.mesh.material.uniforms.speed.value;
        this.material.uniforms.speed2.value = morphMesh.mesh.material.uniforms.speed2.value;
        this.material.uniforms.frequency.value = morphMesh.mesh.material.uniforms.frequency.value;
        this.material.uniforms.offset.value = morphMesh.mesh.material.uniforms.offset.value;
        // this.material.uniforms.morphMesh.value = morphMesh;
        this.material.uniforms.uTime.value = elapsed;
        if (pos && this.once) {
            this.once = false
            this.position.copy(pos);
        }
    }
}