import { createSurfaceVerticalLodConfig } from "./SurfaceVerticalLodPolicy";
import { createSurfaceVerticalLodSection } from "./SurfaceVerticalLodGui";

function assertEqual<T>(actual: T, expected: T, label: string) {
    if (actual !== expected) {
        throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
    }
}

function assertTrue(value: unknown, label: string) {
    if (value !== true) throw new Error(`${label}: expected true`);
}

const info = [{
    name: "vertical_enabled",
    desc: "Vertical policy",
}] as const;

function createSection(smoothing: {
    applied: boolean;
    hidden?: boolean;
    unavailableReason?: string;
}) {
    const config = createSurfaceVerticalLodConfig();
    const debugModel = { vertical_lod_enabled: false };
    const section = createSurfaceVerticalLodSection({
        config,
        debug: {
            model: debugModel,
            key: "vertical_lod_enabled",
            tooltip: "Vertical policy trace",
            legend: [],
            onChange: () => undefined,
        },
        info,
        getDefaults: createSurfaceVerticalLodConfig,
        onChange: () => undefined,
        onReset: () => undefined,
        resetTooltip: "Reset Vertical LOD",
        smoothing,
    });
    return { config, debugModel, section };
}

function testCanonicalBindings() {
    const { config, debugModel, section } = createSection({ applied: true });
    assertEqual(section.id, "vertical_lod", "Section id");
    assertEqual(section.title, "Vertical LOD (Вертикаль)", "Section title");
    assertTrue(section.foldable, "Normal collapsed Folder");
    assertEqual(section.headerEnableFieldId, "vertical_enabled", "Header enable field");
    assertEqual(section.debug?.model, debugModel, "Owner debug model");
    assertEqual(section.debug?.key, "vertical_lod_enabled", "Owner debug key");
    assertEqual(section.reset?.target, config, "Reset mutates the owner config in place");
    section.fields.forEach((field) => {
        assertEqual(field.model, config, `${field.id} uses the owner config`);
    });
    assertEqual(
        section.fields.find((field) => field.id === "vertical_near_end")?.tierColor,
        "near",
        "Near semantic color",
    );
    assertEqual(
        section.fields.find((field) => field.id === "vertical_fit_end")?.tierColor,
        "mid",
        "Fit semantic color",
    );
    assertEqual(
        section.fields.find((field) => field.id === "vertical_far_end")?.tierColor,
        "far",
        "Far semantic color",
    );
}

function testUnsupportedSmoothingIsHonest() {
    const disabled = createSection({
        applied: false,
        unavailableReason: "Discrete owner policy",
    }).section.fields.find((field) => field.id === "vertical_smoothing");
    assertTrue(disabled?.disabled?.(), "Unsupported smoothing is disabled");
    assertEqual(
        disabled?.disabledReason?.(),
        "Discrete owner policy",
        "Unsupported smoothing reason",
    );

    const hidden = createSection({
        applied: false,
        hidden: true,
    }).section.fields.find((field) => field.id === "vertical_smoothing");
    assertEqual(hidden, undefined, "Unsupported smoothing may be hidden");
}

testCanonicalBindings();
testUnsupportedSmoothingIsHonest();

console.log("Surface Vertical LOD GUI tests passed");
