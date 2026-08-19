/**
 * Bench-entry: собирает Water без GUI в отдельный IIFE-бандл (`three` внешний),
 * чтобы монтировать воду в уже запущенную сцену из browser console до
 * регистрации в Sun-FlayApp. Не входит в production/target bundle: ничто его не
 * импортирует. Сборка и монтирование — см. bench/README.ru.md.
 */
import { Water } from "../Water";
import { applyWaterPreset, createWaterConfigDefaults, normalizeWaterConfig } from "../WaterConfig";
import {
    createCloudFieldWaterLightContext,
    createHeroWaterContactContext,
    createMorphMeshWaterWorldContext,
    createWorldWindWaterContext,
} from "../WaterWorldAdapters";

declare global {
    interface Window {
        __WATER_BENCH__?: Record<string, unknown>;
    }
}

window.__WATER_BENCH__ = {
    Water,
    applyWaterPreset,
    createWaterConfigDefaults,
    normalizeWaterConfig,
    createCloudFieldWaterLightContext,
    createHeroWaterContactContext,
    createMorphMeshWaterWorldContext,
    createWorldWindWaterContext,
};
