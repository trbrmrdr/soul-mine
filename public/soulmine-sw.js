"use strict";

// Поднять версию, если содержимое ассетов заменено без изменения их URL.
const SOULMINE_ASSET_CACHE_VERSION = "v1";
const SOULMINE_ASSET_CACHE_PREFIX = "soulmine-assets-";
const SOULMINE_ASSET_CACHE = `${SOULMINE_ASSET_CACHE_PREFIX}${SOULMINE_ASSET_CACHE_VERSION}`;

const CACHEABLE_DESTINATIONS = new Set(["image", "audio", "video", "font"]);
const CACHEABLE_ASSET_EXTENSION = /\.(?:glb|gltf|bin|ktx2?|basis|drc|draco|hdr|exr|fbx|obj|mtl|bvh|png|jpe?g|webp|avif|gif|svg|mp3|ogg|wav|m4a|mp4|webm|ttf|otf|woff2?)$/i;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.map((key) => {
                if (!key.startsWith(SOULMINE_ASSET_CACHE_PREFIX) || key === SOULMINE_ASSET_CACHE) return false;
                return caches.delete(key);
            })))
            .then(() => self.clients.claim()),
    );
});

function isCacheableAsset(request) {
    if (request.method !== "GET" || request.headers.has("range")) return false;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return false;

    return CACHEABLE_DESTINATIONS.has(request.destination)
        || url.pathname.includes("/assets/")
        || url.pathname.includes("/assets_gen/")
        || CACHEABLE_ASSET_EXTENSION.test(url.pathname);
}

async function cacheFirst(request) {
    const cache = await caches.open(SOULMINE_ASSET_CACHE);
    const cached = await cache.match(request);
    if (cached) return { response: cached, cacheWrite: Promise.resolve() };

    const response = await fetch(request);
    const cacheControl = response.headers.get("cache-control") || "";
    let cacheWrite = Promise.resolve();
    if (response.ok && response.status !== 206 && !/no-store/i.test(cacheControl)) {
        cacheWrite = cache.put(request, response.clone()).catch((error) => {
            console.warn("[Soulmine SW] Ассет не сохранён в Cache Storage.", request.url, error);
        });
    }
    return { response, cacheWrite };
}

self.addEventListener("fetch", (event) => {
    if (!isCacheableAsset(event.request)) return;
    const operation = cacheFirst(event.request);
    event.respondWith(operation.then(({ response }) => response));
    event.waitUntil(operation.then(({ cacheWrite }) => cacheWrite).catch(() => undefined));
});
