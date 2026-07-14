uniform sampler2D sceneDepth;
uniform vec2 resolution;
uniform float hasSceneDepth;
uniform float activationVisibility;
varying vec2 vMotion;
varying float vActivationSeed;

void main() {
    if (vActivationSeed > clamp(activationVisibility, 0.0, 1.0)) discard;
#ifdef POINT_PARTICLE
    if (length(gl_PointCoord - vec2(0.5)) > 0.5) discard;
#endif
    if (hasSceneDepth > 0.5) {
        vec2 depthUv = gl_FragCoord.xy / resolution;
        float opaqueDepth = texture2D(sceneDepth, depthUv).x;
        if (gl_FragCoord.z > opaqueDepth + 0.0008) discard;
    }
    gl_FragColor = vec4(vMotion, gl_FragCoord.z, 1.0);
}
