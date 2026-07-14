import { FolderApi, Pane, TabApi, TabPageApi } from "tweakpane";
import { attachTweakpanePaneResizer } from "./TweakpanePaneResizer";
import {
    isEditableScalarNumber,
    TweakpaneNumberIncrementEditor,
} from "./TweakpaneNumberIncrementEditor";

type FolderStateEntry = {
    expanded: boolean;
    missingCount: number;
    updatedAt: number;
};

type TabStateEntry = {
    missingCount: number;
    pageTitles: string[];
    selectedIndex: number;
    selectedTitle: string | null;
    updatedAt: number;
};

type PaneWidthStateEntry = {
    width: number;
    updatedAt: number;
};

type NumberStepStateEntry = {
    missingCount: number;
    step: number;
    updatedAt: number;
};

type TweakpaneStateStore = {
    folders: Record<string, FolderStateEntry>;
    layout: {
        paneWidth: PaneWidthStateEntry | null;
    };
    numberSteps: Record<string, NumberStepStateEntry>;
    tabs: Record<string, TabStateEntry>;
    version: number;
};

type TweakpaneStateManagerConfig = {
    namespace: string;
    read: () => unknown;
    write: (state: TweakpaneStateStore | null) => void;
    initialPaneWidth?: number | null;
    onPaneWidthChange?: (width: number) => void;
};

type ContainerApi = Pane | FolderApi | TabPageApi;

type ApiMeta = {
    localKey: string;
    path: string;
};

const STORE_VERSION = 2;
const MAX_MISSING_SESSIONS = 2;

export const TWEAKPANE_STATE_STORAGE_KEY = "__tweakpane_ui_state__";
export const TWEAKPANE_PANE_WIDTH_STORAGE_KEY = "__tweakpane_pane_width__";

export default class TweakpaneStateManager {

    static attach(pane: Pane, config: TweakpaneStateManagerConfig) {
        return new TweakpaneStateManager(pane, config);
    }

    private readonly config: TweakpaneStateManagerConfig;
    private readonly meta = new WeakMap<object, ApiMeta>();
    private readonly patchedContainers = new WeakSet<object>();
    private readonly patchedTabs = new WeakSet<object>();
    private readonly patchedDisposables = new WeakSet<object>();
    private readonly rootPath: string;
    private readonly seenFolders = new Set<string>();
    private readonly seenNumberSteps = new Set<string>();
    private readonly seenTabs = new Set<string>();
    private readonly numberIncrementEditor: TweakpaneNumberIncrementEditor;
    private paneResizeCleanup: (() => void) | null = null;
    private endedSession = false;
    private persistTimer: number | null = null;
    private state: TweakpaneStateStore;
    private readonly endSession = () => {
        if (this.endedSession) return;
        this.endedSession = true;
        this.sweepMissingEntries();
        this.flushPersist();
    };

    private constructor(pane: Pane, config: TweakpaneStateManagerConfig) {
        this.config = config;
        // Состояние валидируем отдельно, чтобы старые/битые записи не ломали GUI.
        this.state = this.normalizeState(config.read());
        this.rootPath = `pane:${this.encodePart(config.namespace || "default")}`;

        this.meta.set(pane, {
            localKey: "root",
            path: this.rootPath,
        });
        this.numberIncrementEditor = new TweakpaneNumberIncrementEditor(pane);

        this.patchContainer(pane);
        this.patchDisposable(pane);
        this.attachPaneResizer(pane);
        this.attachLifecycle();
        this.schedulePersist();
    }

    private attachLifecycle() {
        window.addEventListener("beforeunload", this.endSession);
        window.addEventListener("pagehide", this.endSession);
    }

    dispose() {
        window.removeEventListener("beforeunload", this.endSession);
        window.removeEventListener("pagehide", this.endSession);
        this.numberIncrementEditor.dispose();
        this.paneResizeCleanup?.();
        this.paneResizeCleanup = null;
        if (this.persistTimer !== null) {
            window.clearTimeout(this.persistTimer);
            this.persistTimer = null;
        }
        this.endSession();
    }

