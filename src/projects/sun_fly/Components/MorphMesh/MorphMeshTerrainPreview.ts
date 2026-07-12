import type { FolderApi } from "tweakpane";

import {
    getMorphMeshTerrainThemePreviewUrls,
    MORPH_MESH_TERRAIN_THEMES,
    type MorphMeshTerrainTheme,
} from "./MorphMeshTerrainCatalog";

const STYLE_ID = "morph-mesh-terrain-preview-style";

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.morph-terrain-preview { display:none; grid-template-columns:repeat(3,minmax(0,1fr)); gap:5px; padding:6px; }
.morph-terrain-preview.is-open { display:grid; }
.morph-terrain-preview button { border:1px solid rgba(255,255,255,.18); background:rgba(0,0,0,.18); color:inherit; padding:3px; cursor:pointer; min-width:0; }
.morph-terrain-preview img { display:block; width:100%; aspect-ratio:1; object-fit:cover; background:#16191d; }
.morph-terrain-preview span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:9px; margin-top:3px; }
.morph-terrain-preview-title { grid-column:1/-1; font-size:10px; opacity:.78; line-height:1.25; }
.morph-terrain-lightbox { position:fixed; inset:0; z-index:100000; display:flex; align-items:center; justify-content:center; background:rgba(0,0,0,.82); padding:24px; }
.morph-terrain-lightbox img { max-width:min(88vw,1024px); max-height:82vh; object-fit:contain; box-shadow:0 16px 70px rgba(0,0,0,.65); }
.morph-terrain-lightbox button { position:absolute; top:18px; right:18px; font:16px sans-serif; color:white; background:rgba(18,20,24,.9); border:1px solid rgba(255,255,255,.4); border-radius:4px; padding:7px 11px; cursor:pointer; }
`;
    document.head.appendChild(style);
}

export function addMorphMeshTerrainTexturePreview(
    folder: FolderApi,
    getTheme: () => MorphMeshTerrainTheme,
) {
    if (typeof document === "undefined") return { refresh() {}, dispose() {} };
    ensureStyle();

    const toggle = folder.addButton({ title: "Show texture preview" });
    const folderEl = (folder as any).element as HTMLElement | undefined;
    const content = folderEl?.querySelector(":scope > .tp-fldv_c") as HTMLElement | null;
    if (!content) return { refresh() {}, dispose() {} };

    const panel = document.createElement("div");
    panel.className = "morph-terrain-preview";
    content.appendChild(panel);
    let loaded = false;
    let lightbox: HTMLDivElement | null = null;

    const closeLightbox = () => {
        lightbox?.remove();
        lightbox = null;
    };
    const openLightbox = (src: string, alt: string) => {
        closeLightbox();
        lightbox = document.createElement("div");
        lightbox.className = "morph-terrain-lightbox";
        const image = document.createElement("img");
        image.src = src;
        image.alt = alt;
        const close = document.createElement("button");
        close.type = "button";
        close.textContent = "Close";
        close.addEventListener("click", closeLightbox);
        lightbox.addEventListener("click", (event) => {
            if (event.target === lightbox) closeLightbox();
        });
        lightbox.append(image, close);
        document.body.appendChild(lightbox);
    };
    const render = () => {
        if (!loaded) return;
        const themeId = getTheme();
        const theme = MORPH_MESH_TERRAIN_THEMES[themeId];
        panel.replaceChildren();
        const title = document.createElement("div");
        title.className = "morph-terrain-preview-title";
        title.textContent = `${theme.label}: ${theme.description}`;
        panel.appendChild(title);
        getMorphMeshTerrainThemePreviewUrls(themeId).forEach(layer => {
            const button = document.createElement("button");
            button.type = "button";
            button.title = `${layer.label}: ${layer.base}`;
            const image = document.createElement("img");
            image.loading = "lazy";
            image.src = layer.albedo;
            image.alt = `${layer.label} ${layer.base}`;
            const label = document.createElement("span");
            label.textContent = `${layer.label}: ${layer.base}`;
            button.append(image, label);
            button.addEventListener("click", () => openLightbox(layer.albedo, image.alt));
            panel.appendChild(button);
        });
    };

    toggle.on("click", () => {
        loaded = true;
        panel.classList.toggle("is-open");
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
