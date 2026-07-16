export const FLIGHT_CORRIDOR_DEBUG_COLORS = {
    surfaceGrid: "#42f5c5",
    spaceGrid: "#75d6ff",
    corridorVolume: "#35d7ff",
    corridorRings: "#7eeeff",
    centerline: "#70ffb1",
    heroPath: "#ffe066",
    cameraPath: "#c58cff",
    cameraRadius: "#7ad7ff",
    cameraFrustum: "#f5f7ff",
    occlusionClear: "#62ff8f",
    occlusionBlocked: "#ff5370",
    inputVector: "#ff9f43",
    routePreview: "#ffe45e",
    captureGate: "#ff6bd6",
    landingFrame: "#7dff78",
} as const;

export type FlightCorridorDebugLegendShape = "line" | "point" | "area" | "volume" | "frustum";

/** Совместимо с DebugLegendItem, но не связывает runtime debug с Tweakpane. */
export type FlightCorridorDebugLegendItem = {
    id: string;
    label: string;
    description: string;
    color: string;
    shape?: FlightCorridorDebugLegendShape;
};

export const FLIGHT_CORRIDOR_DEBUG_LEGEND: readonly FlightCorridorDebugLegendItem[] = [
    {
        id: "space_chunk_grid",
        label: "Space chunks",
        description: "Фиксированная мировая chunk-сетка открытого космоса вокруг активной области.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.spaceGrid,
        shape: "volume",
    },
    {
        id: "planet_surface_grid",
        label: "Surface grid",
        description: "Сферическая сетка реальной поверхности активной планеты.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.surfaceGrid,
        shape: "line",
    },
    {
        id: "corridor_volume",
        label: "Corridor",
        description: "Границы доступного герою пространства вокруг центрального маршрута.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.corridorVolume,
        shape: "volume",
    },
    {
        id: "corridor_rings",
        label: "Sections",
        description: "Поперечные сечения corridor; показывают локальные right/up и радиусы u/v.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.corridorRings,
        shape: "line",
    },
    {
        id: "corridor_centerline",
        label: "Centerline",
        description: "Стабильный macro-route, относительно которого рассчитывается локальное движение.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.centerline,
        shape: "line",
    },
    {
        id: "corridor_hero_path",
        label: "Hero path",
        description: "Фактический путь героя после локального смещения внутри corridor.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.heroPath,
        shape: "line",
    },
    {
        id: "corridor_camera_path",
        label: "Camera path",
        description: "Путь камеры, построенный после маршрута героя.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.cameraPath,
        shape: "line",
    },
    {
        id: "corridor_camera_radius",
        label: "Camera radius",
        description: "Жёсткая hero-relative граница, за которую игровая камера не может выйти.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.cameraRadius,
        shape: "volume",
    },
    {
        id: "corridor_camera_frustum",
        label: "Frustum",
        description: "Объём видимости выбранной позиции камеры.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.cameraFrustum,
        shape: "frustum",
    },
    {
        id: "corridor_occlusion_clear",
        label: "Visible ray",
        description: "Луч камера → герой/планета не перекрыт.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionClear,
        shape: "line",
    },
    {
        id: "corridor_occlusion_blocked",
        label: "Blocked ray",
        description: "Луч видимости перекрыт планетой или safety-объёмом.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.occlusionBlocked,
        shape: "line",
    },
    {
        id: "corridor_input_vector",
        label: "Input",
        description: "Текущий локальный управляющий вектор, преобразованный в world-space.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.inputVector,
        shape: "line",
    },
    {
        id: "corridor_capture_gate",
        label: "Capture gate",
        description: "Допустимый вход в захват целевой планеты.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.captureGate,
        shape: "area",
    },
    {
        id: "corridor_landing_frame",
        label: "Landing frame",
        description: "Точная позиция, tangent и поверхность, с которыми начинается следующий Planet Side.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.landingFrame,
        shape: "line",
    },
] as const;

export const FLIGHT_CORRIDOR_ROUTE_PREVIEW_LEGEND: readonly FlightCorridorDebugLegendItem[] = [
    {
        id: "corridor_route_preview",
        label: "Jump route",
        description: "Стабильный preview будущего маршрута в режиме Q; это игровой preview, а не world-debug.",
        color: FLIGHT_CORRIDOR_DEBUG_COLORS.routePreview,
        shape: "volume",
    },
] as const;