    flush() {
        if (this.persistTimer !== null) {
            window.clearTimeout(this.persistTimer);
            this.persistTimer = null;
        }
        this.flushPersist();
    }

    private normalizeState(raw: unknown): TweakpaneStateStore {
        const state: TweakpaneStateStore = {
            folders: {},
            layout: {
                paneWidth: null,
            },
            numberSteps: {},
            tabs: {},
            version: STORE_VERSION,
        };

        if (!raw || typeof raw !== "object") {
            return state;
        }

        const source = raw as Partial<TweakpaneStateStore>;

        if (source.folders && typeof source.folders === "object") {
            Object.keys(source.folders).forEach((path) => {
                const entry = source.folders?.[path];
                if (!entry || typeof entry !== "object") return;
                const expanded = (entry as Partial<FolderStateEntry>).expanded;
                if (typeof expanded !== "boolean") return;

                state.folders[path] = {
                    expanded,
                    missingCount: this.readNumber((entry as Partial<FolderStateEntry>).missingCount),
                    updatedAt: this.readNumber((entry as Partial<FolderStateEntry>).updatedAt),
                };
            });
        }

        const layout = (source as Partial<TweakpaneStateStore>).layout;
        if (layout && typeof layout === "object") {
            const paneWidth = layout.paneWidth;
            if (paneWidth && typeof paneWidth === "object") {
                const width = this.readNumber((paneWidth as Partial<PaneWidthStateEntry>).width, Number.NaN);
                if (width > 0) {
                    state.layout.paneWidth = {
                        width,
                        updatedAt: this.readNumber((paneWidth as Partial<PaneWidthStateEntry>).updatedAt),
                    };
                }
            }
        }

        if (source.numberSteps && typeof source.numberSteps === "object") {
            Object.keys(source.numberSteps).forEach((path) => {
                const entry = source.numberSteps?.[path];
                if (!entry || typeof entry !== "object") return;
                const step = this.readNumber((entry as Partial<NumberStepStateEntry>).step, Number.NaN);
                if (!(step > 0)) return;
                state.numberSteps[path] = {
                    missingCount: this.readNumber((entry as Partial<NumberStepStateEntry>).missingCount),
                    step,
                    updatedAt: this.readNumber((entry as Partial<NumberStepStateEntry>).updatedAt),
                };
            });
        }

        if (source.tabs && typeof source.tabs === "object") {
            Object.keys(source.tabs).forEach((path) => {
                const entry = source.tabs?.[path];
                if (!entry || typeof entry !== "object") return;

                const pageTitles = Array.isArray((entry as Partial<TabStateEntry>).pageTitles)
                    ? ((entry as Partial<TabStateEntry>).pageTitles as unknown[]).filter((value) => typeof value === "string") as string[]
                    : [];

                state.tabs[path] = {
                    missingCount: this.readNumber((entry as Partial<TabStateEntry>).missingCount),
                    pageTitles,
                    selectedIndex: this.readNumber((entry as Partial<TabStateEntry>).selectedIndex, -1),
                    selectedTitle: typeof (entry as Partial<TabStateEntry>).selectedTitle === "string"
                        ? (entry as Partial<TabStateEntry>).selectedTitle as string
                        : null,
                    updatedAt: this.readNumber((entry as Partial<TabStateEntry>).updatedAt),
                };
            });
        }

        return state;
    }

