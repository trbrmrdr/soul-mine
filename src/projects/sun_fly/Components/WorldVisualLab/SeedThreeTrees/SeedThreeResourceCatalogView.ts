import type { FolderApi } from "tweakpane";

import type { TreeAssetRegistry } from "../TreeAssetRegistry";

const STYLE_ID = "seedthree-resource-catalog-style";
const PAGE_SIZE = 12;

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.seedthree-catalog { display:none; padding:6px; gap:6px; }
.seedthree-catalog.is-open { display:grid; }
.seedthree-catalog-toolbar { display:flex; gap:4px; align-items:center; }
.seedthree-catalog-toolbar select,.seedthree-catalog-toolbar button { min-width:0; color:inherit; background:rgba(0,0,0,.2); border:1px solid rgba(255,255,255,.18); padding:3px 5px; }
.seedthree-catalog-toolbar select { flex:1; }
.seedthree-catalog-page { font-size:9px; opacity:.72; white-space:nowrap; }
.seedthree-catalog-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px; }
.seedthree-catalog-item { min-width:0; border:1px solid rgba(255,255,255,.16); background:rgba(0,0,0,.17); color:inherit; padding:3px; cursor:pointer; }
.seedthree-catalog-item img,.seedthree-catalog-file { display:flex; width:100%; aspect-ratio:1; object-fit:cover; align-items:center; justify-content:center; background:#15191b; font:10px monospace; }
.seedthree-catalog-item span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:8px; margin-top:3px; }
.seedthree-catalog-status { font-size:9px; opacity:.78; line-height:1.3; }
.seedthree-catalog-lightbox { position:fixed; inset:0; z-index:100000; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; background:rgba(0,0,0,.84); padding:24px; color:white; }
.seedthree-catalog-lightbox img { max-width:min(88vw,1024px); max-height:78vh; object-fit:contain; box-shadow:0 16px 70px rgba(0,0,0,.7); }
.seedthree-catalog-lightbox audio { width:min(80vw,620px); }
.seedthree-catalog-lightbox button { position:absolute; top:18px; right:18px; color:white; background:#16191d; border:1px solid rgba(255,255,255,.4); padding:7px 11px; cursor:pointer; }
`;
    document.head.appendChild(style);
}

export function addSeedThreeResourceCatalogView(folder: FolderApi, assets: TreeAssetRegistry) {
    if (typeof document === "undefined") return { refresh() {}, dispose() {} };
    ensureStyle();

    const toggle = folder.addButton({ title: "Browse all SeedThree resources" });
    const folderElement = (folder as any).element as HTMLElement | undefined;
    const content = folderElement?.querySelector(":scope > .tp-fldv_c") as HTMLElement | null;
    if (!content) return { refresh() {}, dispose() {} };

    const panel = document.createElement("div");
    panel.className = "seedthree-catalog";
    const toolbar = document.createElement("div");
    toolbar.className = "seedthree-catalog-toolbar";
    const category = document.createElement("select");
    const previous = document.createElement("button");
    previous.type = "button";
    previous.textContent = "‹";
    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "›";
    const pageLabel = document.createElement("span");
    pageLabel.className = "seedthree-catalog-page";
    toolbar.append(category, previous, pageLabel, next);
    const status = document.createElement("div");
    status.className = "seedthree-catalog-status";
    const grid = document.createElement("div");
    grid.className = "seedthree-catalog-grid";
    panel.append(toolbar, status, grid);
    content.appendChild(panel);

    let page = 0;
    let open = false;
    let lightbox: HTMLDivElement | null = null;
    const closeLightbox = () => {
        lightbox?.remove();
        lightbox = null;
    };
    const openResource = (path: string, preview: string) => {
        const url = assets.getSeedThreeCatalogResourceUrl(path);
        if (!url || preview === "file") return;
        closeLightbox();
        lightbox = document.createElement("div");
        lightbox.className = "seedthree-catalog-lightbox";
        const title = document.createElement("div");
        title.textContent = path;
        const close = document.createElement("button");
        close.type = "button";
        close.textContent = "Close";
        close.addEventListener("click", closeLightbox);
        lightbox.addEventListener("click", event => {
            if (event.target === lightbox) closeLightbox();
        });
        if (preview === "audio") {
            const audio = document.createElement("audio");
            audio.controls = true;
            audio.src = url;
            lightbox.append(title, audio, close);
        } else {
            const image = document.createElement("img");
            image.src = url;
            image.alt = path;
            lightbox.append(title, image, close);
        }
        document.body.appendChild(lightbox);
    };

    const render = () => {
        if (!open) return;
        const all = assets.getSeedThreeCatalogResources();
        const groups = ["all", ...Array.from(new Set(all.map(item => item.category)))];
        const selected = groups.includes(category.value) ? category.value : "all";
        category.replaceChildren(...groups.map(group => {
            const option = document.createElement("option");
            option.value = group;
            option.textContent = group === "all" ? `All (${all.length})` : group;
            option.selected = group === selected;
            return option;
        }));
        const filtered = selected === "all" ? all : all.filter(item => item.category === selected);
        const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        page = Math.max(0, Math.min(page, pageCount - 1));
        pageLabel.textContent = `${page + 1}/${pageCount}`;
        previous.disabled = page <= 0;
        next.disabled = page >= pageCount - 1;
        status.textContent = all.length
            ? `${filtered.length} files · only this ${Math.min(PAGE_SIZE, filtered.length)}-item page is preview-loaded`
            : assets.runtime.status === "off"
                ? "Enable SeedThree trees first. Off performs no manifest or image request."
                : "Loading resource manifest…";
        grid.replaceChildren();
        filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).forEach(resource => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "seedthree-catalog-item";
            button.title = `${resource.path} · ${(resource.bytes / 1024).toFixed(1)} KiB`;
            if (resource.preview === "image") {
                const image = document.createElement("img");
                image.loading = "lazy";
                image.src = assets.getSeedThreeCatalogResourceUrl(resource);
                image.alt = resource.path;
                button.appendChild(image);
            } else {
                const file = document.createElement("div");
                file.className = "seedthree-catalog-file";
                file.textContent = resource.preview === "audio" ? "AUDIO" : resource.extension.toUpperCase();
                button.appendChild(file);
            }
            const label = document.createElement("span");
            label.textContent = resource.path;
            button.appendChild(label);
            button.addEventListener("click", () => openResource(resource.path, resource.preview));
            grid.appendChild(button);
        });
    };

    category.addEventListener("change", () => { page = 0; render(); });
    previous.addEventListener("click", () => { page--; render(); });
    next.addEventListener("click", () => { page++; render(); });
    toggle.on("click", async () => {
        open = !open;
        panel.classList.toggle("is-open", open);
        if (!open) return;
        render();
        try {
            await assets.requestSeedThreeCatalog();
        } catch {
            // Provider runtime exposes the actionable HTTP/decode error.
        }
        render();
    });

    return {
        refresh: render,
        dispose() {
            closeLightbox();
            panel.remove();
        },
    };
}
