uniform sampler2D texturePosition;
uniform float flipRatio;
attribute vec3 positionFlip;
attribute vec2 fboUV;

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec3 particleVertex = (position + (positionFlip - position) * flipRatio)
        * smoothstep(0.0, 0.2, positionInfo.w);
    vec4 mvPosition = modelViewMatrix * vec4(positionInfo.xyz + particleVertex, 1.0);
    gl_Position = projectionMatrix * mvPosition;
}
