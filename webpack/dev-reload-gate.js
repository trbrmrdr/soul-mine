const webpack = require("webpack");

const ENDPOINT = "/__soulmine_dev_reload/events";
const PLUGIN_NAME = "SoulmineDevReloadGatePlugin";

class SoulmineDevReloadGatePlugin {
    constructor() {
        this._clients = new Set();
        this._buildId = 0;
        this._snapshot = {
            state: "connecting",
            buildId: 0,
            hash: "",
            errors: 0,
            warnings: 0,
            timestamp: Date.now(),
        };
        this._keepAlive = null;
    }

    apply(compiler) {
        compiler.hooks.watchRun.tap(PLUGIN_NAME, () => {
            this._buildId += 1;
            this._publish({
                state: "building",
                buildId: this._buildId,
                hash: this._snapshot.hash,
                errors: 0,
                warnings: 0,
                timestamp: Date.now(),
            });
        });

        compiler.hooks.done.tap(PLUGIN_NAME, (stats) => {
            const compilation = stats.compilation;
            this._publish({
                state: stats.hasErrors() ? "error" : "success",
                buildId: this._buildId,
                hash: String(stats.hash || ""),
                errors: compilation.errors?.length || 0,
                warnings: compilation.warnings?.length || 0,
                timestamp: Date.now(),
            });
        });

        compiler.hooks.shutdown?.tap(PLUGIN_NAME, () => this._dispose());
    }

    attach(devServer) {
        const app = devServer?.app;
        if (!app) {
            throw new Error(`${PLUGIN_NAME}: webpack-dev-server app is unavailable`);
        }

        app.get(ENDPOINT, (request, response) => {
            response.statusCode = 200;
            response.setHeader("Content-Type", "text/event-stream; charset=utf-8");
            response.setHeader("Cache-Control", "no-cache, no-transform");
            response.setHeader("Connection", "keep-alive");
            response.flushHeaders?.();

            this._clients.add(response);
            this._send(response, "snapshot", this._snapshot);

            request.on("close", () => {
                this._clients.delete(response);
            });
        });

        if (!this._keepAlive) {
            this._keepAlive = setInterval(() => {
                this._clients.forEach((response) => response.write(": keep-alive\n\n"));
            }, 20000);
            this._keepAlive.unref?.();
        }
    }

    _publish(snapshot) {
        this._snapshot = snapshot;
        this._clients.forEach((response) => this._send(response, "status", snapshot));
    }

    _send(response, event, payload) {
        try {
            response.write(`event: ${event}\n`);
            response.write(`data: ${JSON.stringify(payload)}\n\n`);
        } catch (error) {
            this._clients.delete(response);
        }
    }

    _dispose() {
        if (this._keepAlive) clearInterval(this._keepAlive);
        this._keepAlive = null;
        this._clients.forEach((response) => response.end());
        this._clients.clear();
    }
}

function withDevReloadGate(config) {
    if (!config.devServer) return config;

    const plugin = new SoulmineDevReloadGatePlugin();
    const previousSetupMiddlewares = config.devServer.setupMiddlewares;

    config.devServer = {
        ...config.devServer,
        hot: false,
        liveReload: false,
        setupMiddlewares: (middlewares, devServer) => {
            plugin.attach(devServer);
            return previousSetupMiddlewares
                ? previousSetupMiddlewares(middlewares, devServer)
                : middlewares;
        },
    };
    config.plugins = [
        ...(config.plugins || []),
        plugin,
        new webpack.DefinePlugin({
            __SOULMINE_DEV_RELOAD_GATE__: JSON.stringify(true),
        }),
    ];

    return config;
}

module.exports = {
    ENDPOINT,
    SoulmineDevReloadGatePlugin,
    withDevReloadGate,
};
