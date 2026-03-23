float random_vn(vec3 p) {
    return fract(sin(dot(p.xyz, vec3(12.9898, 0.0, 78.233))) * 36.253);
}
float valueNoise(vec3 p) {
    vec3 i = vec3(floor(p.x), p.y, floor(p.z));
    vec3 f = vec3(fract(p.x), p.y, fract(p.z));
    float f1 = random_vn(i);
    float f2 = random_vn(i + vec3(1.0, 0.0, 0.0));
    float f3 = random_vn(i + vec3(0.0, 0.0, 1.0));
    float f4 = random_vn(i + vec3(1.0, 0.0, 1.0));
    // f=smoothstep(0.0,1.0,f);
    f = f * f * (3.0 - 2.0 * f);
    return (f1 * (1.0 - f.x) + f2 * f.x) * (1.0 - f.z) + (f3 * (1.0 - f.x) + f4 * f.x) * f.z;
}
float octaveValueNoise(vec3 p) {
    float value = 0.0;
    float maxValue = 0.0;
    for(float i = 0.0; i < 9.0; i++) {
        value += pow(0.5, i) * valueNoise(vec3(p.x * pow(2.0, i), p.y, p.z * pow(2.0, i)));
        maxValue += pow(0.5, i);
    }
    return value / maxValue;
}

float mountainDistFunc(vec3 p) {
    vec3 pos = vec3(0.0, 1.0, 0.0);
    vec3 n = normalize(pos);
    return dot(p, n) / 5.0 + octaveValueNoise(p) / 3.0;
}

//####################################################
#define M_PI 3.1415926535897932384626433832795

uniform vec3 uOffset;
uniform float uDistortionFrequency;
uniform float uDistortionStrength;
uniform float uDisplacementFrequency;
uniform float uDisplacementStrength;

float getDisplacedPosition(vec3 _position, float _time) {
    vec3 distoredPosition = _position;
    distoredPosition += perlin4d(vec4(distoredPosition /* * uDistortionFrequency + uOffset */, _time)) * uDistortionStrength;

    float perlinStrength = perlin4d(vec4(distoredPosition /* * uDisplacementFrequency + uOffset */, _time));
    return perlinStrength * uDisplacementStrength;

    // vec3 displacedPosition = _position;
    // displacedPosition += normalize(_position) * perlinStrength * uDisplacementStrength;

    // return displacedPosition;
}
//####################################################

uniform float time;
uniform float amplitude;
uniform vec2 speed;
uniform float frequency;
// uniform float offset;

uniform float cameraRad;
uniform vec3 cameraPos;
uniform float cameraDens;

uniform float cameraDensDepth;
uniform float cameraDensSize;
uniform vec3 confCamera_target;
uniform vec2 uFieldOffset;

uniform vec2 uDPosMap_time;
// vec2 dPosMap_time(){ return uDPosMap_time; }

vec2 dPosMap_time() {
    return sampleWorldFieldPhase(
        time,
        speed,
        confCamera_target,
        uFieldOffset,
        frequency
    );
}

float displace(vec3 point) {

    float noise_ret = 0.;

    vec2 dPosMap_time = dPosMap_time();

    //     // return heightmap(vec3(point.x,point.y,point.z)*0.1);
    //     return heightmap(vec3(
    //         point.x * frequency + dPosMap_time.x,
    //                           point.y * frequency,
    //                           dPosMap_time.y
    //     )*0.1);

// 1)
//  noise_ret = mountainDistFunc(
//     vec3(
//         point.x* frequency*5. + dPosMap_time.x, 
//         point.z, 
//         point.y* frequency*5.+dPosMap_time.y
//         ))*amplitude*4.;

    // noise_ret= octaveValueNoise(vec3(
    //     point.x* frequency + dPosMap_time.x, 
    //     point.z, 
    //     point.y* frequency+dPosMap_time.y
    //     ))*amplitude;
// 2)

    // noise_ret = getDisplacedPosition(vec3(
    //         point.x* frequency + dPosMap_time.x, 
    //         point.z, 
    //         point.y* frequency+dPosMap_time.y
    // ),time)*amplitude;

// 0)

    // Истинный источник высоты сейчас — текстурный height-pass.
    // Он живёт в XY-домене, который потом читается основной XZ-поверхностью.
    noise_ret = sampleWorldFieldHeightPlane(
        point.xy,
        amplitude,
        frequency,
        dPosMap_time
    );

    return noise_ret;

    vec2 normal = normalize(point.xy);
    noise_ret = -amplitude * sin(time + length(point.xy));
    if(abs(atan(normal.y, normal.x) + 3.14) >= 1.0) {
        noise_ret = -amplitude;
    } else {
        noise_ret = -amplitude * sin(time + point.y);
    }

    // vec2 fakeUV = (point.xy + vec2(30.)) / 30.;
    // noise_ret = 1. / length(fakeUV) * amplitude;
    // point.z = 0.;

    // noise_ret =
    //     length(fract(time + point )) * amplitude;
    return noise_ret;

///FROM CAMERA
    // vec2 dPos = point.xy - cameraPos.xy;

    // float length = length(dPos);
    // float factor = smoothstep(0. + cameraRad, 1., length) -
    //     smoothstep(0., 1. - cameraRad, length);

    // float depth = cameraDensDepth;
    // float hS = noise_ret * cameraDensSize;
    // float hE = point.z * -cameraDensSize;
    // factor *= smoothstep(hS + depth, hE, cameraPos.z) -
    //     smoothstep(hS, hE - depth, cameraPos.z);

    // return mix(noise_ret, cameraDens, factor);
}

// http://lolengine.net/blog/2013/09/21/picking-orthogonal-vector-combing-coconuts
vec3 orthogonal(vec3 v) {
    return normalize(abs(v.x) > abs(v.z) ? vec3(-v.y, v.x, 0.0) : vec3(0.0, -v.z, v.y));
}
