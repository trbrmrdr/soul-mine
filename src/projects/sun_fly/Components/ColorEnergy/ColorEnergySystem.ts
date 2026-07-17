import { Color, Group, Vector2, Vector3 } from "three";
import type { FolderApi } from "tweakpane";

import {
    addConfigDescriptionList,
    addConfigEnableToggle,
    addConfigResetButton,
    addLabeledSectionBlade,
} from "../../../../base/tweakpane/TweakpaneTools";
import type GameHudRoot from "../../../../base/input/GameHudRoot";
import options from "../../options";
import type Grass from "../Grass/Grass";
import type { GrassExtractionEventBatch } from "../Grass/GrassExtractionEvents";
import type { Hero } from "../Hero/Hero";
import type { HeroBoostResourceGate } from "../Hero/HeroMotionTypes";
import type { WorldField } from "../WorldField/WorldField";
import type WorldWind from "../WorldWind/WorldWind";
import {
    createWorldWindSample,
    type WorldWindSample,
} from "../WorldWind/WorldWindSystem";
import {
    COLOR_ENERGY_CONFIG_KEY,
    createColorEnergyConfig,
    normalizeColorEnergyConfigInPlace,
} from "./ColorEnergyConfig";
import {
    COLOR_ENERGY_CLOUD_INFO,
    COLOR_ENERGY_EXTRACTION_INFO,
    COLOR_ENERGY_GUI,
    COLOR_ENERGY_INTEGRATION_INFO,
    COLOR_ENERGY_MONITORS,
    COLOR_ENERGY_PRESENTATION_INFO,
    COLOR_ENERGY_ROOT_INFO,
} from "./ColorEnergyGuiMeta";
import { ColorEnergyHud } from "./ColorEnergyHud";
import {
    COLOR_ENERGY_MAX_CLUSTERS,
    ColorEnergyParticleRenderer,
} from "./ColorEnergyParticleRenderer";
import { ColorEnergyStore } from "./ColorEnergyStore";
import type {
    ColorEnergyConfig,
    ColorEnergyMetrics,
    ColorEnergySessionState,
    ColorEnergySnapshot,
} from "./ColorEnergyTypes";

type ColorEnergyCluster = {
    active: boolean;
    phase: number;
    phaseElapsed: number;
    fieldX: number;
    fieldZ: number;
    amount: number;
    colorR: number;
    colorG: number;
    colorB: number;
    heading: number;
    readonly drift: Vector3;
    readonly worldCenter: Vector3;
    readonly windSample: WorldWindSample;
};

type ColorEnergySystemOptions = {
    worldField: WorldField;
    grass: Grass;
    hero: Hero;
    worldWind: WorldWind | null;
    hud: GameHudRoot | null;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, Number(value) || 0));
const phaseDuration = (phase: number, config: ColorEnergyConfig) => {
    if (phase === 0) return config.cloud.burst_time;
    if (phase === 1) return config.cloud.drift_time;
    if (phase === 2) return config.cloud.magnet_time;
    return config.cloud.absorb_time;
};

const createCluster = (): ColorEnergyCluster => ({
    active: false,
    phase: 0,
    phaseElapsed: 0,
    fieldX: 0,
    fieldZ: 0,
    amount: 0,
    colorR: 1,
    colorG: 1,
    colorB: 1,
    heading: 0,
    drift: new Vector3(),
    worldCenter: new Vector3(),
    windSample: createWorldWindSample(),
});

export class ColorEnergySystem extends Group {
    readonly config: ColorEnergyConfig;
    readonly metrics: ColorEnergyMetrics = {
        state: "ambient",
        energy: 0,
        capacity: 100,
        charge_k: 0,
        color_r: 1,
        color_g: 1,
        color_b: 1,
        extracted_total: 0,
        collected_total: 0,
        spent_total: 0,
        overflow_total: 0,
        in_flight: 0,
        active_clusters: 0,
        accepted_events: 0,
        source_overflow_merged: 0,
        cluster_merges: 0,
        draw_calls: 0,
        visible_points: 0,
        update_ms: 0,
    };
    readonly boostResourceGate: HeroBoostResourceGate = {
        canStartBoost: () => this._canStartBoost(),
        tryStartBoost: () => this._tryStartBoost(),
    };

