import * as THREE from "three";
import type { DebugLegendItem } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";
import type { CloudFieldSkyPathDebugConfig } from "./CloudFieldConfig";
import {
    evaluateCloudFieldSkyTime,
    type CloudFieldSkyTimeConfig,
} from "./CloudFieldSkyTimeState";

export const CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS = Object.freeze({
    sphere: "#58a6ff",
    dayPath: "#ffd166",
    nightPath: "#5965a8",
    marker: "#ff7043",
});

export const CLOUD_FIELD_SOLAR_PATH_DEBUG_LEGEND: readonly DebugLegendItem[] = [
    {
        id: "cloud_solar_debug_sphere",
        label: "Sky sphere",
        description: "Полигональная небесная сфера вокруг Hero/игрока; экватор соответствует горизонту.",
        color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.sphere,
        shape: "volume",
    },
    {
        id: "cloud_solar_debug_day_path",
        label: "Day path",
        description: "Тёплая толстая часть 24-часовой траектории солнца над горизонтом.",
        color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.dayPath,
        shape: "line",
    },
    {
        id: "cloud_solar_debug_night_path",
        label: "Night path",
        description: "Приглушённая часть той же замкнутой траектории под горизонтом.",
        color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.nightPath,
        shape: "line",
    },
    {
        id: "cloud_solar_debug_marker",
        label: "Current sun",
        description: "Текущая позиция солнца, вычисленная тем же SkyTime runtime, что экран и тени.",
        color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.marker,
        shape: "point",
    },
];

export type CloudFieldSolarPathDebugRuntime = {
    direction: THREE.Vector3;
    hour: number;
};

const clampSamples = (value: number) => Math.max(12, Math.min(360, Math.floor(value) || 12));
const wrapHour = (value: number) => ((value % 24) + 24) % 24;

/**
 * Дешёвый world-space debug солнечной траектории CloudField.
 * Геометрия создаётся лениво и меняется только при изменении параметров пути.
 */
export class CloudFieldSolarPathDebug extends THREE.Group {
    private _sphere: THREE.Mesh | null = null;
    private _dayPath: THREE.Mesh | null = null;
    private _nightPath: THREE.Mesh | null = null;
    private _marker: THREE.Mesh | null = null;
    private _sphereMaterial: THREE.MeshBasicMaterial | null = null;
    private _dayPathMaterial: THREE.MeshBasicMaterial | null = null;
    private _nightPathMaterial: THREE.MeshBasicMaterial | null = null;
    private _markerMaterial: THREE.MeshBasicMaterial | null = null;
    private _sphereKey = "";
    private _pathKey = "";
    private _markerRadius = 0;

    constructor() {
        super();
        this.name = "CloudFieldSolarPathDebug";
        this.visible = false;
        this.matrixAutoUpdate = true;
    }

    update(
        center: THREE.Vector3,
        debug: CloudFieldSkyPathDebugConfig,
        skyTime: CloudFieldSkyTimeConfig,
        manualElevation: number,
        manualAzimuth: number,
        runtime: CloudFieldSolarPathDebugRuntime,
    ) {
        if (!debug.enabled) {
            this.visible = false;
            return;
        }

        this.visible = true;
        this.position.copy(center);
        this._ensureMaterials();

        if (debug.show_sphere) this._ensureSphere(debug);
        if (this._sphere) this._sphere.visible = debug.show_sphere;

        if (debug.show_path) {
            this._ensurePath(debug, skyTime, manualElevation, manualAzimuth);
        }
        if (this._dayPath) this._dayPath.visible = debug.show_path;
        if (this._nightPath) this._nightPath.visible = debug.show_path;

        if (debug.show_marker) this._ensureMarker();
        if (this._marker) {
            const validDirection = Number.isFinite(runtime.hour)
                && Number.isFinite(runtime.direction.x)
                && Number.isFinite(runtime.direction.y)
                && Number.isFinite(runtime.direction.z)
                && runtime.direction.lengthSq() > 0.000001;
            this._marker.visible = debug.show_marker && validDirection;
            if (this._marker.visible) {
                this._marker.position.copy(runtime.direction).normalize().multiplyScalar(debug.radius);
                const markerRadius = Math.max(debug.path_width * 1.8, debug.radius * 0.014);
                if (markerRadius !== this._markerRadius) {
                    this._marker.scale.setScalar(markerRadius);
                    this._markerRadius = markerRadius;
                }
            }
        }

        if (this._sphereMaterial) this._sphereMaterial.opacity = debug.sphere_opacity;
    }

    private _ensureMaterials() {
        if (!this._sphereMaterial) {
            this._sphereMaterial = new THREE.MeshBasicMaterial({
                color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.sphere,
                transparent: true,
                opacity: 0.08,
                wireframe: true,
                side: THREE.DoubleSide,
                depthTest: false,
                depthWrite: false,
                toneMapped: false,
            });
        }
        if (!this._dayPathMaterial) {
            this._dayPathMaterial = new THREE.MeshBasicMaterial({
                color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.dayPath,
                transparent: true,
                opacity: 0.96,
                depthTest: false,
                depthWrite: false,
                toneMapped: false,
            });
        }
        if (!this._nightPathMaterial) {
            this._nightPathMaterial = new THREE.MeshBasicMaterial({
                color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.nightPath,
                transparent: true,
                opacity: 0.42,
                depthTest: false,
                depthWrite: false,
                toneMapped: false,
            });
        }
        if (!this._markerMaterial) {
            this._markerMaterial = new THREE.MeshBasicMaterial({
                color: CLOUD_FIELD_SOLAR_PATH_DEBUG_COLORS.marker,
                depthTest: false,
                depthWrite: false,
                toneMapped: false,
            });
        }
    }

