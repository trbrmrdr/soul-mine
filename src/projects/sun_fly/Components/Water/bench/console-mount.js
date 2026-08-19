// Монтирование воды в УЖЕ запущенную standalone-сцену SunFly из browser console
// без правки Sun-FlayApp.ts (до регистрации интегратором). Порядок:
//   1) npx webpack --config src/projects/sun_fly/Components/Water/bench/webpack.bench.cjs
//   2) открыть target пользователя (свой browser context / agent_profile), дождаться сцены;
//   3) вставить этот файл целиком в console; затем: __waterBench.stats(), __waterBench.record(5),
//      __waterBench.ab(3), __waterBench.setPreset("storm"), __waterBench.set("debug.enabled", true),
//      __waterBench.unmount().
// `three` не импортируется бандлом: классы собираются из живой сцены (harvest) —
// в бандле dev-сборки конструкторы не минифицированы. Скрипт не пишет в storage.
(function mountWaterBench() {
    const app = window.sunFlyStandaloneApp;
    if (!app) throw new Error("sunFlyStandaloneApp не найден: страница ещё не стартовала?");
    // Uncaught-ошибки в console.log: их видно и без evaluate (read console).
    if (!window.__waterBenchErrorHook) {
        window.__waterBenchErrorHook = true;
        window.addEventListener("error", (e) => {
            console.log("[WaterBench:onerror] " + e.message + " @ " + e.filename + ":" + e.lineno + "\n" + (e.error && e.error.stack || ""));
        });
        window.addEventListener("unhandledrejection", (e) => {
            console.log("[WaterBench:unhandled] " + (e.reason && (e.reason.stack || e.reason.message) || e.reason));
        });
    }
    if (window.__waterBench) {
        console.warn("[WaterBench] уже смонтирован — сначала __waterBench.unmount()");
        return "already mounted";
    }
    // Своя вкладка агента → Dev Reload LOCKED (sessionStorage этой вкладки): чужая
    // успешная пересборка не перезагружает страницу и не теряет монтирование.
    try { sessionStorage.setItem("__soulmine_dev_reload_gate_locked__", "true"); } catch (e) { /* не критично */ }

    // ---- 1. harvest three ------------------------------------------------
    const NEEDED = [
        "Vector2", "Vector3", "Vector4", "Color", "Group", "Mesh", "Object3D",
        "InstancedBufferGeometry", "InstancedBufferAttribute", "BufferGeometry", "BufferAttribute",
        "RawShaderMaterial", "ShaderMaterial", "Material", "LineSegments", "Line", "LineBasicMaterial",
        "Frustum", "Box3", "Matrix4", "Sphere", "Plane", "Camera", "PerspectiveCamera",
    ];
    function harvest(root) {
        const found = {};
        const seen = new WeakSet();
        const queue = [root];
        const depths = [0];
        seen.add(root);
        let head = 0;
        let visited = 0;
        let foundCount = 0;
        const remember = (ctor) => {
            let c = ctor;
            while (c && typeof c === "function" && c.name) {
                if (NEEDED.includes(c.name) && !found[c.name]) { found[c.name] = c; foundCount++; }
                c = Object.getPrototypeOf(c);
            }
        };
        const push = (v, depth) => {
            if (!v || typeof v !== "object" || seen.has(v)) return;
            if (v instanceof Node || v === window || ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return;
            seen.add(v);
            queue.push(v);
            depths.push(depth);
        };
        // Обход в ширину с проверкой seen ДО постановки в очередь: иначе очередь
        // растёт быстрее visited (граф сцены сильно связный) и вешает вкладку.
        while (head < queue.length && visited < 250000 && foundCount < NEEDED.length) {
            const obj = queue[head];
            const depth = depths[head];
            head++;
            visited++;
            if (obj.constructor && obj.constructor !== Object && obj.constructor !== Array) remember(obj.constructor);
            if (depth >= 8) continue;
            if (Array.isArray(obj)) {
                const n = Math.min(obj.length, 128);
                for (let i = 0; i < n; i++) push(obj[i], depth + 1);
                continue;
            }
            if (obj instanceof Map || obj instanceof Set) {
                let i = 0;
                obj.forEach((v) => { if (i++ < 128) push(v, depth + 1); });
                continue;
            }
            let keys;
            try { keys = Object.keys(obj); } catch (e) { continue; }
            const n = Math.min(keys.length, 512);
            for (let k = 0; k < n; k++) {
                let v;
                try { v = obj[keys[k]]; } catch (e) { continue; }
                push(v, depth + 1);
            }
        }
        return { found, visited };
    }
    const { found, visited } = harvest(app);
    const missing = NEEDED.filter((n) => !found[n]);
    console.log("[WaterBench] harvest: visited", visited, "found", Object.keys(found).length, "missing", missing);

    const T = Object.assign({}, found);
    // Константы three (числа): не нужны как классы.
    T.DoubleSide = 2;
    T.FrontSide = 0;
    T.DynamicDrawUsage = 35048;
    // Фолбэки для редко инстанцируемых классов.
    if (!T.Box3 && T.Vector3) {
        T.Box3 = class Box3 {
            constructor() { this.min = new T.Vector3(); this.max = new T.Vector3(); }
        };
    }
    if (!T.Frustum) {
        T.Frustum = class Frustum {
            constructor() { this.planes = []; for (let i = 0; i < 6; i++) this.planes.push([0, 0, 0, 0]); }
            setFromProjectionMatrix(m) {
                const e = m.elements;
                const set = (i, a, b, c, d) => {
                    const l = Math.hypot(a, b, c) || 1;
                    const p = this.planes[i]; p[0] = a / l; p[1] = b / l; p[2] = c / l; p[3] = d / l;
                };
                set(0, e[3] - e[0], e[7] - e[4], e[11] - e[8], e[15] - e[12]);
                set(1, e[3] + e[0], e[7] + e[4], e[11] + e[8], e[15] + e[12]);
                set(2, e[3] + e[1], e[7] + e[5], e[11] + e[9], e[15] + e[13]);
                set(3, e[3] - e[1], e[7] - e[5], e[11] - e[9], e[15] - e[13]);
                set(4, e[3] - e[2], e[7] - e[6], e[11] - e[10], e[15] - e[14]);
                set(5, e[3] + e[2], e[7] + e[6], e[11] + e[10], e[15] + e[14]);
                return this;
            }
            intersectsBox(box) {
                for (let i = 0; i < 6; i++) {
                    const p = this.planes[i];
                    const x = p[0] > 0 ? box.max.x : box.min.x;
                    const y = p[1] > 0 ? box.max.y : box.min.y;
                    const z = p[2] > 0 ? box.max.z : box.min.z;
                    if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
                }
                return true;
            }
        };
        console.warn("[WaterBench] Frustum не найден в сцене — используется fallback-реализация");
    }
    if (!T.LineSegments) {
        if (T.Line) {
            T.LineSegments = class LineSegments extends T.Line {
                constructor(g, m) { super(g, m); this.isLineSegments = true; this.type = "LineSegments"; }
            };
        } else {
            T.LineSegments = class LineSegments extends T.Group {
                constructor() { super(); this.material = { dispose() {} }; }
            };
            console.warn("[WaterBench] LineSegments/Line не найдены — D-контуры не рисуются");
        }
    }
    if (!T.LineBasicMaterial) {
        T.LineBasicMaterial = T.Material
            ? class LineBasicMaterial extends T.Material {
                constructor(p) { super(); this.isLineBasicMaterial = true; this.type = "LineBasicMaterial"; this.color = new T.Color(0xffffff); this.linewidth = 1; this.fog = false; this.setValues && this.setValues(p || {}); }
            }
            : class LineBasicMaterial { constructor() {} dispose() {} };
    }
    window.__WATER_BENCH_THREE__ = T;

    // ---- 2. load bundle & mount -----------------------------------------
    const state = {
        app,
        T,
        water: null,
        elapsed: 0,
        frames: [],
        recording: null,
        last: null,
        lastFrame: { calls: 0, triangles: 0 },
        origBefore: null,
        // window.__WATER_BENCH_AUTO__ = ["calm_lake", ...] до инъекции → серия стартует сама.
        autoOnMount: window.__WATER_BENCH_AUTO__ || null,
        // window.__WATER_BENCH_SHOT_AT__ = 8 → через 8 с после монтирования снимок в console.
        shotAt: typeof window.__WATER_BENCH_SHOT_AT__ === "number" ? window.__WATER_BENCH_SHOT_AT__ : null,
    };
    window.__waterBench = state;

    const script = document.createElement("script");
    script.src = "/agent-profiles/claude-water-bench.js?v=" + Date.now();
    script.onerror = () => console.error("[WaterBench] не удалось загрузить /agent-profiles/claude-water-bench.js — собран ли bench-бандл?");
    script.onload = () => {
        const B = window.__WATER_BENCH__;
        const config = B.createWaterConfigDefaults();
        config.enabled = true;
        // Профилировщик включает autoRun/ab на время замера: его sync-опрос query
        // (пусть и ограниченный) не должен работать фоном постоянно.
        config.debug.profiler = false;
        // window.__WATER_BENCH_CONFIG__ = { surface: { radius_tiles: 4 }, ... } — патч
        // поверх дефолтов (рекурсивно, как agent-profile), до инъекции скрипта.
        (function patch(target, src) {
            if (!src || typeof src !== "object") return;
            for (const key of Object.keys(src)) {
                const v = src[key];
                if (v && typeof v === "object" && !Array.isArray(v) && target[key] && typeof target[key] === "object") patch(target[key], v);
                else target[key] = v;
            }
        })(config, window.__WATER_BENCH_CONFIG__);
        const water = new B.Water({
            config,
            world: app.morph_mesh ? B.createMorphMeshWaterWorldContext(app.morph_mesh) : null,
            contact: app.hero ? B.createHeroWaterContactContext(app.hero) : null,
            wind: app.worldWind ? B.createWorldWindWaterContext(app.worldWind) : null,
            light: app.cloudField ? B.createCloudFieldWaterLightContext(app.cloudField) : null,
        });
        app.mainGroup.add(water);
        state.water = water;
        state.B = B;
        const renderer = app.webGLRenderer;
        renderer.info.autoReset = false;
        state.origBefore = app.beforeMainSceneRender;
        // Hook: после всех update владельцев, перед основным render — как в проекте.
        app.beforeMainSceneRender = function (camera) {
            try {
                state.hookBody(camera);
            } catch (e) {
                // Исключение в hook не должно ронять render loop приложения.
                if (!state.hookError) {
                    state.hookError = String(e && e.stack || e);
                    console.log("[WaterBench:error] hook: " + state.hookError);
                }
            }
            return state.origBefore.call(this, camera);
        };
        state.hookBody = function (camera) {
            const dt = Math.max(0, Math.min(0.1, Number(app.delta) || 0));
            state.elapsed += dt;
            // Heartbeat раз в 10 с: жив ли loop и что видит вода (читается из console).
            const beat = Math.floor(state.elapsed / 10);
            if (beat !== state.lastBeat) {
                state.lastBeat = beat;
                const r = water.runtimeState;
                const p = water.profiler.state;
                console.log("[WaterBench:beat] t=" + Math.round(state.elapsed) + " tiles=" + r.tiles_visible + "/" + r.tiles_total
                    + " cov=" + r.tiles_coverage_culled + " fr=" + r.tiles_frustum_culled + " pend=" + r.tiles_pending
                    + " tri=" + r.triangles + " gpu=" + p.gpu_ms.toFixed(3) + " last=" + p.gpu_last_ms.toFixed(3)
                    + " cpu=" + p.cpu_update_ms.toFixed(3) + "/" + p.cpu_cull_ms.toFixed(3)
                    + " p50=" + p.frame_p50_ms.toFixed(1) + " p95=" + p.frame_p95_ms.toFixed(1)
                    + " calls=" + state.lastFrame.calls + " src=" + r.height_source + " wake=" + r.wake_points + " contact=" + r.contact_source);
            }
            state.lastFrame.calls = renderer.info.render.calls;
            state.lastFrame.triangles = renderer.info.render.triangles;
            renderer.info.reset();
            if (state.recording) {
                state.recording.samples.push(dt * 1000);
                state.recording.left -= dt;
                if (state.recording.left <= 0) {
                    const s = Float64Array.from(state.recording.samples).sort();
                    const pct = (p) => s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
                    const mean = s.reduce((a, b) => a + b, 0) / Math.max(1, s.length);
                    state.last = {
                        label: state.recording.label,
                        frames: s.length,
                        p50: +pct(0.5).toFixed(2),
                        p95: +pct(0.95).toFixed(2),
                        mean: +mean.toFixed(2),
                        fps: +(1000 / mean).toFixed(1),
                        calls: state.lastFrame.calls,
                        triangles: state.lastFrame.triangles,
                        gpu_ms: +Number(water.profiler.state.gpu_ms).toFixed(3),
                        tiles: water.runtimeState.tiles_visible,
                        cpu_update_ms: +Number(water.profiler.state.cpu_update_ms).toFixed(3),
                        cpu_cull_ms: +Number(water.profiler.state.cpu_cull_ms).toFixed(3),
                    };
                    state.results = state.results || [];
                    state.results.push(state.last);
                    console.log("[WaterBench] record done", JSON.stringify(state.last));
                    state.recording = null;
                }
            }
            if (state.auto) state.autoStep(dt);
            if (state.shotAt != null && state.elapsed >= state.shotAt) {
                state.shotAt = null;
                // Снимок основного кадра (readBuffer композера) через кадр после
                // рендера — вне hook, чтобы не читать буфер до RenderPass.
                setTimeout(() => state.shotMain(0.5, 800, true), 0);
            }
            water.update(dt, state.elapsed);
        };
        // Скрытый pane браузера даёт viewport 0×0 → canvas 1×1 и FOV ≈ 0.07°:
        // любые замеры бессмысленны. После resize viewport (инструментом браузера
        // или окном) вызвать __waterBench.resize().
        state.resize = () => {
            if (typeof app.onWindowResize === "function") app.onWindowResize();
            const c = renderer.domElement;
            return { canvas: [c.width, c.height], inner: [window.innerWidth, window.innerHeight], fov: app.camera && app.camera.fov };
        };
        if (window.innerWidth < 64 || window.innerHeight < 64) {
            console.warn("[WaterBench] viewport " + window.innerWidth + "×" + window.innerHeight + ": pane скрыт, canvas вырожден — замеры невалидны до resize");
        }
        console.log("[WaterBench] mounted; world:", water.runtimeState.world_source, "canvas", renderer.domElement.width + "×" + renderer.domElement.height);
        if (state.autoOnMount) state.autoRun(state.autoOnMount);
    };
    document.head.appendChild(script);

    // ---- 2b. автоматическая серия замеров -----------------------------------
    // Одна команда __waterBench.autoRun() → результаты строками
    // `[WaterBench:result] {...}` в console и в state.results (не зависит от
    // отзывчивости evaluate под нагрузкой). Каждая фаза: warmup 1.5 с, затем
    // окно замера: p50/p95 JS-кадра, GPU всего кадра (timer query, вода без
    // своих query), затем GPU самой воды (её query). Порядок: baseline (вода
    // скрыта) → пресеты.
    state.autoRun = (presets, seconds) => {
        state.auto = {
            presets: presets || ["calm_lake", "perf_min", "storm"],
            seconds: seconds || 4,
            phase: "warmup",
            index: -1,
            left: 1.5,
            samples: [],
            waterGpu: [],
        };
        state.results = [];
        state.water.config.enabled = false;
        state.water.applyConfig();
        console.log("[WaterBench] autoRun start", JSON.stringify(state.auto.presets));
        return "autoRun started";
    };
    state.autoStep = (dt) => {
        const a = state.auto;
        const water = state.water;
        const ms = dt * 1000;
        a.left -= dt;
        const label = a.index < 0 ? "baseline (вода скрыта)" : a.presets[a.index];
        if (a.phase === "warmup") {
            if (a.left <= 0) {
                a.phase = "frame";
                a.left = a.seconds;
                a.samples.length = 0;
                water.profiler.enabled = false;
                state.frameGpuStart();
            }
            return;
        }
        if (a.phase === "frame") {
            if (ms > 0) a.samples.push(ms);
            if (a.left <= 0) {
                const s = Float64Array.from(a.samples).sort();
                const pct = (p) => s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : 0;
                const gpu = state.frameGpuStop();
                a.partial = {
                    label,
                    frames: s.length,
                    frame_p50: +pct(0.5).toFixed(2),
                    frame_p95: +pct(0.95).toFixed(2),
                    frame_gpu_p50: gpu.p50,
                    frame_gpu_p95: gpu.p95,
                    frame_gpu_frames: gpu.frames,
                    calls: state.lastFrame.calls,
                    triangles: state.lastFrame.triangles,
                    tiles_visible: water.runtimeState.tiles_visible,
                    tiles_coverage_culled: water.runtimeState.tiles_coverage_culled,
                    tiles_frustum_culled: water.runtimeState.tiles_frustum_culled,
                    water_triangles: water.runtimeState.triangles,
                };
                if (a.index < 0) {
                    a.partial.water_gpu_p50 = 0;
                    a.partial.water_gpu_p95 = 0;
                    state.results.push(a.partial);
                    console.log("[WaterBench:result] " + JSON.stringify(a.partial));
                    a.phase = "next";
                } else {
                    a.phase = "water";
                    a.left = Math.max(2, a.seconds * 0.6);
                    a.waterGpu.length = 0;
                    water.profiler.enabled = true;
                }
            }
            return;
        }
        if (a.phase === "water") {
            const last = water.profiler.state.gpu_last_ms;
            if (last > 0 && a.waterGpu[a.waterGpu.length - 1] !== last) a.waterGpu.push(last);
            if (a.left <= 0) {
                const s = Float64Array.from(a.waterGpu).sort();
                const pct = (p) => s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : 0;
                a.partial.water_gpu_p50 = +pct(0.5).toFixed(3);
                a.partial.water_gpu_p95 = +pct(0.95).toFixed(3);
                a.partial.water_gpu_samples = s.length;
                a.partial.cpu_update_ms = +Number(water.profiler.state.cpu_update_ms).toFixed(3);
                a.partial.cpu_cull_ms = +Number(water.profiler.state.cpu_cull_ms).toFixed(3);
                state.results.push(a.partial);
                console.log("[WaterBench:result] " + JSON.stringify(a.partial));
                a.phase = "next";
            }
            return;
        }
        if (a.phase === "next") {
            a.index++;
            if (a.index >= a.presets.length) {
                console.log("[WaterBench] autoRun done: " + state.results.length + " результатов");
                state.auto = null;
                water.profiler.enabled = false;
                return;
            }
            state.B.applyWaterPreset(water.config, a.presets[a.index]);
            water.config.enabled = true;
            water.applyConfig();
            a.phase = "warmup";
            a.left = 1.5;
        }
    };

    // ---- 3. helpers ------------------------------------------------------
    state.stats = () => ({
        runtime: Object.assign({}, state.water.runtimeState),
        profiler: Object.assign({}, state.water.profiler.state),
        frame: Object.assign({}, state.lastFrame),
    });
    state.record = (seconds, label) => {
        state.recording = { left: seconds || 5, samples: [], label: label || "" };
        return "recording " + (seconds || 5) + "s";
    };
    state.ab = (seconds) => { state.water.measureAb(seconds || 3); return "ab started"; };
    state.setPreset = (name) => { state.B.applyWaterPreset(state.water.config, name); state.water.applyConfig(); return state.water.config.preset; };
    state.set = (path, value) => {
        const parts = path.split(".");
        let o = state.water.config;
        for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
        o[parts[parts.length - 1]] = value;
        state.water.applyConfig();
        return path + " = " + JSON.stringify(value);
    };
    state.setEnabled = (on) => { state.water.config.enabled = !!on; state.water.applyConfig(); return state.water.config.enabled; };
    // Обёртка composer.render: (а) снимок canvas сразу после рендера (буфер ещё
    // не очищен) для headless-проверки, когда pane браузера не компонует кадры;
    // (б) GPU-время всего кадра (все проходы композера) timer query — работает
    // только когда собственные query воды выключены (одновременно активна одна).
    state.frameGpu = { enabled: false, ms: 0, last: 0, samples: [], pending: [], ext: null, gl: null };
    (function wrapComposer() {
        const composer = app.composer;
        if (!composer) return;
        const orig = composer.render.bind(composer);
        state.origComposerRender = orig;
        const gl = app.webGLRenderer.getContext();
        const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        state.frameGpu.ext = ext;
        state.frameGpu.gl = gl;
        composer.render = function (dt) {
            const fg = state.frameGpu;
            let q = null;
            if (fg.enabled && ext && !(state.water && state.water.profiler.enabled)) {
                // Опрос только самых старых query (sync round-trip в GPU-процесс):
                // останавливаемся на первой неготовой, не более 6 за кадр.
                let resolved = 0;
                while (fg.pending.length > 0 && resolved < 6) {
                    const item = fg.pending[0];
                    if (!gl.getQueryParameter(item, gl.QUERY_RESULT_AVAILABLE)) break;
                    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
                    if (!disjoint) {
                        const ms = Number(gl.getQueryParameter(item, gl.QUERY_RESULT)) / 1e6;
                        fg.last = ms;
                        fg.ms += (ms - fg.ms) * 0.1;
                        if (fg.samples.length < 4000) fg.samples.push(ms);
                    }
                    gl.deleteQuery(item);
                    fg.pending.shift();
                    resolved++;
                }
                if (fg.pending.length < 32) {
                    q = gl.createQuery();
                    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
                }
            }
            const out = orig(dt);
            if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush(); fg.pending.push(q); }
            if (state.shotPending) {
                state.shotPending = false;
                try {
                    // Снимок через собственный FBO + readPixels: drawing buffer скрытого
                    // pane не читается (toDataURL на WebGL canvas блокирует вкладку).
                    const renderer = app.webGLRenderer;
                    const RT = composer.renderTarget1.constructor;
                    const w = state.shotWidth || 640;
                    const h = Math.round(w * renderer.domElement.height / Math.max(1, renderer.domElement.width));
                    const rt = new RT(w, h, { depthBuffer: true, stencilBuffer: false });
                    rt.texture.colorSpace = "srgb";
                    const prevTarget = renderer.getRenderTarget();
                    renderer.setRenderTarget(rt);
                    renderer.render(app.scene, app.camera);
                    const pixels = new Uint8Array(w * h * 4);
                    renderer.readRenderTargetPixels(rt, 0, 0, w, h, pixels);
                    renderer.setRenderTarget(prevTarget);
                    rt.dispose();
                    const c = document.createElement("canvas");
                    c.width = w;
                    c.height = h;
                    const ctx = c.getContext("2d");
                    const img = ctx.createImageData(w, h);
                    // readPixels снизу вверх → переворот строк.
                    for (let y = 0; y < h; y++) {
                        img.data.set(pixels.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
                    }
                    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
                    ctx.putImageData(img, 0, 0);
                    state.lastShot = c.toDataURL("image/jpeg", state.shotQuality || 0.6);
                    if (state.shotToConsole) state.dumpShot();
                } catch (e) {
                    state.lastShot = "error: " + e;
                }
            }
            return out;
        };
    })();
    state.shot = (quality, maxWidth, toConsole) => {
        state.shotQuality = quality || 0.6;
        state.shotWidth = maxWidth || 640;
        state.lastShot = null;
        state.shotPending = true;
        state.shotToConsole = !!toConsole;
        return "shot requested";
    };
    // Снимок ОСНОВНОГО кадра композера (readBuffer после RenderPass, half float →
    // sRGB), а не своего FBO: показывает ровно то, что видит пользователь без
    // post-effects. Вызывать после кадра; результат в state.lastShot (+console).
    state.shotMain = (quality, maxWidth, toConsole) => {
        try {
            const composer = app.composer;
            const renderer = app.webGLRenderer;
            const rt = composer.readBuffer;
            const w = rt.width;
            const h = rt.height;
            const raw = new Uint16Array(w * h * 4);
            renderer.readRenderTargetPixels(rt, 0, 0, w, h, raw);
            const half = (u) => {
                const s = (u & 0x8000) ? -1 : 1;
                const e = (u >> 10) & 0x1f;
                const f = u & 0x3ff;
                if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
                if (e === 31) return f ? NaN : s * Infinity;
                return s * Math.pow(2, e - 15) * (1 + f / 1024);
            };
            const scale = Math.min(1, (maxWidth || 640) / w);
            const ow = Math.round(w * scale);
            const oh = Math.round(h * scale);
            const c = document.createElement("canvas");
            c.width = ow;
            c.height = oh;
            const ctx = c.getContext("2d");
            const img = ctx.createImageData(ow, oh);
            const toSrgb = (v) => {
                v = Math.max(0, Math.min(1, v));
                return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255);
            };
            for (let y = 0; y < oh; y++) {
                const sy = h - 1 - Math.min(h - 1, Math.floor(y / scale));
                for (let x = 0; x < ow; x++) {
                    const sx = Math.min(w - 1, Math.floor(x / scale));
                    const i = (sy * w + sx) * 4;
                    const o = (y * ow + x) * 4;
                    img.data[o] = toSrgb(half(raw[i]));
                    img.data[o + 1] = toSrgb(half(raw[i + 1]));
                    img.data[o + 2] = toSrgb(half(raw[i + 2]));
                    img.data[o + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            state.lastShot = c.toDataURL("image/jpeg", quality || 0.6);
            if (toConsole) state.dumpShot();
            return "main shot " + w + "×" + h + " → " + ow + "×" + oh;
        } catch (e) {
            state.lastShot = "error: " + e;
            return "error: " + e;
        }
    };
    // Снимок в console кусками по 3 KB: читается без evaluate (пане скрыт/занят GPU).
    state.dumpShot = () => {
        const shot = state.lastShot || "";
        if (!shot.startsWith("data:")) { console.log("[WaterBench:shot] нет снимка"); return "no shot"; }
        const chunk = 3000;
        const n = Math.ceil(shot.length / chunk);
        for (let i = 0; i < n; i++) console.log("[WaterBench:shot " + (i + 1) + "/" + n + "] " + shot.slice(i * chunk, (i + 1) * chunk));
        return "dumped " + n;
    };
    // Замер GPU-времени кадра: seconds сек. накопления, результат в state.lastGpu.
    state.frameGpuStart = () => {
        state.frameGpu.samples.length = 0;
        state.frameGpu.enabled = true;
        return state.frameGpu.ext ? "frame gpu on" : "no EXT_disjoint_timer_query_webgl2";
    };
    state.frameGpuStop = () => {
        const fg = state.frameGpu;
        fg.enabled = false;
        const s = Float64Array.from(fg.samples).sort();
        const pct = (p) => s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] : 0;
        state.lastGpu = { frames: s.length, p50: +pct(0.5).toFixed(3), p95: +pct(0.95).toFixed(3), mean: +(s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)).toFixed(3) };
        return state.lastGpu;
    };
    state.unmount = () => {
        if (state.origBefore) app.beforeMainSceneRender = state.origBefore;
        if (state.origComposerRender && app.composer) app.composer.render = state.origComposerRender;
        app.webGLRenderer.info.autoReset = true;
        if (state.water) { app.mainGroup.remove(state.water); state.water.dispose(); }
        delete window.__waterBench;
        return "unmounted";
    };
    return "loading bench bundle… (missing: " + missing.join(",") + ")";
})();
