import { HeroCameraConfig } from "./HeroCameraConfig";

// Per-character пресеты камеры: компактный набор "размерных" параметров
// подвеса (высота anchor, радиусы, жёсткость focus, camera lag, сила рига,
// collision margin). Пресет ЗАПОЛНЯЕТ существующий конфиг — нового слоя
// хранения нет: после apply значения сохраняются обычным путём в
// character-scoped confCamera (Sun-Flay-character-<id>).

export type HeroCameraPresetId = "small_bird" | "big_dragon" | "ship";

export type HeroCameraPreset = {
    id: HeroCameraPresetId;
    label: string;
    // Высота/смещение точки подвеса (anchor height = focus_offset.y).
    focus_offset: { x: number; y: number; z: number };
    // Радиус орбиты: дефолт и границы zoom.
    radius: number;
    radius_min: number;
    radius_max: number;
    // Dual Spring Rig: предел отставания и вязкость двух независимых точек.
    focus_spring_radius: number;
    focus_spring_t: number;
    operator_spring_radius: number;
    operator_spring_t: number;
    // Жёсткость focus (legacy-путь): времена догона (меньше = жёстче).
    focus_xz_t: number;
    focus_rise_y_t: number;
    focus_fall_y_t: number;
    focus_world_y_t: number;
    focus_ground_y_t: number;
    // Rider Frame / Comfort Volume: размерная база под персонажа.
    rider_forward: number;
    rider_back: number;
    rider_side: number;
    rider_up: number;
    rider_down: number;
    rider_controlled_follow_t: number;
    rider_external_follow_t: number;
    // Camera lag: инерция финальной камеры за safe target.
    cam_follow_t: number;
    // Motion Rig: общая сила и амплитуды каналов lift/dive/ride.
    rig_strength: number;
    rig_lift_k: number;
    rig_lift_lag_t: number;
    rig_dive_k: number;
    rig_dive_lag_t: number;
    rig_ride_k: number;
    rig_return_t: number;
    // Collision: отступ камеры от поверхности.
    collision_margin: number;
};

// Маленькая птица — текущие дефолты камеры (см. createHeroCameraConfigDefaults).
// Дракон/корабль масштабируют подвес: дальше, выше, вязче, с большим margin.
export const HERO_CAMERA_PRESETS: Record<HeroCameraPresetId, HeroCameraPreset> = {
    small_bird: {
        id: "small_bird",
        label: "small bird",
        focus_offset: { x: 0, y: 0, z: 0 },
        radius: 1.2,
        radius_min: 0.35,
        radius_max: 3,
        focus_spring_radius: 0.035,
        focus_spring_t: 0.055,
        operator_spring_radius: 0.08,
        operator_spring_t: 0.10,
        focus_xz_t: 0.04,
        focus_rise_y_t: 0.18,
        focus_fall_y_t: 0.22,
        focus_world_y_t: 0.70,
        focus_ground_y_t: 0.65,
        rider_forward: 0.10,
        rider_back: 0.06,
        rider_side: 0.06,
        rider_up: 0.08,
        rider_down: 0.05,
        rider_controlled_follow_t: 0.10,
        rider_external_follow_t: 0.24,
        cam_follow_t: 0.12,
        rig_strength: 1,
        rig_lift_k: 0.5,
        rig_lift_lag_t: 0.18,
        rig_dive_k: 0.85,
        rig_dive_lag_t: 0.22,
        rig_ride_k: 0.12,
        rig_return_t: 0.16,
        collision_margin: 0.18,
    },
    big_dragon: {
        id: "big_dragon",
        label: "big dragon",
        focus_offset: { x: 0, y: 0.22, z: 0 },
        radius: 2.0,
        radius_min: 0.9,
        radius_max: 3,
        focus_spring_radius: 0.08,
        focus_spring_t: 0.10,
        operator_spring_radius: 0.18,
        operator_spring_t: 0.20,
        focus_xz_t: 0.07,
        focus_rise_y_t: 0.28,
        focus_fall_y_t: 0.34,
        focus_world_y_t: 0.9,
        focus_ground_y_t: 0.8,
        rider_forward: 0.18,
        rider_back: 0.12,
        rider_side: 0.12,
        rider_up: 0.16,
        rider_down: 0.10,
        rider_controlled_follow_t: 0.20,
        rider_external_follow_t: 0.38,
        cam_follow_t: 0.2,
        rig_strength: 1.2,
        rig_lift_k: 0.6,
        rig_lift_lag_t: 0.28,
        rig_dive_k: 0.9,
        rig_dive_lag_t: 0.34,
        rig_ride_k: 0.18,
        rig_return_t: 0.24,
        collision_margin: 0.3,
    },
    ship: {
        id: "ship",
        label: "ship",
        focus_offset: { x: 0, y: 0.35, z: 0 },
        radius: 2.6,
        radius_min: 1.2,
        radius_max: 3,
        focus_spring_radius: 0.12,
        focus_spring_t: 0.16,
        operator_spring_radius: 0.30,
        operator_spring_t: 0.35,
        focus_xz_t: 0.12,
        focus_rise_y_t: 0.45,
        focus_fall_y_t: 0.5,
        focus_world_y_t: 1.2,
        focus_ground_y_t: 1.0,
        rider_forward: 0.30,
        rider_back: 0.20,
        rider_side: 0.20,
        rider_up: 0.25,
        rider_down: 0.16,
        rider_controlled_follow_t: 0.35,
        rider_external_follow_t: 0.60,
        cam_follow_t: 0.35,
        rig_strength: 0.8,
        rig_lift_k: 0.35,
        rig_lift_lag_t: 0.45,
        rig_dive_k: 0.6,
        rig_dive_lag_t: 0.5,
        rig_ride_k: 0.25,
        rig_return_t: 0.4,
        collision_margin: 0.4,
    },
};

