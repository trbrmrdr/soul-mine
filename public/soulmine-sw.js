"use strict";

// Ревизией управляет scripts/release/release.js; вручную её не менять.
const SOULMINE_ASSET_CACHE_VERSION = "v1";
const SOULMINE_ASSET_CACHE_PREFIX = "soulmine-assets-";
const SOULMINE_ASSET_CACHE = `${SOULMINE_ASSET_CACHE_PREFIX}${SOULMINE_ASSET_CACHE_VERSION}`;

const CACHEABLE_DESTINATIONS = new Set(["image", "audio", "video", "font"]);
const CACHEABLE_ASSET_EXTENSION = /\.(?:glb|gltf|bin|ktx2?|basis|drc|draco|hdr|exr|fbx|obj|mtl|bvh|png|jpe?g|webp|avif|gif|svg|mp3|ogg|wav|m4a|mp4|webm|ttf|otf|woff2?)$/i;

// В production ревизия кэша поднимается только релизом (npm run release:reset-assets),
// поэтому там cache-first без единого запроса в сеть. В локальной разработке ревизия
// остаётся неизменной, а файл ассета может быть заменён по тому же URL: без ревалидации
// браузер вечно показывал бы старую версию. Поэтому на localhost кэш отдаётся мгновенно,
// а свежесть проверяется в фоне и применяется со следующего запуска страницы.
const DEV_REVALIDATE_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const REVALIDATE_STALE_ASSETS = DEV_REVALIDATE_HOSTS.has(self.location.hostname);
const pendingRevalidations = new Map();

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

function putIfCacheable(cache, request, response) {
    const cacheControl = response.headers.get("cache-control") || "";
    if (!response.ok || response.status === 206 || /no-store/i.test(cacheControl)) {
        return Promise.resolve();
    }
    return cache.put(request, response.clone()).catch((error) => {
        console.warn("[Soulmine SW] Ассет не сохранён в Cache Storage.", request.url, error);
    });
}

// Условный запрос: сервер отвечает 304 по ETag, тело качается только при реальной замене файла.
function revalidateInBackground(cache, request) {
    const key = request.url;
    const active = pendingRevalidations.get(key);
    if (active) return active;

    const task = fetch(request, { cache: "no-cache" })
        .then((response) => putIfCacheable(cache, request, response))
        .catch(() => undefined)
        .then(() => {
            pendingRevalidations.delete(key);
        });
    pendingRevalidations.set(key, task);
    return task;
}

async function respondFromCache(request) {
    const cache = await caches.open(SOULMINE_ASSET_CACHE);
    const cached = await cache.match(request);
    if (cached) {
        return {
            response: cached,
            cacheWrite: REVALIDATE_STALE_ASSETS
                ? revalidateInBackground(cache, request)
                : Promise.resolve(),
        };
    }

    const response = await fetch(request);
    return { response, cacheWrite: putIfCacheable(cache, request, response) };
}

self.addEventListener("fetch", (event) => {
    if (!isCacheableAsset(event.request)) return;
    const operation = respondFromCache(event.request);
    event.respondWith(operation.then(({ response }) => response));
    event.waitUntil(operation.then(({ cacheWrite }) => cacheWrite).catch(() => undefined));
});
