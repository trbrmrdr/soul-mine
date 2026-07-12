uniform sampler2D texturePosition;
uniform sampler2D texturePrevPosition;
uniform mat4 prevModelViewMatrix;
uniform float worldScale;
uniform float particleSize;
varying vec2 vMotion;

void main() {
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 prevPositionInfo = texture2D(texturePrevPosition, position.xy);
    vec4 mvPosition = modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    gl_PointSize = 1300.0 * worldScale * particleSize / max(0.0001, length(mvPosition.xyz)) * smoothstep(0.0, 0.2, positionInfo.w);
    vec4 pos = projectionMatrix * mvPosition;
    vec4 prevPos = projectionMatrix * prevModelViewMatrix * vec4(prevPositionInfo.xyz, 1.0);
    vMotion = (pos.xy / pos.w - prevPos.xy / prevPos.w) * 0.5 * step(positionInfo.w, prevPositionInfo.w);
    gl_Position = pos;
}