    private readonly _worldField: WorldField;
    private readonly _grass: Grass;
    private readonly _hero: Hero;
    private readonly _worldWind: WorldWind | null;
    private readonly _store: ColorEnergyStore;
    private readonly _renderer = new ColorEnergyParticleRenderer();
    private readonly _hud: ColorEnergyHud | null;
    private readonly _clusters = Array.from({ length: COLOR_ENERGY_MAX_CLUSTERS }, createCluster);
    private readonly _heroAnchor = new Vector3();
    private readonly _eventWorld = new Vector3();
    private readonly _eventField = new Vector2();
    private readonly _energyColor = new Color(1, 1, 1);
    private _state: ColorEnergySessionState = "ambient";
    private _guiFolder: FolderApi | null = null;
    private _collectDetailedMetrics = false;
    private _disposed = false;
    private readonly _snapshot: ColorEnergySnapshot = {
        state: "ambient",
        energy: 0,
        capacity: 100,
        chargeK: 0,
        colorR: 1,
        colorG: 1,
        colorB: 1,
        boostGateEnabled: false,
        boostReady: true,
    };

    constructor({ worldField, grass, hero, worldWind, hud }: ColorEnergySystemOptions) {
        super();
        this.name = "ColorEnergySystem";
        this._worldField = worldField;
        this._grass = grass;
        this._hero = hero;
        this._worldWind = worldWind;
        this.config = normalizeColorEnergyConfigInPlace(
            options.Read(COLOR_ENERGY_CONFIG_KEY, createColorEnergyConfig(), true),
        );
        this._store = new ColorEnergyStore(this.config.capacity);
        this._hud = hud ? new ColorEnergyHud(hud) : null;
        this.add(this._renderer);
        this._syncRuntimeState();
    }

    get state() { return this._state; }
    get store() { return this._store; }

    saveConfig = () => {
        normalizeColorEnergyConfigInPlace(this.config);
        this._store.setCapacity(this.config.capacity);
        options.Set(COLOR_ENERGY_CONFIG_KEY, this.config);
        this._syncRuntimeState();
        (this._guiFolder as any)?.refresh?.();
    };

    applyRuntimeConfig = () => {
        normalizeColorEnergyConfigInPlace(this.config);
        this._store.setCapacity(this.config.capacity);
        this._syncRuntimeState();
    };

    beginGame = () => {
        this._state = "running";
        this._syncRuntimeState();
    };

    endSession = () => {
        this._state = "ambient";
        this._syncRuntimeState();
    };

    resetCharge = () => {
        this._clusters.forEach((cluster) => { cluster.active = false; });
        this._store.reset();
        this.metrics.accepted_events = 0;
        this.metrics.source_overflow_merged = 0;
        this.metrics.cluster_merges = 0;
        this._syncRuntimeState();
    };

    injectTestCloud = () => {
        if (this._disposed || !this.config.enabled) return;
        this._hero.getEnergyCollectionAnchor(this._eventWorld);
        this._worldField.worldToFieldPosition(this._eventWorld, this._eventField);
        const amount = Math.max(1, this.config.capacity * 0.12);
        this._acceptExtraction(
            this._eventField.x + 1.1,
            this._eventField.y,
            amount,
            0.2,
            0.95,
            0.72,
        );
    };

    /** Вызывается перед Grass.update, чтобы source-bookkeeping оставался opt-in. */
    prepareGrassFrame() {
        const extract = !this._disposed && this.config.enabled && this._state === "running";
        this._grass.setExtractionEventState(extract, this.config.extraction.threshold);
    }