    private attachPaneResizer(pane: Pane) {
        const configuredWidth = this.config.initialPaneWidth;
        const legacyWidth = this.state.layout.paneWidth?.width ?? null;
        const initialWidth = typeof configuredWidth === "number" && configuredWidth > 0
            ? configuredWidth
            : legacyWidth;
        const resizer = attachTweakpanePaneResizer(pane, {
            initialWidth,
            onWidthChange: (width) => {
                if (this.config.onPaneWidthChange) {
                    this.config.onPaneWidthChange(width);
                } else {
                    this.writePaneWidth(width);
                }
            },
        });
        this.paneResizeCleanup = resizer.dispose;

        // Width used to live in character-scoped UI state. Migrate it once to
        // project layout storage while preserving old saves as a fallback.
        if (this.config.onPaneWidthChange && legacyWidth !== null) {
            if (!(typeof configuredWidth === "number" && configuredWidth > 0)) {
                this.config.onPaneWidthChange(legacyWidth);
            }
            this.state.layout.paneWidth = null;
        }
    }

    private readNumber(value: unknown, fallback = 0) {
        return typeof value === "number" && Number.isFinite(value) ? value : fallback;
    }

    private patchContainer(container: ContainerApi) {
        if (this.patchedContainers.has(container)) return;
        this.patchedContainers.add(container);

        const originalAddFolder = container.addFolder.bind(container);
        container.addFolder = ((params) => {
            const folderParams = params ?? { title: "" };
            const localKey = this.makeFolderKey(folderParams.title);
            const path = this.makeChildPath(container, localKey);
            const folder = originalAddFolder(folderParams);

            this.registerFolder(folder, path);
            return folder;
        }) as typeof container.addFolder;

        const originalAddTab = container.addTab.bind(container);
        container.addTab = ((params) => {
            const tabParams = params ?? { pages: [] };
            const localKey = this.makeTabKey(tabParams.pages);
            const path = this.makeChildPath(container, localKey);
            const tab = originalAddTab(tabParams);

            this.registerTab(tab, path, tabParams.pages ?? []);
            return tab;
        }) as typeof container.addTab;

        const originalAddInput = container.addInput.bind(container);
        container.addInput = ((model: Record<string, any>, key: string, params?: Record<string, any>) => {
            if (!isEditableScalarNumber(model, key, params)) {
                return originalAddInput(model, key as any, params as any);
            }

            const localKey = this.makeInputKey(key);
            const path = this.makeChildPath(container, localKey);
            const input = originalAddInput(model, key as any, params as any);
            this.meta.set(input, { localKey, path });
            this.registerNumberInput(input, model, key, params, path);
            return input;
        }) as typeof container.addInput;
    }

    private patchTab(tab: TabApi, path: string) {
        if (this.patchedTabs.has(tab)) return;
        this.patchedTabs.add(tab);

        const originalAddPage = tab.addPage.bind(tab);
        tab.addPage = ((params) => {
            const page = originalAddPage(params);
            const pagePath = this.makePagePath(path, params?.title ?? page.title, tab.pages, page);

            this.registerPage(page, pagePath);
            this.writeTabState(path, tab);
            return page;
        }) as typeof tab.addPage;

        const originalRemovePage = tab.removePage.bind(tab);
        tab.removePage = ((index) => {
            originalRemovePage(index);
            this.writeTabState(path, tab);
        }) as typeof tab.removePage;
    }

    private patchDisposable(target: { dispose: () => void }) {
        if (this.patchedDisposables.has(target)) return;
        this.patchedDisposables.add(target);

        const originalDispose = target.dispose.bind(target);
        target.dispose = (() => {
            originalDispose();
            this.schedulePersist();
        }) as typeof target.dispose;
    }

    private registerFolder(folder: FolderApi, path: string) {
        this.meta.set(folder, {
            localKey: this.lastPathPart(path),
            path,
        });

        this.patchContainer(folder);
        this.patchDisposable(folder);

        const saved = this.state.folders[path];
        if (saved) {
            folder.expanded = saved.expanded;
        }

        this.writeFolderState(path, folder.expanded);
        folder.on("fold", (event) => {
            this.writeFolderState(path, event.expanded);
        });
    }

