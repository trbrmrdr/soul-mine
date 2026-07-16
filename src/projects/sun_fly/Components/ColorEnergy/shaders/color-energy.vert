precision highp float;

attribute float aCluster;
attribute float aParticleIndex;
attribute vec4 aSeed;

uniform vec4 uClusterA[16];
uniform vec4 uClusterB[16];
uniform vec4 uClusterC[16];
uniform vec4 uClusterColor[16];
uniform vec3 uHeroPosition;
uniform vec3 uAuraColor;
uniform float uTime;
uniform float uCharge;
uniform float uPointSize;
uniform float uOpacity;
uniform float uPointsPerCluster;
uniform float uAuraPoints;
uniform float uAuraRadius;
uniform float uCloudsEnabled;
uniform float uAuraEnabled;

varying vec3 vColor;
varying float vAlpha;

const float TAU = 6.28318530718;

void readCluster(float slot, out vec4 a, out vec4 b, out vec4 c, out vec4 color) {
    a = vec4(0.0);
    b = vec4(0.0);
    c = vec4(0.0);
    color = vec4(1.0);
    for (int i = 0; i < 16; i++) {
        float selected = 1.0 - step(0.25, abs(slot - float(i)));
        a += uClusterA[i] * selected;
        b += uClusterB[i] * selected;
        c += uClusterC[i] * selected;
        color += (uClusterColor[i] - vec4(1.0)) * selected;
    }
}

void main() {
    vec3 worldPosition = vec3(0.0);
    float pointScale = 1.0;
    vAlpha = 0.0;
    vColor = vec3(1.0);

    if (aCluster < -0.5) {
        float enabled = uAuraEnabled
            * step(aParticleIndex + 0.5, uAuraPoints)
            * step(0.0001, uCharge);
        float orbit = aSeed.x * TAU + uTime * (0.32 + aSeed.w * 0.52);
        float latitude = mix(-1.0, 1.0, aSeed.y);
        float ringRadius = sqrt(max(0.0, 1.0 - latitude * latitude));
        vec3 unitSphere = vec3(cos(orbit) * ringRadius, latitude, sin(orbit) * ringRadius);
        float breathe = 0.86 + 0.14 * sin(uTime * 1.7 + aSeed.z * TAU);
        worldPosition = uHeroPosition + unitSphere * uAuraRadius * breathe * mix(0.72, 1.35, aSeed.z);
        vColor = uAuraColor;
        vAlpha = enabled * uOpacity * uCharge * mix(0.18, 0.62, aSeed.w);
        pointScale = mix(0.52, 1.05, aSeed.z) * mix(0.7, 1.2, uCharge);
    } else {
        vec4 clusterA;
        vec4 clusterB;
        vec4 clusterC;
        vec4 clusterColor;
        readCluster(aCluster, clusterA, clusterB, clusterC, clusterColor);
        float active = clusterA.w
            * uCloudsEnabled
            * step(aParticleIndex + 0.5, uPointsPerCluster);
        float phase = clusterB.w;
        float progress = clamp(clusterC.x, 0.0, 1.0);
        float radius = max(0.001, clusterC.y);
        float amountK = clamp(clusterC.z, 0.08, 1.0);
        float angle = aSeed.x * TAU + uTime * mix(0.42, 1.12, aSeed.w);
        vec3 seedDirection = normalize(vec3(
            cos(angle) * mix(0.25, 1.0, aSeed.y),
            mix(-0.22, 1.0, aSeed.z),
            sin(angle) * mix(0.25, 1.0, aSeed.y)
        ));
        float shell = radius * mix(0.16, 1.0, aSeed.w);
        vec3 localOffset = seedDirection * shell;

        if (phase < 0.5) {
            localOffset *= smoothstep(0.0, 1.0, progress);
            worldPosition = clusterA.xyz + localOffset;
        } else if (phase < 1.5) {
            localOffset *= mix(1.0, 0.72, progress);
            localOffset.y += progress * radius * mix(0.12, 0.65, aSeed.z);
            worldPosition = clusterA.xyz + localOffset;
        } else {
            float pull = phase < 2.5
                ? smoothstep(0.0, 1.0, progress)
                : 1.0 - pow(1.0 - progress, 2.0);
            float spiral = (1.0 - pull) * radius;
            vec3 spiralOffset = vec3(cos(angle * 1.7), mix(-0.2, 0.6, aSeed.z), sin(angle * 1.7)) * spiral;
            worldPosition = mix(clusterA.xyz, uHeroPosition, pull) + spiralOffset;
            pointScale *= mix(1.0, 0.2, pull);
        }

        vColor = clusterColor.rgb;
        vAlpha = active * uOpacity * mix(0.32, 1.0, aSeed.z) * amountK;
        pointScale *= mix(0.55, 1.25, aSeed.w) * mix(0.7, 1.15, amountK);
    }

    vec4 viewPosition = modelViewMatrix * vec4(worldPosition, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(uPointSize * pointScale * (260.0 / max(1.0, -viewPosition.z)), 1.0, 64.0);
}

