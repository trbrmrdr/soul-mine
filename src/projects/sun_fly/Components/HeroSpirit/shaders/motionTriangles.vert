uniform sampler2D texturePosition;
uniform sampler2D texturePrevPosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform float flipRatio;
uniform float particleSize;
uniform float surfaceFlowEnabled;
uniform float wallTime;
uniform float surfaceDuration;
uniform float surfaceStartSize;
uniform mat4 prevModelViewMatrix;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying vec2 vMotion;
varying float vActivationSeed;

vec3 spiritParticleVertex(vec3 localVertex, vec3 velocity, float seed) {
    vec3 flow = length(velocity) > 0.0001
        ? normalize(velocity)
        : normalize(vec3(seed - 0.5, 0.35, fract(seed * 7.17) - 0.5));
    vec3 axis = normalize(vec3(fract(seed * 13.71) - 0.5, fract(seed * 31.17) - 0.5, fract(seed * 73.13) - 0.5) + vec3(0.001));
    vec3 side = cross(flow, axis);
    if (length(side) < 0.001) side = cross(flow, vec3(0.0, 1.0, 0.0));
    side = normalize(side);
    vec3 binormal = normalize(cross(side, flow));
    return (flow * localVertex.x * 1.15 + side * localVertex.y * 0.72 + binormal * localVertex.y * (seed - 0.5) * 0.3) * particleSize;
}

void main() {
    vec4 positionInfo = texture2D(texturePosition, fboUV);
    vec4 prevPositionInfo = texture2D(texturePrevPosition, fboUV);
    vec4 velocityInfo = texture2D(textureVelocity, fboUV);
    vec3 velocity = velocityInfo.xyz;
    float seed = texture2D(textureDefaultPosition, fboUV).w;
    vActivationSeed = fract(sin(dot(fboUV, vec2(127.1, 311.7))) * 43758.5453);
    vec3 localVertex = position + (positionFlip - position) * flipRatio;
    float surfaceAge = spiritSurfaceAge(velocityInfo.w, wallTime, surfaceDuration);
    float surfaceSize = mix(surfaceStartSize, 1.0, smoothstep(0.0, 1.0, surfaceAge));
    float sizeScale = mix(1.0, surfaceSize, step(0.5, surfaceFlowEnabled));
    vec3 particleVertex = spiritParticleVertex(localVertex, velocity, seed) * sizeScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz + particleVertex * smoothstep(0.0, 0.2, positionInfo.w), 1.0);
    vec4 pos = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 prevPos = projectionMatrix * prevModelViewMatrix * vec4(prevPositionInfo.xyz, 1.0);
    vMotion = (pos.xy / pos.w - prevPos.xy / prevPos.w) * 0.5 * step(positionInfo.w, prevPositionInfo.w);
}
