import {
    AdditiveBlending,
    BufferAttribute,
    BufferGeometry,
    Color,
    Points,
    ShaderMaterial,
    Vector3,
    Vector4,
} from "three";

import type { ColorEnergyConfig } from "./ColorEnergyTypes";

export const COLOR_ENERGY_MAX_CLUSTERS = 16;
export const COLOR_ENERGY_MAX_POINTS_PER_CLUSTER = 64;
export const COLOR_ENERGY_MAX_AURA_POINTS = 256;
const CLOUD_POINT_CAP = COLOR_ENERGY_MAX_CLUSTERS * COLOR_ENERGY_MAX_POINTS_PER_CLUSTER;
const TOTAL_POINT_CAP = CLOUD_POINT_CAP + COLOR_ENERGY_MAX_AURA_POINTS;

const hash01 = (index: number, salt: number) => {
    const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453123;
    return value - Math.floor(value);
};

export class ColorEnergyParticleRenderer extends Points<BufferGeometry, ShaderMaterial> {
    private readonly _clusterA: Vector4[];
    private readonly _clusterB: Vector4[];
    private readonly _clusterC: Vector4[];
    private readonly _clusterColor: Vector4[];

    constructor() {
        const clusterA = Array.from({ length: COLOR_ENERGY_MAX_CLUSTERS }, () => new Vector4());
        const clusterB = Array.from({ length: COLOR_ENERGY_MAX_CLUSTERS }, () => new Vector4());
        const clusterC = Array.from({ length: COLOR_ENERGY_MAX_CLUSTERS }, () => new Vector4());
        const clusterColor = Array.from({ length: COLOR_ENERGY_MAX_CLUSTERS }, () => new Vector4(1, 1, 1, 1));
        const geometry = new BufferGeometry();
        const positions = new Float32Array(TOTAL_POINT_CAP * 3);
        const cluster = new Float32Array(TOTAL_POINT_CAP);
        const particleIndex = new Float32Array(TOTAL_POINT_CAP);
        const seeds = new Float32Array(TOTAL_POINT_CAP * 4);

        for (let point = 0; point < TOTAL_POINT_CAP; point++) {
            if (point < CLOUD_POINT_CAP) {
                cluster[point] = Math.floor(point / COLOR_ENERGY_MAX_POINTS_PER_CLUSTER);
                particleIndex[point] = point % COLOR_ENERGY_MAX_POINTS_PER_CLUSTER;
            } else {
                cluster[point] = -1;
                particleIndex[point] = point - CLOUD_POINT_CAP;
            }
            const seedOffset = point * 4;
            seeds[seedOffset] = hash01(point, 1);
            seeds[seedOffset + 1] = hash01(point, 2);
            seeds[seedOffset + 2] = hash01(point, 3);
            seeds[seedOffset + 3] = hash01(point, 4);
        }

        geometry.setAttribute("position", new BufferAttribute(positions, 3));
        geometry.setAttribute("aCluster", new BufferAttribute(cluster, 1));
        geometry.setAttribute("aParticleIndex", new BufferAttribute(particleIndex, 1));
        geometry.setAttribute("aSeed", new BufferAttribute(seeds, 4));

        const material = new ShaderMaterial({
            uniforms: {
                uClusterA: { value: null },
                uClusterB: { value: null },
                uClusterC: { value: null },
                uClusterColor: { value: null },
                uHeroPosition: { value: new Vector3() },
                uAuraColor: { value: new Color(1, 1, 1) },
                uTime: { value: 0 },
                uCharge: { value: 0 },
                uPointSize: { value: 13 },
                uOpacity: { value: 0.9 },
                uPointsPerCluster: { value: 44 },
                uAuraPoints: { value: 112 },
                uAuraRadius: { value: 0.42 },
                uCloudsEnabled: { value: 1 },
                uAuraEnabled: { value: 1 },
            },
            vertexShader: require("./shaders/color-energy.vert"),
            fragmentShader: require("./shaders/color-energy.frag"),
            transparent: true,
            depthWrite: false,
            depthTest: true,
            blending: AdditiveBlending,
        });
        super(geometry, material);
        this._clusterA = clusterA;
        this._clusterB = clusterB;
        this._clusterC = clusterC;
        this._clusterColor = clusterColor;
        material.uniforms.uClusterA.value = clusterA;
        material.uniforms.uClusterB.value = clusterB;
        material.uniforms.uClusterC.value = clusterC;
        material.uniforms.uClusterColor.value = clusterColor;
        this.name = "ColorEnergyParticles";
        this.frustumCulled = false;
        this.renderOrder = 6;
        this.visible = false;
    }

    beginFrame(config: ColorEnergyConfig, elapsed: number, heroPosition: Vector3, chargeK: number, color: Color) {
        const uniforms = this.material.uniforms;
        uniforms.uTime.value = elapsed;
        uniforms.uHeroPosition.value.copy(heroPosition);
        uniforms.uCharge.value = Math.max(0, Math.min(1, chargeK));
        uniforms.uAuraColor.value.copy(color);
        uniforms.uPointSize.value = config.presentation.point_size;
        uniforms.uOpacity.value = config.presentation.opacity;
        uniforms.uPointsPerCluster.value = config.presentation.points_per_cluster;
        uniforms.uAuraPoints.value = config.presentation.aura_points;
        uniforms.uAuraRadius.value = config.presentation.aura_radius;
        uniforms.uCloudsEnabled.value = config.presentation.particles_enabled ? 1 : 0;
        uniforms.uAuraEnabled.value = config.presentation.aura_enabled ? 1 : 0;
        for (let i = 0; i < COLOR_ENERGY_MAX_CLUSTERS; i++) {
            this._clusterA[i].w = 0;
        }
    }

    setCluster(
        slot: number,
        center: Vector3,
        phase: number,
        progress: number,
        radius: number,
        amountK: number,
        colorR: number,
        colorG: number,
        colorB: number,
    ) {
        if (slot < 0 || slot >= COLOR_ENERGY_MAX_CLUSTERS) return;
        this._clusterA[slot].set(center.x, center.y, center.z, 1);
        this._clusterB[slot].set(0, 0, 0, phase);
        this._clusterC[slot].set(progress, radius, amountK, 0);
        this._clusterColor[slot].set(colorR, colorG, colorB, 1);
    }

    getVisiblePointCount(activeClusters: number, config: ColorEnergyConfig, chargeK?: number) {
        const cloudPoints = config.presentation.particles_enabled
            ? Math.min(COLOR_ENERGY_MAX_CLUSTERS, Math.max(0, activeClusters)) * config.presentation.points_per_cluster
            : 0;
        const resolvedCharge = chargeK ?? this.material.uniforms.uCharge.value;
        const auraPoints = config.presentation.aura_enabled && resolvedCharge > 0
            ? config.presentation.aura_points
            : 0;
        return cloudPoints + auraPoints;
    }

    syncVisibility(activeClusters: number, config: ColorEnergyConfig, chargeK: number) {
        const visiblePoints = this.getVisiblePointCount(activeClusters, config, chargeK);
        this.visible = config.enabled && visiblePoints > 0;
        return visiblePoints;
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
        this.removeFromParent();
    }
}