    private registerTab(tab: TabApi, path: string, pageParams: Array<{ title?: string }>) {
        this.meta.set(tab, {
            localKey: this.lastPathPart(path),
            path,
        });

        this.patchDisposable(tab);
        this.patchTab(tab, path);

        tab.pages.forEach((page, index) => {
            const pageTitle = pageParams[index]?.title ?? page.title;
            const pagePath = this.makePagePath(path, pageTitle, tab.pages, page);
            this.registerPage(page, pagePath);
        });

        this.applyTabState(path, tab);
        this.writeTabState(path, tab);
        tab.on("select", () => {
            this.writeTabState(path, tab);
        });
    }

    private registerPage(page: TabPageApi, path: string) {
        this.meta.set(page, {
            localKey: this.lastPathPart(path),
            path,
        });

        this.patchContainer(page);
    }

    private registerNumberInput(
        api: any,
        model: Record<string, any>,
        key: string,
        params: Record<string, any> | undefined,
        path: string,
    ) {
        const registered = this.numberIncrementEditor.register({
            api,
            key,
            model,
            params,
            path,
            savedStep: this.state.numberSteps[path]?.step ?? null,
            onSave: (step) => this.writeNumberStep(path, step),
            onReset: () => this.deleteNumberStep(path),
        });
        if (registered) this.seenNumberSteps.add(path);
    }

    private applyTabState(path: string, tab: TabApi) {
        const saved = this.state.tabs[path];
        if (!saved || tab.pages.length === 0) return;

        let targetIndex = -1;

        if (saved.selectedTitle) {
            targetIndex = tab.pages.findIndex((page) => page.title === saved.selectedTitle);
        }

        if (targetIndex < 0 && saved.selectedIndex >= 0 && saved.selectedIndex < tab.pages.length) {
            targetIndex = saved.selectedIndex;
        }

        if (targetIndex < 0 || targetIndex >= tab.pages.length) return;
        tab.pages[targetIndex].selected = true;
    }

