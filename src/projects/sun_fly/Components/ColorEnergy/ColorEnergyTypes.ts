export type ColorEnergySessionState = "ambient" | "running" | "transition";

export type ColorEnergyConfig = {
    enabled: boolean;
    capacity: number;
    extraction: {
        threshold: number;
        yield_per_area: number;
        cluster_merge_radius: number;
    };
    cloud: {
        burst_time: number;
        drift_time: number;
        magnet_time: number;
        absorb_time: number;
        burst_radius: number;
        drift_speed: number;
        wind_response: number;
        collect_height: number;
    };
    presentation: {
        particles_enabled: boolean;
        aura_enabled: boolean;
        hud_enabled: boolean;
        points_per_cluster: number;
        aura_points: number;
        point_size: number;
        opacity: number;
        aura_radius: number;
        max_clusters: number;
    };
    integrations: {
        wind_enabled: boolean;
        boost_gate_enabled: boolean;
        boost_cost: number;
        bird_glow_hook_enabled: boolean;
        world_transition_hook_enabled: boolean;
    };
};

export type ColorEnergyMetrics = {
    state: ColorEnergySessionState;
    energy: number;
    capacity: number;
    charge_k: number;
    color_r: number;
    color_g: number;
    color_b: number;
    extracted_total: number;
    collected_total: number;
    spent_total: number;
    overflow_total: number;
    in_flight: number;
    active_clusters: number;
    accepted_events: number;
    source_overflow_merged: number;
    cluster_merges: number;
    draw_calls: number;
    visible_points: number;
    update_ms: number;
};

export type ColorEnergySnapshot = Readonly<{
    state: ColorEnergySessionState;
    energy: number;
    capacity: number;
    chargeK: number;
    colorR: number;
    colorG: number;
    colorB: number;
    boostGateEnabled: boolean;
    boostReady: boolean;
}>;