    update(delta: number, elapsed: number) {
        if (this._disposed) return;
        const measure = this._collectDetailedMetrics && typeof performance !== "undefined";
        const startedAt = measure ? performance.now() : 0;
        normalizeColorEnergyConfigInPlace(this.config);
        this._store.setCapacity(this.config.capacity);
        this._hero.getEnergyCollectionAnchor(this._heroAnchor);

        if (this.config.enabled && this._state === "running") {
            this._consumeGrassEvents(this._grass.getExtractionEventBatch());
        }
        this._compactClusterBudget();

        const dt = Math.max(0, Math.min(0.1, Number(delta) || 0));
        this._energyColor.setRGB(this._store.colorR, this._store.colorG, this._store.colorB);
        this._renderer.beginFrame(
            this.config,
            Number(elapsed) || 0,
            this._heroAnchor,
            this._store.chargeK,
            this._energyColor,
        );

        let activeClusters = 0;
        if (this.config.enabled) {
            for (let i = 0; i < this._clusters.length; i++) {
                const cluster = this._clusters[i];
                if (!cluster.active) continue;
                if (!this._advanceCluster(cluster, dt)) continue;
                activeClusters += 1;
                const duration = Math.max(0.0001, phaseDuration(cluster.phase, this.config));
                const progress = clamp01(cluster.phaseElapsed / duration);
                const amountK = clamp01(cluster.amount / Math.max(1, this.config.capacity * 0.12));
                const radius = this.config.cloud.burst_radius * (0.72 + amountK * 0.48);
                this._renderer.setCluster(
                    i,
                    cluster.worldCenter,
                    cluster.phase,
                    progress,
                    radius,
                    amountK,
                    cluster.colorR,
                    cluster.colorG,
                    cluster.colorB,
                );
            }
        }

        this._syncMetrics(activeClusters);
        this._syncSnapshot();
        this._hud?.update(this._snapshot, this._shouldShowHud(activeClusters));
        this.metrics.update_ms = measure ? Math.max(0, performance.now() - startedAt) : 0;
    }

    private _consumeGrassEvents(batch: GrassExtractionEventBatch) {
        const yieldPerArea = this.config.extraction.yield_per_area;
        this.metrics.source_overflow_merged += batch.overflowMerged;
        for (let i = 0; i < batch.count; i++) {
            const amount = Math.max(0, batch.amountArea[i] * yieldPerArea);
            if (amount <= 0) continue;
            this._acceptExtraction(
                batch.fieldX[i],
                batch.fieldZ[i],
                amount,
                batch.colorR,
                batch.colorG,
                batch.colorB,
            );
        }
    }

    private _acceptExtraction(
        fieldX: number,
        fieldZ: number,
        amount: number,
        colorR: number,
        colorG: number,
        colorB: number,
    ) {
        const accepted = this._store.acceptExtraction(amount);
        if (accepted <= 0) return;
        this.metrics.accepted_events += 1;
        const maxClusters = this.config.presentation.max_clusters;
        const mergeRadiusSq = this.config.extraction.cluster_merge_radius ** 2;
        let nearest: ColorEnergyCluster | null = null;
        let nearestDistanceSq = Number.POSITIVE_INFINITY;
        let free: ColorEnergyCluster | null = null;
        let lightest: ColorEnergyCluster | null = null;

        for (let i = 0; i < maxClusters; i++) {
            const cluster = this._clusters[i];
            if (!cluster.active) {
                free ??= cluster;
                continue;
            }
            const dx = cluster.fieldX - fieldX;
            const dz = cluster.fieldZ - fieldZ;
            const distanceSq = dx * dx + dz * dz;
            if (distanceSq < nearestDistanceSq) {
                nearestDistanceSq = distanceSq;
                nearest = cluster;
            }
            if (!lightest || cluster.amount < lightest.amount) lightest = cluster;
        }

        if (nearest && nearestDistanceSq <= mergeRadiusSq) {
            this._mergeCluster(nearest, fieldX, fieldZ, accepted, colorR, colorG, colorB, true);
            return;
        }
        if (free) {
            this._spawnCluster(free, fieldX, fieldZ, accepted, colorR, colorG, colorB);
            return;
        }
        if (lightest) {
            this._mergeCluster(lightest, fieldX, fieldZ, accepted, colorR, colorG, colorB, true);
        }
    }

    private _spawnCluster(
        cluster: ColorEnergyCluster,
        fieldX: number,
        fieldZ: number,
        amount: number,
        colorR: number,
        colorG: number,
        colorB: number,
    ) {
        cluster.active = true;
        cluster.phase = 0;
        cluster.phaseElapsed = 0;
        cluster.fieldX = fieldX;
        cluster.fieldZ = fieldZ;
        cluster.amount = amount;
        cluster.colorR = colorR;
        cluster.colorG = colorG;
        cluster.colorB = colorB;
        cluster.heading = (Math.sin(fieldX * 12.9898 + fieldZ * 78.233) * 43758.5453) % (Math.PI * 2);
        cluster.drift.set(0, 0, 0);
        this._syncClusterWorldPosition(cluster);
    }

