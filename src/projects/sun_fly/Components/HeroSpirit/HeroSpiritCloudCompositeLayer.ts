import {
    BufferGeometry,
    Camera,
    Color,
    DepthFormat,
    DepthTexture,
    DirectionalLight,
    LinearFilter,
    Mesh,
    NearestFilter,
    NoBlending,
    Object3D,
    Points,
    Scene,
    ShaderMaterial,
    Texture,
    UnsignedIntType,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";

type SpiritParticleMesh = Mesh<BufferGeometry, ShaderMaterial> | Points<BufferGeometry, ShaderMaterial>;

const COMPOSITE_BYTES_PER_PIXEL = 8;
const COMPOSITE_POINT_SCALE_UNIFORM = "spiritCompositePointScale";

export type HeroSpiritCloudCompositeLayerResult = {
    colorTexture: Texture;
    depthTexture: Texture;
    texelSize: Vector2;
    memoryMiB: number;
    width: number;
    height: number;
};

/**
 * On-demand color + nearest-depth layer for the transparent Spirit trail.
 * The simulation, geometry and uniforms stay owned by HeroSpirit; this class
 * owns only render proxies and the extra render target used by the balanced
 * cloud-composition mode.
 */
export class HeroSpiritCloudCompositeLayer {
    private readonly _colorScene = new Scene();
    private readonly _depthScene = new Scene();
    private readonly _texelSize = new Vector2(1, 1);
    private _target: WebGLRenderTarget | null = null;
    private _colorProxy: SpiritParticleMesh | null = null;
    private _depthProxy: SpiritParticleMesh | null = null;
    private _colorProxyMaterial: ShaderMaterial | null = null;
    private _depthProxyMaterial: ShaderMaterial | null = null;
    private _sourceMesh: SpiritParticleMesh | null = null;
    private _sourceDepthMaterial: ShaderMaterial | null = null;
    private _sourceShadowLight: DirectionalLight | null = null;
    private _shadowLightProxy: DirectionalLight | null = null;
    private _shadowTargetProxy: Object3D | null = null;
    private _width = 0;
    private _height = 0;

    render(
        renderer: WebGLRenderer,
        camera: Camera,
        width: number,
        height: number,
        scale: number,
        sourceMesh: SpiritParticleMesh,
        sourceDepthMaterial: ShaderMaterial,
        sourceShadowLight: DirectionalLight | null,
    ): HeroSpiritCloudCompositeLayerResult {
        const renderWidth = Math.max(1, Math.floor(width * scale));
        const renderHeight = Math.max(1, Math.floor(height * scale));
        this._ensureTarget(renderWidth, renderHeight);
        this._ensureProxies(sourceMesh, sourceDepthMaterial);
        this._syncPointProxyScale(renderHeight / Math.max(1, height));
        this._syncShadowLight(sourceShadowLight);

        sourceMesh.updateWorldMatrix(true, false);
        this._syncProxyTransform(this._colorProxy!, sourceMesh);
        this._syncProxyTransform(this._depthProxy!, sourceMesh);

        const previousTarget = renderer.getRenderTarget();
        const previousAutoClear = renderer.autoClear;
        const previousXr = renderer.xr.enabled;
        const previousClearColor = renderer.getClearColor(new Color());
        const previousClearAlpha = renderer.getClearAlpha();
        const previousShadowAutoUpdate = renderer.shadowMap.autoUpdate;
        const previousShadowNeedsUpdate = renderer.shadowMap.needsUpdate;
        try {
            renderer.xr.enabled = false;
            renderer.autoClear = false;
            // The main RenderPass has already updated this light's shared map.
            // Reuse it without running another shadow render for the proxy scene.
            renderer.shadowMap.autoUpdate = false;
            renderer.shadowMap.needsUpdate = false;
            renderer.setRenderTarget(this._target);
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, true, false);
            renderer.render(this._colorScene, camera);
            renderer.render(this._depthScene, camera);
        } finally {
            renderer.setRenderTarget(previousTarget);
            renderer.setClearColor(previousClearColor, previousClearAlpha);
            renderer.autoClear = previousAutoClear;
            renderer.xr.enabled = previousXr;
            renderer.shadowMap.autoUpdate = previousShadowAutoUpdate;
            renderer.shadowMap.needsUpdate = previousShadowNeedsUpdate;
        }

        this._texelSize.set(1 / renderWidth, 1 / renderHeight);
        return {
            colorTexture: this._target!.texture,
            depthTexture: this._target!.depthTexture!,
            texelSize: this._texelSize,
            memoryMiB: renderWidth * renderHeight * COMPOSITE_BYTES_PER_PIXEL / (1024 * 1024),
            width: renderWidth,
            height: renderHeight,
        };
    }

    dispose() {
        this._disposeProxies();
        this._disposeShadowLightProxy();
        this._target?.dispose();
        this._target = null;
        this._width = 0;
        this._height = 0;
    }

    private _ensureTarget(width: number, height: number) {
        if (!this._target) {
            const depthTexture = new DepthTexture(width, height, UnsignedIntType);
            depthTexture.format = DepthFormat;
            depthTexture.minFilter = NearestFilter;
            depthTexture.magFilter = NearestFilter;
            depthTexture.generateMipmaps = false;
            depthTexture.name = "hero_spirit_cloud_composite_depth";
            this._target = new WebGLRenderTarget(width, height, {
                minFilter: LinearFilter,
                magFilter: LinearFilter,
                depthBuffer: true,
                stencilBuffer: false,
            });
            this._target.texture.generateMipmaps = false;
            this._target.texture.name = "hero_spirit_cloud_composite_color";
            this._target.depthTexture = depthTexture;
        } else if (width !== this._width || height !== this._height) {
            this._target.setSize(width, height);
        }
        this._width = width;
        this._height = height;
    }

    private _ensureProxies(sourceMesh: SpiritParticleMesh, sourceDepthMaterial: ShaderMaterial) {
        if (this._sourceMesh === sourceMesh && this._sourceDepthMaterial === sourceDepthMaterial) return;
        this._disposeProxies();

        const colorMaterial = sourceMesh.material.clone();
        colorMaterial.uniforms = sourceMesh.material.uniforms;
        colorMaterial.lights = true;
        colorMaterial.transparent = true;
        colorMaterial.depthWrite = false;
        colorMaterial.colorWrite = true;

        const depthMaterial = sourceDepthMaterial.clone();
        depthMaterial.uniforms = sourceDepthMaterial.uniforms;
        depthMaterial.transparent = false;
        depthMaterial.blending = NoBlending;
        depthMaterial.colorWrite = false;
        depthMaterial.depthTest = true;
        depthMaterial.depthWrite = true;

        if (sourceMesh instanceof Points) {
            this._makePointScalePrivate(colorMaterial);
            this._makePointScalePrivate(depthMaterial);
        }

        const colorProxy = sourceMesh instanceof Points
            ? new Points(sourceMesh.geometry, colorMaterial)
            : new Mesh(sourceMesh.geometry, colorMaterial);
        const depthProxy = sourceMesh instanceof Points
            ? new Points(sourceMesh.geometry, depthMaterial)
            : new Mesh(sourceMesh.geometry, depthMaterial);
        [colorProxy, depthProxy].forEach((proxy) => {
            proxy.matrixAutoUpdate = false;
            proxy.frustumCulled = false;
            proxy.visible = true;
        });
        colorProxy.name = "hero_spirit_cloud_composite_color_proxy";
        depthProxy.name = "hero_spirit_cloud_composite_depth_proxy";

        this._sourceMesh = sourceMesh;
        this._sourceDepthMaterial = sourceDepthMaterial;
        this._colorProxyMaterial = colorMaterial;
        this._depthProxyMaterial = depthMaterial;
        this._colorProxy = colorProxy;
        this._depthProxy = depthProxy;
        this._colorScene.add(colorProxy);
        this._depthScene.add(depthProxy);
    }

    private _makePointScalePrivate(material: ShaderMaterial) {
        const pointSizeAssignment = "gl_PointSize =";
        if (!material.vertexShader.includes(pointSizeAssignment)) return;

        material.uniforms = {
            ...material.uniforms,
            [COMPOSITE_POINT_SCALE_UNIFORM]: { value: 1 },
        };
        material.vertexShader = `uniform float ${COMPOSITE_POINT_SCALE_UNIFORM};\n${material.vertexShader.replace(
            pointSizeAssignment,
            `gl_PointSize = ${COMPOSITE_POINT_SCALE_UNIFORM} *`,
        )}`;
    }

    private _syncPointProxyScale(scale: number) {
        const safeScale = Number.isFinite(scale) ? Math.max(0.0001, scale) : 1;
        const colorScale = this._colorProxyMaterial?.uniforms[COMPOSITE_POINT_SCALE_UNIFORM];
        const depthScale = this._depthProxyMaterial?.uniforms[COMPOSITE_POINT_SCALE_UNIFORM];
        if (colorScale) colorScale.value = safeScale;
        if (depthScale) depthScale.value = safeScale;
    }

    private _syncProxyTransform(proxy: SpiritParticleMesh, source: SpiritParticleMesh) {
        proxy.matrix.copy(source.matrixWorld);
        proxy.matrixWorldNeedsUpdate = true;
    }

    private _syncShadowLight(source: DirectionalLight | null) {
        if (source !== this._sourceShadowLight) {
            this._disposeShadowLightProxy();
            this._sourceShadowLight = source;
            if (source) {
                const proxy = source.clone();
                const target = source.target.clone();
                proxy.target = target;
                proxy.shadow = source.shadow;
                this._shadowLightProxy = proxy;
                this._shadowTargetProxy = target;
                this._colorScene.add(proxy, target);
            }
        }

        const proxy = this._shadowLightProxy;
        const target = this._shadowTargetProxy;
        if (!source || !proxy || !target) return;

        source.updateWorldMatrix(true, false);
        source.target.updateWorldMatrix(true, false);
        source.matrixWorld.decompose(proxy.position, proxy.quaternion, proxy.scale);
        source.target.matrixWorld.decompose(target.position, target.quaternion, target.scale);
        proxy.color.copy(source.color);
        proxy.intensity = source.intensity;
        proxy.castShadow = source.castShadow;
        proxy.visible = this._isWorldVisible(source);
        proxy.layers.mask = source.layers.mask;
        proxy.shadow = source.shadow;
    }

    private _isWorldVisible(object: Object3D) {
        let current: Object3D | null = object;
        while (current) {
            if (!current.visible) return false;
            current = current.parent;
        }
        return true;
    }

    private _disposeShadowLightProxy() {
        this._shadowLightProxy?.removeFromParent();
        this._shadowTargetProxy?.removeFromParent();
        this._sourceShadowLight = null;
        this._shadowLightProxy = null;
        this._shadowTargetProxy = null;
    }

    private _disposeProxies() {
        this._colorProxy?.removeFromParent();
        this._depthProxy?.removeFromParent();
        this._colorProxyMaterial?.dispose();
        this._depthProxyMaterial?.dispose();
        this._colorProxy = null;
        this._depthProxy = null;
        this._colorProxyMaterial = null;
        this._depthProxyMaterial = null;
        this._sourceMesh = null;
        this._sourceDepthMaterial = null;
    }
}
