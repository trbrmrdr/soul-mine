'use strict';

const crypto = require('node:crypto');
const http = require('node:http');
const { PROJECT_ROOT, DEV_CONTROL_MANIFEST, RUNTIME } = require('./manifest.cjs');
const { buildUrlCatalog, getLanAddresses } = require('./network.cjs');
const { FixedPortInUseError, ManagedTarget, TargetStateError } = require('./process-manager.cjs');
const { readUiState, writeUiState } = require('./ui-state.cjs');

function writeJson(response, status, value) {
    response.writeHead(status, {
        'cache-control': 'no-store',
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff',
    });
    response.end(JSON.stringify(value));
}

function normalizeHost(hostHeader) {
    try { return new URL(`http://${hostHeader}`).hostname; } catch (_error) { return null; }
}

function renderPage(manifest, token, urls, nonce) {
    const bootstrap = JSON.stringify({ token, urls }).replace(/</g, '\\u003c');
    return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${manifest.title} Dev Control</title><style nonce="${nonce}">
:root{color-scheme:dark;font:14px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:#101419;color:#e8edf5}
body{max-width:980px;margin:0 auto;padding:24px}section,header{border:1px solid #34404c;background:#171d24;border-radius:10px;padding:16px;margin-bottom:14px}
h1,h2{font-size:17px;margin:0 0 12px}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}button,a{border:1px solid #516071;background:#27323d;color:#fff;border-radius:6px;padding:8px 11px;text-decoration:none;cursor:pointer}button:disabled{opacity:.4;cursor:default}pre{max-height:46vh;overflow:auto;white-space:pre-wrap;background:#0b0f13;padding:12px;border-radius:6px}#error{color:#ff9c9c;white-space:pre-wrap}
.ok{color:#8ce99a}.fail{color:#ff9c9c}.busy{color:#ffd479}label{display:flex;gap:6px;align-items:center}
</style></head><body><header><h1>${manifest.title} Dev Control</h1><div>Порты постоянные, объявлены в <code>dev-control.config.cjs</code>; адреса лежат в <code>tmp/dev-control/session.json</code>. Неопознанный владелец порта не завершается никогда.</div></header>
<section><h2>Target</h2><div class="row"><button id="start">Start</button><button id="restart">Restart managed</button><button id="stop">Stop managed</button><button id="stopall">Stop all</button><a id="open" href="${urls.local.app}" target="_blank" rel="noopener">Открыть ${manifest.title}</a></div>
<p>state=<b id="state">loading</b> · pid=<span id="pid">—</span> · listening=<span id="listening">—</span> · сборка=<b id="build">—</b></p>
<p class="row"><label><input type="checkbox" id="autostart"> Запускать target при следующем старте</label><label><input type="checkbox" id="openbrowser"> Открывать браузер при запуске</label><label><input type="checkbox" id="consolelog"> Писать сборку в консоль</label></p>
<pre id="builderr" hidden></pre><div id="error"></div></section>
<section><h2>Журнал <button id="reload-logs">Обновить</button></h2><pre id="logs">нажмите «Обновить»</pre></section>
<section><h2>Адреса</h2><pre id="lan"></pre></section>
<script nonce="${nonce}">const boot=${bootstrap};const q=(id)=>document.getElementById(id);
q('lan').textContent=JSON.stringify(boot.urls,null,2);
async function refresh(){const r=await fetch('/api/status',{cache:'no-store'});const s=await r.json();const t=s.targets[0];
q('state').textContent=t.state;q('pid').textContent=t.pid??'—';q('listening').textContent=String(t.portListening);
const b=t.build||{};q('build').textContent=b.status||'—';q('build').className=b.status==='ok'?'ok':b.status==='failed'?'fail':'busy';
q('builderr').hidden=!b.errorText;q('builderr').textContent=b.errorText?((b.firstErrorFile?b.firstErrorFile+'\\n\\n':'')+b.errorText):'';
q('start').disabled=['starting','running','stopping'].includes(t.state);q('restart').disabled=t.pid==null;q('stop').disabled=t.pid==null;
const ui=s.uiState||{};
if(document.activeElement!==q('autostart'))q('autostart').checked=!!(ui.autoStart&&ui.autoStart[t.id]);
if(document.activeElement!==q('openbrowser'))q('openbrowser').checked=ui.openBrowser!==false;
if(document.activeElement!==q('consolelog'))q('consolelog').checked=!!(ui.consoleLog&&ui.consoleLog[t.id]);}
async function post(path,body){const r=await fetch(path,{method:'POST',headers:{'x-dev-control-token':boot.token,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const p=await r.json();if(!r.ok)throw new Error(p.error||('HTTP '+r.status));return p;}
async function mutate(action){q('error').textContent='';await post('/api/target/'+action);await refresh();}
['start','restart','stop'].forEach(id=>q(id).onclick=()=>mutate(id).catch(e=>q('error').textContent=e.message));
q('stopall').onclick=()=>post('/api/stop-all').catch(e=>q('error').textContent=e.message);
q('autostart').onchange=()=>post('/api/ui-state',{autoStart:{app:q('autostart').checked}}).catch(e=>q('error').textContent=e.message);
q('openbrowser').onchange=()=>post('/api/ui-state',{openBrowser:q('openbrowser').checked}).catch(e=>q('error').textContent=e.message);
q('consolelog').onchange=()=>post('/api/ui-state',{consoleLog:{'${manifest.target.id}':q('consolelog').checked}}).catch(e=>q('error').textContent=e.message);
q('reload-logs').onclick=async()=>{const r=await fetch('/api/logs?target=app&limit=120',{cache:'no-store'});const p=await r.json();q('logs').textContent=p.entries.map(e=>'['+e.at+'] '+e.stream+': '+e.text).join('\\n')||'пусто';};
refresh().catch(e=>q('error').textContent=e.message);setInterval(()=>refresh().catch(()=>{}),1000);</script></body></html>`;
}

function createDevControlServer(options = {}) {
    const manifest = options.manifest || DEV_CONTROL_MANIFEST;
    const manager = options.manager || new ManagedTarget(manifest);
    const lanAddresses = options.lanAddresses || getLanAddresses();
    const token = crypto.randomBytes(24).toString('base64url');
    const startedAt = new Date().toISOString();
    let watcherStatus = options.watcherStatus || (() => ({ enabled: false, state: 'starting' }));
    let onStopAll = options.onStopAll || (async () => {});
    const allowedHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', ...lanAddresses]);

    const urls = () => buildUrlCatalog(
        RUNTIME.controllerPort,
        RUNTIME.targetPort,
        manifest.target.entry,
        lanAddresses,
    );

    const lanHost = lanAddresses[0] || null;
    const address = (port) => ({
        local: port ? `http://127.0.0.1:${port}` : null,
        lan: port && lanHost ? `http://${lanHost}:${port}` : null,
    });

    // Форма ответа задана контрактом v1, раздел 4.
    async function statusPayload() {
        const target = await manager.statusWithPort();
        return {
            contract: manifest.contract,
            projectId: manifest.id,
            instanceId: RUNTIME.instanceId,
            pid: process.pid,
            root: PROJECT_ROOT,
            startedAt,
            uptimeMs: Date.now() - Date.parse(startedAt),
            controller: address(RUNTIME.controllerPort),
            targets: [{
                id: target.id,
                kind: target.kind,
                state: target.state,
                ...address(RUNTIME.targetPort),
                build: target.build,
                pid: target.pid,
                portListening: target.portListening,
                lastExit: target.lastExit,
                autoRestart: watcherStatus(),
                log: manager.logRelPath,
            }],
            uiState: readUiState(PROJECT_ROOT),
        };
    }

    const server = http.createServer((request, response) => {
        void (async () => {
            const hostname = normalizeHost(request.headers.host);
            if (!hostname || !allowedHosts.has(hostname)) {
                writeJson(response, 400, { error: 'Invalid Host' });
                return;
            }
            const url = new URL(request.url || '/', 'http://localhost');

            if (request.method === 'GET' && url.pathname === '/api/status') {
                writeJson(response, 200, await statusPayload());
                return;
            }

            // Журнал только по запросу: со статусом он не отдаётся.
            if (request.method === 'GET' && url.pathname === '/api/logs') {
                const limit = Number(url.searchParams.get('limit') || 50);
                writeJson(response, 200, { target: manifest.target.id, entries: manager.tail(limit) });
                return;
            }

            if (request.method === 'GET' && url.pathname === '/') {
                const nonce = crypto.randomBytes(18).toString('base64');
                response.writeHead(200, {
                    'cache-control': 'no-store',
                    'content-type': 'text/html; charset=utf-8',
                    'content-security-policy': `default-src 'none'; connect-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
                    'x-frame-options': 'DENY',
                });
                response.end(renderPage(manifest, token, urls(), nonce));
                return;
            }

            const isMutation = request.method === 'POST';
            if (isMutation) {
                const origin = request.headers.origin;
                const expectedOrigin = `http://${request.headers.host}`;
                if (origin !== expectedOrigin || request.headers['x-dev-control-token'] !== token) {
                    writeJson(response, 403, { error: 'Mutation requires same-origin control token' });
                    return;
                }
            }

            if (isMutation && /^\/api\/target\/(start|restart|stop)$/.test(url.pathname)) {
                const action = url.pathname.split('/').pop();
                try {
                    const target = action === 'start'
                        ? await manager.start()
                        : action === 'stop'
                            ? await manager.stop()
                            : await manager.restart('manual Dev Control restart');
                    writeJson(response, 200, { target });
                } catch (error) {
                    const conflict = error instanceof FixedPortInUseError || error instanceof TargetStateError;
                    writeJson(response, conflict ? 409 : 500, { error: error.message || String(error) });
                }
                return;
            }

            if (isMutation && url.pathname === '/api/stop-all') {
                writeJson(response, 200, { stopping: true });
                await onStopAll();
                return;
            }

            // Предпочтения панели хранятся в проекте, а не в localStorage:
            // порт динамический, поэтому origin меняется при каждом запуске.
            if (isMutation && url.pathname === '/api/ui-state') {
                const chunks = [];
                for await (const chunk of request) chunks.push(chunk);
                let patch = {};
                try { patch = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
                catch (_error) { writeJson(response, 400, { error: 'Invalid JSON' }); return; }
                writeJson(response, 200, { uiState: writeUiState(PROJECT_ROOT, patch) });
                return;
            }

            writeJson(response, 404, { error: 'Not found' });
        })().catch((error) => writeJson(response, 500, { error: error.message || String(error) }));
    });

    return {
        manager,
        setWatcherStatus: (reader) => { watcherStatus = reader; },
        setStopAll: (handler) => { onStopAll = handler; },
        statusPayload,
        // Порт постоянный: он объявлен в конфиге проекта и определяет origin
        // браузера. Занятость проверена в index.cjs до этого вызова.
        start: () => new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(manifest.controller.port, manifest.controller.host, () => {
                server.removeListener('error', reject);
                RUNTIME.controllerPort = server.address().port;
                resolve({ host: manifest.controller.host, port: RUNTIME.controllerPort });
            });
        }),
        close: async () => {
            await manager.stop();
            await new Promise((resolve, reject) => {
                server.close((error) => error ? reject(error) : resolve());
                // Dev Control перезапускает себя при изменении своих файлов.
                // Keep-alive соединения браузера не должны этому мешать.
                server.closeAllConnections?.();
            });
        },
    };
}

module.exports = { createDevControlServer };
