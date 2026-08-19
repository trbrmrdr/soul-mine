(function installSoulmineLoader(global) {
    "use strict";

    var releasePolicy = Object.freeze(/* SOULMINE_RELEASE_POLICY_START */ {
        "schemaVersion": 1,
        "releaseId": "bootstrap",
        "generatedAt": null,
        "assetCacheRevision": "v1",
        "settingsRevision": "v1"
    } /* SOULMINE_RELEASE_POLICY_END */);
    global.__SOULMINE_RELEASE__ = releasePolicy;

    if (global.SoulmineLoader) return;

    var pageWasLoaded = document.readyState === "complete";
    var state = {
        activeRequests: new Map(),
        abandonedRequests: [],
        criticalTasks: new Map(),
        manualTasks: new Map(),
        requestSequence: 0,
        requestsStarted: 0,
        requestsFinished: 0,
        batchStarted: pageWasLoaded ? 0 : 1,
        batchFinished: 0,
        transferredBytes: 0,
        cacheHits: 0,
        progress: 0,
        pageLoaded: pageWasLoaded,
        initialReady: false,
        lastResource: "",
        compactTimer: 0,
        hideTimer: 0,
        cacheStatus: "проверка",
        assetCachePolicy: null,
    };

    var layer = document.createElement("div");
    layer.id = "soulmine-loader-layer";
    layer.dataset.state = "critical";
    layer.dataset.active = "false";
    layer.innerHTML = [
        '<div class="soulmine-loader-card">',
        '  <div class="soulmine-loader-visual">',
        '    <svg class="soulmine-loader-mark" viewBox="0 0 220 92" role="progressbar" aria-label="Загрузка" aria-valuemin="0" aria-valuemax="100" aria-valuenow="6">',
        '      <path class="soulmine-loader-track" pathLength="100" d="M110 46 C83 4 31 10 31 46 C31 82 83 88 110 46 C137 4 189 10 189 46 C189 82 137 88 110 46 Z"></path>',
        '      <path class="soulmine-loader-progress" pathLength="100" d="M110 46 C83 4 31 10 31 46 C31 82 83 88 110 46 C137 4 189 10 189 46 C189 82 137 88 110 46 Z"></path>',
        "    </svg>",
        '    <span class="soulmine-loader-count" aria-hidden="true"></span>',
        "  </div>",
        '  <ul class="soulmine-loader-resources" aria-label="Активные загрузки"></ul>',
        "</div>",
    ].join("");

    document.documentElement.appendChild(layer);

    var progressPath = layer.querySelector(".soulmine-loader-progress");
    var progressSvg = layer.querySelector(".soulmine-loader-mark");
    var countNode = layer.querySelector(".soulmine-loader-count");
    var resourcesNode = layer.querySelector(".soulmine-loader-resources");

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function setProgress(value, allowDecrease) {
        var next = clamp(Number(value) || 0, 0, 1);
        state.progress = allowDecrease ? next : Math.max(state.progress, next);
        var filled = state.progress * 100;
        var empty = Math.max(0.01, 100 - filled);
        progressPath.style.strokeDasharray = filled.toFixed(2) + " " + empty.toFixed(2);
        progressPath.style.strokeDashoffset = state.progress >= 0.999
            ? "0"
            : String(-filled * 0.35);
        progressSvg.setAttribute("aria-valuenow", String(Math.round(state.progress * 100)));
    }

    function getActiveCount() {
        return state.activeRequests.size
            + state.criticalTasks.size
            + state.manualTasks.size
            + (state.pageLoaded ? 0 : 1);
    }

    // Имя для плашки. Последнего сегмента мало: `lod0.glb` и `albedo.png`
    // встречаются у десятка объектов, а числовой сегмент вообще ничего не
    // говорит. Поэтому берём папку и файл — «white-oak/lod0.glb».
    function cleanResourceName(value) {
        if (!value) return "resource";
        var raw = String(value);
        // Метка задачи приложения («World generation 3/12») — не URL, не режем.
        if (/\s/.test(raw)) return raw.slice(0, 64);
        try {
            var url = new URL(raw, global.location.href);
            var parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
            if (parts.length === 0) return url.hostname.slice(0, 64);
            return parts.slice(-2).join("/").slice(0, 64);
        } catch (_error) {
            var tail = raw.split("?")[0].split("/").filter(Boolean).slice(-2).join("/");
            return tail.slice(0, 64) || "resource";
        }
    }

    function renderActiveResources() {
        var names = [];
        state.criticalTasks.forEach(function addCriticalName(value) {
            names.push(cleanResourceName(value.label));
        });
        state.activeRequests.forEach(function addRequestName(value) {
            names.push(cleanResourceName(value));
        });
        state.manualTasks.forEach(function addTaskName(value) {
            names.push(cleanResourceName(value.label));
        });

        var uniqueNames = names.filter(function keepUnique(name, index, source) {
            return source.indexOf(name) === index;
        });
        var maxVisible = 3;
        resourcesNode.textContent = "";
        uniqueNames.slice(0, maxVisible).forEach(function appendResource(name) {
            var item = document.createElement("li");
            item.textContent = name;
            item.title = name;
            resourcesNode.appendChild(item);
        });
        if (uniqueNames.length > maxVisible) {
            var remainder = document.createElement("li");
            remainder.className = "soulmine-loader-resources-more";
            remainder.textContent = "+" + (uniqueNames.length - maxVisible);
            resourcesNode.appendChild(remainder);
        }
    }

    function resetBatch() {
        state.batchStarted = 0;
        state.batchFinished = 0;
        state.transferredBytes = 0;
        state.cacheHits = 0;
        setProgress(0, true);
    }

    function getKnownBatchProgress() {
        if (state.batchStarted <= 0) return getActiveCount() > 0 ? 0 : 1;
        var partial = 0;
        state.criticalTasks.forEach(function addCriticalProgress(task) {
            partial += clamp(Number(task.progress) || 0, 0, 1);
        });
        state.manualTasks.forEach(function addManualProgress(task) {
            partial += clamp(Number(task.progress) || 0, 0, 1);
        });
        return clamp((state.batchFinished + partial) / state.batchStarted, 0, 1);
    }

    function hideCompactSoon() {
        global.clearTimeout(state.hideTimer);
        setProgress(1);
        state.hideTimer = global.setTimeout(function hideCompact() {
            state.hideTimer = 0;
            if (getActiveCount() === 0) {
                layer.dataset.active = "false";
                layer.dataset.state = "ready";
            }
        }, 520);
    }

    function enterCompactMode() {
        if (state.criticalTasks.size > 0) return;
        if (state.initialReady) return;
        global.clearTimeout(state.compactTimer);
        state.compactTimer = 0;
        state.initialReady = true;
        layer.dataset.state = "compact";
        updateUi();
    }

    function scheduleCompactMode() {
        if (state.initialReady || state.compactTimer) return;
        state.compactTimer = global.setTimeout(enterCompactMode, 160);
        if (typeof global.requestAnimationFrame === "function") {
            global.requestAnimationFrame(function afterPageFrame() {
                global.requestAnimationFrame(enterCompactMode);
            });
        }
    }

    function updateUi() {
        var active = getActiveCount();
        layer.dataset.active = active > 0 ? "true" : "false";
        countNode.textContent = active > 99 ? "99+" : String(active || "");
        renderActiveResources();

        if (state.criticalTasks.size > 0) {
            global.clearTimeout(state.compactTimer);
            state.compactTimer = 0;
            global.clearTimeout(state.hideTimer);
            state.hideTimer = 0;
            layer.dataset.state = "critical";
            setProgress(getKnownBatchProgress());
            return;
        }

        if (!state.initialReady) {
            setProgress(getKnownBatchProgress());
            scheduleCompactMode();
            return;
        }

        if (active > 0) {
            global.clearTimeout(state.hideTimer);
            state.hideTimer = 0;
            layer.dataset.state = "compact";
            setProgress(getKnownBatchProgress());
        } else {
            hideCompactSoon();
        }
    }

    // Запрос считается завершённым только когда прочитано тело ответа. Код,
    // который сделал fetch и тело не прочитал (проверил response.ok и забыл,
    // или ответ так и не пришёл), навсегда оставлял бы +1 на бэдже — со
    // стороны это выглядит как бесконечная загрузка. Сторож закрывает такие
    // запросы и называет их в консоли: тихо висеть они больше не могут.
    var REQUEST_WATCHDOG_MS = 30000;

    function beginRequest(resource) {
        if (state.initialReady && getActiveCount() === 0) {
            resetBatch();
        }
        var id = ++state.requestSequence;
        var name = resource || "ресурсы мира";
        state.requestsStarted += 1;
        state.batchStarted += 1;
        state.lastResource = resource || state.lastResource;
        state.activeRequests.set(id, name);
        updateUi();

        var finished = false;
        var finishRequest = function finishRequest() {
            if (finished) return;
            finished = true;
            global.clearTimeout(watchdog);
            state.activeRequests.delete(id);
            state.requestsFinished += 1;
            state.batchFinished += 1;
            updateUi();
        };

        var watchdog = global.setTimeout(function abandonRequest() {
            if (finished) return;
            state.abandonedRequests.push({ resource: name, at: Date.now() });
            if (state.abandonedRequests.length > 20) state.abandonedRequests.shift();
            console.warn(
                "[Soulmine Loader] Запрос не завершился за "
                + Math.round(REQUEST_WATCHDOG_MS / 1000) + " с и снят со счётчика: "
                + name
                + ". Обычная причина — тело ответа никто не прочитал.",
            );
            finishRequest();
        }, REQUEST_WATCHDOG_MS);
        if (typeof watchdog === "object" && watchdog && typeof watchdog.unref === "function") {
            watchdog.unref();
        }

        return finishRequest;
    }

    function getRequestUrl(input) {
        if (typeof input === "string") return input;
        if (input && typeof input.url === "string") return input.url;
        return "ресурсы мира";
    }

    function installFetchTracking() {
        if (typeof global.fetch !== "function") return;
        var nativeFetch = global.fetch;

        function trackResponseBody(response, finish) {
            if (!response || !response.body) {
                finish();
                return response;
            }

            var bodyStarted = false;
            var fallbackTimer = global.setTimeout(function finishUnusedBody() {
                if (!bodyStarted) finish();
            }, 1200);

            function markBodyStarted() {
                bodyStarted = true;
                global.clearTimeout(fallbackTimer);
            }

            ["arrayBuffer", "blob", "formData", "json", "text"].forEach(function wrapBodyMethod(method) {
                if (typeof response[method] !== "function") return;
                var nativeMethod = response[method];
                try {
                    response[method] = function trackedBodyMethod() {
                        markBodyStarted();
                        var bodyPromise;
                        try {
                            bodyPromise = nativeMethod.apply(this, arguments);
                        } catch (error) {
                            finish();
                            throw error;
                        }
                        return Promise.resolve(bodyPromise).then(
                            function bodyResolved(value) {
                                finish();
                                return value;
                            },
                            function bodyRejected(error) {
                                finish();
                                throw error;
                            },
                        );
                    };
                } catch (_error) {
                    // Если Response не расширяемый, остаётся tracking ReadableStream.
                }
            });

            var body = response.body;
            if (body && typeof body.getReader === "function") {
                var nativeGetReader = body.getReader;
                try {
                    body.getReader = function trackedGetReader() {
                        markBodyStarted();
                        var reader = nativeGetReader.apply(this, arguments);
                        var nativeRead = reader.read;
                        var nativeCancel = reader.cancel;
                        return new Proxy(reader, {
                            get: function getReaderMember(target, property) {
                                if (property === "read") {
                                    return function trackedRead() {
                                        var readPromise;
                                        try {
                                            readPromise = nativeRead.apply(target, arguments);
                                        } catch (error) {
                                            finish();
                                            throw error;
                                        }
                                        return Promise.resolve(readPromise).then(
                                            function chunkRead(result) {
                                                if (result && result.done) finish();
                                                return result;
                                            },
                                            function chunkFailed(error) {
                                                finish();
                                                throw error;
                                            },
                                        );
                                    };
                                }
                                if (property === "cancel" && typeof nativeCancel === "function") {
                                    return function trackedCancel() {
                                        finish();
                                        return nativeCancel.apply(target, arguments);
                                    };
                                }
                                var value = Reflect.get(target, property, target);
                                return typeof value === "function" ? value.bind(target) : value;
                            },
                        });
                    };
                } catch (_error) {
                    // Fallback завершит запрос, если поток нельзя обернуть.
                }
            }

            return response;
        }

        global.fetch = function trackedFetch(input) {
            var finish = beginRequest(getRequestUrl(input));
            var result;
            try {
                result = nativeFetch.apply(this, arguments);
            } catch (error) {
                finish();
                throw error;
            }
            return Promise.resolve(result).then(
                function fetchResolved(response) {
                    return trackResponseBody(response, finish);
                },
                function fetchRejected(error) {
                    finish();
                    throw error;
                },
            );
        };
    }

    function installXhrTracking() {
        if (!global.XMLHttpRequest) return;
        var prototype = global.XMLHttpRequest.prototype;
        var nativeOpen = prototype.open;
        var nativeSend = prototype.send;
        var requestUrls = new WeakMap();

        prototype.open = function trackedOpen(_method, url) {
            requestUrls.set(this, String(url || "ресурсы мира"));
            return nativeOpen.apply(this, arguments);
        };

        prototype.send = function trackedSend() {
            var finish = beginRequest(requestUrls.get(this));
            this.addEventListener("loadend", finish, { once: true });
            try {
                return nativeSend.apply(this, arguments);
            } catch (error) {
                finish();
                throw error;
            }
        };
    }

    function installImageTracking() {
        if (!global.HTMLImageElement) return;
        var prototype = global.HTMLImageElement.prototype;
        var descriptor = Object.getOwnPropertyDescriptor(prototype, "src");
        if (!descriptor || typeof descriptor.set !== "function") return;
        var activeImages = new WeakMap();

        try {
            Object.defineProperty(prototype, "src", {
                configurable: descriptor.configurable,
                enumerable: descriptor.enumerable,
                get: descriptor.get,
                set: function trackedImageSource(value) {
                    var source = String(value || "");
                    var previousFinish = activeImages.get(this);
                    if (previousFinish) {
                        activeImages.delete(this);
                        previousFinish();
                    }

                    var shouldTrack = source && !/^(?:data:|blob:)/i.test(source);
                    var finish = shouldTrack ? beginRequest(source) : function noop() {};
                    var image = this;
                    var complete = function completeImageRequest() {
                        if (activeImages.get(image) === finish) activeImages.delete(image);
                        finish();
                    };

                    if (shouldTrack) {
                        activeImages.set(image, finish);
                        image.addEventListener("load", complete, { once: true });
                        image.addEventListener("error", complete, { once: true });
                    }

                    try {
                        descriptor.set.call(image, value);
                    } catch (error) {
                        complete();
                        throw error;
                    }
                },
            });
        } catch (_error) {
            // Браузер продолжит учитывать fetch/XHR, если src нельзя обернуть.
        }
    }

    function installResourceMetrics() {
        if (typeof global.PerformanceObserver !== "function") return;
        try {
            var observer = new global.PerformanceObserver(function observeResources(list) {
                list.getEntries().forEach(function addResourceMetric(entry) {
                    if (entry.entryType !== "resource") return;
                    state.lastResource = entry.name || state.lastResource;
                    if (entry.transferSize > 0) state.transferredBytes += entry.transferSize;
                    else if (entry.decodedBodySize > 0) state.cacheHits += 1;
                    if (state.initialReady && getActiveCount() > 0) updateUi();
                });
            });
            observer.observe({ type: "resource", buffered: true });
        } catch (_error) {
            // Старые браузеры продолжат работать без метрики размера.
        }
    }

    function canRegisterServiceWorker() {
        if (!("serviceWorker" in navigator)) return false;
        if (global.isSecureContext) return true;
        return ["localhost", "127.0.0.1", "::1"].indexOf(global.location.hostname) >= 0;
    }

    function clearSoulmineAssetCaches() {
        if (!("caches" in global)) return Promise.resolve(0);
        return global.caches.keys().then(function removeSoulmineCaches(keys) {
            var matching = keys.filter(function isSoulmineCache(key) {
                return key.indexOf("soulmine-assets-") === 0;
            });
            return Promise.all(matching.map(function removeCache(key) {
                return global.caches.delete(key);
            })).then(function removed(results) {
                return results.filter(Boolean).length;
            });
        });
    }

    function readAppliedAssetRevision() {
        try {
            return global.localStorage.getItem("soulmine.release.assetCacheRevision");
        } catch (_error) {
            return null;
        }
    }

    function rememberAppliedAssetRevision() {
        try {
            global.localStorage.setItem(
                "soulmine.release.assetCacheRevision",
                releasePolicy.assetCacheRevision,
            );
        } catch (_error) {
            // Service Worker всё равно удалит старые namespace при активации.
        }
    }

    function applyAssetCachePolicy() {
        if (readAppliedAssetRevision() === releasePolicy.assetCacheRevision) {
            return Promise.resolve(0);
        }
        return clearSoulmineAssetCaches().then(function assetCachesCleared(count) {
            rememberAppliedAssetRevision();
            if (count > 0) {
                console.info("[Soulmine Loader] Удалены старые кэши ассетов:", count);
            }
            return count;
        });
    }

    function registerAssetCache() {
        if (!canRegisterServiceWorker()) {
            state.cacheStatus = "http-cache";
            console.info("[Soulmine Loader] Service Worker недоступен в LAN по HTTP; остаётся обычный HTTP-кэш с ETag.");
            return;
        }

        state.cacheStatus = "регистрация";
        state.assetCachePolicy = applyAssetCachePolicy();
        state.assetCachePolicy.then(function registerCurrentWorker() {
            return navigator.serviceWorker.register("/soulmine-sw.js", {
                scope: "/",
                updateViaCache: "none",
            });
        }).then(
            function registered(registration) {
                state.cacheStatus = "service-worker";
                console.info("[Soulmine Loader] Кэш ассетов Service Worker подключён.");
                registration.update().catch(function updateFailed(error) {
                    console.warn("[Soulmine Loader] Не удалось проверить новую политику кэша ассетов.", error);
                });
            },
            function registrationFailed(error) {
                state.cacheStatus = "ошибка";
                console.warn("[Soulmine Loader] Не удалось подключить кэш ассетов Service Worker.", error);
            },
        );
    }

    function startManualTask(id, label, progress) {
        if (state.initialReady && getActiveCount() === 0) {
            resetBatch();
        }
        var key = String(id || "background");
        var previous = state.manualTasks.get(key);
        var isNewTask = !previous;
        state.manualTasks.set(key, {
            label: label || (previous && previous.label) || key,
            progress: Number.isFinite(progress)
                ? clamp(progress, 0, 1)
                : (previous && previous.progress) || 0,
        });
        if (isNewTask) state.batchStarted += 1;
        state.lastResource = label || key;
        updateUi();
        return key;
    }

    function finishManualTask(id) {
        var removed = state.manualTasks.delete(String(id || "background"));
        if (removed) state.batchFinished += 1;
        updateUi();
    }

    function startCriticalTask(id, label, progress) {
        if (state.criticalTasks.size === 0 && state.initialReady) {
            if (getActiveCount() === 0) resetBatch();
            state.initialReady = false;
        }
        var key = String(id || "critical");
        var previous = state.criticalTasks.get(key);
        var isNewTask = !previous;
        state.criticalTasks.set(key, {
            label: label || (previous && previous.label) || key,
            progress: Number.isFinite(progress)
                ? clamp(progress, 0, 1)
                : (previous && previous.progress) || 0,
        });
        if (isNewTask) state.batchStarted += 1;
        state.lastResource = label || key;
        updateUi();
        return key;
    }

    function finishCriticalTask(id) {
        var removed = state.criticalTasks.delete(String(id || "critical"));
        if (removed) state.batchFinished += 1;
        if (state.criticalTasks.size === 0) {
            enterCompactMode();
            return;
        }
        updateUi();
    }

    global.SoulmineLoader = {
        criticalStart: startCriticalTask,
        criticalProgress: function criticalProgress(id, label, value) {
            startCriticalTask(id, label, value);
        },
        criticalDone: finishCriticalTask,
        hold: startManualTask,
        release: finishManualTask,
        backgroundStart: startManualTask,
        backgroundProgress: function backgroundProgress(id, label, value) {
            startManualTask(id, label, value);
        },
        backgroundDone: finishManualTask,
        progress: function progress(value, label) {
            if (label) state.lastResource = label;
            setProgress(value);
        },
        ready: enterCompactMode,
        fail: function fail() {
            global.clearTimeout(state.compactTimer);
            global.clearTimeout(state.hideTimer);
            state.initialReady = true;
            layer.dataset.active = "true";
            layer.dataset.state = "error";
            countNode.textContent = "!";
        },
        clearAssetCache: function clearAssetCache() {
            return clearSoulmineAssetCaches();
        },
        getStatus: function getStatus() {
            return {
                active: getActiveCount(),
                // Что именно висит прямо сейчас. Раньше это можно было узнать
                // только по плашке, где помещалось три имени из любого числа.
                pending: [].concat(
                    Array.from(state.criticalTasks.values(), function criticalName(task) {
                        return task.label;
                    }),
                    Array.from(state.activeRequests.values()),
                    Array.from(state.manualTasks.values(), function manualName(task) {
                        return task.label;
                    }),
                ),
                abandoned: state.abandonedRequests.slice(),
                requestsStarted: state.requestsStarted,
                requestsFinished: state.requestsFinished,
                transferredBytes: state.transferredBytes,
                cacheHits: state.cacheHits,
                cacheStatus: state.cacheStatus,
                initialReady: state.initialReady,
                critical: state.criticalTasks.size,
                progress: state.progress,
                viewState: layer.dataset.state,
                release: releasePolicy,
            };
        },
    };

    installFetchTracking();
    installXhrTracking();
    installImageTracking();
    installResourceMetrics();
    registerAssetCache();
    setProgress(state.progress);

    global.addEventListener("load", function pageLoadCompleted() {
        if (state.pageLoaded) return;
        state.pageLoaded = true;
        state.batchFinished += 1;
        updateUi();
    }, { once: true });

    global.addEventListener("error", function showScriptLoadError(event) {
        var target = event.target;
        if (target && target.tagName === "SCRIPT" && target.src) {
            global.SoulmineLoader.fail();
        }
    }, true);

    scheduleCompactMode();
})(window);
