import { Camera, Color, DoubleSide, Mesh, PerspectiveCamera, ShaderMaterial, Vector3 } from "three";

import * as THREE from 'three';



import { conf_many, } from "../../config";
import { monkeyPatch } from "../../../../helper/ShaderHelpers";
import { ft } from "../../../../helper/Easing";
import { objV3Get } from "../../../../helper/ThreeHelper";
import { Hero } from "../Hero/Hero";
import PlaneGeometry from "../../../../helper/PLaneGeometry";
import options from "../../options";
import { HeightParams, heightValue } from "./heightField";


// console.log(THREE.ShaderChunk.meshphysical_vert)
// console.log(THREE.ShaderChunk.defaultnormal_vertex)

export class MorphMesh extends THREE.Group {
    get shaderMat() { return this.mesh.material as ShaderMaterial };
    boxDebug: Mesh | null = null

    private readonly _noisePeriod = 289
    dPosMap_time = new THREE.Vector2()
    fieldOffset = new THREE.Vector2()
    private _tmpFieldPhase = new THREE.Vector2()
    private smoothShader = {
        amplitude: 0,
        frequency: 0,
        speed: new THREE.Vector2(),
    }
    private _prevElapsed = 0;

    rtMesh: Mesh | null = null

    config = {
        enable: true,
        shaderMat: {
            dTime: -1,
            wirframe: false,
            diffuse: '#1978d1',
            roughness: 0.5,
            amplitude: 0.4,
            frequency: 0.5,
            speed: new THREE.Vector2(0, .5),

            cameraDens: 1.52,
            cameraDensDepth: 0.75,
            cameraDensSize: 1,
            cameraRad: 3.03,



            uDistortionFrequency: 1.5,
            uDistortionStrength: 0.65,
            uDisplacementFrequency: 2.120,
            uDisplacementStrength: 0.152,
        }
    };

    rtTexture: THREE.WebGLRenderTarget | null = null

