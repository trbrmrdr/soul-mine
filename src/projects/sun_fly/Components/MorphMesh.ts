import { Camera, Color, DoubleSide, Mesh, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { makeShaderMat } from "../Effects/WavePlace/WaveMaterail";
import { options } from "../options";
import * as THREE from 'three';

import { debug, time } from "console";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry";

import { format } from "path";
import { RESOLUTION, px, width_plane } from "../config";
import { monkeyPatch } from "../../../helper/ShaderHelpers";
import { PI_HALF, isInvalid } from "../../../helper/Math";
import { ft } from "../../../helper/Easing";
import { objV3Get } from "../../../helper/ThreeHelper";
import { Hero } from "./Hero";


console.log(options.shaderMat)
export class MorphMesh extends THREE.Group {
    get shaderMat() { return this.mesh.material as ShaderMaterial };
    boxDebug: Mesh | null = null

    rtMesh: Mesh | null = null

    rtTexture: THREE.WebGLRenderTarget | null = null

    mesh = new Mesh(new PlaneGeometry(
        width_plane, width_plane,
        RESOLUTION, RESOLUTION),
        new ShaderMaterial({
            lights: true,

            side: DoubleSide,
            wireframe: options.shaderMat.wirframe == true,

            extensions: {
                derivatives: true,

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
                diffuse: { value: new Color(options.shaderMat.diffuse) },
                roughness: { value: options.shaderMat.roughness },
                amplitude: { value: options.shaderMat.amplitude },
                frequency: { value: options.shaderMat.frequency },// { max: 2 }),
                speed: { value: options.shaderMat.speed },// { max: 2 }),
                speed2: { value: options.shaderMat.speed2 },// { max: 2 }),

                cameraDens: { value: options.shaderMat.cameraDens },
                cameraDensDepth: { value: options.shaderMat.cameraDensDepth },
                cameraDensSize: { value: options.shaderMat.cameraDensSize },
                cameraRad: { value: options.shaderMat.cameraRad },
                offset: { value: options.shaderMat.offset },
                cameraPos: { value: new Vector3() },
                time: { value: 0 },
                target: { value: new Vector3() },
                sizePlane: { value: width_plane },
                elapsedS: { value: new Vector3() },


                uOffset: { value: options.shaderMat.uOffset },
                uDistortionFrequency: { value: options.shaderMat.uDistortionFrequency },
                uDistortionStrength: { value: options.shaderMat.uDistortionStrength },
                uDisplacementFrequency: { value: options.shaderMat.uDisplacementFrequency },
                uDisplacementStrength: { value: options.shaderMat.uDisplacementStrength }

            },

            vertexShader: monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
                header:
                    // adapted from http://tonfilm.blogspot.com/2007/01/calculate-normals-in-shader.html
                    `

// attribute **vec3** pos;
uniform vec3 elapsedS;
uniform float sizePlane;                    
uniform float time;
uniform float amplitude;
uniform float speed;
uniform float speed2;
uniform float frequency;
uniform float offset;

uniform float cameraRad;
uniform vec3 cameraPos;
uniform float cameraDens;

uniform float cameraDensDepth;
uniform float cameraDensSize;

${require('./shaders/MorphMesh//noise.glsl')}
    ${require('./shaders/partials/perlin3d.glsl')}
    ${require('./shaders/partials/perlin4d.glsl')}

${require('./shaders/MorphMesh/displace.glsl')}`,
                main: `
    vec3 displacedPosition = position + normal * displace(position);


    vec3 tangent = orthogonal(normal);
    vec3 bitangent = normalize(cross(normal, tangent));
    vec3 neighbour1 = position + tangent * offset;
    vec3 neighbour2 = position + bitangent * offset;
    vec3 displacedNeighbour1 = neighbour1 + normal * displace(neighbour1);
    vec3 displacedNeighbour2 = neighbour2 + normal * displace(neighbour2);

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
        /* new MeshStandardMaterial({
            color: 0x004500,
        
            shadowSide: DoubleSide,
            side: DoubleSide,
            // transparent: true,
            // opacity: 0,
            // map: new TextureLoader().load(textureName),
            //@ts-ignore
            // map: new THREE.VideoTexture(document.getElementById('video'))
        }) */
    );

    meshTexture = new Mesh(new PlaneGeometry(
        width_plane, width_plane,
        RESOLUTION, RESOLUTION
        // 100, 100
    ),
        new ShaderMaterial({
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
            uniforms: this.mesh.material.uniforms,
            vertexShader: `

// uniform vec3 uOffset;
// uniform float uDistortionFrequency;
// uniform float uDistortionStrength;
// uniform float uDisplacementFrequency;
// uniform float uDisplacementStrength;



            uniform vec3 elapsedS;

                   varying vec2 vUv;
                   varying vec3 vNormal;
                   varying vec3 vPosition;

                   varying vec3 _displace;

    uniform float sizePlane;
    uniform float time;
    uniform float amplitude;
    uniform float speed;
    uniform float speed2;
    uniform float frequency;
    uniform float offset;
    
    uniform float cameraRad;
    uniform vec3 cameraPos;
    uniform float cameraDens;
    
    uniform float cameraDensDepth;
    uniform float cameraDensSize;
    
    

    ${require('./shaders/MorphMesh/noise.glsl')}

    ${require('./shaders/partials/perlin3d.glsl')}
    ${require('./shaders/partials/perlin4d.glsl')}

    ${require('./shaders/MorphMesh/displace.glsl')}

                   void main() {
                       vUv = uv;
                       vNormal = normal;
                       vPosition = position;
                       
                    
                          _displace = position + normal * displace(position); 
                       gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

                       
                    //    gl_Position = projectionMatrix * modelViewMatrix * vec4( _displace, 1.0 );
                   }`,



            /* vertexShader: monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
                header:
                    // adapted from http://tonfilm.blogspot.com/2007/01/calculate-normals-in-shader.html
                    `
                 varying vec2 vUv;
                //  varying vec3 vNormal;
                 varying vec3 vPosition;
                 varying vec3 _displace;
    
    uniform float sizePlane;
    uniform float time;
    uniform float amplitude;
    uniform float speed;
    uniform float speed2;
    uniform float frequency;
    uniform float offset;
     
    uniform float cameraRad;
    uniform vec3 cameraPos;
    uniform float cameraDens;
     
    uniform float cameraDensDepth;
    uniform float cameraDensSize;
     
    ${require('./../Effects/WavePlace/noise.glsl')}
    ${require('./displace.glsl')}
     
    `,
                main: `
    
                     vUv = uv;
                     vNormal = normal;
                     vPosition = position;
    
        vec3 displacedPosition = position + normal * displace(position);
        // _displace = length(displacedPosition);
         _displace = displacedPosition;
    
        //  displacedPosition = position;
        //  displacedPosition.z=-amplitude+0.1;
        // vec3 tangent = orthogonal(normal);
        // vec3 bitangent = normalize(cross(normal, tangent));
        // vec3 neighbour1 = position + tangent * offset;
        // vec3 neighbour2 = position + bitangent * offset;
        // vec3 displacedNeighbour1 = neighbour1 + normal * displace(neighbour1);
        // vec3 displacedNeighbour2 = neighbour2 + normal * displace(neighbour2);
     
        // // https://i.ya-webdesign.com/images/vector-normals-tangent-16.png
        // vec3 displacedTangent = displacedNeighbour1 - displacedPosition;
        // vec3 displacedBitangent = displacedNeighbour2 - displacedPosition;
     
        // // https://upload.wikimedia.org/wikipedia/commons/d/d2/Right_hand_rule_cross_product.svg
        // vec3 displacedNormal = normalize(cross(displacedTangent, displacedBitangent));
      `,
                '#include <defaultnormal_vertex>': THREE.ShaderChunk.defaultnormal_vertex.replace(
                    //  lighting calculations
                    'vec3 transformedNormal = objectNormal;',
                    // `vec3 transformedNormal = displacedNormal;`
                    `vec3 transformedNormal = objectNormal;`
                ),
    
                //  output position
                '#include <displacementmap_vertex>': `
            // transformed = displacedPosition;
      `,
            }), */

            // fragmentShader: THREE.ShaderChunk.meshphysical_frag,


            fragmentShader: `
                uniform float sizePlane;
                // varying vec3 vNormal;
                varying vec3 vPosition;

// uniform vec3 uOffset;
// uniform float uDistortionFrequency;
// uniform float uDistortionStrength;
// uniform float uDisplacementFrequency;
// uniform float uDisplacementStrength;



                uniform vec3 elapsedS;
                varying vec2 vUv;
                varying vec3  _displace;

                uniform float time;
                float offset = 0.5;


                uniform float amplitude;
                uniform float speed;
                uniform float speed2;
                uniform float frequency;


                uniform float cameraRad;
                uniform vec3 cameraPos;
                uniform float cameraDens;

                uniform float cameraDensDepth;
                uniform float cameraDensSize;


        
        ${require('./shaders/MorphMesh/noise.glsl')}

        ${require('./shaders/partials/perlin3d.glsl')}
        ${require('./shaders/partials/perlin4d.glsl')}

        ${require('./shaders/MorphMesh/displace.glsl')}

        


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

    sceneRTT: THREE.Scene
    cameraRTT: THREE.OrthographicCamera

    constructor() {
        super()


        this.position.x = width_plane * 0.3;
        // examplePlaneMesh.castShadow = true;
        this.mesh.rotateX(-PI_HALF);
        // this.meshSun.position.x=width_plane*0.5;
        // examplePlaneMesh.position.y = -500;
        this.add(this.mesh);

        //########################################
        this.cameraRTT = new THREE.OrthographicCamera(-width_plane / 2, width_plane / 2, width_plane / 2, -width_plane / 2, 2000, -2000);
        this.cameraRTT.position.z = 1000;

        this.sceneRTT = new THREE.Scene();
        this.sceneRTT.add(this.meshTexture);


        //todo убрать с главной сцены
        // this.meshTexture.translateY(-options.sahderMat.amplitude)
        // this.meshTexture.rotateX(-PI_HALF);
        // this.add(this.meshTexture);
        // return;
        //########################################

        this.rtTexture = new THREE.WebGLRenderTarget(
            RESOLUTION, RESOLUTION,
            {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                format: THREE.RGBAFormat,
            });

        this.rtMesh = new Mesh(
            new PlaneGeometry(width_plane, width_plane, 1, 1),
            new THREE.MeshBasicMaterial({
                side: DoubleSide,

                // transparent:true,
                // opacity: 0.4,
                // color: "#ff4444",
                map: this.rtTexture.texture
            }))

        this.rtMesh.translateY(-options.shaderMat.amplitude)
        this.rtMesh.rotateX(-PI_HALF);
        this.add(this.rtMesh);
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

        const cnt = len / width_plane * RESOLUTION;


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
        var tmp = pos.clone()
            .sub(this.position)
            .add(new Vector3(width_plane / 2, 0, width_plane / 2))
            .multiplyScalar(1. / width_plane)
            .multiplyScalar(this.rtTexture.width)

        tmp.z = (this.rtTexture.width - tmp.z);
        tmp.x = Math.round(tmp.x)
        tmp.z = Math.round(tmp.z)
        return tmp
    }

    groundPoints: Vector3[] = []
    count_sector = 4
    half_count_sector = Math.round(this.count_sector * 0.5)
    getPosInMeshOne(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {
        var tmp = this.convertToMesh(pos);

        const read = new Uint8Array(4);
        renderer.readRenderTargetPixels(this.rtTexture,
            tmp.x, tmp.z,
            1, 1, read);

        const len = read[2] / 255.0
        const posY = ft(-1., 1., len) * options.shaderMat.amplitude;

        // console.log(read);
        return new Vector3(pos.x, posY, pos.z);
    }

    _raycaster = new THREE.Raycaster();
    _iterSec = [];
    _intersec: Vector3 | null = null;
    getPosInMesh(pos: Vector3, renderer: THREE.WebGLRenderer = this._prevRenderer) {

        var posInNet = pos.clone();
        posInNet.x = Math.round(posInNet.x / px) * px
        posInNet.z = Math.round(posInNet.z / px) * px

        var tmp = this.convertToMesh(posInNet);

        // console.log(posInNet.x+" "+ posInNet.y)
        const count_sector = this.count_sector;
        const half_count = this.half_count_sector;
        const read = new Uint8Array(count_sector * count_sector * 4);

        const x = tmp.x - half_count;
        const z = tmp.z - half_count;
        // console.log(x + " " + z)
        renderer.readRenderTargetPixels(this.rtTexture, x, z, count_sector, count_sector, read);


        // this.toImage(renderer, x, z, count_sector, count_sector)
        var logStr = ""

        var pi = -1;
        this.groundPoints = [];
        // var logStr = ""
        for (let i = 0; i < count_sector; ++i) {
            for (let j = 0; j < count_sector; ++j) {
                pi += 1;
                const len = read[pi * 4 + 2] / 255.0;
                const posY = ft(-1., 1., len) * options.shaderMat.amplitude

                this.groundPoints.push(new Vector3(
                    posInNet.x + (j - half_count) * px,
                    posY,
                    posInNet.z + (half_count - i) * px
                ))
                if (isInvalid(posY)) {
                    debugger
                }
            }
        }

        // this.groundPoints = [...findNearestSurfacePoints(this.groundPoints, pos, null)];
        // console.log((this.meshSun.geometry as PlaneGeometry).attributes)

        // debugger
        // return new Vector3(pos.x, posY, pos.z);

        this._raycaster.set(
            pos.clone().setY(options.shaderMat.amplitude),
            new Vector3(0, -options.shaderMat.amplitude * 2, 0).normalize()
        );

        const raycaster = this._raycaster;

        var intersec = new Vector3();
        var iter = -1;
        this._iterSec = [];
        for (let y = 0; y < count_sector - 1; y++) {
            for (let x = 0; x < count_sector - 1; x++) {
                const pointA = this.groundPoints[y * count_sector + x];
                const pointB = this.groundPoints[y * count_sector + x + 1];
                const pointC = this.groundPoints[(y + 1) * count_sector + x];
                const pointD = this.groundPoints[(y + 1) * count_sector + x + 1];

                iter += 1;
                var t_inter = raycaster.ray.intersectTriangle(pointA, pointB, pointC, false, new Vector3());
                if (t_inter) {
                    intersec = t_inter;
                    this._iterSec.push(iter)
                }
                iter += 1;
                logStr += " " + (t_inter ? t_inter.y : "-");
                t_inter = raycaster.ray.intersectTriangle(pointC, pointB, pointD, false, new Vector3());
                logStr += " " + (t_inter ? t_inter.y : "-");
                if (t_inter) {
                    intersec = t_inter;
                    this._iterSec.push(iter)
                }
            }
            // if (intersec) break;
        }

        this._intersec = intersec;
        var y = 0;
        // if (true) {
        if (intersec) {
            // debugger
            y = intersec.y;
            // y = symY / cntY;
        } else {
            console.log("-not-inter")
            y = pos.y
            // y = smoothTransitionHeight(this.groundPoints, pos)
        }
        // console.log(logStr)
        // debugger;


        return new Vector3(pos.x,
            y
            , pos.z);

    }

    tmpCameraPos = new Vector3()

    // offset = (() => {
    //     var ret = {
    //         spherical: new THREE.Spherical(1, Math.random() * Math.PI, Math.random() * Math.PI * 2),
    //         direction: new THREE.Vector3(),
    //     };
    //     ret.direction.setFromSpherical(this.offset.spherical)
    //     return ret;
    // })();



    draw(renderer: THREE.WebGLRenderer, elapsed: number, hero: Hero) {
        this._prevRenderer = renderer;
        this.shaderMat.uniforms.elapsedS.value = objV3Get(hero.confCamera.target).clone();
        this.shaderMat.uniforms.time.value = options.shaderMat.dTime >= 0 ? options.shaderMat.dTime : elapsed;


        const offsetTime = elapsed * 0.3



        // this.offset.spherical.phi = ((Math.sin(offsetTime * 0.001) * Math.sin(offsetTime * 0.00321)) * 0.5 + 0.5) * Math.PI
        // this.offset.spherical.theta = ((Math.sin(offsetTime * 0.0001) * Math.sin(offsetTime * 0.000321)) * 0.5 + 0.5) * Math.PI * 2
        // this.offset.direction.setFromSpherical(this.offset.spherical)
        // this.offset.direction.multiplyScalar(this.timeFrequency * 2)

        // this.shaderMat.uniforms.uOffset.value.add(new Vector3(1, 1, 1))
        this.shaderMat.uniforms.uOffset.value = new Vector3(1, 1, 1)
        // this.shaderMat.uniforms.uOffset.value.add(this.offset.direction)
        // this.shaderMat.uniforms.uOffset.value = options.sahderMat.dTime >= 0 ? options.sahderMat.dTime : elapsed;
        // this.shaderMat.uniforms.uOffset.value = elapsed;
        // this.meshTexture.material.uniforms.time.value = elapsed;

        // if (this.boxDebug) {
        // console.log(this.boxDebug.position, hero.posCamera.clone().add(this.position))


        // this.shaderMat.uniforms.cameraPos.value = new Vector3(this.boxDebug.position.x, -this.boxDebug.position.z, this.boxDebug.position.y)
        this.shaderMat.uniforms.cameraPos.value = this.tmpCameraPos
        // this.shaderMat.uniforms.cameraPos.value = new Vector3(camera.position.x, -camera.position.z, camera.position.y)
        // } else {
        //     this.shaderMat.uniforms.cameraPos.value = keyboard.helperBox.from.position.clone()
        // }

        if (this.rtTexture == null) return
        // return;
        renderer.clear();
        renderer.setRenderTarget(this.rtTexture);
        renderer.render(this.sceneRTT, this.cameraRTT);


        // this.toImage(renderer);

        // if (!this.read)
        //     this.read = new Uint8Array(4 * this.rtTexture.width * this.rtTexture.height);

        // renderer.readRenderTargetPixels(this.rtTexture, 0, 0, this.rtTexture.width, this.rtTexture.height, this.read);


        // const from = new Vector3(keyboard.helperBox.from.position.x, options.sahderMat.amplitude * 2, keyboard.helperBox.from.position.z);
        // const to = from.clone().add(new Vector3(0, -options.sahderMat.amplitude * 4, 0));

        //##########
        // this.rtMesh.position.setY(options.sahderMat.amplitude * 0.5)
        // this.rtMesh.position.setY(-options.sahderMat.amplitude)
    }


    can: HTMLCanvasElement | null = null
    _timer = -1
    toImage(renderer: THREE.WebGLRenderer, x = 0, y = 0, width = RESOLUTION, height = RESOLUTION) {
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

        options.shaderMat.amplitude = this.shaderMat.uniforms.amplitude.value;

        options.shaderMat.diffuse = "#" + this.shaderMat.uniforms.diffuse.value.getHexString();

        // 	S.Set("backColor", ev.value);
        // this.scene.background = new THREE.Color(ev.value);

        options.shaderMat.roughness = this.shaderMat.uniforms.roughness.value;
        options.shaderMat.amplitude = this.shaderMat.uniforms.amplitude.value;
        options.shaderMat.frequency = this.shaderMat.uniforms.frequency.value;
        options.shaderMat.speed = this.shaderMat.uniforms.speed.value;
        options.shaderMat.speed2 = this.shaderMat.uniforms.speed2.value;
        options.shaderMat.offset = this.shaderMat.uniforms.offset.value;

        options.shaderMat.cameraDens = this.shaderMat.uniforms.cameraDens.value;
        options.shaderMat.cameraDensDepth = this.shaderMat.uniforms.cameraDensDepth.value;
        options.shaderMat.cameraDensSize = this.shaderMat.uniforms.cameraDensSize.value;
        options.shaderMat.cameraRad = this.shaderMat.uniforms.cameraRad.value;


        options.shaderMat.uDistortionFrequency = this.shaderMat.uniforms.uDistortionFrequency.value;
        options.shaderMat.uDistortionStrength = this.shaderMat.uniforms.uDistortionStrength.value;
        options.shaderMat.uDisplacementFrequency = this.shaderMat.uniforms.uDisplacementFrequency.value;
        options.shaderMat.uDisplacementStrength = this.shaderMat.uniforms.uDisplacementStrength.value;
        // console.log("save", options.sahderMat)
        options.Set("sahderMat", options.shaderMat);
    }


    initGUI() {
        const folderWaver = options.gui.addFolder({
            title: "Waver",
            expanded: false
        });

        const update_uniform = () => { this.update_uniform() };

        folderWaver.addInput(options.shaderMat, 'wirframe').on('change', (ev) => {
            this.shaderMat.wireframe = options.shaderMat.wirframe;
            update_uniform();
        });
        // folderWaver.addInput(options.shaderMat, 'diffuse').on('change', (ev) => {
        //     this.shaderMat.uniforms.diffuse.value = new Color(ev.value);
        //     update_uniform();
        // })


        folderWaver.addInput(options.shaderMat, 'dTime', { step: 0.001, min: -1, max: 100, }).on('change', update_uniform);
        if (this.shaderMat.uniforms.metalness) {
            folderWaver.addInput(this.shaderMat.uniforms.metalness, 'value', { label: 'metalness', min: -1, max: 2 }).on('change', update_uniform);
            folderWaver.addInput(this.shaderMat.uniforms.roughness, 'value', { label: 'roughness', min: 0, max: 1 }).on('change', update_uniform);
            folderWaver.addInput(this.shaderMat.uniforms.amplitude, 'value', { label: 'amplitude', min: 0, max: 3 }).on('change', update_uniform);
        }
        folderWaver.addInput(this.shaderMat.uniforms.frequency, 'value', { label: 'frequency', min: 0, max: 1.25 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.speed, 'value', { label: 'speed', min: 0, max: 2 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.speed2, 'value', { label: 'speed2', min: 0, max: 2 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.offset, 'value', { label: 'offset' }).on('change', update_uniform);


        folderWaver.addInput(this.shaderMat.uniforms.cameraDens, 'value', { label: 'cameraDens', min: -10, max: 10 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.cameraDensDepth, 'value', { label: 'cameraDensDepth', min: 0, max: 2 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.cameraDensSize, 'value', { label: 'cameraDensSize', min: -1, max: 3 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.cameraRad, 'value', { label: 'cameraRad', min: 0, max: 60 }).on('change', update_uniform);


        folderWaver.addInput(this.shaderMat.uniforms.uDistortionFrequency, 'value', { label: 'v2-uDistortionFrequency', min: 0, max: 10, step: 0.01 }).on('change', update_uniform);

        folderWaver.addInput(this.shaderMat.uniforms.uDistortionStrength, 'value', { label: 'v2-uDistortionStrength', min: 0, max: 10, step: 0.01 }).on('change', update_uniform);
        // folderWaver.addInput(this.shaderMat.uniforms.uDisplacementFrequency, 'value', { label: 'v2-uDisplacementFrequency', min: 0, max: 5, step: 0.001 }).on('change', update_uniform);
        folderWaver.addInput(this.shaderMat.uniforms.uDisplacementStrength, 'value', { label: 'v2-uDisplacementStrength', min: 0, max: 1, step: 0.01 }).on('change', update_uniform);


    }

}

