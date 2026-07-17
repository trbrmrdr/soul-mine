const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const output = ts.transpileModule(source, {
        compilerOptions: {
            esModuleInterop: true,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2019,
        },
        fileName: filename,
    }).outputText;
    module._compile(output, filename);
};

const {
    BufferGeometry,
    Mesh,
    ShaderMaterial,
    UniformsLib,
    UniformsUtils,
} = require("three");
const { HeroSpiritCloudCompositeLayer } = require("../HeroSpiritCloudCompositeLayer.ts");

test("cloud proxy isolates wrappers and syncs owner values without copying scene lights", () => {
    const customUniform = { value: { frame: 0 } };
    const sourceMaterial = new ShaderMaterial({
        lights: true,
        uniforms: {
            ...UniformsUtils.clone(UniformsLib.lights),
            customUniform,
        },
        vertexShader: "void main() { gl_Position = vec4(position, 1.0); }",
        fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    });
    const sourceDepthMaterial = new ShaderMaterial({
        uniforms: {
            depthFrame: { value: { frame: 0 } },
        },
        vertexShader: "void main() { gl_Position = vec4(position, 1.0); }",
        fragmentShader: "void main() { gl_FragColor = vec4(1.0); }",
    });
    const sourceMesh = new Mesh(new BufferGeometry(), sourceMaterial);
    const layer = new HeroSpiritCloudCompositeLayer();

    layer._ensureProxies(sourceMesh, sourceDepthMaterial);
    layer._syncProxyUniformValues(sourceMaterial, sourceDepthMaterial);

    const proxyUniforms = layer._colorProxyMaterial.uniforms;
    const proxyDepthUniforms = layer._depthProxyMaterial.uniforms;
    assert.equal(layer._colorProxyMaterial.lights, false);
    assert.equal(layer._colorProxyMaterial.defines.HERO_SPIRIT_UNLIT_COLOR_PASS, 1);
    assert.notEqual(proxyUniforms.customUniform, customUniform);
    assert.equal(proxyUniforms.customUniform.value, customUniform.value);
    assert.notEqual(proxyDepthUniforms.depthFrame, sourceDepthMaterial.uniforms.depthFrame);
    assert.equal(proxyDepthUniforms.depthFrame.value, sourceDepthMaterial.uniforms.depthFrame.value);
    for (const lightUniform of Object.keys(UniformsLib.lights)) {
        assert.notEqual(
            proxyUniforms[lightUniform],
            sourceMaterial.uniforms[lightUniform],
            `${lightUniform} must belong to the proxy scene`,
        );
    }

    proxyUniforms.directionalLightShadows.value.push({ shadowIntensity: 1 });
    assert.equal(sourceMaterial.uniforms.directionalLightShadows.value.length, 0);

    customUniform.value = { frame: 1 };
    sourceDepthMaterial.uniforms.depthFrame.value = { frame: 1 };
    layer._syncProxyUniformValues(sourceMaterial, sourceDepthMaterial);
    assert.equal(proxyUniforms.customUniform.value, customUniform.value);
    assert.equal(proxyDepthUniforms.depthFrame.value, sourceDepthMaterial.uniforms.depthFrame.value);
    assert.equal(proxyUniforms.directionalLightShadows.value.length, 1);

    layer.dispose();
    sourceMesh.geometry.dispose();
    sourceMaterial.dispose();
    sourceDepthMaterial.dispose();
});
