// Регистрация service worker кэша ассетов. Раньше жила в лаунчере, и поэтому
// standalone-страница — единственная, которую мы публикуем — кэша не имела
// вообще: 1.3 ГБ моделей и текстур тянулись обычным HTTP-кэшем.
//
// Инвалидация — версией `resource` (в release-политике это `assetCacheRevision`),
// а не адресом: смена домена или порта обнулила бы всё браузерное состояние
// разом. Ревизия уезжает в query, поэтому новый ассет-кэш поднимается только
// при её подъёме.

export function registerAssetCache() {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;

    // По LAN без https service worker недоступен, и это не ошибка: телефон в
    // локальной сети просто пользуется обычным кэшем браузера.
    const localSecureHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    if (!window.isSecureContext && !localSecureHost) {
        console.info("[Soulmine] Service Worker cache недоступен по LAN HTTP; используется HTTP cache браузера.");
        return false;
    }

    const revision = String((window as any).__SOULMINE_RELEASE__?.assetCacheRevision || "v1");
    navigator.serviceWorker.register(`/soulmine-sw.js?assets=${encodeURIComponent(revision)}`, {
        scope: "/",
        updateViaCache: "none",
    }).catch((error) => {
        console.warn("[Soulmine] Не удалось подключить Service Worker cache.", error);
    });
    return true;
}

export default registerAssetCache;
