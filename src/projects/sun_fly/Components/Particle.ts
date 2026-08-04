import * as THREE from 'three';
import { BufferGeometry, Group } from "three"
import type { FolderApi } from "tweakpane";
import { addTexture, textures } from "../../../base/TextureLoader"
import options from "../options"
import { conf_many, normalizeChSize } from '../config';


import { PI_HALF } from '../../../helper/Math';
import { easeOutCirc, sinft } from '../../../helper/Easing';
import { objV3Get } from '../../../helper/ThreeHelper';
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from './WorldField/WorldFieldTypes';
import { createWorldFieldAnalyticHeightUniforms } from './WorldField/WorldFieldAnalyticHeightUniforms';
import {
    PARTICLE_STATIC_WORLD_CONTEXT,
    resolveParticleWorldContext,
    type ParticleWorldContext,
    type ParticleWorldInput,
} from './ParticleWorldContext';
import {
    addConfigDescriptionList,
    addConfigEnableBinding,
    addConfigResetButton,
} from '@soulmine/tp-menu/tweakpane/TweakpaneTools';
import { PARTICLE_INFO } from './ParticleGuiMeta';

type ParticleConfig = {
    particle: {
        enabled: boolean;
        ch_size: number;
        count: number;
        size: number;
        progressSpeed: number;
        Height: number;
        ScaleHeight: number;
    };
    boom: {
        duration: number;
        h: number;
    };
};

const createParticleConfigDefaults = (hasBottom = false): ParticleConfig => ({
    particle: {
        enabled: true,
        ch_size: 1,
        count: hasBottom ? conf_many.CNT_PARTICLES_b : conf_many.CNT_PARTICLES_t,
        size: 50,
        progressSpeed: 0.0005,
        Height: 2,
        ScaleHeight: 1,
    },
    boom: {
        duration: 10,
        h: 0.5,
    },
});

/** Узкий якорь героя: частицам нужна только мировая позиция. */
export type ParticleHeroAnchor = { readonly position: THREE.Vector3 } | null | undefined;

export default class Particle extends Group {

    geometry: BufferGeometry = null

    // widthRtMesh;
    points: THREE.Points = null

    config = createParticleConfigDefaults();

    material = new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,

        depthTest: true,
        depthWrite: false,