// Заполняет существующий конфиг значениями пресета. Остальные поля
// (yaw/pitch, input, advanced, debug, enable-флаги) не трогаются: пресет —
// это размерная база, а не полный слепок настроек.
export function applyHeroCameraPreset(conf: HeroCameraConfig, preset: HeroCameraPreset) {
    conf.focus_offset.set(preset.focus_offset.x, preset.focus_offset.y, preset.focus_offset.z);
    conf.radius = preset.radius;
    conf.radius_min = preset.radius_min;
    conf.radius_max = preset.radius_max;
    conf.spring_rig.focus.radius = preset.focus_spring_radius;
    conf.spring_rig.focus.smooth_t = preset.focus_spring_t;
    conf.spring_rig.operator.radius = preset.operator_spring_radius;
    conf.spring_rig.operator.smooth_t = preset.operator_spring_t;
    conf.focus.xz_t = preset.focus_xz_t;
    conf.focus.rise_y_t = preset.focus_rise_y_t;
    conf.focus.fall_y_t = preset.focus_fall_y_t;
    conf.focus.world_y_t = preset.focus_world_y_t;
    conf.focus.ground_y_t = preset.focus_ground_y_t;
    conf.rider_anchor.enable = true;
    conf.rider_anchor.forward = preset.rider_forward;
    conf.rider_anchor.back = preset.rider_back;
    conf.rider_anchor.side = preset.rider_side;
    conf.rider_anchor.up = preset.rider_up;
    conf.rider_anchor.down = preset.rider_down;
    conf.rider_anchor.controlled_follow_t = preset.rider_controlled_follow_t;
    conf.rider_anchor.external_follow_t = preset.rider_external_follow_t;
    conf.cam_follow_t = preset.cam_follow_t;
    conf.vertical_rig.strength = preset.rig_strength;
    conf.vertical_rig.lift_k = preset.rig_lift_k;
    conf.vertical_rig.lift_lag_t = preset.rig_lift_lag_t;
    conf.vertical_rig.dive_k = preset.rig_dive_k;
    conf.vertical_rig.dive_lag_t = preset.rig_dive_lag_t;
    conf.vertical_rig.ride_k = preset.rig_ride_k;
    conf.vertical_rig.return_t = preset.rig_return_t;
    conf.vertical_rig.ride_enable = false;
    conf.collision.strategy = "RIDER_HYBRID";
    conf.collision.pull_out_t = Math.max(0.12, preset.cam_follow_t);
    conf.collision.margin = preset.collision_margin;
}