    private _mergeCluster(
        cluster: ColorEnergyCluster,
        fieldX: number,
        fieldZ: number,
        amount: number,
        colorR: number,
        colorG: number,
        colorB: number,
        countMetric: boolean,
    ) {
        const previous = Math.max(0, cluster.amount);
        const combined = previous + amount;
        if (combined <= 0) return;
        cluster.fieldX = (cluster.fieldX * previous + fieldX * amount) / combined;
        cluster.fieldZ = (cluster.fieldZ * previous + fieldZ * amount) / combined;
        cluster.colorR = (cluster.colorR * previous + colorR * amount) / combined;
        cluster.colorG = (cluster.colorG * previous + colorG * amount) / combined;
        cluster.colorB = (cluster.colorB * previous + colorB * amount) / combined;
        cluster.amount = combined;
        cluster.phase = 0;
        cluster.phaseElapsed = 0;
        cluster.drift.multiplyScalar(previous / combined);
        cluster.active = true;
        if (countMetric) this.metrics.cluster_merges += 1;
    }

    private _compactClusterBudget() {
        const maxClusters = this.config.presentation.max_clusters;
        let target: ColorEnergyCluster | null = null;
        for (let i = 0; i < maxClusters; i++) {
            if (this._clusters[i].active) {
                target = this._clusters[i];
                break;
            }
        }
        for (let i = maxClusters; i < this._clusters.length; i++) {
            const cluster = this._clusters[i];
            if (!cluster.active) continue;
            if (!target) {
                target = this._clusters[0];
                this._spawnCluster(
                    target,
                    cluster.fieldX,
                    cluster.fieldZ,
                    cluster.amount,
                    cluster.colorR,
                    cluster.colorG,
                    cluster.colorB,
                );
            } else {
                this._mergeCluster(
                    target,
                    cluster.fieldX,
                    cluster.fieldZ,
                    cluster.amount,
                    cluster.colorR,
                    cluster.colorG,
                    cluster.colorB,
                    true,
                );
            }
            cluster.active = false;
        }
    }

    private _advanceCluster(cluster: ColorEnergyCluster, delta: number) {
        cluster.phaseElapsed += delta;
        let safety = 0;
        while (cluster.active && safety++ < 4) {
            const duration = Math.max(0.0001, phaseDuration(cluster.phase, this.config));
            if (cluster.phaseElapsed < duration) break;
            cluster.phaseElapsed -= duration;
            if (cluster.phase >= 3) {
                this._store.collect(
                    cluster.amount,
                    cluster.colorR,
                    cluster.colorG,
                    cluster.colorB,
                );
                cluster.active = false;
                break;
            }
            cluster.phase += 1;
        }
        if (!cluster.active) return false;

        if (cluster.phase <= 1) {
            const driftScale = cluster.phase === 0 ? 0.22 : 1;
            cluster.drift.x += Math.cos(cluster.heading) * this.config.cloud.drift_speed * driftScale * delta;
            cluster.drift.y += this.config.cloud.drift_speed * 0.16 * driftScale * delta;
            cluster.drift.z += Math.sin(cluster.heading) * this.config.cloud.drift_speed * driftScale * delta;
            this._syncClusterWorldPosition(cluster);
            if (this._worldWind && this.config.integrations.wind_enabled) {
                this._worldWind.sampleWorld(cluster.worldCenter, cluster.windSample);
                cluster.drift.addScaledVector(
                    cluster.windSample.final,
                    this.config.cloud.wind_response * driftScale * delta,
                );
            }
        }
        this._syncClusterWorldPosition(cluster);
        return true;
    }

    private _syncClusterWorldPosition(cluster: ColorEnergyCluster) {
        this._worldField.samplePointField(cluster.fieldX, cluster.fieldZ, cluster.worldCenter);
        cluster.worldCenter.y += this.config.cloud.collect_height;
        cluster.worldCenter.add(cluster.drift);
    }

    private _usesBoostGate() {
        return this.config.enabled && this.config.integrations.boost_gate_enabled;
    }

    private _canStartBoost() {
        if (!this._usesBoostGate()) return true;
        return this._store.canSpend(this.config.integrations.boost_cost);
    }

    private _tryStartBoost() {
        if (!this._usesBoostGate()) return true;
        const spent = this._store.trySpend(this.config.integrations.boost_cost);
        if (spent) this._syncRuntimeState();
        return spent;
    }

