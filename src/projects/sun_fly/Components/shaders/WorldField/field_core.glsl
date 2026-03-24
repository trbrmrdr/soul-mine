// Единый GLSL-контракт поля мира.
// Здесь не объявляем uniform, чтобы этот код можно было переиспользовать
// в разных шейдерах: surface, query pass, частицы, облака.

vec2 sampleWorldFieldPhase(
    float fieldTime,
    vec2 fieldSpeed,
    vec3 fieldTarget,
    vec2 fieldOffset,
    float fieldFrequency
) {
    // Держим scroll в мировых единицах и только потом переводим его в домен шума.
    // Так изменение frequency меняет spatial scale поля, но не world speed движения.
    return vec2(
        (fieldTime * fieldSpeed.x + fieldTarget.x - fieldOffset.x) * fieldFrequency,
        (fieldTime * fieldSpeed.y + fieldTarget.z + fieldOffset.y) * fieldFrequency
    );
}

// Плоскость карты высот живёт в XY-домене текстурного прохода.
// Визуальная поверхность MorphMesh уже читает именно этот домен через height RT.
float sampleWorldFieldHeightPlane(
    vec2 planePos,
    float fieldAmplitude,
    float fieldFrequency,
    vec2 fieldPhase
) {
    return perlin3d(vec3(
        planePos.x * fieldFrequency + fieldPhase.x,
        0.0,
        planePos.y * fieldFrequency + fieldPhase.y
    )) * fieldAmplitude;
}

// Для runtime-запросов из мира работаем в XZ.
// Внутри переводим XZ в тот же домен height RT, что использует MorphMesh.
float sampleWorldFieldHeightXZ(
    vec2 localXZ,
    float fieldAmplitude,
    float fieldFrequency,
    vec2 fieldPhase
) {
    return sampleWorldFieldHeightPlane(
        vec2(localXZ.x, -localXZ.y),
        fieldAmplitude,
        fieldFrequency,
        fieldPhase
    );
}

// Базовый объёмный density-слой для следующих этапов.
float sampleWorldFieldDensity3D(
    vec3 worldPos,
    float fieldAmplitude,
    float fieldFrequency,
    vec2 fieldPhase
) {
    return perlin3d(vec3(
        worldPos.x * fieldFrequency + fieldPhase.x,
        worldPos.y * fieldFrequency,
        worldPos.z * fieldFrequency + fieldPhase.y
    )) * fieldAmplitude;
}

// Векторное поле получаем как градиент density-слоя.
vec3 sampleWorldFieldVector3D(
    vec3 worldPos,
    float fieldAmplitude,
    float fieldFrequency,
    vec2 fieldPhase
) {
    float eps = 0.25;

    float dx = sampleWorldFieldDensity3D(worldPos + vec3(eps, 0.0, 0.0), fieldAmplitude, fieldFrequency, fieldPhase)
        - sampleWorldFieldDensity3D(worldPos - vec3(eps, 0.0, 0.0), fieldAmplitude, fieldFrequency, fieldPhase);
    float dy = sampleWorldFieldDensity3D(worldPos + vec3(0.0, eps, 0.0), fieldAmplitude, fieldFrequency, fieldPhase)
        - sampleWorldFieldDensity3D(worldPos - vec3(0.0, eps, 0.0), fieldAmplitude, fieldFrequency, fieldPhase);
    float dz = sampleWorldFieldDensity3D(worldPos + vec3(0.0, 0.0, eps), fieldAmplitude, fieldFrequency, fieldPhase)
        - sampleWorldFieldDensity3D(worldPos - vec3(0.0, 0.0, eps), fieldAmplitude, fieldFrequency, fieldPhase);

    return normalize(vec3(dx, dy, dz) + vec3(0.000001, 0.000001, 0.000001));
}
