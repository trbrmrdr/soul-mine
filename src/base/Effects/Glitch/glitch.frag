varying vec2 vUv;

uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uSeed;
uniform float uBlockStrength;
uniform float uBlockStride;
uniform float uBlockSeed1;
uniform float uBlockSeed2;
uniform vec2 uDrift;
uniform vec2 uJitter;
uniform vec2 uJump;
uniform float uShake;

float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

vec3 rgb2hsv(vec3 c) {
    vec4 k = vec4(0.0, -0.3333333, 0.6666667, -1.0);
    vec4 p = mix(vec4(c.bg, k.wz), vec4(c.gb, k.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    float e = 0.0000001;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
    vec3 p = abs(fract(c.xxx + vec3(0.0, 0.6666667, 0.3333333)) * 6.0 - 3.0);
    return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

void main() {
    vec2 uv = vUv;
    float blockSize = 32.0;
    float columns = max(floor(uResolution.x / blockSize), 1.0);
    vec2 blockXY = floor(uv * uResolution / blockSize);
    float blockIndex = blockXY.y * columns + blockXY.x;
    float segment = floor(blockIndex / max(uBlockStride, 1.0));
    float r1 = hash11(blockIndex + uBlockSeed1);
    float r3 = hash11(floor(blockIndex / 3.0) + uBlockSeed2);
    float blockSeed = r1 + r3 < 1.0 ? uBlockSeed1 : uBlockSeed2;
    float blockRandom = hash11(segment + blockSeed);

    if (blockRandom < uBlockStrength) {
        blockIndex += floor(blockRandom * 20000.0);
        vec2 pixelInBlock = mod(uv * uResolution, blockSize);
        vec2 damagedBlock = vec2(mod(blockIndex, columns), floor(blockIndex / columns));
        uv = fract((damagedBlock * blockSize + pixelInBlock + 0.5) / uResolution);
    }

    float tx = uv.x;
    float ty = mix(uv.y, fract(uv.y + uJump.x), uJump.y);
    float scanline = floor(ty * uResolution.y);
    float jitterSignal = hash11(scanline + uSeed) * 2.0 - 1.0;
    if (abs(jitterSignal) > uJitter.x) tx += jitterSignal * uJitter.y;
    tx = fract(tx + (hash11(uSeed) - 0.5) * uShake);

    float drift = sin(ty * 2.0 + uDrift.x) * uDrift.y;
    vec4 c1 = texture2D(tDiffuse, vec2(fract(tx), ty));
    vec4 c2 = texture2D(tDiffuse, vec2(fract(tx + drift), ty));
    vec4 color = vec4(c1.r, c2.g, c1.b, c1.a);

    if (hash11(blockRandom * 1234.0) < uBlockStrength * 0.1) {
        vec3 hsv = rgb2hsv(color.rgb);
        hsv = hsv * vec3(-1.0, 1.0, 0.0) + vec3(0.5, 0.0, 0.9);
        color.rgb = hsv2rgb(hsv);
    }

    gl_FragColor = color;
}