    private _ensureSphere(debug: CloudFieldSkyPathDebugConfig) {
        const key = String(debug.radius);
        if (this._sphere && this._sphereKey === key) return;
        this._sphere?.geometry.dispose();
        const geometry = new THREE.SphereGeometry(debug.radius, 24, 12);
        if (this._sphere) {
            this._sphere.geometry = geometry;
        } else {
            this._sphere = new THREE.Mesh(geometry, this._sphereMaterial!);
            this._sphere.name = "CloudFieldSolarDebugSphere";
            this._sphere.frustumCulled = false;
            this._sphere.renderOrder = 1000;
            this.add(this._sphere);
        }
        this._sphereKey = key;
    }

    private _ensurePath(
        debug: CloudFieldSkyPathDebugConfig,
        skyTime: CloudFieldSkyTimeConfig,
        manualElevation: number,
        manualAzimuth: number,
    ) {
        const samples = clampSamples(debug.samples);
        const key = [
            debug.radius,
            debug.path_width,
            samples,
            skyTime.sunrise_hour,
            skyTime.sunset_hour,
            skyTime.sunrise_azimuth,
            skyTime.sunset_azimuth,
            manualElevation,
            manualAzimuth,
        ].join("|");
        if (this._dayPath && this._nightPath && this._pathKey === key) return;

        const daySpan = Math.max(0.25, skyTime.sunset_hour - skyTime.sunrise_hour);
        const nightSpan = Math.max(0.25, 24 - daySpan);
        const daySamples = Math.max(4, Math.round(samples * daySpan / 24));
        const nightSamples = Math.max(4, samples - daySamples + 2);
        const dayPoints = this._sampleArc(
            skyTime,
            manualElevation,
            manualAzimuth,
            skyTime.sunrise_hour,
            daySpan,
            daySamples,
            debug.radius,
        );
        const nightPoints = this._sampleArc(
            skyTime,
            manualElevation,
            manualAzimuth,
            skyTime.sunset_hour,
            nightSpan,
            nightSamples,
            debug.radius,
        );
        this._replacePathGeometry("day", dayPoints, debug.path_width);
        this._replacePathGeometry("night", nightPoints, debug.path_width);
        this._pathKey = key;
    }

    private _sampleArc(
        source: CloudFieldSkyTimeConfig,
        manualElevation: number,
        manualAzimuth: number,
        startHour: number,
        duration: number,
        samples: number,
        radius: number,
    ) {
        const config: CloudFieldSkyTimeConfig = {
            ...source,
            enabled: true,
            play: false,
        };
        const points: THREE.Vector3[] = [];
        for (let i = 0; i < samples; i++) {
            config.hour = wrapHour(startHour + duration * i / Math.max(1, samples - 1));
            const value = evaluateCloudFieldSkyTime(config, manualElevation, manualAzimuth);
            points.push(new THREE.Vector3(value.sun_x, value.sun_y, value.sun_z).multiplyScalar(radius));
        }
        return points;
    }

    private _replacePathGeometry(
        kind: "day" | "night",
        points: THREE.Vector3[],
        width: number,
    ) {
        const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
        const geometry = new THREE.TubeGeometry(
            curve,
            Math.max(8, points.length * 2),
            width,
            6,
            false,
        );
        const current = kind === "day" ? this._dayPath : this._nightPath;
        if (current) {
            current.geometry.dispose();
            current.geometry = geometry;
            return;
        }
        const mesh = new THREE.Mesh(
            geometry,
            kind === "day" ? this._dayPathMaterial! : this._nightPathMaterial!,
        );
        mesh.name = kind === "day" ? "CloudFieldSolarDebugDayPath" : "CloudFieldSolarDebugNightPath";
        mesh.frustumCulled = false;
        mesh.renderOrder = 1001;
        this.add(mesh);
        if (kind === "day") this._dayPath = mesh;
        else this._nightPath = mesh;
    }

    private _ensureMarker() {
        if (this._marker) return;
        this._marker = new THREE.Mesh(
            new THREE.SphereGeometry(1, 14, 8),
            this._markerMaterial!,
        );
        this._marker.name = "CloudFieldSolarDebugMarker";
        this._marker.frustumCulled = false;
        this._marker.renderOrder = 1002;
        this.add(this._marker);
    }

    dispose() {
        this._sphere?.geometry.dispose();
        this._dayPath?.geometry.dispose();
        this._nightPath?.geometry.dispose();
        this._marker?.geometry.dispose();
        this._sphereMaterial?.dispose();
        this._dayPathMaterial?.dispose();
        this._nightPathMaterial?.dispose();
        this._markerMaterial?.dispose();
        this.clear();
        this._sphere = null;
        this._dayPath = null;
        this._nightPath = null;
        this._marker = null;
        this._sphereMaterial = null;
        this._dayPathMaterial = null;
        this._nightPathMaterial = null;
        this._markerMaterial = null;
        this._sphereKey = "";
        this._pathKey = "";
        this.visible = false;
    }
}
