// Ported from dli/waves (MIT). See ../../LICENSE.dli-waves.txt.
precision highp float;

varying vec2 vCoordinates;
uniform sampler2D uDisplacementMap;
uniform float uResolution;
uniform float uSize;

void main() {
    float texel = 1.0 / uResolution;
    float texelSize = uSize / uResolution;
    vec3 center = texture2D(uDisplacementMap, vCoordinates).rgb;
    vec3 right = vec3(texelSize, 0.0, 0.0)
        + texture2D(uDisplacementMap, vCoordinates + vec2(texel, 0.0)).rgb - center;
    vec3 left = vec3(-texelSize, 0.0, 0.0)
        + texture2D(uDisplacementMap, vCoordinates - vec2(texel, 0.0)).rgb - center;
    vec3 top = vec3(0.0, 0.0, -texelSize)
        + texture2D(uDisplacementMap, vCoordinates - vec2(0.0, texel)).rgb - center;
    vec3 bottom = vec3(0.0, 0.0, texelSize)
        + texture2D(uDisplacementMap, vCoordinates + vec2(0.0, texel)).rgb - center;
    vec3 normal = cross(right, top) + cross(top, left) + cross(left, bottom) + cross(bottom, right);
    gl_FragColor = vec4(normalize(normal), 1.0);
}