    private _syncMetrics(activeClusters = this.metrics.active_clusters) {
        this.metrics.state = this._state;
        this.metrics.energy = this._store.energy;
        this.metrics.capacity = this._store.capacity;
        this.metrics.charge_k = this._store.chargeK;
        this.metrics.color_r = this._store.colorR;
        this.metrics.color_g = this._store.colorG;
        this.metrics.color_b = this._store.colorB;
        this.metrics.extracted_total = this._store.extractedTotal;
        this.metrics.collected_total = this._store.collectedTotal;
        this.metrics.spent_total = this._store.spentTotal;
        this.metrics.overflow_total = this._store.overflowTotal;
        this.metrics.in_flight = this._store.inFlight;
        this.metrics.active_clusters = activeClusters;
        this.metrics.visible_points = this._renderer.syncVisibility(
            activeClusters,
            this.config,
            this._store.chargeK,
        );
        this.metrics.draw_calls = this._renderer.visible ? 1 : 0;
    }

    private _syncSnapshot() {
        const snapshot = this._snapshot as {
            state: ColorEnergySessionState;
            energy: number;
            capacity: number;
            chargeK: number;
            colorR: number;
            colorG: number;
            colorB: number;
            boostGateEnabled: boolean;
            boostReady: boolean;
        };
        snapshot.state = this._state;
        snapshot.energy = this._store.energy;
        snapshot.capacity = this._store.capacity;
        snapshot.chargeK = this._store.chargeK;
        snapshot.colorR = this._store.colorR;
        snapshot.colorG = this._store.colorG;
        snapshot.colorB = this._store.colorB;
        snapshot.boostGateEnabled = this._usesBoostGate();
        snapshot.boostReady = this._canStartBoost();
    }

    private _syncRuntimeState() {
        this._syncMetrics();
        this._syncSnapshot();
        this._hud?.update(this._snapshot, this._shouldShowHud(this.metrics.active_clusters));
    }

    private _shouldShowHud(activeClusters: number) {
        return this.config.enabled
            && this.config.presentation.hud_enabled
            && (
                this._state !== "ambient"
                || this._store.energy > 0
                || this._store.inFlight > 0
                || activeClusters > 0
            );
    }

