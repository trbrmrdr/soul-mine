uniform sampler2D texturePosition;
uniform sampler2D texturePrevPosition;
uniform sampler2D textureVelocity;
uniform float flipRatio;
uniform float particleSize;
uniform mat4 prevModelViewMatrix;
attribute vec3 positionFlip;
attribute vec2 fboUV;
varying vec2 vMotion;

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
    vec3 velocity = texture2D(textureVelocity, fboUV).xyz;
    float seed = fract(sin(dot(fboUV, vec2(127.1, 311.7))) * 43758.5453);
    vec3 localVertex = position + (positionFlip - position) * flipRatio;
    vec3 particleVertex = spiritParticleVertex(localVertex, velocity, seed);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz + particleVertex * smoothstep(0.0, 0.2, positionInfo.w), 1.0);
    vec4 pos = projectionMatrix * modelViewMatrix * vec4(positionInfo.xyz, 1.0);
    vec4 prevPos = projectionMatrix * prevModelViewMatrix * vec4(prevPositionInfo.xyz, 1.0);
    vMotion = (pos.xy / pos.w - prevPos.xy / prevPos.w) * 0.5 * step(positionInfo.w, prevPositionInfo.w);
}
