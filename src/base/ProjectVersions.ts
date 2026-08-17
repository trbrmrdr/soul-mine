// Четыре независимые версии проекта. Канон: packages/base-app/rules/VERSIONING.ru.md
//
// Главное правило: инвалидация версией, а не адресом. Смена порта, домена или
// URL методом обновления не является — она обнуляет всё браузерное состояние
// сразу и без разбора.
//
// Исторически проект хранит эти значения в release-политике под своими именами
// (`releaseId`, `assetCacheRevision`, `settingsRevision`). Имена не переименованы
// намеренно: они записаны в браузерах пользователей, и переименование стёрло бы
// их настройки и кэш. Этот модуль даёт канонические имена поверх тех же полей —
// одно место, где читаются версии, вместо трёх разных обращений к `window`.

export interface ProjectVersions {
    /** Идентичность приложения. Меняется, когда это уже другой продукт. */
    readonly application: string;
    /** Код. Обновляется сборкой и релизом, руками не поднимается. */
    readonly code: string;
    /** Тяжёлые ассеты. Подъём заставляет браузер скачать их заново. */
    readonly resource: string;
    /** Настройки и пресеты. Подъём сбрасывает их к дефолтам каталога. */
    readonly config: string;
}

const APPLICATION_VERSION = "sun-fly.v1";

function readReleasePolicy(): Record<string, unknown> | null {
    const runtime = typeof globalThis !== "undefined" ? (globalThis as any) : null;
    const policy = runtime?.__SOULMINE_RELEASE__ ?? runtime?.__SOULMINE_RELEASE_POLICY__;
    return policy && typeof policy === "object" ? policy : null;
}

function readString(policy: Record<string, unknown> | null, key: string, fallback: string) {
    const value = policy ? String(policy[key] ?? "") : "";
    return value || fallback;
}

/**
 * Версии текущего запуска. Читаются лениво: release-политику подключает ранний
 * `/runtime/soulmine-loader.js`, и до его выполнения значений ещё нет.
 */
export function getProjectVersions(): ProjectVersions {
    const policy = readReleasePolicy();
    return {
        application: APPLICATION_VERSION,
        // releaseId ставит скрипт релиза; в dev его нет, и это честное "dev".
        code: readString(policy, "releaseId", "dev"),
        resource: readString(policy, "assetCacheRevision", "v1"),
        config: readString(policy, "settingsRevision", "v1"),
    };
}

export default getProjectVersions;