    initGUI(parent: FolderApi) {
        if (this._guiFolder) return this._guiFolder;
        const folder = parent.addFolder({ title: COLOR_ENERGY_GUI.folder, expanded: false });
        this._guiFolder = folder;
        const apply = () => this.saveConfig();
        const enabledBinding = folder.addInput(this.config, "enabled", { label: "enabled" }).on("change", apply);
        addConfigEnableToggle({
            folder,
            getEnabled: () => this.config.enabled,
            setEnabled: (enabled) => {
                this.config.enabled = enabled;
                apply();
            },
            tooltip: "Включает игровой контур накопления и визуализации Color Energy",
            sourceBinding: enabledBinding,
        });
        addConfigResetButton({
            folder,
            target: this.config as unknown as Record<string, any>,
            getDefaults: () => createColorEnergyConfig() as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset Color Energy",
        });
        const info = addConfigDescriptionList({
            folder,
            items: COLOR_ENERGY_ROOT_INFO,
            model: this.metrics as unknown as Record<string, any>,
            monitors: COLOR_ENERGY_MONITORS,
            lazyMonitors: true,
        });
        info.on("fold", (event) => {
            this._collectDetailedMetrics = event.expanded === true;
        });
        folder.addInput(this.config, "capacity", { label: "capacity", min: 1, max: 1000, step: 1 }).on("change", apply);

        addLabeledSectionBlade({ folder, title: "Session", accent: COLOR_ENERGY_GUI.accent });
        folder.addButton({ title: "Begin Game" }).on("click", this.beginGame);
        folder.addButton({ title: "End Session" }).on("click", this.endSession);
        folder.addButton({ title: "Reset Charge" }).on("click", this.resetCharge);
        folder.addButton({ title: "Inject Test Cloud" }).on("click", this.injectTestCloud);

        const extraction = folder.addFolder({ title: "Extraction", expanded: false });
        addConfigDescriptionList({ folder: extraction, items: COLOR_ENERGY_EXTRACTION_INFO });
        addConfigResetButton({
            folder: extraction,
            target: this.config.extraction as unknown as Record<string, any>,
            getDefaults: () => createColorEnergyConfig().extraction as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset extraction",
        });
        extraction.addInput(this.config.extraction, "threshold", { min: 0.01, max: 0.95, step: 0.01 }).on("change", apply);
        extraction.addInput(this.config.extraction, "yield_per_area", { min: 0.001, max: 100, step: 0.01 }).on("change", apply);
        extraction.addInput(this.config.extraction, "cluster_merge_radius", { min: 0.05, max: 10, step: 0.05 }).on("change", apply);

        const cloud = folder.addFolder({ title: "Cloud Flow", expanded: false });
        addConfigDescriptionList({ folder: cloud, items: COLOR_ENERGY_CLOUD_INFO });
        addConfigResetButton({
            folder: cloud,
            target: this.config.cloud as unknown as Record<string, any>,
            getDefaults: () => createColorEnergyConfig().cloud as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset cloud flow",
        });
        cloud.addInput(this.config.cloud, "burst_time", { min: 0.01, max: 4, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "drift_time", { min: 0, max: 6, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "magnet_time", { min: 0.01, max: 6, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "absorb_time", { min: 0.01, max: 4, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "burst_radius", { min: 0.01, max: 5, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "drift_speed", { min: 0, max: 8, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "wind_response", { min: 0, max: 3, step: 0.01 }).on("change", apply);
        cloud.addInput(this.config.cloud, "collect_height", { min: -2, max: 5, step: 0.01 }).on("change", apply);

        const presentation = folder.addFolder({ title: "Presentation", expanded: false });
        addConfigDescriptionList({ folder: presentation, items: COLOR_ENERGY_PRESENTATION_INFO });
        addConfigResetButton({
            folder: presentation,
            target: this.config.presentation as unknown as Record<string, any>,
            getDefaults: () => createColorEnergyConfig().presentation as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset presentation",
        });
        presentation.addInput(this.config.presentation, "particles_enabled").on("change", apply);
        presentation.addInput(this.config.presentation, "aura_enabled").on("change", apply);
        presentation.addInput(this.config.presentation, "hud_enabled").on("change", apply);
        presentation.addInput(this.config.presentation, "points_per_cluster", { min: 1, max: 64, step: 1 }).on("change", apply);
        presentation.addInput(this.config.presentation, "aura_points", { min: 0, max: 256, step: 1 }).on("change", apply);
        presentation.addInput(this.config.presentation, "point_size", { min: 0.5, max: 40, step: 0.1 }).on("change", apply);
        presentation.addInput(this.config.presentation, "opacity", { min: 0, max: 1, step: 0.01 }).on("change", apply);
        presentation.addInput(this.config.presentation, "aura_radius", { min: 0.01, max: 4, step: 0.01 }).on("change", apply);
        presentation.addInput(this.config.presentation, "max_clusters", { min: 1, max: 16, step: 1 }).on("change", apply);

        const integrations = folder.addFolder({ title: "Integrations", expanded: false });
        addConfigDescriptionList({ folder: integrations, items: COLOR_ENERGY_INTEGRATION_INFO });
        addConfigResetButton({
            folder: integrations,
            target: this.config.integrations as unknown as Record<string, any>,
            getDefaults: () => createColorEnergyConfig().integrations as unknown as Record<string, any>,
            onReset: apply,
            tooltip: "Reset integrations",
        });
        integrations.addInput(this.config.integrations, "wind_enabled").on("change", apply);
        integrations.addInput(this.config.integrations, "boost_gate_enabled").on("change", apply);
        integrations.addInput(this.config.integrations, "boost_cost", { min: 0.001, max: 1000, step: 1 }).on("change", apply);
        integrations.addInput(this.config.integrations, "bird_glow_hook_enabled", { label: "bird_glow_hook" }).on("change", apply);
        integrations.addInput(this.config.integrations, "world_transition_hook_enabled", { label: "world_transition_hook" }).on("change", apply);
        return folder;
    }

    dispose() {
        if (this._disposed) return;
        this._disposed = true;
        this._grass.setExtractionEventState(false, this.config.extraction.threshold);
        this._hud?.dispose();
        this._renderer.dispose();
        this._guiFolder = null;
        this.removeFromParent();
    }
}

export default ColorEnergySystem;
