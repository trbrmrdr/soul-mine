uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform float worldScale;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float wallTime;
uniform float surfaceDuration;
uniform float surfaceStartSize;
varying float vActivationSeed;

void main() {
    vec4 positionInfo = texture2D(texturePosition, position.xy);
    vec4 velocityInfo = texture2D(textureVelocity, position.xy);
    vec4 mvPosition = modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    float surfaceAge = spiritSurfaceAge(velocityInfo.w, wallTime, surfaceDuration);
    float surfaceSize = mix(surfaceStartSize, 1.0, smoothstep(0.0, 1.0, surfaceAge));
    float sizeScale = mix(1.0, surfaceSize, step(0.5, surfaceFlowEnabled));
    vActivationSeed = fract(sin(dot(position.xy, vec2(127.1, 311.7))) * 43758.5453);
    gl_PointSize = 1300.0 * worldScale * particleSize * sizeScale / max(0.0001, length(mvPosition.xyz)) * smoothstep(0.0, 0.2, positionInfo.w);
    gl_Position = projectionMatrix * mvPosition;
}
