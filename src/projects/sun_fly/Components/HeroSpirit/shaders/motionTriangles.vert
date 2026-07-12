uniform sampler2D texturePosition;
uniform sampler2D texturePrevPosition;
uniform float flipRatio;
uniform mat4 prevModelViewMatrix;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying vec2 vMotion;

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec4 prevPositionInfo = texture2D(texturePrevPosition, fboUV);
    vec3 particleVertex = position + (positionFlip - position) * flipRatio;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(
        positionInfo.xyz + particleVertex * smoothstep(0.0, 0.2, positionInfo.w),
        1.0
    );
    vec4 pos = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 prevPos = projectionMatrix * prevModelViewMatrix * vec4(prevPositionInfo.xyz, 1.0);
    vMotion = (pos.xy / pos.w - prevPos.xy / prevPos.w) * 0.5 * step(positionInfo.w, prevPositionInfo.w);
}