    private writeFolderState(path: string, expanded: boolean) {
        this.seenFolders.add(path);
        this.state.folders[path] = {
            expanded,
            missingCount: 0,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
    }

    private writeTabState(path: string, tab: TabApi) {
        const selectedIndex = tab.pages.findIndex((page) => page.selected);
        const selectedPage = selectedIndex >= 0 ? tab.pages[selectedIndex] : null;

        this.seenTabs.add(path);
        this.state.tabs[path] = {
            missingCount: 0,
            pageTitles: tab.pages.map((page) => page.title),
            selectedIndex,
            selectedTitle: selectedPage?.title ?? null,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
    }

    private writePaneWidth(width: number) {
        if (!(width > 0)) return;

        this.state.layout.paneWidth = {
            width: Math.round(width),
            updatedAt: Date.now(),
        };
        this.schedulePersist();
    }

    private writeNumberStep(path: string, step: number) {
        if (!(step > 0) || !Number.isFinite(step)) return;
        this.seenNumberSteps.add(path);
        this.state.numberSteps[path] = {
            missingCount: 0,
            step,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
    }

    private deleteNumberStep(path: string) {
        this.seenNumberSteps.add(path);
        if (!(path in this.state.numberSteps)) return;
        delete this.state.numberSteps[path];
        this.schedulePersist();
    }

    private sweepMissingEntries() {
        // Не удаляем запись сразу, чтобы временно исчезающие блоки GUI не теряли своё состояние.
        Object.keys(this.state.folders).forEach((path) => {
            if (this.seenFolders.has(path)) {
                this.state.folders[path].missingCount = 0;
                return;
            }

            const nextMissingCount = (this.state.folders[path].missingCount ?? 0) + 1;
            if (nextMissingCount >= MAX_MISSING_SESSIONS) {
                delete this.state.folders[path];
                return;
            }
            this.state.folders[path].missingCount = nextMissingCount;
        });

        Object.keys(this.state.numberSteps).forEach((path) => {
            if (this.seenNumberSteps.has(path)) {
                this.state.numberSteps[path].missingCount = 0;
                return;
            }

            const nextMissingCount = (this.state.numberSteps[path].missingCount ?? 0) + 1;
            if (nextMissingCount >= MAX_MISSING_SESSIONS) {
                delete this.state.numberSteps[path];
                return;
            }
            this.state.numberSteps[path].missingCount = nextMissingCount;
        });

        Object.keys(this.state.tabs).forEach((path) => {
            if (this.seenTabs.has(path)) {
                this.state.tabs[path].missingCount = 0;
                return;
            }

            const nextMissingCount = (this.state.tabs[path].missingCount ?? 0) + 1;
            if (nextMissingCount >= MAX_MISSING_SESSIONS) {
                delete this.state.tabs[path];
                return;
            }
            this.state.tabs[path].missingCount = nextMissingCount;
        });
    }

    private schedulePersist() {
        if (this.persistTimer !== null) return;
        this.persistTimer = window.setTimeout(() => {
            this.persistTimer = null;
            this.flushPersist();
        }, 0);
    }

    private flushPersist() {
        const hasFolders = Object.keys(this.state.folders).length > 0;
        const hasLayout = this.state.layout.paneWidth !== null;
        const hasNumberSteps = Object.keys(this.state.numberSteps).length > 0;
        const hasTabs = Object.keys(this.state.tabs).length > 0;

        if (!hasFolders && !hasLayout && !hasNumberSteps && !hasTabs) {
            this.config.write(null);
            return;
        }

        this.config.write({
            folders: this.state.folders,
            layout: this.state.layout,
            numberSteps: this.state.numberSteps,
            tabs: this.state.tabs,
            version: STORE_VERSION,
        });
    }

    private makeChildPath(parent: ContainerApi, localKey: string) {
        const parentMeta = this.meta.get(parent);
        if (!parentMeta) {
            return `${this.rootPath}/${localKey}#0`;
        }

        let siblingIndex = 0;
        parent.children.forEach((child) => {
            const childMeta = this.meta.get(child);
            if (!childMeta) return;
            if (childMeta.localKey !== localKey) return;
            siblingIndex += 1;
        });

        // Путь строим от фактической структуры GUI, а не от текущего title,
        // потому что title может меняться уже после создания папки.
        return `${parentMeta.path}/${localKey}#${siblingIndex}`;
    }

    private makePagePath(tabPath: string, title: string | undefined, pages: TabPageApi[], targetPage: TabPageApi) {
        const localKeyBase = `page:${this.encodePart(this.readTitle(title))}`;
        let siblingIndex = 0;

        pages.forEach((page) => {
            if (page === targetPage) return;
            const meta = this.meta.get(page);
            if (!meta) return;
            if (meta.localKey !== localKeyBase) return;
            siblingIndex += 1;
        });

        return `${tabPath}/${localKeyBase}#${siblingIndex}`;
    }

    private makeFolderKey(title: string | undefined) {
        return `folder:${this.encodePart(this.readTitle(title))}`;
    }

    private makeInputKey(key: string) {
        return `input:${this.encodePart(String(key || "untitled"))}`;
    }

    private makeTabKey(pages: Array<{ title?: string }> = []) {
        const pageTitles = pages.map((page) => this.encodePart(this.readTitle(page?.title)));
        return `tab:${pageTitles.join("|") || "default"}`;
    }

    private readTitle(title: string | undefined) {
        const safeTitle = String(title ?? "").trim();
        return safeTitle.length > 0 ? safeTitle : "untitled";
    }

    private encodePart(value: string) {
        return encodeURIComponent(value);
    }

    private lastPathPart(path: string) {
        const parts = path.split("/");
        return parts[parts.length - 1] || path;
    }
}
