import type { ConfigDescriptionItem, MonitorListItem } from "../../../base/tweakpane/TweakpaneTools";

export const SUN_FLY_XR_CAMERA_INFO: ConfigDescriptionItem[] = [
    {
        name: "enabled",
        desc: "Включает отдельный VR head-origin между HeroCamera anchor и реальной HMD-позой. Обычный confCamera не изменяется.",
    },
    {
        name: "recenter_on_session_start",
        desc: "При входе в VR текущая локальная поза шлема становится нулевой точкой относительно игровой HeroCamera.",
    },
    {
        name: "recenter_position",
        desc: "Вычитает стартовый локальный сдвиг шлема, включая высоту local-floor, чтобы HeroCamera anchor не получал лишний физический offset.",
    },
    {
        name: "recenter_yaw",
        desc: "Вычитает стартовый yaw шлема. Текущий взгляд при входе в VR становится forward-направлением игровой камеры.",
    },
    {
        name: "position_offset",
        desc: "Ручной локальный offset после recenter. X - вправо, Y - вверх, Z - назад/вперёд относительно VR-origin.",
    },
    {
        name: "yaw_offset",
        desc: "Ручной поворот VR-origin вокруг вертикали после recenter. Нужен для тонкой подстройки направления в очках.",
    },
    {
        name: "stick_look_speed / stick_deadzone",
        desc: "Скорость орбиты HeroCamera от правого стика и deadzone обоих стиков Quest-контроллеров.",
    },
    {
        name: "local_* / origin_*",
        desc: "Live debug: local_* показывает сырую локальную позу шлема от OpenXR, origin_* показывает компенсирующий transform.",
    },
];

export const SUN_FLY_XR_CAMERA_MONITORS: MonitorListItem[] = [
    { key: "active", label: "active", view: "graph", min: 0, max: 1 },
    { key: "calibrated", label: "calibrated", view: "graph", min: 0, max: 1 },
    { key: "local_x", label: "local_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_y", label: "local_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "local_z", label: "local_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "origin_x", label: "origin_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "origin_y", label: "origin_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "origin_z", label: "origin_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "start_x", label: "start_x", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "start_y", label: "start_y", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "start_z", label: "start_z", format: (v: number) => Number(v || 0).toFixed(3) },
    { key: "yaw_offset", label: "yaw_off", format: (v: number) => Number(v || 0).toFixed(3) },
];
