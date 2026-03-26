precision mediump float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec3 offset;
attribute vec2 uv;
attribute vec4 orientation;
attribute float halfRootAngleSin;
attribute float halfRootAngleCos;
attribute float stretch;
uniform float _h;
varying vec2 vUv;
varying float frc;

uniform vec4 uColor;
uniform vec2 uFlowOffset;
uniform float uGrassWindowSize;

uniform float uTest_1/* =0.5 */;
uniform float uTest_2/* =1.2 */;
uniform float uTest_3/* =0.44 */;

// https://www.geeks3d.com/20141201/how-to-rotate-a-vertex-by-a-quaternion-in-glsl/
vec3 rotateVectorByQuaternion(vec3 v, vec4 q) {
    return 2.0 * cross(q.xyz, v * q.w + cross(q.xyz, v)) + v;
}

// https://en.wikipedia.org/wiki/Slerp
vec4 slerp(vec4 v0, vec4 v1, float t) {
    normalize(v0);
    normalize(v1);

    float dot_ = dot(v0, v1);

    if(dot_ < 0.0) {
        v1 = -v1;
        dot_ = -dot_;
    }

    const float DOT_THRESHOLD = 0.9995;
    if(dot_ > DOT_THRESHOLD) {
        vec4 result = t * (v1 - v0) + v0;
        normalize(result);
        return result;
    }

    float theta_0 = acos(dot_);
    float theta = theta_0 * t;
    float sin_theta = sin(theta);
    float sin_theta_0 = sin(theta_0);

    float s0 = cos(theta) - dot_ * sin_theta / sin_theta_0;
    float s1 = sin_theta / sin_theta_0;

    return (s0 * v0) + (s1 * v1);
}

void main() {
    frc = position.y / _h;

    float grassWindowSize = max(1.0, uGrassWindowSize);
    vec2 tOffset = sm_path(offset.xz + uFlowOffset, vec2(grassWindowSize * 0.5) );

    float tTime = time * uTest_1;
    float noise = uTest_2 - (snoise(
        vec2(
        (tTime - tOffset.x / grassWindowSize), 
        (tTime - tOffset.y / grassWindowSize)
        )));

    vec4 direction = vec4(0.0, halfRootAngleSin, 0.0, halfRootAngleCos);
    direction = slerp(direction, orientation, frc);

    vec3 vPosition = vec3(position.x, position.y + position.y * stretch, position.z);
    vPosition = rotateVectorByQuaternion(vPosition, direction);

    float angle = noise * uTest_3 * frc;
    vPosition = rotateVectorByQuaternion(vPosition, normalize(vec4(sin(angle / 2.0), 0.0, -sin(angle / 2.0), cos(angle / 1.0))));

    vec3 d_pos = vec3(tOffset.x, 0., tOffset.y) + vPosition;
    
    float pos_in_mesh_y = getPosInMesh(tOffset);
    d_pos.y += pos_in_mesh_y;

    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(d_pos, 1.0);
}
