// Water vertex shader. Перед этим файлом WaterMaterial.ts подключает
// WorldField GLSL-партиалы (getPosInMesh → высота рельефа в точке world − uDpos)
// и water_common.glsl (волны/след). Тайл и дальнее кольцо идут одним путём:
// field = iTile.xy + position.xz · iTile.z; iTile.w ≥ 0.5 — плоское дальнее кольцо.
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 modelMatrix;

attribute vec3 position;
attribute vec4 iTile;
attribute float iPresence;

varying vec3 vWorldPos;
varying vec2 vFieldPos;
varying vec2 vCoverageFieldPos;
varying float vGroundY;
varying float vWaveFade;
varying float vCrest;
varying float vPresence;
varying vec2 vSpectralUv;

void main() {
    bool far = iTile.w >= 0.5;
    vec2 fieldPos = iTile.xy + position.xz * iTile.z;
    float fade = far ? 0.0 : waterWaveFade(fieldPos);
    float crest = 0.0;
    vSpectralUv = fract(fieldPos / max(uWaterSpectralSize, 1.0));
    vec3 offset = vec3(0.0);
    if(fade > 0.0001) {
        if(uWaterSpectralReady > 0.5) {
            offset = texture2D(uWaterDisplacementMap, vSpectralUv).rgb * fade;
            crest = max(0.0, offset.y);
        } else {
            offset = waterGerstnerOffset(fieldPos, uWaterTime, fade, crest);
        }
    }
    vec2 displacedField = fieldPos + offset.xz;
    // Retiring/incoming near records временно перекрывают far-ring. Небольшой
    // постоянный зазор держит depth-owner у near без z-fighting в dither-пикселях.
    float y = uWaterLevel + offset.y - (far ? 0.002 : 0.0);
    if(!far) {
        float wakeHeight = 0.0;
        vec2 wakeGrad = vec2(0.0);
        float wakeFoam = 0.0;
        waterWake(displacedField, uWaterTime, wakeHeight, wakeGrad, wakeFoam);
        y += wakeHeight;
    }
    vec3 worldPos = vec3(displacedField.x, y, displacedField.y) + vec3(uWaterFieldOrigin.x, 0.0, uWaterFieldOrigin.z);
    // Рельеф под вершиной по общему контракту WorldField (texture → analytic
    // fallback). У дальнего кольца вершины редкие (десятки wu): интерполяция
    // высоты между ними бессмысленна, поэтому кольцо считается «глубокой водой»
    // (рельеф выше уровня закрывает его depth-тестом), а на фрагмент внутри окна
    // текстуры глубина всё равно уточняется (WATER_SHORE_PER_FRAGMENT).
    vGroundY = far ? -1.0e6 : getPosInMesh(worldPos.xz - uDpos.xz);
    vWorldPos = worldPos;
    vFieldPos = displacedField;
    vCoverageFieldPos = fieldPos;
    vWaveFade = fade;
    vCrest = crest;
    vPresence = far ? 1.0 : clamp(iPresence, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
