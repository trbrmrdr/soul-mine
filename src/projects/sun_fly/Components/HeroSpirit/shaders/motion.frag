uniform sampler2D sceneDepth;
uniform vec2 resolution;
uniform float hasSceneDepth;
varying vec2 vMotion;
varying float vVisualAlpha;
varying float vVisualCoverageSeed;

void main() {
    float coverage = clamp(vVisualAlpha, 0.0, 1.0);
#ifdef POINT_PARTICLE
    float pointRadius = length(gl_PointCoord - vec2(0.5));
    if (pointRadius > 0.5) discard;
    coverage *= 1.0 - smoothstep(0.32, 0.5, pointRadius);
#endif
    if (coverage <= 0.0 || vVisualCoverageSeed >= coverage) discard;
    if (hasSceneDepth > 0.5) {
        vec2 depthUv = gl_FragCoord.xy / resolution;
        float opaqueDepth = texture2D(sceneDepth, depthUv).x;
        if (gl_FragCoord.z > opaqueDepth + 0.0008) discard;
    }
    gl_FragColor = vec4(vMotion, gl_FragCoord.z, 1.0);
}
