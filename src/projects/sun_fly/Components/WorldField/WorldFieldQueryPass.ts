import {
    BufferGeometry,
    Float32BufferAttribute,
    NearestFilter,
    OrthographicCamera,
    Points,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Vector2,
    Vector3,
    WebGLRenderTarget,
    WebGLRenderer,
} from "three";
import { WorldFieldUniforms } from "./WorldFieldTypes";

export class WorldFieldQueryPass {
    readonly maxBatchSize: number;

    readonly scene = new Scene();
    readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    readonly renderTarget: WebGLRenderTarget;
    readonly material: ShaderMaterial;

    private readonly _geometry = new BufferGeometry();
    private readonly _points: Points;
    private readonly _queryPosData: Float32Array;
    private readonly _readData: Uint8Array;
    private readonly _resultHeights: number[] = [];

    constructor(maxBatchSize = 256) {
        this.maxBatchSize = Math.max(1, Math.floor(maxBatchSize));

        const positions = new Float32Array(this.maxBatchSize * 3);
        this._queryPosData = new Float32Array(this.maxBatchSize * 2);
        this._readData = new Uint8Array(this.maxBatchSize * 4);

        for (let i = 0; i < this.maxBatchSize; i += 1) {
            // Центруем точку ровно в пикселе render target.
            positions[i * 3 + 0] = -1 + ((i + 0.5) / this.maxBatchSize) * 2;
            positions[i * 3 + 1] = 0;
            positions[i * 3 + 2] = 0;
        }

        this._geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        this._geometry.setAttribute("queryPos", new Float32BufferAttribute(this._queryPosData, 2));
        this._geometry.setDrawRange(0, 0);

        const worldFieldUniforms = {
            time: { value: 0 },
            amplitude: { value: 0 },
            frequency: { value: 0 },
            speed: { value: new Vector2() },
            uFieldOffset: { value: new Vector2() },
            uDPosMap_time: { value: new Vector2() },
            confCamera_target: { value: new Vector3() },
            uDpos: { value: new Vector3() },
        } as WorldFieldUniforms;

        this.material = new ShaderMaterial({
            depthTest: false,
            depthWrite: false,
            transparent: false,
            uniforms: {
                ...worldFieldUniforms,
                uHeightRange: { value: 1.0 },
            },
            vertexShader: `
                attribute vec2 queryPos;
                varying vec2 vQueryPos;

                void main() {
                    vQueryPos = queryPos;
                    gl_Position = vec4(position, 1.0);
                    gl_PointSize = 1.0;
                }
            `,
            fragmentShader: `
                precision highp float;

                uniform float time;
                uniform float amplitude;
                uniform vec2 speed;
                uniform float frequency;
                uniform vec3 confCamera_target;
                uniform vec2 uFieldOffset;
                uniform float uHeightRange;

                varying vec2 vQueryPos;

                ${require('../shaders/MorphMesh/noise.glsl')}
                ${require('../shaders/partials/perlin3d.glsl')}

                vec2 encodeHeight16(float value01) {
                    float v = clamp(value01, 0.0, 1.0);
                    float scaled = floor(v * 65535.0 + 0.5);
                    float hi = floor(scaled / 256.0);
                    float lo = scaled - hi * 256.0;
                    return vec2(hi, lo) / 255.0;
                }

                void main() {
                    vec2 shift = vec2(
                        time * speed.x + confCamera_target.x - uFieldOffset.x * frequency,
                        time * speed.y + confCamera_target.z + uFieldOffset.y * frequency
                    );

                    float localHeight = perlin3d(vec3(
                        vQueryPos.x * frequency + shift.x,
                        0.0,
                        (-vQueryPos.y) * frequency + shift.y
                    )) * amplitude;

                    float value01 = (localHeight / uHeightRange) * 0.5 + 0.5;
                    vec2 encoded = encodeHeight16(value01);
                    gl_FragColor = vec4(encoded, 0.0, 1.0);
                }
            `,
        });

        this._points = new Points(this._geometry, this.material);
        this._points.frustumCulled = false;
        this.scene.add(this._points);

        this.camera.position.z = 1;

        this.renderTarget = new WebGLRenderTarget(this.maxBatchSize, 1, {
            minFilter: NearestFilter,
            magFilter: NearestFilter,
            format: RGBAFormat,
            depthBuffer: false,
            stencilBuffer: false,
        });
        this.renderTarget.texture.generateMipmaps = false;
    }

    queryHeight1xN(
        renderer: WebGLRenderer,
        points: Vector3[],
        origin: Vector3,
        heightRange: number,
    ) {
        this._resultHeights.length = points.length;

        let offset = 0;
        while (offset < points.length) {
            const count = Math.min(this.maxBatchSize, points.length - offset);
            this._queryChunk(renderer, points, offset, count, origin, heightRange);
            offset += count;
        }

        return this._resultHeights.slice();
    }

    dispose() {
        this._geometry.dispose();
        this.material.dispose();
        this.renderTarget.dispose();
    }

    private _queryChunk(
        renderer: WebGLRenderer,
        points: Vector3[],
        offset: number,
        count: number,
        origin: Vector3,
        heightRange: number,
    ) {
        const queryAttribute = this._geometry.getAttribute("queryPos") as Float32BufferAttribute;

        for (let i = 0; i < count; i += 1) {
            const point = points[offset + i];
            this._queryPosData[i * 2 + 0] = point.x - origin.x;
            this._queryPosData[i * 2 + 1] = point.z - origin.z;
        }

        queryAttribute.needsUpdate = true;
        this._geometry.setDrawRange(0, count);
        this.material.uniforms.uHeightRange.value = heightRange;

        const prevRenderTarget = renderer.getRenderTarget();

        renderer.setRenderTarget(this.renderTarget);
        renderer.clear();
        renderer.render(this.scene, this.camera);
        renderer.readRenderTargetPixels(this.renderTarget, 0, 0, count, 1, this._readData);
        renderer.setRenderTarget(prevRenderTarget);

        for (let i = 0; i < count; i += 1) {
            const hi = this._readData[i * 4 + 0];
            const lo = this._readData[i * 4 + 1];
            const value01 = ((hi << 8) | lo) / 65535;
            const localHeight = (value01 * 2 - 1) * heightRange;
            this._resultHeights[offset + i] = origin.y + localHeight;
        }
    }
}