    mesh = new Mesh(new PlaneGeometry(
        conf_many.width_plane, conf_many.width_plane,
        conf_many.RESOLUTION, conf_many.RESOLUTION,
        true
    ),
        new ShaderMaterial({
            lights: true,

            side: DoubleSide,
            wireframe: this.config.shaderMat.wirframe == true,

            extensions: {
                // derivatives: true,

            },

            defines: {
                STANDARD: '',
                PHYSICAL: '',
            },

            uniforms: {
                ...THREE.ShaderLib.physical.uniforms,
                // ...THREE.ShaderLib.lambert.uniforms,
                // ...controls.toUniforms,
                // ...controls.noise.toUniforms,
                // noiseMap:{value:textureLoader.load("/assets/")}
                diffuse: { value: new Color(this.config.shaderMat.diffuse) },
                roughness: { value: this.config.shaderMat.roughness },
                amplitude: { value: this.config.shaderMat.amplitude },
                frequency: { value: this.config.shaderMat.frequency },// { max: 2 }),
                speed: { value: this.config.shaderMat.speed },// { max: 2 }),

                uDpos: { value: new Vector3(-5, -0.02, 0) },

                cameraDens: { value: this.config.shaderMat.cameraDens },
                cameraDensDepth: { value: this.config.shaderMat.cameraDensDepth },
                cameraDensSize: { value: this.config.shaderMat.cameraDensSize },
                cameraRad: { value: this.config.shaderMat.cameraRad },
                cameraPos: { value: new Vector3() },
                time: { value: 0 },
                target: { value: new Vector3() },
                confCamera_target: { value: new Vector3() },


                uDistortionFrequency: { value: this.config.shaderMat.uDistortionFrequency },
                uDistortionStrength: { value: this.config.shaderMat.uDistortionStrength },
                uDisplacementFrequency: { value: this.config.shaderMat.uDisplacementFrequency },
                uDisplacementStrength: { value: this.config.shaderMat.uDisplacementStrength },


                uTexture_height: { value: null },
                uTexture_size: { value: 0 },
                uTexture_px: { value: 0 },

                uDPosMap_time: { value: new THREE.Vector2() },
                uFieldOffset: { value: new THREE.Vector2() },

            },

            vertexShader: monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
                header: `
                    // adapted from http://tonfilm.blogspot.com/2007/01/calculate-normals-in-shader.html

${require('./../shaders/MorphMesh/noise.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}

${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}


float displaceLight(vec3 pos){
    // return displace(pos);

    _flipY = false;
    return getPosInMesh(vec2(pos.x, -pos.z));

    // vec2 cord_in_texture = (pos.xy
    //             // - vec2(uDpos.x, uDpos.z)
    //             +  vec2(sizePlane / 2., sizePlane / 2.) )
    //             / (sizePlane);
                
    // // cord_in_texture.y = 1. - cord_in_texture.y;
    // // return +amplitude;
    // // return 1. * 2. * amplitude-amplitude;
    // return texture2D(uMapPos, cord_in_texture).b * 2. * amplitude-amplitude;
}

`,
                main: `
    vec3 displacedPosition = position + normal * displaceLight(position);


    vec3 tangent = orthogonal(normal);
    vec3 bitangent = normalize(cross(normal, tangent));
    float offset=${conf_many.width_plane / conf_many.RESOLUTION};
    vec3 neighbour1 = position + tangent * offset;
    vec3 neighbour2 = position + bitangent * offset;
    vec3 displacedNeighbour1 = neighbour1 + normal * displaceLight(neighbour1);
    vec3 displacedNeighbour2 = neighbour2 + normal * displaceLight(neighbour2);

    // https://i.ya-webdesign.com/images/vector-normals-tangent-16.png
    vec3 displacedTangent = displacedNeighbour1 - displacedPosition;
    vec3 displacedBitangent = displacedNeighbour2 - displacedPosition;

    // https://upload.wikimedia.org/wikipedia/commons/d/d2/Right_hand_rule_cross_product.svg
    vec3 displacedNormal = normalize(cross(displacedTangent, displacedBitangent));
    `,
                '#include <defaultnormal_vertex>': THREE.ShaderChunk.defaultnormal_vertex.replace(
                    //  lighting calculations
                    'vec3 transformedNormal = objectNormal;',
                    `vec3 transformedNormal = displacedNormal;`
                ),

                //  output position
                '#include <displacementmap_vertex>': `
        transformed = displacedPosition;`,
            }),

            fragmentShader: THREE.ShaderChunk.meshphysical_frag,
        })
    );

    meshTexture = new Mesh(new PlaneGeometry(
        conf_many.width_plane, conf_many.width_plane,
        conf_many.RESOLUTION, conf_many.RESOLUTION,
    ),
        new ShaderMaterial({
            uniforms: this.mesh.material.uniforms,
            vertexShader: `

                   varying vec2 vUv;
                   varying vec3 vNormal;
                   varying vec3 vPosition;

                   varying vec3 _displace;
    
    

    ${require('./../shaders/MorphMesh/noise.glsl')}

    ${require('./../shaders/partials/perlin3d.glsl')}
    ${require('./../shaders/partials/perlin4d.glsl')}

    ${require('./../shaders/MorphMesh/displace.glsl')}

                   void main() {
                       vUv = uv;
                       vNormal = normal;
                       vPosition = position;
                       
                    
                          _displace = position + normal * displace(position); 
                       gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                       
                    //    gl_Position = projectionMatrix * modelViewMatrix * vec4( _displace, 1.0 );
                   }`,

            fragmentShader: `
                // varying vec3 vNormal;
                varying vec3 vPosition;


                varying vec2 vUv;
                varying vec3  _displace;
                
                float offset = 0.5;

        
        ${require('./../shaders/MorphMesh/noise.glsl')}

        ${require('./../shaders/partials/perlin3d.glsl')}
        ${require('./../shaders/partials/perlin4d.glsl')}

        ${require('./../shaders/MorphMesh/displace.glsl')}

                void main() {
                    // vec3 position = vPosition;
                    
                    // float len = length(vUv);
                    // float len = length(position);
                    // float len = displace(position);
                    // float len = _displace.z;
                    // gl_FragColor = vec4(_displace,1.);
                    // return;

                    float hPos = ( _displace.z + amplitude ) / ( amplitude * 2.);
                    
                    // hPos = hPos*255.;
                    // int int1 = int( hPos / 256.0 );
                    // int int2 = int( mod(hPos, 256.0)/ 256.0 );
                    // int int3 = int( mod( mod(hPos, 256.0), 256.) );

                    
                    gl_FragColor = vec4(
                        0, 0, hPos,
                        // int1, int2, int3,
                             1.0);

                }`
        })
    )

    sceneRTT = new THREE.Scene();
    cameraRTT = new THREE.OrthographicCamera(-conf_many.width_plane / 2, conf_many.width_plane / 2, conf_many.width_plane / 2, -conf_many.width_plane / 2, 2000, -2000);


    saveConfig() {
        // debugger
        console.log("save in ", this.config.shaderMat.amplitude)
        this.config = options.Set('morphMesh_config', this.config);
    }

    constructor() {
        super()
        // this.saveConfig();
        this.config = options.Get('morphMesh_config', this.config);
        // Normalize vector configs that may have been de-serialized into plain objects
        this.config.shaderMat.speed = new THREE.Vector2(
            //@ts-ignore
            this.config.shaderMat.speed.x ?? 0,
            //@ts-ignore
            this.config.shaderMat.speed.y ?? 0
        );
        this.smoothShader.amplitude = this.config.shaderMat.amplitude;
        this.smoothShader.frequency = this.config.shaderMat.frequency;
        this.smoothShader.speed = this.config.shaderMat.speed.clone();
        Object.keys(this.config.shaderMat).forEach(key => {
            if (Object.keys(this.shaderMat.uniforms).includes(key)) {

                var place = this.shaderMat.uniforms[key]
                if (place.value instanceof Color) {

                    place.value = new Color(this.config.shaderMat[key])
                } else {
                    place.value = this.config.shaderMat[key]
                }

            }
        })
        this.position.x = conf_many.width_plane * 0.3;
        // examplePlaneMesh.castShadow = true;
        // Плоскость сразу создаётся в XZ, дополнительный rotateX больше не нужен.
        // this.meshSun.position.x=conf_many.width_plane*0.5;
        // examplePlaneMesh.position.y = -500;
        this.add(this.mesh);
        //########################################
        this.cameraRTT.position.z = 1000;
        this.sceneRTT.add(this.meshTexture);


        //todo убрать с главной сцены
        // this.meshTexture.translateY(-options.shaderMat.amplitude)
        // this.meshTexture.rotateX(-PI_HALF);
        // this.add(this.meshTexture);
        // return;
        //########################################
        //текстура в которую рендерится высоты

        this.rtTexture = new THREE.WebGLRenderTarget(
            conf_many.RESOLUTION, conf_many.RESOLUTION,
            {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                format: THREE.RGBAFormat,
            });

        this.rtMesh = new Mesh(
            new PlaneGeometry(conf_many.width_plane, conf_many.width_plane, 1, 1),
            new THREE.MeshBasicMaterial({
                side: DoubleSide,

                // transparent:true,
                // opacity: 0.4,
                // color: "#ff4444",
                map: this.rtTexture.texture
            }))

        // this.rtMesh.translateY(-options.shaderMat.amplitude)
        // this.rtMesh.rotateX(-PI_HALF);
        // this.add(this.rtMesh);
        // return
        //######################################## доп квадрат для камеры

        this.boxDebug = new Mesh(
            new THREE.BoxGeometry(2, 2, 2),
            new THREE.MeshStandardMaterial({ color: "#ff4500" })
            // shaderMat
        );

        this.boxDebug.castShadow = true;
        this.boxDebug.position.set(-20, 0, 0);
        //@ts-ignore
        this.boxDebug.avail = true;

        this.boxDebug.visible = false;
        this.add(this.boxDebug);
        // this.select(boxDebug, { force: true });
    }

    _line: THREE.Line | null = null;
    _prevRenderer: THREE.WebGLRenderer | null = null
    getPosMaxIn(_from: Vector3, _to: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {

        const from = _from//this.convertToMesh(_from);
        const to = _to//this.convertToMesh(_to);
        const n = to.clone().sub(from).normalize();
        const len = to.distanceTo(from)

        const cnt = len / conf_many.width_plane * conf_many.RESOLUTION;


        // console.log('-', from, to)
        // var maxY = this.getPosInMesh(from)
        var maxY = this.getPosInMesh(to)

        var ret = []
        ret.push(maxY.clone())

        const dtInCount = len / cnt;
        // console.log(
        //     dtInCount,
        //     cnt,
        //     len,
        //     from, to
        // )
        for (var i = dtInCount; i < len; i += dtInCount) {
            var itLen = i;
            const dvIt = n.clone().multiplyScalar(itLen);

            const t = from.clone().add(dvIt)
            // console.log('=', itLen, dvIt, t);

            const thisM = this.getPosInMesh(t);
            ret.push(thisM.clone())

            if (thisM.y > maxY.y) {
                maxY = thisM.clone();
            }


        }
        // debugger
        return { arr: ret, maxY: maxY }

    }

    convertToMesh(pos: Vector3) {
        // Приводим позицию в плоскость меша (мир -> локаль меша), затем в координаты текстуры
        const local = pos.clone();
        this.worldToLocal(local);

        // Плоскость лежит в XZ (Y=0), размером width_plane
        var tmp = new Vector3(local.x, local.z, 0)
            .add(new Vector3(conf_many.width_plane / 2, conf_many.width_plane / 2, 0))
            .multiplyScalar(1. / conf_many.width_plane)
            .multiplyScalar(this.rtTexture.width)

        // X берём из локального X, вторую ось переводим в индекс Z с учётом flip по Y.
        const texX = Math.round(tmp.x);
        const texZ = Math.round(this.rtTexture.height - tmp.y);
        return new Vector3(texX, 0, texZ);
    }

    groundPoints: Vector3[] = []
    count_sector = 4
    half_count_sector = Math.round(this.count_sector * 0.5)
    getPosInMeshOne(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        // CPU-вычисление повторяет displace.glsl; для одной точки быстрее, чем чтение RT.
        const params = this._heightParams();
        const y = heightValue(pos.x - this.position.x, pos.z - this.position.z, params) + this.position.y;
        return new Vector3(pos.x, y, pos.z);
    }

    _raycaster = new THREE.Raycaster();
    _iterSec = [];
    _intersec: Vector3 | null = null;
    getPosInMesh(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer): Vector3 {
        // Если нет RT/рендера, используем CPU-высоту как запасной путь.
        // if (!renderer || !this.rtTexture) {
            const yCpu = this.sampleHeight(pos);
            return new Vector3(pos.x, yCpu, pos.z);
        // }

        // Чтение маленького блока из RT + пересечение лучом, как в исходной версии
        var posInNet = pos.clone();
        posInNet.x = Math.round(posInNet.x / conf_many.px) * conf_many.px
        posInNet.z = Math.round(posInNet.z / conf_many.px) * conf_many.px

        var tmp = this.convertToMesh(posInNet);

        const count_sector = this.count_sector;
        const half_count = this.half_count_sector;
        const read = new Uint8Array(count_sector * count_sector * 4);

        const x = tmp.x - half_count;
        const z = tmp.z - half_count;
        renderer.readRenderTargetPixels(this.rtTexture, x, z, count_sector, count_sector, read);

        this.groundPoints = [];
        var pi = -1;
        for (let i = 0; i < count_sector; ++i) {
            for (let j = 0; j < count_sector; ++j) {
                pi += 1;
                const len = read[pi * 4 + 2] / 255.0;
                const posY = ft(-1., 1., len) * this.config.shaderMat.amplitude

                this.groundPoints.push(new Vector3(
                    posInNet.x + (j - half_count) * conf_many.px,
                    posY,
                    posInNet.z + (half_count - i) * conf_many.px
                ))
            }
        }

        this._raycaster.set(
            pos.clone().setY(this.config.shaderMat.amplitude + this.position.y),
            new Vector3(0, -this.config.shaderMat.amplitude * 2, 0).normalize()
        );

        const raycaster = this._raycaster;

        var intersec: Vector3 | null = null;
        for (let y = 0; y < count_sector - 1 && !intersec; y++) {
            for (let x = 0; x < count_sector - 1 && !intersec; x++) {
                const pointA = this.groundPoints[y * count_sector + x];
                const pointB = this.groundPoints[y * count_sector + x + 1];
                const pointC = this.groundPoints[(y + 1) * count_sector + x];
                const pointD = this.groundPoints[(y + 1) * count_sector + x + 1];

                intersec = raycaster.ray.intersectTriangle(pointA, pointB, pointC, false, new Vector3()) ||
                    raycaster.ray.intersectTriangle(pointC, pointB, pointD, false, new Vector3());
            }
        }

        const yVal = intersec ? intersec.y : this.sampleHeight(pos);
        this._intersec = intersec ?? undefined;
        return new Vector3(pos.x, yVal, pos.z);
    }

    sampleHeight(posWorld: Vector3): number {
        // CPU-путь должен полностью повторять displace(): X/Z в мировых координатах относительно mesh origin.
        const localX = posWorld.x - this.position.x;
        const localZ = posWorld.z - this.position.z;
        const params = this._heightParams();
        const h = heightValue(localX, localZ, params);
        return this.position.y + h;
    }

    sampleNormal(posWorld: Vector3, eps = 0.5): Vector3 {
        const p = posWorld.clone();
        const h = this.sampleHeight(p);
        const hx = this.sampleHeight(p.clone().add(new Vector3(eps, 0, 0)));
        const hz = this.sampleHeight(p.clone().add(new Vector3(0, 0, eps)));
        const dx = hx - h;
        const dz = hz - h;
        const normal = new Vector3(-dx, 1, -dz).normalize();
        return normal;
    }

    private _wrapField(v: number, half: number): number {
        const size = half * 2;
        if (size <= 0) return 0;
        return ((((v + half) % size) + size) % size) - half;
    }

    private _fieldWrapHalf(): number {
        // Период шума в домене perlin3d равен 289.
        // В мировых координатах период = 289 / frequency.
        const frequency = Number(this.shaderMat.uniforms.frequency.value);
        const freq = Math.max(0.00001, Number.isFinite(frequency) ? frequency : this.config.shaderMat.frequency || 1);
        return (this._noisePeriod / freq) * 0.5;
    }

    wrapFieldOffset() {
        const half = this._fieldWrapHalf();
        this.fieldOffset.set(
            this._wrapField(this.fieldOffset.x, half),
            this._wrapField(this.fieldOffset.y, half),
        );
    }

    applyScroll(move: Vector3) {
        this.fieldOffset.x -= move.x;
        this.fieldOffset.y -= move.z;
        this.wrapFieldOffset();
        this.syncFieldState();
    }

    private _setDPosMapTime(
        out: THREE.Vector2,
        time = Number(this.shaderMat.uniforms.time.value) || 0,
        confCameraTarget = ((this.shaderMat.uniforms.confCamera_target.value as THREE.Vector3) ?? new THREE.Vector3()),
    ): THREE.Vector2 {
        const speed = (this.shaderMat.uniforms.speed.value as THREE.Vector2) ?? this.config.shaderMat.speed;
        const frequency = Number(this.shaderMat.uniforms.frequency.value);
        const freq = Number.isFinite(frequency) ? frequency : this.config.shaderMat.frequency;

        return out.set(
            time * speed.x + confCameraTarget.x - this.fieldOffset.x * freq,
            time * speed.y + confCameraTarget.z + this.fieldOffset.y * freq
        );
    }

    syncFieldState() {
        // Держим фазу поля в одном месте, чтобы CPU/GPU и все объекты читали одно состояние.
        this._setDPosMapTime(this.dPosMap_time);
        this.shaderMat.uniforms.uFieldOffset.value = this.fieldOffset;
        this.shaderMat.uniforms.uDPosMap_time.value = this.dPosMap_time;
    }

    getFieldShiftWorld(mult = 1): Vector3 {
        const frequency = Number(this.shaderMat.uniforms.frequency.value);
        const freq = Math.max(0.00001, Number.isFinite(frequency) ? frequency : this.config.shaderMat.frequency || 1);
        const phase = this._setDPosMapTime(this._tmpFieldPhase);
        this.dPosMap_time.copy(phase);

        return new Vector3(
            (-phase.x / freq) * mult,
            0,
            (+phase.y / freq) * mult
        );
    }

    private _heightParams(): HeightParams {
        const speedUniform = this.shaderMat.uniforms.speed.value as THREE.Vector2;
        const speed = speedUniform?.clone?.() ?? this.config.shaderMat.speed.clone();
        const amplitudeUniform = Number(this.shaderMat.uniforms.amplitude.value);
        const frequencyUniform = Number(this.shaderMat.uniforms.frequency.value);
        const timeUniform = Number(this.shaderMat.uniforms.time.value);
        const confTarget = this.shaderMat.uniforms.confCamera_target.value;

        return {
            amplitude: Number.isFinite(amplitudeUniform) ? amplitudeUniform : this.config.shaderMat.amplitude,
            frequency: Number.isFinite(frequencyUniform) ? frequencyUniform : this.config.shaderMat.frequency,
            speed,
            time: Number.isFinite(timeUniform) ? timeUniform : 0,
            confCameraTarget: (confTarget as THREE.Vector3).clone?.() ?? new THREE.Vector3(),
            fieldOffset: this.fieldOffset.clone(),
        }
    }

    tmpCameraPos = new Vector3()


    
    draw(renderer: THREE.WebGLRenderer, elapsed: number, hero: Hero, camera: Camera) {
        
        this.mesh.visible = this.config.enable;

        this._prevRenderer = renderer;
        this.shaderMat.uniforms.confCamera_target.value = objV3Get(hero?.confCamera.target).clone();
        this.shaderMat.uniforms.time.value = this.config.shaderMat.dTime >= 0 ? this.config.shaderMat.dTime : elapsed;

        // this.offset.spherical.phi = ((Math.sin(offsetTime * 0.001) * Math.sin(offsetTime * 0.00321)) * 0.5 + 0.5) * Math.PI
        // this.offset.spherical.theta = ((Math.sin(offsetTime * 0.0001) * Math.sin(offsetTime * 0.000321)) * 0.5 + 0.5) * Math.PI * 2
        // this.offset.direction.setFromSpherical(this.offset.spherical)
        // this.offset.direction.multiplyScalar(this.timeFrequency * 2)

        // if (this.boxDebug) {
        // console.log(this.boxDebug.position, hero.posCamera.clone().add(this.position))


        // this.shaderMat.uniforms.cameraPos.value = new Vector3(this.boxDebug.position.x, -this.boxDebug.position.z, this.boxDebug.position.y)
        this.shaderMat.uniforms.cameraPos.value = this.tmpCameraPos
        // this.shaderMat.uniforms.cameraPos.value = new Vector3(camera.position.x, -camera.position.z, camera.position.y)
        // } else {
        //     this.shaderMat.uniforms.cameraPos.value = keyboard.helperBox.from.position.clone()
        // }

        this.config.shaderMat.amplitude = this.shaderMat.uniforms.amplitude.value;

        this.config.shaderMat.diffuse = "#" + this.shaderMat.uniforms.diffuse.value.getHexString();

        this.shaderMat.uniforms.roughness.value = this.config.shaderMat.roughness;
        this.shaderMat.uniforms.amplitude.value = this.config.shaderMat.amplitude;
        this.shaderMat.uniforms.frequency.value = this.config.shaderMat.frequency;
        this.shaderMat.uniforms.speed.value = this.config.shaderMat.speed;
        this.shaderMat.uniforms.cameraDens.value = this.config.shaderMat.cameraDens;
        this.shaderMat.uniforms.cameraDensDepth.value = this.config.shaderMat.cameraDensDepth;
        this.shaderMat.uniforms.cameraDensSize.value = this.config.shaderMat.cameraDensSize;
        this.shaderMat.uniforms.cameraRad.value = this.config.shaderMat.cameraRad;
        this.shaderMat.uniforms.uDistortionFrequency.value = this.config.shaderMat.uDistortionFrequency;
        this.shaderMat.uniforms.uDistortionStrength.value = this.config.shaderMat.uDistortionStrength;
        this.shaderMat.uniforms.uDisplacementFrequency.value = this.config.shaderMat.uDisplacementFrequency;
        this.shaderMat.uniforms.uDisplacementStrength.value = this.config.shaderMat.uDisplacementStrength;
        this.syncFieldState();




        if (this.rtTexture == null) return
        // return;
        // renderer.clear();
        renderer.setRenderTarget(this.rtTexture);
        renderer.render(this.sceneRTT, this.cameraRTT);



        this.shaderMat.uniforms.uDpos.value = this.position.clone();
        this.shaderMat.uniforms.uTexture_height.value = this.rtTexture.texture;
        this.shaderMat.uniforms.uTexture_size.value = conf_many.width_plane;
        this.shaderMat.uniforms.uTexture_px.value = conf_many.px;
        // this.toImage(renderer);

        // if (!this.read)
        //     this.read = new Uint8Array(4 * this.rtTexture.width * this.rtTexture.height);

        // renderer.readRenderTargetPixels(this.rtTexture, 0, 0, this.rtTexture.width, this.rtTexture.height, this.read);


        // const from = new Vector3(keyboard.helperBox.from.position.x, this.config.sahderMat.amplitude * 2, keyboard.helperBox.from.position.z);
        // const to = from.clone().add(new Vector3(0, -this.config.sahderMat.amplitude * 4, 0));

        //##########
        // this.rtMesh.position.setY(this.config.sahderMat.amplitude * 0.5)
        // this.rtMesh.position.setY(-this.config.sahderMat.amplitude)
    }


    can: HTMLCanvasElement | null = null
    _timer = -1
    toImage(renderer: THREE.WebGLRenderer, x = 0, y = 0, width = conf_many.RESOLUTION, height = conf_many.RESOLUTION) {
        const _floor_width = width;
        const _floor_height = height;
        let pixels = new Uint8Array(_floor_width * _floor_height * 4);


        if (this._timer == -1 || Date.now() - this._timer >= 2000) {
            this._timer = Date.now();
        } else {
            return;
        }
        if (this.can == null) {
            this.can = document.createElement("canvas");
            this.can.id = "test_canvas";
            document.body.appendChild(this.can);

            this.can.addEventListener('click', (ev: MouseEvent) => {
                var dataURL = this.can.toDataURL('image/png');
                var downloadLink = document.createElement('a');
                downloadLink.href = dataURL;
                downloadLink.download = 'canvas.png';

                document.body.appendChild(downloadLink);
                downloadLink.click();
                document.body.removeChild(downloadLink);
            })
        }

        var ctx, ctxData, color;
        // _floor_target is instance of THREE.WebGLRenderTarget of dimension _floor_width x _floor_height and _renderer is THREE.WebGLRenderer

        renderer.readRenderTargetPixels(this.rtTexture, x, y, _floor_width, _floor_height, pixels);

        this.can.width = _floor_width;
        this.can.height = _floor_height;

        ctx = this.can.getContext('2d');
        ctxData = ctx.getImageData(0, 0, this.can.width, this.can.height);

        for (var fy = 0; fy < _floor_height; fy++) {
            for (var fx = 0; fx < _floor_width; fx++) {


                color = [
                    pixels[fy * _floor_width * 4 + fx * 4 + 0],
                    pixels[fy * _floor_width * 4 + fx * 4 + 1],
                    pixels[fy * _floor_width * 4 + fx * 4 + 2],
                    pixels[fy * _floor_width * 4 + fx * 4 + 3]
                ];

                // put pixel to canvas image data (this whole thing might be done much faster)

                ctxData.data[(fy * this.can.width * 4) + (fx * 4) + 0] = color[0];
                ctxData.data[(fy * this.can.width * 4) + (fx * 4) + 1] = color[1];
                ctxData.data[(fy * this.can.width * 4) + (fx * 4) + 3] = color[3];
                ctxData.data[(fy * this.can.width * 4) + (fx * 4) + 2] = color[2];

            }
        }

        // update canvas image data

        ctx.putImageData(ctxData, 0, 0);


    }

    getIntersectionPoint(ray: THREE.Ray, planeGeometry: Mesh) {
        this._raycaster.set(ray.origin, ray.direction);
        var intersects = this._raycaster.intersectObject(planeGeometry);
        if (intersects.length > 0) {

            return intersects[0].point;
        } else {
            return null;
        }
    }


    intersect(vertices: number[]) {
        var v1 = new THREE.Vector3(0.5, 0, 1);
        var v2 = new THREE.Vector3(0.5, 2, 1);
        var dir = new THREE.Vector3();
        dir.subVectors(v2, v1).normalize();
        dir.normalize();

        var ray = new THREE.Ray(v1, dir);

        for (var i = 0; i < vertices.length; i += 9) {
            var a = new THREE.Vector3(vertices[i], vertices[i + 1], vertices[i + 2]);
            var b = new THREE.Vector3(vertices[i + 3], vertices[i + 4], vertices[i + 5]);
            var c = new THREE.Vector3(vertices[i + 6], vertices[i + 7], vertices[i + 8]);

            var target = new THREE.Vector3();

            ray.intersectTriangle(a, b, c, false, target);
            console.log(target);
        }
    }

    update_uniform() {

        this.config.shaderMat.diffuse = "#" + this.shaderMat.uniforms.diffuse.value.getHexString();

        // 	S.Set("backColor", ev.value);
        // this.scene.background = new THREE.Color(ev.value);

        this.config.shaderMat.roughness = this.shaderMat.uniforms.roughness.value;
        this.config.shaderMat.amplitude = this.shaderMat.uniforms.amplitude.value;
        this.config.shaderMat.frequency = this.shaderMat.uniforms.frequency.value;
        this.config.shaderMat.speed = this.shaderMat.uniforms.speed.value;

        this.config.shaderMat.cameraDens = this.shaderMat.uniforms.cameraDens.value;
        this.config.shaderMat.cameraDensDepth = this.shaderMat.uniforms.cameraDensDepth.value;
        this.config.shaderMat.cameraDensSize = this.shaderMat.uniforms.cameraDensSize.value;
        this.config.shaderMat.cameraRad = this.shaderMat.uniforms.cameraRad.value;


        this.config.shaderMat.uDistortionFrequency = this.shaderMat.uniforms.uDistortionFrequency.value;
        this.config.shaderMat.uDistortionStrength = this.shaderMat.uniforms.uDistortionStrength.value;
        this.config.shaderMat.uDisplacementFrequency = this.shaderMat.uniforms.uDisplacementFrequency.value;
        this.config.shaderMat.uDisplacementStrength = this.shaderMat.uniforms.uDisplacementStrength.value;
        // console.log("save", this.config.shaderMat.amplitude)
        this.saveConfig();
        // console.log("af save", this.config.shaderMat.amplitude)
    }


    initGUI() {
        const folderWaver = options.gui.addFolder({
            title: "MorphMesh",
            expanded: false
        });

        const update_uniform = () => { this.update_uniform() };

        folderWaver.addInput(this.config, 'enable').on('change', (ev) => {
            update_uniform();
        });
        folderWaver.addInput(this.config.shaderMat, 'wirframe').on('change', (ev) => {
            this.shaderMat.wireframe = this.config.shaderMat.wirframe;
            update_uniform();
        });
        // folderWaver.addInput(this.config.shaderMat, 'diffuse').on('change', (ev) => {
        //     this.shaderMat.uniforms.diffuse.value = new Color(ev.value);
        //     update_uniform();
        // })


        folderWaver.addInput(this.config.shaderMat, 'dTime', { step: 0.001, min: -1, max: 100, }).on('change', update_uniform);
        if (this.shaderMat.uniforms.metalness) {
            folderWaver.addInput(this.shaderMat.uniforms.metalness, 'value', { label: 'metalness', min: -1, max: 2 }).on('change', update_uniform);
            folderWaver.addInput(this.shaderMat.uniforms.roughness, 'value', { label: 'roughness', min: 0, max: 1 }).on('change', update_uniform);
        }
        folderWaver.addInput(this.shaderMat.uniforms.amplitude, 'value', { label: 'amplitude', min: 0, max: 3 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.frequency, 'value', { label: 'frequency', min: 0, max: 1.25 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.speed, 'value', { label: 'speed', min: 0, max: 2 }).on('change', update_uniform);


        // //забыл что тут - в коде неисопльзуйется (пока просто уберы из gui)
        // folderWaver.addInput(this.shaderMat.uniforms.cameraDens, 'value', { label: 'cameraDens', min: -10, max: 10 }).on('change', update_uniform);
        // folderWaver.addInput(this.shaderMat.uniforms.cameraDensDepth, 'value', { label: 'cameraDensDepth', min: 0, max: 2 }).on('change', update_uniform);
        // folderWaver.addInput(this.shaderMat.uniforms.cameraDensSize, 'value', { label: 'cameraDensSize', min: -1, max: 3 }).on('change', update_uniform);
        // folderWaver.addInput(this.shaderMat.uniforms.cameraRad, 'value', { label: 'cameraRad', min: 0, max: 60 }).on('change', update_uniform);


        // folderWaver.addInput(this.shaderMat.uniforms.uDistortionFrequency, 'value', { label: 'v2-uDistortionFrequency', min: 0, max: 10, step: 0.01 }).on('change', update_uniform);

        // folderWaver.addInput(this.shaderMat.uniforms.uDistortionStrength, 'value', { label: 'v2-uDistortionStrength', min: 0, max: 10, step: 0.01 }).on('change', update_uniform);
        // // folderWaver.addInput(this.shaderMat.uniforms.uDisplacementFrequency, 'value', { label: 'v2-uDisplacementFrequency', min: 0, max: 5, step: 0.001 }).on('change', update_uniform);
        // folderWaver.addInput(this.shaderMat.uniforms.uDisplacementStrength, 'value', { label: 'v2-uDisplacementStrength', min: 0, max: 1, step: 0.01 }).on('change', update_uniform);


    }

}
