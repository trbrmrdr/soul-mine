import * as THREE from 'three';
import { BufferGeometry, Group } from "three"
import { addTexture, textures } from "../../../base/TextureLoader"
import options from "../options"
import { MorphMesh } from './MorphMesh/MorphMesh';
import { conf_many } from '../config';


import { PI_HALF } from '../../../helper/Math';
import { easeOutCirc, sinft } from '../../../helper/Easing';
import { Hero } from './Hero/Hero';
import { objV3Get } from '../../../helper/ThreeHelper';


export default class Particle extends Group {

    geometry: BufferGeometry = null

    // widthRtMesh;
    points: THREE.Points = null

    config = {
        particle: {
            size: 50,
            progressSpeed: 0.0005,

            Height: 2.,
            ScaleHeight: 1.
        },
        boom: {
            duration: 10,
            h: 0.5,
        }
    }

    material = new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,

        depthTest: true,
        depthWrite: false,

        uniforms:
        {

            uSize: { value: this.config.particle.size },
            uProgressSpeed: { value: this.config.particle.progressSpeed },
            uMask: { value: addTexture("particleMask", "assets/sun_fly/particleMask.png") },

            uTexture_height: { value: null },
            uTexture_size: { value: 0 },
            uTexture_px: { value: 0 },



            confCamera_target: { value: new THREE.Vector3() },

            time: { value: 0 },
            amplitude: { value: 0 },
            speed: { value: new THREE.Vector2() },
            frequency: { value: 0 },
            uFieldOffset: { value: new THREE.Vector2() },

            uDpos: { value: new THREE.Vector3(-5, -0.02, 0) },

            uDpos_hero: { value: new THREE.Vector3(-5, -0.02, 0) },

            uTimeStart_prc: { value: 0 },
            uTimeStart_prc_h: { value: this.config.boom.h },
            uTimeStart_prc_dur: { value: this.config.boom.duration },

            uHeight: { value: this.config.particle.Height },

            uScaleHeight: { value: this.config.particle.ScaleHeight },

            uTypeBottom: { value: false }

        },
        vertexShader: `
                        ${require('./shaders/MorphMesh/noise.glsl')}
                        ${require('./shaders/helper/ease.glsl')}
                        ${require('./shaders/partials/perlin3d.glsl')}
                        ${require('./shaders/partials/perlin4d.glsl')}
                        
                        ${require('./shaders/MorphMesh/displace.glsl')}
                        
                        ${require('./shaders/MorphMesh/displace_text.glsl')}
                        
                        ${require('./shaders/particals/vertex.glsl')}`,
        fragmentShader: `${require('./shaders/particals/fragment.glsl')}`
    })



    _key = 'particle_config'
    has_bottom = false;
    saveConfig() { options.Set(this._key, this.config); }

    constructor(id = "", type_bottom = false) {
        super()
        this.has_bottom = type_bottom;
        // this.saveConfig();
        this._key += id;
        this.config = options.Read(this._key, this.config);

    }

    count: number /* = CNT_PARTICLES */
    count_fedge: number /* = Math.floor(Math.sqrt(this.count / 2)); */

    init(morpMesh: MorphMesh, count = conf_many.CNT_PARTICLES_t) {
        if (this.cameraRTT) {
            // this.cameraRTT.dispose();
        }
        this.count = count;
        this.count_fedge = Math.floor(Math.sqrt(this.count / 2));
        this.cameraRTT = new THREE.OrthographicCamera(-this.count_fedge / 2, this.count_fedge / 2, this.count_fedge / 2, -this.count_fedge / 2, 2000, -2000);

        this.initRTTexture(morpMesh)
        this.initGeometry()
        return this;
    }

    sceneRTT = new THREE.Scene();
    cameraRTT: THREE.OrthographicCamera//= new THREE.OrthographicCamera(-this.count_fedge / 2, this.count_fedge / 2, this.count_fedge / 2, -this.count_fedge / 2, 2000, -2000);

    rtMesh_debug: THREE.Mesh | null = null
    rtTexture: THREE.WebGLRenderTarget | null = null
    rtMesh_particleProc: THREE.Mesh

    initRTTexture(morpMesh: MorphMesh) {
        // this.rtTexture = new THREE.WebGLRenderTarget(
        //     RESOLUTION, RESOLUTION,
        //     {
        //         minFilter: THREE.NearestFilter,
        //         magFilter: THREE.NearestFilter,
        //         format: THREE.RGBAFormat,
        //     });

        // this.rtMesh_debug = new THREE.Mesh(
        //     new THREE.PlaneGeometry(this.count_fedge, this.count_fedge, 1, 1),
        //     new THREE.MeshBasicMaterial({
        //         side: THREE.DoubleSide,

        //         // transparent:true,
        //         // opacity: 0.4,
        //         // color: "#ff4444",
        //         map: this.rtTexture.texture
        //     }))

        /*       this.rtMesh_particleProc = new THREE.Mesh(new THREE.PlaneGeometry(
                  this.count_fedge, this.count_fedge,
                  this.count_fedge, this.count_fedge,
              ),
                  new THREE.ShaderMaterial({
                      // side: DoubleSide,
      
                      // lights: true,
                      // wireframe: true,
      
                      // extensions: {
                      //     derivatives: true,
                      // },
      
                      // defines: {
                      //     STANDARD: '',
                      //     PHYSICAL: '',
                      // },
                      uniforms: morpMesh.mesh.material.uniforms,
                      fragmentShader: `
                              uniform float sizePlane;
                              varying vec3 vPosition;
                              varying vec3 vNormal;
                              varying vec2 vUv;
      
                              varying vec3  _displace;
              
              
                      
                      ${require('./shaders/MorphMesh/noise.glsl')}
              
                      ${require('./shaders/partials/perlin3d.glsl')}
                      ${require('./shaders/partials/perlin4d.glsl')}
              
                      ${require('./shaders/MorphMesh/displace.glsl')}
              
                      
              
              
                              void main() {
                                  vec3 position = vPosition;
                                  
                                  // float len = length(vUv);
                                  // float len = length(position);
                                  float hPos = displace(position);
                                  // float len = _displace.z;
                                  // gl_FragColor = vec4(_displace,1.);
                                  // return;
              
                                  // float hPos = ( _displace.z + amplitude ) / ( amplitude * 2.);
                                  
                                  // hPos = hPos*255.;
                                  // int int1 = int( hPos / 256.0 );
                                  // int int2 = int( mod(hPos, 256.0)/ 256.0 );
                                  // int int3 = int( mod( mod(hPos, 256.0), 256.) );
              
                                  
                                  gl_FragColor = vec4(
                                      0, 0, hPos,
                                      // int1, int2, int3,
                                           1.0);
              
                              }`,
                      vertexShader: `
                          varying vec2 vUv;
                          varying vec3 vNormal;
                          varying vec3 vPosition;
      
                              void main() {
                                  vUv = uv;
                                  vNormal = normal;
                                  vPosition = position;
                                  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
                              }`,
                  })
              ) */

        this.rtMesh_debug?.translateY(-options.shaderMat.amplitude)
        this.rtMesh_debug?.rotateX(-PI_HALF);
        // this.add(this.rtMesh_debug);
        // options.gui.expanded = false;
        // this.cameraRTT.position.z = 1000;
        // this.sceneRTT.add(this.rtMesh_particleProc);
    }

    initGeometry() {
        if (this.geometry) {
            this.geometry.dispose()
            this.points.removeFromParent();
        }

        this.geometry = new THREE.BufferGeometry()

        const positionArray = new Float32Array(this.count * 3)
        const progressArray = new Float32Array(this.count)
        const sizeArray = new Float32Array(this.count)
        const alphaArray = new Float32Array(this.count)
        const idArray = new Uint32Array(this.count)

        for (let i = 0; i < this.count; i++) {
            positionArray[i * 3 + 0] = (Math.random() - 0.5) * conf_many.width_plane
            positionArray[i * 3 + 1] = Math.random();
            positionArray[i * 3 + 2] = (Math.random() - 0.5) * conf_many.width_plane

            progressArray[i] = Math.random()

            sizeArray[i] = Math.random()

            alphaArray[i] = easeOutCirc(sizeArray[i])//Math.random()
            idArray[i] = i;
        }

        this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionArray, 3))
        this.geometry.setAttribute('aProgress', new THREE.Float32BufferAttribute(progressArray, 1))
        this.geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizeArray, 1))
        this.geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphaArray, 1))

        this.geometry.setAttribute('aId', new THREE.Uint32BufferAttribute(idArray, 1))

        // this.test_mesh = new THREE.Line(this.geometry, this.material);
        // this.add(this.test_mesh)

        this.points = new THREE.Points(this.geometry, this.material)
        this.add(this.points)
    }

    test_mesh: THREE.Object3D = null

    initGUI(name = "Particle") {

        const folderWaver = options.gui.addFolder({
            title: name,
            expanded: false
        });


        folderWaver.addInput(this.config.particle, 'size', { min: 0, max: 200, step: 0.1 }).on('change', () => { this.saveConfig() })
        folderWaver.addInput(this.config.boom, 'duration', { min: 0, max: 10, step: 0.1 }).on('change', () => {
            this.uTimeStart_prc = -1.
            this.saveConfig()
        })
        folderWaver.addInput(this.config.boom, 'h', { min: 0, max: 5, step: 0.01 }).on('change', () => { this.saveConfig() })

        folderWaver.addInput(this.config.particle, 'progressSpeed',
            { min: 0, max: 0.005, step: 0.000001 }).on('change', () => this.saveConfig())

        folderWaver.addInput(this.config.particle, 'Height',
            { min: 0, max: 100, step: 0.000001 }).on('change', () => this.saveConfig())
        folderWaver.addInput(this.config.particle, 'ScaleHeight',
            { min: 0, max: 1, step: 0.000001 }).on('change', (env) => this.saveConfig())

    }


    once = true
    uTimeStart_prc = -1;
    update(renderer: THREE.WebGLRenderer, elapsed: number, morphMesh: MorphMesh, hero: Hero) {

        this.material.uniforms.uTypeBottom.value = this.has_bottom;

        this.material.uniforms.uSize.value = this.config.particle.size;
        this.material.uniforms.uProgressSpeed.value = this.config.particle.progressSpeed;

        this.material.uniforms.uScaleHeight.value = this.config.particle.ScaleHeight;


        this.material.uniforms.confCamera_target.value = morphMesh.mesh.material.uniforms.confCamera_target.value;
        this.material.uniforms.time.value = morphMesh.mesh.material.uniforms.time.value;
        this.material.uniforms.amplitude.value = morphMesh.mesh.material.uniforms.amplitude.value;
        this.material.uniforms.speed.value = morphMesh.mesh.material.uniforms.speed.value;
        // this.material.uniforms.speed2.value = morphMesh.mesh.material.uniforms.speed2.value;
        this.material.uniforms.frequency.value = morphMesh.mesh.material.uniforms.frequency.value;
        this.material.uniforms.uFieldOffset.value = morphMesh.fieldOffset;
        // this.material.uniforms.uScaleHeight.value = morphMesh.mesh.material.uniforms.frequency.value;

        this.material.uniforms.uDpos.value = morphMesh.position.clone();


        this.material.uniforms.uTexture_height.value = morphMesh.rtTexture.texture;
        this.material.uniforms.uTexture_size.value = conf_many.width_plane;
        this.material.uniforms.uTexture_px.value = conf_many.px;
        this.material.uniforms.uHeight.value = this.config.particle.Height;


        // let now = Date.now();
        let now = elapsed;
        if (now - this.uTimeStart_prc >= this.config.boom.duration) {
            this.uTimeStart_prc = now;
        }
        this.material.uniforms.uTimeStart_prc_dur.value = this.config.boom.duration;
        this.material.uniforms.uTimeStart_prc.value = this.uTimeStart_prc;
        this.material.uniforms.uTimeStart_prc_h.value = this.config.boom.h;


        // if (pos && this.once) {
        //     this.once = false
        this.material.uniforms.uDpos_hero.value = objV3Get(hero?.position).clone();

        this.position.copy(morphMesh.position);
        // }
        // this.points.position.copy(morphMesh.position);

        if (this.rtTexture) {
            // renderer.clear();
            renderer.setRenderTarget(this.rtTexture);
            renderer.render(this.sceneRTT, this.cameraRTT);
        }
    }
}