        uniforms: {
            ...({
                time: { value: 0 },
                amplitude: { value: 0 },
                frequency: { value: 0 },
                speed: { value: new THREE.Vector2() },
                uFlowOffset: { value: new THREE.Vector2() },
                uFieldOffset: { value: new THREE.Vector2() },
                uDPosMap_time: { value: null },
                uDpos: { value: new THREE.Vector3(-5, -0.02, 0) },
            } as WorldFieldUniforms),

            ...({
                uTexture_height: { value: null },
                uTexture_size: { value: 0 },
                uTexture_px: { value: 0 },
                uTexture_offset: { value: new THREE.Vector2() },
                uTexture_ring_offset: { value: new THREE.Vector2() },
                uTexture_window_chunks: { value: 1 },
                uTexture_chunk_resolution: { value: 1 },
                uMeshFieldOffset: { value: new THREE.Vector2() },
            } as WorldFieldHeightTextureUniforms),

            ...createWorldFieldAnalyticHeightUniforms(),

            uSize: { value: this.config.particle.size },
            uProgressSpeed: { value: this.config.particle.progressSpeed },
            uMask: { value: addTexture("particleMask", "assets/sun_fly/particleMask.png") },

            uDpos_hero: { value: new THREE.Vector3(-5, -0.02, 0) },

            uTimeStart_prc: { value: 0 },
            uTimeStart_prc_h: { value: this.config.boom.h },
            uTimeStart_prc_dur: { value: this.config.boom.duration },

            uHeight: { value: this.config.particle.Height },

            uScaleHeight: { value: this.config.particle.ScaleHeight },
            uParticleWindowSize: { value: 100 },

            uTypeBottom: { value: false }

        },
        vertexShader: `
                        ${require('./shaders/MorphMesh/noise.glsl')}
                        ${require('./shaders/helper/ease.glsl')}
                        ${require('./shaders/partials/perlin3d.glsl')}
                        ${require('./shaders/partials/perlin4d.glsl')}
                        ${require('./shaders/WorldField/field_core.glsl')}
                        
                        ${require('./shaders/MorphMesh/displace.glsl')}
                        ${require('./shaders/WorldField/analytic_height.glsl')}
                        ${require('./shaders/MorphMesh/displace_text.glsl')}
                        
                        ${require('./shaders/particals/vertex.glsl')}`,
        fragmentShader: `${require('./shaders/particals/fragment.glsl')}`
    })



    _key = 'particle_config'
    has_bottom = false;
    saveConfig() { options.Set(this._key, this.config); }

    constructor(id = "", type_bottom = false) {
        super()
        this._surfaceTextureConsumerId = `particle${id}`;
        this.has_bottom = type_bottom;
        // this.saveConfig();
        this._key += id;
        this.config = options.Read(this._key, createParticleConfigDefaults(type_bottom));
        this.config.particle.enabled = this.config.particle.enabled !== false;
        this.config.particle.ch_size = normalizeChSize(this.config.particle.ch_size, 1);
        this.config.particle.count = this._normalizeCount(this.config.particle.count, this._getDefaultCount());

    }

    count: number /* = CNT_PARTICLES */
    count_fedge: number /* = Math.floor(Math.sqrt(this.count / 2)); */

    spawnWidth = 100
    private _layoutKey = "";
    private _world: ParticleWorldContext = PARTICLE_STATIC_WORLD_CONTEXT;
    private readonly _surfaceTextureConsumerId: string;
    private readonly _anchorPosition = new THREE.Vector3();

    private _getDefaultCount() {
        return this._normalizeCount(this.has_bottom ? conf_many.CNT_PARTICLES_b : conf_many.CNT_PARTICLES_t, 1000);
    }

    private _normalizeCount(value: unknown, fallback = 1000) {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(1, Math.floor(n));
    }

    private _isEnabled() {
        return this.config.particle.enabled !== false;
    }

    private _getWindowWidth() {
        return this._world.getWindowWidth(this.config.particle.ch_size);
    }

    private _disposeCurrentGeometry() {
        this.geometry?.dispose();
        this.points?.removeFromParent();
        this.geometry = null;
        this.points = null;
    }

    public releaseHeavyResources() {
        this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, false);
        this._disposeCurrentGeometry();
        this.rtTexture?.dispose();
        this.rtTexture = null;
        this._layoutKey = "";
        this.visible = false;
    }

    private _applyGeometry(nextGeometry: BufferGeometry, nextPoints: THREE.Points, nextCount: number, nextSpawnWidth: number) {
        this._disposeCurrentGeometry();
        this.geometry = nextGeometry;
        this.points = nextPoints;
        this.count = nextCount;
        this.spawnWidth = nextSpawnWidth;
        this.count_fedge = Math.max(1, Math.floor(Math.sqrt(this.count / 2)));
        this.cameraRTT = new THREE.OrthographicCamera(-this.count_fedge / 2, this.count_fedge / 2, this.count_fedge / 2, -this.count_fedge / 2, 2000, -2000);
        this.add(this.points);
    }

    private _buildGeometry(count: number, spawnWidth: number) {
        const geometry = new THREE.BufferGeometry()

        const positionArray = new Float32Array(count * 3)
        const progressArray = new Float32Array(count)
        const sizeArray = new Float32Array(count)
        const alphaArray = new Float32Array(count)
        const idArray = new Uint32Array(count)

        for (let i = 0; i < count; i++) {
            positionArray[i * 3 + 0] = (Math.random() - 0.5) * spawnWidth
            positionArray[i * 3 + 1] = Math.random();
            positionArray[i * 3 + 2] = (Math.random() - 0.5) * spawnWidth

            progressArray[i] = Math.random()

            sizeArray[i] = Math.random()

            alphaArray[i] = easeOutCirc(sizeArray[i])
            idArray[i] = i;
        }

        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positionArray, 3))
        geometry.setAttribute('aProgress', new THREE.Float32BufferAttribute(progressArray, 1))
        geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(sizeArray, 1))
        geometry.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphaArray, 1))
        geometry.setAttribute('aId', new THREE.Uint32BufferAttribute(idArray, 1))

        return {
            geometry,
            points: new THREE.Points(geometry, this.material)
        };
    }

    private _rebuildGeometry() {
        const nextCount = this._normalizeCount(this.config.particle.count, this._getDefaultCount());
        const nextSpawnWidth = this._getWindowWidth();
        const nextLayoutKey = `${nextCount}|${nextSpawnWidth.toFixed(6)}`;
        const built = this._buildGeometry(nextCount, nextSpawnWidth);
        this._applyGeometry(built.geometry, built.points, nextCount, nextSpawnWidth);
        this._layoutKey = nextLayoutKey;
    }

    init(world: ParticleWorldInput, count: number | null = null) {
        this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, false);
        this._world = resolveParticleWorldContext(world);
        if (count != null) {
            this.config.particle.count = this._normalizeCount(count, this.config.particle.count);
        }
        this.config.particle.enabled = this.config.particle.enabled !== false;
        this.config.particle.ch_size = normalizeChSize(this.config.particle.ch_size, 1);
        this.config.particle.count = this._normalizeCount(this.config.particle.count, this._getDefaultCount());
        this.visible = this._isEnabled();
        this._layoutKey = "";
        if (this._isEnabled()) {
            this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, true);
            this._rebuildGeometry();
        }
        return this;
    }

    sceneRTT = new THREE.Scene();
    cameraRTT: THREE.OrthographicCamera//= new THREE.OrthographicCamera(-this.count_fedge / 2, this.count_fedge / 2, this.count_fedge / 2, -this.count_fedge / 2, 2000, -2000);

    rtMesh_debug: THREE.Mesh | null = null
    rtTexture: THREE.WebGLRenderTarget | null = null
    rtMesh_particleProc: THREE.Mesh

    initRTTexture() {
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

    test_mesh: THREE.Object3D = null

    initGUI(name = "Particles (Частицы, Legacy)", parentFolder: FolderApi = options.gui) {

        const folderWaver = parentFolder.addFolder({
            title: name,
            expanded: false
        });

        const onEnableChange = () => {
            this.config.particle.enabled = this.config.particle.enabled !== false;
            this.visible = this.config.particle.enabled;
            if (!this.config.particle.enabled) {
                this.releaseHeavyResources();
            }
            this.saveConfig();
            if (this.config.particle.enabled) {
                this._layoutKey = "";
            }
        };
		const enabledBinding = folderWaver.addInput(this.config.particle, 'enabled').on('change', onEnableChange);
		addConfigEnableBinding({
			folder: folderWaver,
			model: this.config.particle,
			key: "enabled",
			onChange: onEnableChange,
			tooltip: `Создаёт или освобождает legacy-систему ${name}`,
			sourceBinding: enabledBinding,
		});
        folderWaver.addInput(this.config.particle, 'ch_size', { label: "window size", min: 1, max: 31, step: 2 }).on('change', () => {
            this.config.particle.ch_size = normalizeChSize(this.config.particle.ch_size, 1);
            this.saveConfig();
            this._layoutKey = "";
        })
        folderWaver.addInput(this.config.particle, 'count', { min: 1, max: 1e6, step: 1 }).on('change', () => {
            this.config.particle.count = this._normalizeCount(this.config.particle.count, this._getDefaultCount());
            this.saveConfig();
            this._layoutKey = "";
        })

        folderWaver.addInput(this.config.particle, 'size', { min: 0, max: 200, step: 0.1 }).on('change', () => { this.saveConfig() })
        folderWaver.addInput(this.config.boom, 'duration', { label: "burst duration", min: 0, max: 10, step: 0.1 }).on('change', () => {
            this.uTimeStart_prc = -1.
            this.saveConfig()
        })
        folderWaver.addInput(this.config.boom, 'h', { label: "burst height", min: 0, max: 5, step: 0.01 }).on('change', () => { this.saveConfig() })

        folderWaver.addInput(this.config.particle, 'progressSpeed',
            { label: "cycle speed", min: 0, max: 0.005, step: 0.000001 }).on('change', () => this.saveConfig())

        folderWaver.addInput(this.config.particle, 'Height',
            { label: "travel height", min: 0, max: 100, step: 0.000001 }).on('change', () => this.saveConfig())
        folderWaver.addInput(this.config.particle, 'ScaleHeight',
            { label: "size ramp", min: 0, max: 1, step: 0.000001 }).on('change', () => this.saveConfig())

        addConfigDescriptionList({
            folder: folderWaver,
            expanded: false,
            items: PARTICLE_INFO,
        });
        addConfigResetButton({
            folder: folderWaver,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createParticleConfigDefaults(this.has_bottom) as unknown as Record<string, any>,
            tooltip: `Сбросить настройки ${name}`,
            onReset: () => {
                this.config.particle.ch_size = normalizeChSize(this.config.particle.ch_size, 1);
                this.config.particle.count = this._normalizeCount(this.config.particle.count, this._getDefaultCount());
                this.uTimeStart_prc = -1;
                this._layoutKey = "";
                onEnableChange();
            },
        });

        return folderWaver;

    }


    once = true
    uTimeStart_prc = -1;
    _flowOffset = new THREE.Vector2()
    update(renderer: THREE.WebGLRenderer, elapsed: number, hero: ParticleHeroAnchor = null) {
        const enabled = this._isEnabled();
        this.visible = enabled;
        if (!enabled) {
            this.releaseHeavyResources();
            return;
        }
        this._world.setSurfaceTextureDemand(this._surfaceTextureConsumerId, true);

        const nextSpawnWidth = this._getWindowWidth();
        const nextCount = this._normalizeCount(this.config.particle.count, this._getDefaultCount());
        const nextLayoutKey = `${nextCount}|${nextSpawnWidth.toFixed(6)}`;
        if (!this.points || this._layoutKey !== nextLayoutKey) {
            try {
                this._rebuildGeometry();
            } catch (ex) {
                console.error("Particle rebuild failed", ex);
                this._layoutKey = nextLayoutKey;
                return;
            }
        }

        this.material.uniforms.uTypeBottom.value = this.has_bottom;

        this.material.uniforms.uSize.value = this.config.particle.size;
        this.material.uniforms.uProgressSpeed.value = this.config.particle.progressSpeed;

        this.material.uniforms.uScaleHeight.value = this.config.particle.ScaleHeight;


        this._world.bindMaterialUniforms(this.material);
        this._world.getFlowOffset(this._flowOffset);
        this.material.uniforms.uFlowOffset.value.copy(this._flowOffset);
        this.position.copy(this._world.getAnchorPosition(this._anchorPosition));

        this.material.uniforms.uHeight.value = this.config.particle.Height;
        this.material.uniforms.uParticleWindowSize.value = this.spawnWidth;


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
        // }
        // this.points.position.copy(morphMesh.position);

        if (this.rtTexture) {
            // renderer.clear();
            renderer.setRenderTarget(this.rtTexture);
            renderer.render(this.sceneRTT, this.cameraRTT);
        }
    }

    dispose() {
        this.releaseHeavyResources();
        this.rtMesh_debug?.removeFromParent();
        this.rtMesh_debug?.geometry?.dispose?.();
        //@ts-ignore
        this.rtMesh_debug?.material?.dispose?.();
        this.rtMesh_particleProc?.removeFromParent();
        this.rtMesh_particleProc?.geometry?.dispose?.();
        //@ts-ignore
        this.rtMesh_particleProc?.material?.dispose?.();
        this.material.dispose();
        this.removeFromParent();
    }
}
