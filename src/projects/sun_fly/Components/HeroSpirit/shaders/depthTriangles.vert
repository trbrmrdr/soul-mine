uniform sampler2D texturePosition;
uniform float flipRatio;
attribute vec3 positionFlip;
attribute vec2 fboUV;

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec4 mvPosition = modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    mvPosition += vec4((position + (positionFlip - position) * flipRatio) * smoothstep(0.0, 0.2, positionInfo.w), 0.0);
    gl_Position = projectionMatrix * mvPosition;
}
