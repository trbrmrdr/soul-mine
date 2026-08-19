/**
 * Единственный источник истины по версиям проекта.
 *
 * Правьте только этот файл. Всё остальное — генераты:
 *   ProjectVersions.ts
 *        ↓  scripts/release/release-policy.js
 *   public/runtime/soulmine-release-policy.js   (window.__SOULMINE_RELEASE__)
 *   public/sw.js                                (namespace кэша ассетов)
 *
 * Генерат существует потому, что ревизия кэша нужна раннему загрузчику и
 * service worker раньше, чем выполнится первая строка TypeScript. Руками
 * сгенерированные файлы не редактируются: правка потеряется при следующем релизе.
 *
 * Контракт четырёх версий: packages/base-app/rules/VERSIONING.ru.md
 */

export interface ProjectVersions {
    /** Продуктовая версия. Ничего не инвалидирует, показывается в интерфейсе. */
    readonly application: string;
    /** JS и CSS. Меняется сборкой автоматически, руками не трогается. */
    readonly code: string;
    /** Тяжёлые ассеты: модели, текстуры, звук. Поднять — браузер перекачает их заново. */
    readonly resource: string;
    /** Настройки и пресеты. Поднять — при следующем старте storage проекта чистится
     *  один раз и засеивается дефолтами Project Save Catalog. */
    readonly config: string;
}

export const PROJECT_VERSIONS: ProjectVersions = {
    application: "sun-fly.v1",
    code: "dev",
    resource: "v1",
    config: "v1",
};

/**
 * Значения, реально применённые в текущей вкладке. До выполнения бандла их
 * кладёт сгенерированный `soulmine-release-policy.js`; здесь они читаются
 * обратно, чтобы интерфейс показывал то же, что применилось.
 */
export function getRuntimeVersions(): ProjectVersions {
    const release = typeof window === "undefined"
        ? null
        : (window as unknown as { __SOULMINE_RELEASE__?: Record<string, unknown> }).__SOULMINE_RELEASE__;
    if (!release) return PROJECT_VERSIONS;
    return {
        application: PROJECT_VERSIONS.application,
        code: String(release.releaseId || PROJECT_VERSIONS.code),
        resource: String(release.assetCacheRevision || PROJECT_VERSIONS.resource),
        config: String(release.settingsRevision || PROJECT_VERSIONS.config),
    };
}
