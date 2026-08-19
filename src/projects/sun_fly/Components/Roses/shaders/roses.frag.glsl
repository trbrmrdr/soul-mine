precision mediump float;
// Roses fragment shader: half-lambert по направленному свету, просвечивание
// лепестков, увядание и fresnel-сияние контура с бегущей волной. Не Light
// сцены, не shadow map, не второй pass; все слои bounded 0..1.
uniform highp vec3 cameraPosition;
uniform vec3 uRosePetalBase;
uniform vec3 uRosePetalEdge;
uniform vec3 uRoseStemColor;
uniform vec3 uRoseLeafColor;
uniform vec3 uRoseLightDir;
uniform vec3 uRoseLightColor;
uniform vec3 uRoseGlowColor;
uniform float uRoseHueVariation;
uniform float uRoseWiltDarken;
uniform float uRoseDiffuse;
uniform float uRoseBacklight;
uniform float uRoseRimGlow;
uniform float uRoseRimPower;
uniform float uRoseGlowWave;
// Общий с vertex uniform: точность обязана совпадать между стадиями.
uniform highp float uRoseTime;

varying vec3 vNormalW;
varying highp vec3 vWorldPos;
varying vec2 vUv;
varying float vPart;
varying float vWilt;
varying float vSeed;
varying float vHeightT;

vec3 roseScreen(vec3 base, vec3 layer) {
    vec3 safeBase = clamp(base, vec3(0.0), vec3(1.0));
    vec3 safeLayer = clamp(layer, vec3(0.0), vec3(1.0));
    return vec3(1.0) - (vec3(1.0) - safeBase) * (vec3(1.0) - safeLayer);
}

vec3 roseHueRotate(vec3 color, float angle) {
    const vec3 axis = vec3(0.57735027);
    float c = cos(angle);
    float s = sin(angle);
    return color * c + cross(axis, color) * s + axis * dot(axis, color) * (1.0 - c);
}

void main() {
    bool isPetal = vPart > 1.5 && vPart < 2.5;
    bool isLeaf = vPart > 0.5 && vPart < 1.5;
    bool isStem = vPart < 0.5;

    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    vec3 normal = normalize(vNormalW);
    // Двусторонние части: нормаль всегда к камере.
    if(dot(normal, viewDir) < 0.0) normal = -normal;
    vec3 lightDir = normalize(uRoseLightDir);

    vec3 base;
    if(isPetal) {
        base = mix(uRosePetalBase, uRosePetalEdge, smoothstep(0.0, 1.0, vUv.y));
        if(uRoseHueVariation > 0.0001) {
            base = clamp(roseHueRotate(base, (vSeed - 0.5) * 2.0 * uRoseHueVariation * 6.2831853), 0.0, 1.0);
        }
    } else if(isStem) {
        base = uRoseStemColor * (0.8 + 0.25 * vUv.y);
    } else if(isLeaf) {
        base = uRoseLeafColor * (0.85 + 0.3 * vUv.y);
    } else {
        base = mix(uRosePetalBase, uRoseLeafColor, 0.45);
    }

    float ndl = dot(normal, lightDir);
    float ndv = clamp(dot(normal, viewDir), 0.0, 1.0);
    float halfLambert = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
    vec3 color = clamp(base * mix(1.0, 0.4 + 0.8 * halfLambert, clamp(uRoseDiffuse, 0.0, 1.0)), 0.0, 1.0);

    // Просвечивание: свет позади лепестка под скользящим углом взгляда.
    float backNdl = clamp(dot(-normal, lightDir), 0.0, 1.0);
    float grazing = smoothstep(0.0, 0.6, 1.0 - ndv);
    float backlight = backNdl * grazing * uRoseBacklight * (isPetal ? 1.0 : 0.3);
    float baseMax = max(base.r, max(base.g, base.b));
    vec3 baseTint = baseMax > 0.001 ? base / baseMax : vec3(1.0);
    color = roseScreen(color, clamp(uRoseLightColor * baseTint * backlight, 0.0, 1.0));

    // Увядание: темнее и серее.
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(color, vec3(gray) * 0.7, clamp(vWilt * uRoseWiltDarken, 0.0, 1.0));

    if(isPetal) {
        // Fresnel-контур и бегущая по лепестку волна: сияние гаснет с увяданием.
        float fresnel = pow(1.0 - ndv, max(0.5, uRoseRimPower)) * uRoseRimGlow;
        float wavePos = fract(uRoseTime * 0.35 + vSeed * 3.1) * 1.4 - 0.2;
        float wave = uRoseGlowWave * smoothstep(0.3, 0.0, abs(vUv.y - wavePos));
        vec3 glow = clamp(uRoseGlowColor * (fresnel + wave) * (1.0 - vWilt * 0.7), 0.0, 1.0);
        color = roseScreen(color, glow);
    }

    gl_FragColor = vec4(color, 1.0);
}
