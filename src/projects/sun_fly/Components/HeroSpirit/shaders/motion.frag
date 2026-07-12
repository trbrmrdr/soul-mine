uniform sampler2D sceneDepth;
uniform vec2 resolution;
uniform float hasSceneDepth;
varying vec2 vMotion;

void main() {
    if (hasSceneDepth > 0.5) {
        vec2 depthUv = gl_FragCoord.xy / resolution;
        float opaqueDepth = texture2D(sceneDepth, depthUv).x;
        if (gl_FragCoord.z > opaqueDepth + 0.0008) discard;
    }
    gl_FragColor = vec4(vMotion, gl_FragCoord.z, 1.0);
}
