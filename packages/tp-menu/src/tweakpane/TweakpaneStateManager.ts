import { FolderApi, FolderParams, Pane, TabApi, TabPageApi, TabParams } from "tweakpane";
import { attachTweakpanePaneResizer } from "./TweakpanePaneResizer";
import {
    isEditableIntervalNumber,
    isEditablePointNumber,
    isEditableScalarNumber,
    NumberSliderRange,
    TweakpaneNumberIncrementEditor,
} from "./TweakpaneNumberIncrementEditor";
import { TweakpaneNumericUiStateHub } from "./TweakpaneNumericUiState";
import type { TweakpaneNumericUiStateApi } from "./TweakpaneNumericUiState";
import TweakpaneFolderClipboard from "./TweakpaneFolderClipboard";
import TweakpaneColorPickerDismiss from "./TweakpaneColorPickerDismiss";
import TweakpaneDebugMaster from "./TweakpaneDebugMaster";
import type { TweakpaneDebugMasterStorage } from "./TweakpaneDebugMaster";
import { resolveTweakpaneSegmentedInputParams } from "./TweakpaneSegmentedInput";
import { retainTweakpaneContextMenu } from "./TweakpaneContextMenu";
import { retainTweakpaneToast } from "./TweakpaneToast";

type FolderStateEntry = {
    expanded: boolean;
    missingCount: number;
    updatedAt: number;
};

type TabStateEntry = {
    missingCount: number;
    pageTitles: string[];
    selectedIndex: number;
    // Стабильный path-part выбранной страницы (например "page-key:out#0").
    // Восстановление selection не должно зависеть только от отображаемого title.
    selectedKey: string | null;
    selectedTitle: string | null;
    updatedAt: number;
};

type RootFoldStateEntry = {
    expanded: boolean;
    updatedAt: number;
};

type PaneWidthStateEntry = {
    width: number;
    updatedAt: number;
};

type NumberInputStateEntry = {
    hardMax?: number;
    hardMin?: number;
    missingCount: number;
    rangeMax?: number;
    rangeMin?: number;
    step?: number;
    updatedAt: number;
};

type TweakpaneStateStore = {
    folders: Record<string, FolderStateEntry>;
    layout: {
        paneWidth: PaneWidthStateEntry | null;
    };
    numberInputs: Record<string, NumberInputStateEntry>;
    // Package-owned запись root Pane: expanded/collapsed переживает reload,
    // хранится отдельно от Folder folds и не входит в Project JSON.
    rootFold: RootFoldStateEntry | null;
    tabs: Record<string, TabStateEntry>;
    version: number;
};

/**
 * Optional стабильный technical key UI-state для Folder/Tab/страницы Tab.
 * Ключ определяет только identity сохранённого fold/tab/numeric state и
 * удаляется из params до передачи в Tweakpane. Без него identity строится
 * из отображаемого title (прежнее поведение).
 */
export type TweakpaneStateKeyParams = {
    stateKey?: string;
};

export type TweakpaneStatefulFolderParams = FolderParams & TweakpaneStateKeyParams;

export type TweakpaneStatefulTabPageParams = { title: string } & TweakpaneStateKeyParams;

export type TweakpaneStatefulTabParams = Omit<TabParams, "pages"> & TweakpaneStateKeyParams & {
    pages: TweakpaneStatefulTabPageParams[];
};

export type TweakpaneStateManagerConfig = {
    namespace: string;
    read: () => unknown;
    write: (state: TweakpaneStateStore | null) => void;
    getProjectSaveSnapshot?: () => Readonly<Record<string, string>>;
    initialPaneWidth?: number | null;
    onPaneWidthChange?: (width: number) => void;
    debugMasterStorage?: TweakpaneDebugMasterStorage | null;
};

type ContainerApi = Pane | FolderApi | TabPageApi;

type ApiMeta = {
    localKey: string;
    path: string;
};

const STORE_VERSION = 5;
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
    private readonly disposeCallbacks = new WeakMap<object, Set<() => void>>();
    private readonly rootPath: string;
    private readonly seenFolders = new Set<string>();
    private readonly seenNumberInputs = new Set<string>();
    private readonly seenTabs = new Set<string>();
    private readonly numberIncrementEditor: TweakpaneNumberIncrementEditor;
    private readonly numericUiHub: TweakpaneNumericUiStateHub;
    private readonly folderClipboard: TweakpaneFolderClipboard;
    private readonly colorPickerDismiss: TweakpaneColorPickerDismiss;
    private readonly debugMaster: TweakpaneDebugMaster;
    private contextMenuCleanup: (() => void) | null = null;
    private toastCleanup: (() => void) | null = null;
    private paneResizeCleanup: (() => void) | null = null;
    private disposed = false;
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
        // Canonical-публикации numeric-полей для внешних UI-проекций: доступ
        // только через API hub-а, без чтения storage/DOM со стороны consumer-ов.
        this.numericUiHub = new TweakpaneNumericUiStateHub({
            resolveInternalPath: (inputApi) => this.meta.get(inputApi)?.path ?? null,
        });
        this.folderClipboard = new TweakpaneFolderClipboard(config.namespace, {
            getProjectSaveSnapshot: config.getProjectSaveSnapshot,
        });
        this.colorPickerDismiss = new TweakpaneColorPickerDismiss(pane.element);
        this.debugMaster = new TweakpaneDebugMaster(pane, config.namespace, {
            storage: config.debugMasterStorage,
        });
        const paneDocument = pane.element?.ownerDocument
            ?? (typeof document === "undefined" ? null : document);
        this.contextMenuCleanup = retainTweakpaneContextMenu(paneDocument);
        this.toastCleanup = retainTweakpaneToast(paneDocument);
        this.folderClipboard.registerRoot(pane, this.rootPath);

        this.registerRootFold(pane);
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
        // Fold/select listeners живут на emitter-ах Tweakpane и умирают вместе
        // с pane.dispose(); флаг гасит их записи, если manager снят раньше pane.
        this.disposed = true;
        window.removeEventListener("beforeunload", this.endSession);
        window.removeEventListener("pagehide", this.endSession);
        this.numericUiHub.dispose();
        this.debugMaster.dispose();
        this.colorPickerDismiss.dispose();
        this.folderClipboard.dispose();
        this.numberIncrementEditor.dispose();
        this.contextMenuCleanup?.();
        this.contextMenuCleanup = null;
        this.toastCleanup?.();
        this.toastCleanup = null;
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
        this.numericUiHub.flushNotifications();
    }

    /** Публичный numeric UI state API для host-а и внешних UI-проекций. */
    get numericUiState(): TweakpaneNumericUiStateApi {
        return this.numericUiHub;
    }

    private normalizeState(raw: unknown): TweakpaneStateStore {
        const state: TweakpaneStateStore = {
            folders: {},
            layout: {
                paneWidth: null,
            },
            numberInputs: {},
            rootFold: null,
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

        // Записи v4 и старше не содержат rootFold — root остаётся на initial
        // expanded host-а, ничего из прежнего состояния не теряется.
        const rootFold = (source as Partial<TweakpaneStateStore>).rootFold;
        if (rootFold && typeof rootFold === "object") {
            const expanded = (rootFold as Partial<RootFoldStateEntry>).expanded;
            if (typeof expanded === "boolean") {
                state.rootFold = {
                    expanded,
                    updatedAt: this.readNumber((rootFold as Partial<RootFoldStateEntry>).updatedAt),
                };
            }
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

        const readNumberInputs = (collection: unknown) => {
            if (!collection || typeof collection !== "object") return;
            Object.keys(collection).forEach((path) => {
                const entry = (collection as Record<string, unknown>)[path];
                if (!entry || typeof entry !== "object") return;
                const raw = entry as Partial<NumberInputStateEntry>;
                const step = this.readNumber(raw.step, Number.NaN);
                const hardMin = this.readNumber(raw.hardMin, Number.NaN);
                const hardMax = this.readNumber(raw.hardMax, Number.NaN);
                const rangeMin = this.readNumber(raw.rangeMin, Number.NaN);
                const rangeMax = this.readNumber(raw.rangeMax, Number.NaN);
                const hasStep = step > 0;
                const hasHardRange = Number.isFinite(hardMin) && Number.isFinite(hardMax) && hardMax > hardMin;
                const hasRange = Number.isFinite(rangeMin) && Number.isFinite(rangeMax) && rangeMax > rangeMin;
                if (!hasStep && !hasHardRange && !hasRange) return;
                state.numberInputs[path] = {
                    ...state.numberInputs[path],
                    missingCount: this.readNumber(raw.missingCount),
                    updatedAt: this.readNumber(raw.updatedAt),
                };
                if (hasStep) state.numberInputs[path].step = step;
                if (hasHardRange) {
                    state.numberInputs[path].hardMin = hardMin;
                    state.numberInputs[path].hardMax = hardMax;
                }
                if (hasRange) {
                    state.numberInputs[path].rangeMin = rangeMin;
                    state.numberInputs[path].rangeMax = rangeMax;
                }
            });
        };

        // v2 хранил только шаг в numberSteps. Сначала читаем его, затем
        // актуальный numberInputs дополняет путь range/hard-range состоянием.
        readNumberInputs((raw as any).numberSteps);
        readNumberInputs((raw as any).numberInputs);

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
                    selectedKey: typeof (entry as Partial<TabStateEntry>).selectedKey === "string"
                        ? (entry as Partial<TabStateEntry>).selectedKey as string
                        : null,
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
        // Runtime compatibility still exposes the Tweakpane 3 container
        // methods on Pane/Folder/Page. Tweakpane 4's public Pane typings omit
        // those legacy aliases, so keep the compatibility seam local instead
        // of weakening every state-manager owner type.
        const mutableContainer = container as any;

        const originalAddFolder = mutableContainer.addFolder.bind(container);
        mutableContainer.addFolder = ((params: any) => {
            const folderParams = params ?? { title: "" };
            const stateKey = this.readStateKey(folderParams);
            const localKey = stateKey !== null
                ? this.makeKeyedLocalKey("folder", stateKey)
                : this.makeFolderKey(folderParams.title);
            const path = this.makeChildPath(container, localKey);
            const parentPath = this.meta.get(container)?.path ?? this.rootPath;
            if (stateKey !== null) {
                this.adoptLegacyStatePaths(
                    this.makeChildPath(container, this.makeFolderKey(folderParams.title)),
                    path,
                );
            }
            const folder = originalAddFolder(this.stripStateKey(folderParams));

            this.registerFolder(folder, path, parentPath, localKey);
            return folder;
        });

        const originalAddTab = mutableContainer.addTab.bind(container);
        mutableContainer.addTab = ((params: any) => {
            const tabParams = params ?? { pages: [] };
            const stateKey = this.readStateKey(tabParams);
            const pageParamsList: Array<{ title?: string; stateKey?: string }> =
                Array.isArray(tabParams.pages) ? tabParams.pages : [];
            const localKey = stateKey !== null
                ? this.makeKeyedLocalKey("tab", stateKey)
                : this.makeTabKey(pageParamsList);
            const path = this.makeChildPath(container, localKey);
            const parentPath = this.meta.get(container)?.path ?? this.rootPath;
            if (stateKey !== null) {
                this.adoptLegacyStatePaths(
                    this.makeChildPath(container, this.makeTabKey(pageParamsList)),
                    path,
                );
            }
            const tab = originalAddTab(this.stripTabStateKeys(tabParams));

            this.registerTab(tab, path, parentPath, localKey, pageParamsList);
            return tab;
        });

        const originalAddInput = mutableContainer.addInput.bind(container);
        mutableContainer.addInput = ((model: Record<string, any>, key: string, params?: Record<string, any>) => {
            const localKey = this.makeInputKey(key);
            const path = this.makeChildPath(container, localKey);
            const parentPath = this.meta.get(container)?.path ?? this.rootPath;
            const resolvedParams = resolveTweakpaneSegmentedInputParams(model, key, params, path);
            const input = originalAddInput(model, key as any, resolvedParams as any);
            this.meta.set(input, { localKey, path });
            this.folderClipboard.registerInput(input, model, key, path, parentPath);
            this.addDisposeCallback(input, () => this.folderClipboard.unregister(path));
            if (isEditableScalarNumber(model, key, params)
                || isEditableIntervalNumber(model, key, params)
                || isEditablePointNumber(model, key, params)) {
                this.registerNumberInput(input, model, key, params, path);
            }
            return input;
        });
    }

    private patchTab(tab: TabApi, path: string) {
        if (this.patchedTabs.has(tab)) return;
        this.patchedTabs.add(tab);

        const originalAddPage = tab.addPage.bind(tab);
        tab.addPage = ((params: any) => {
            const stateKey = this.readStateKey(params);
            const page = originalAddPage(this.stripStateKey(params));
            const pageTitle = params?.title ?? page.title;
            const localKeyBase = stateKey !== null
                ? this.makeKeyedLocalKey("page", stateKey)
                : this.makePageKey(pageTitle);
            const pagePath = this.makePagePath(path, localKeyBase, tab.pages, page);
            if (stateKey !== null) {
                this.adoptLegacyStatePaths(
                    this.makePagePath(path, this.makePageKey(pageTitle), tab.pages, page),
                    pagePath,
                );
            }

            this.registerPage(page, pagePath, path, localKeyBase);
            this.writeTabState(path, tab);
            return page;
        }) as typeof tab.addPage;

        const originalRemovePage = tab.removePage.bind(tab);
        tab.removePage = ((index: number) => {
            const page = tab.pages[index];
            const pagePath = page ? this.meta.get(page)?.path : null;
            originalRemovePage(index);
            if (pagePath) this.folderClipboard.unregister(pagePath);
            this.writeTabState(path, tab);
        }) as typeof tab.removePage;
    }

    private patchDisposable(target: { dispose: () => void }) {
        if (this.patchedDisposables.has(target)) return;
        this.patchedDisposables.add(target);

        const originalDispose = target.dispose.bind(target);
        target.dispose = (() => {
            originalDispose();
            const callbacks = this.disposeCallbacks.get(target);
            callbacks?.forEach((callback) => callback());
            callbacks?.clear();
            this.schedulePersist();
        }) as typeof target.dispose;
    }

    private addDisposeCallback(target: { dispose: () => void }, callback: () => void) {
        this.patchDisposable(target);
        let callbacks = this.disposeCallbacks.get(target);
        if (!callbacks) {
            callbacks = new Set();
            this.disposeCallbacks.set(target, callbacks);
        }
        callbacks.add(callback);
    }

    private registerFolder(folder: FolderApi, path: string, parentPath: string, localKey?: string) {
        // meta.localKey хранит ключ без "#i": по нему makeChildPath считает
        // sibling index для одинаковых title/stateKey.
        this.meta.set(folder, {
            localKey: localKey ?? this.localKeyOfPath(path),
            path,
        });

        this.patchContainer(folder);
        this.folderClipboard.registerFolder(folder, path, parentPath);
        this.addDisposeCallback(folder, () => this.folderClipboard.unregister(path));

        const saved = this.state.folders[path];
        if (saved) {
            folder.expanded = saved.expanded;
        }

        this.writeFolderState(path, folder.expanded);
        folder.on("fold", (event: { expanded: boolean }) => {
            this.writeFolderState(path, event.expanded);
        });
    }

    private registerTab(
        tab: TabApi,
        path: string,
        parentPath: string,
        localKey: string,
        pageParams: Array<{ title?: string; stateKey?: string }>,
    ) {
        this.meta.set(tab, {
            localKey,
            path,
        });

        this.folderClipboard.registerTab(tab, path, parentPath);
        this.addDisposeCallback(tab, () => this.folderClipboard.unregister(path));
        this.patchTab(tab, path);

        tab.pages.forEach((page: TabPageApi, index: number) => {
            const pageTitle = pageParams[index]?.title ?? page.title;
            const pageStateKey = this.readStateKey(pageParams[index]);
            const localKeyBase = pageStateKey !== null
                ? this.makeKeyedLocalKey("page", pageStateKey)
                : this.makePageKey(pageTitle);
            const pagePath = this.makePagePath(path, localKeyBase, tab.pages, page);
            if (pageStateKey !== null) {
                this.adoptLegacyStatePaths(
                    this.makePagePath(path, this.makePageKey(pageTitle), tab.pages, page),
                    pagePath,
                );
            }
            this.registerPage(page, pagePath, path, localKeyBase);
        });

        this.applyTabState(path, tab);
        this.writeTabState(path, tab);
        tab.on("select", () => {
            this.writeTabState(path, tab);
        });
    }

    private registerPage(page: TabPageApi, path: string, parentPath: string, localKey?: string) {
        this.meta.set(page, {
            localKey: localKey ?? this.localKeyOfPath(path),
            path,
        });

        this.patchContainer(page);
        this.folderClipboard.registerPage(page, path, parentPath);
    }

    private registerNumberInput(
        api: any,
        model: Record<string, any>,
        key: string,
        params: Record<string, any> | undefined,
        path: string,
    ) {
        const handle = this.numberIncrementEditor.register({
            api,
            key,
            model,
            params,
            path,
            savedHardRange: this.readSavedNumberHardRange(path),
            savedRange: this.readSavedNumberRange(path),
            savedStep: this.state.numberInputs[path]?.step ?? null,
            onSaveHardRange: (range) => this.writeNumberHardRange(path, range),
            onSaveRange: (range) => this.writeNumberRange(path, range),
            onSaveStep: (step) => this.writeNumberStep(path, step),
            onResetHardRange: () => this.deleteNumberHardRange(path),
            onResetRange: () => this.deleteNumberRange(path),
            onResetStep: () => this.deleteNumberStep(path),
        });
        if (!handle) return;
        this.seenNumberInputs.add(path);
        this.numericUiHub.attachField(path, handle);
        this.addDisposeCallback(api, () => this.numericUiHub.detachField(path, handle));
    }

    private readSavedNumberHardRange(path: string): NumberSliderRange | null {
        const entry = this.state.numberInputs[path];
        if (!entry) return null;
        if (!Number.isFinite(entry.hardMin) || !Number.isFinite(entry.hardMax)) return null;
        if (!((entry.hardMax as number) > (entry.hardMin as number))) return null;
        return {
            min: entry.hardMin as number,
            max: entry.hardMax as number,
        };
    }

    private readSavedNumberRange(path: string): NumberSliderRange | null {
        const entry = this.state.numberInputs[path];
        if (!entry) return null;
        if (!Number.isFinite(entry.rangeMin) || !Number.isFinite(entry.rangeMax)) return null;
        if (!((entry.rangeMax as number) > (entry.rangeMin as number))) return null;
        return {
            min: entry.rangeMin as number,
            max: entry.rangeMax as number,
        };
    }

    private applyTabState(path: string, tab: TabApi) {
        const saved = this.state.tabs[path];
        if (!saved || tab.pages.length === 0) return;

        let targetIndex = -1;

        // Сначала стабильный ключ страницы, затем legacy title, затем index.
        if (saved.selectedKey) {
            targetIndex = tab.pages.findIndex((page: TabPageApi) => {
                const meta = this.meta.get(page);
                return meta ? this.lastPathPart(meta.path) === saved.selectedKey : false;
            });
        }

        if (targetIndex < 0 && saved.selectedTitle) {
            targetIndex = tab.pages.findIndex((page: TabPageApi) => page.title === saved.selectedTitle);
        }

        if (targetIndex < 0 && saved.selectedIndex >= 0 && saved.selectedIndex < tab.pages.length) {
            targetIndex = saved.selectedIndex;
        }

        if (targetIndex < 0 || targetIndex >= tab.pages.length) return;
        tab.pages[targetIndex].selected = true;
    }

    private registerRootFold(pane: Pane) {
        // Tweakpane 3 runtime Pane наследует FolderApi, но его опубликованный
        // pane.d.ts не протягивает fold members через RootApi при компиляции
        // source-пакета из соседнего host repo. Это только type seam: runtime
        // объект тот же самый FolderApi и не оборачивается вторым state owner.
        const foldablePane = pane as unknown as FolderApi;
        // Root Pane без title не имеет fold-бара: состояние не пишем и не
        // восстанавливаем, чтобы не спрятать содержимое без способа развернуть.
        if (foldablePane.title === undefined) return;

        const saved = this.state.rootFold;
        if (saved) {
            foldablePane.expanded = saved.expanded;
        }

        this.writeRootFoldState(foldablePane.expanded);
        foldablePane.on("fold", (event: { expanded: boolean }) => {
            this.writeRootFoldState(event.expanded);
        });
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
        const selectedIndex = tab.pages.findIndex((page: TabPageApi) => page.selected);
        const selectedPage = selectedIndex >= 0 ? tab.pages[selectedIndex] : null;
        const selectedMeta = selectedPage ? this.meta.get(selectedPage) : null;

        this.seenTabs.add(path);
        this.state.tabs[path] = {
            missingCount: 0,
            pageTitles: tab.pages.map((page: TabPageApi) => page.title),
            selectedIndex,
            selectedKey: selectedMeta ? this.lastPathPart(selectedMeta.path) : null,
            selectedTitle: selectedPage?.title ?? null,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
    }

    private writeRootFoldState(expanded: boolean) {
        this.state.rootFold = {
            expanded,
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
        this.seenNumberInputs.add(path);
        this.state.numberInputs[path] = {
            ...this.state.numberInputs[path],
            missingCount: 0,
            step,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
        this.numericUiHub.markChangedByInternalPath(path);
    }

    private deleteNumberStep(path: string) {
        this.seenNumberInputs.add(path);
        const entry = this.state.numberInputs[path];
        if (!entry || entry.step === undefined) return;
        delete entry.step;
        entry.updatedAt = Date.now();
        if (
            (entry.rangeMin === undefined || entry.rangeMax === undefined)
            && (entry.hardMin === undefined || entry.hardMax === undefined)
        ) {
            delete this.state.numberInputs[path];
        }
        this.schedulePersist();
        this.numericUiHub.markChangedByInternalPath(path);
    }

    private writeNumberHardRange(path: string, range: NumberSliderRange) {
        if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || !(range.max > range.min)) return;
        this.seenNumberInputs.add(path);
        this.state.numberInputs[path] = {
            ...this.state.numberInputs[path],
            hardMax: range.max,
            hardMin: range.min,
            missingCount: 0,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
        this.numericUiHub.markChangedByInternalPath(path);
    }

    private deleteNumberHardRange(path: string) {
        this.seenNumberInputs.add(path);
        const entry = this.state.numberInputs[path];
        if (!entry || (entry.hardMin === undefined && entry.hardMax === undefined)) return;
        delete entry.hardMin;
        delete entry.hardMax;
        entry.updatedAt = Date.now();
        if (
            entry.step === undefined
            && (entry.rangeMin === undefined || entry.rangeMax === undefined)
        ) {
            delete this.state.numberInputs[path];
        }
        this.schedulePersist();
        this.numericUiHub.markChangedByInternalPath(path);
    }

    private writeNumberRange(path: string, range: NumberSliderRange) {
        if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || !(range.max > range.min)) return;
        this.seenNumberInputs.add(path);
        this.state.numberInputs[path] = {
            ...this.state.numberInputs[path],
            missingCount: 0,
            rangeMax: range.max,
            rangeMin: range.min,
            updatedAt: Date.now(),
        };
        this.schedulePersist();
        this.numericUiHub.markChangedByInternalPath(path);
    }

    private deleteNumberRange(path: string) {
        this.seenNumberInputs.add(path);
        const entry = this.state.numberInputs[path];
        if (!entry || (entry.rangeMin === undefined && entry.rangeMax === undefined)) return;
        delete entry.rangeMin;
        delete entry.rangeMax;
        entry.updatedAt = Date.now();
        if (
            entry.step === undefined
            && (entry.hardMin === undefined || entry.hardMax === undefined)
        ) {
            delete this.state.numberInputs[path];
        }
        this.schedulePersist();
        this.numericUiHub.markChangedByInternalPath(path);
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

        Object.keys(this.state.numberInputs).forEach((path) => {
            if (this.seenNumberInputs.has(path)) {
                this.state.numberInputs[path].missingCount = 0;
                return;
            }

            const nextMissingCount = (this.state.numberInputs[path].missingCount ?? 0) + 1;
            if (nextMissingCount >= MAX_MISSING_SESSIONS) {
                delete this.state.numberInputs[path];
                return;
            }
            this.state.numberInputs[path].missingCount = nextMissingCount;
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
        if (this.disposed) return;
        if (this.persistTimer !== null) return;
        this.persistTimer = window.setTimeout(() => {
            this.persistTimer = null;
            this.flushPersist();
        }, 0);
    }

    private flushPersist() {
        const hasFolders = Object.keys(this.state.folders).length > 0;
        const hasLayout = this.state.layout.paneWidth !== null;
        const hasNumberInputs = Object.keys(this.state.numberInputs).length > 0;
        const hasRootFold = this.state.rootFold !== null;
        const hasTabs = Object.keys(this.state.tabs).length > 0;

        if (!hasFolders && !hasLayout && !hasNumberInputs && !hasRootFold && !hasTabs) {
            this.config.write(null);
            return;
        }

        this.config.write({
            folders: this.state.folders,
            layout: this.state.layout,
            numberInputs: this.state.numberInputs,
            rootFold: this.state.rootFold,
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
        (parent as any).children.forEach((child: any) => {
            const childMeta = this.meta.get(child);
            if (!childMeta) return;
            if (childMeta.localKey !== localKey) return;
            siblingIndex += 1;
        });

        // Путь строим от фактической структуры GUI, а не от текущего title,
        // потому что title может меняться уже после создания папки.
        return `${parentMeta.path}/${localKey}#${siblingIndex}`;
    }

    private makePagePath(tabPath: string, localKeyBase: string, pages: TabPageApi[], targetPage: TabPageApi) {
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

    private makePageKey(title: string | undefined) {
        return `page:${this.encodePart(this.readTitle(title))}`;
    }

    private makeInputKey(key: string) {
        return `input:${this.encodePart(String(key || "untitled"))}`;
    }

    private makeTabKey(pages: Array<{ title?: string }> = []) {
        const pageTitles = pages.map((page) => this.encodePart(this.readTitle(page?.title)));
        return `tab:${pageTitles.join("|") || "default"}`;
    }

    // Explicit stateKey живёт в собственном kind-префиксе ("folder-key:"),
    // поэтому не может столкнуться с title-производным "folder:<...>".
    private makeKeyedLocalKey(kind: "folder" | "tab" | "page", stateKey: string) {
        return `${kind}-key:${this.encodePart(stateKey)}`;
    }

    private readStateKey(params: unknown): string | null {
        if (!params || typeof params !== "object") return null;
        const raw = (params as { stateKey?: unknown }).stateKey;
        if (typeof raw !== "string") return null;
        const trimmed = raw.trim();
        return trimmed.length > 0 ? trimmed : null;
    }

    /** stateKey — контракт state manager-а: в Tweakpane params не передаётся. */
    private stripStateKey<T>(params: T): T {
        if (!params || typeof params !== "object" || !("stateKey" in (params as unknown as object))) {
            return params;
        }
        const clone = { ...(params as unknown as Record<string, unknown>) };
        delete clone.stateKey;
        return clone as unknown as T;
    }

    private stripTabStateKeys<T>(params: T): T {
        if (!params || typeof params !== "object") return params;
        const source = params as Record<string, unknown>;
        const pages = Array.isArray(source.pages) ? source.pages : null;
        const hasTabKey = "stateKey" in source;
        const hasPageKeys = pages !== null && pages.some((page) =>
            page !== null && typeof page === "object" && "stateKey" in (page as object));
        if (!hasTabKey && !hasPageKeys) return params;

        const clone = { ...source };
        delete clone.stateKey;
        if (pages !== null && hasPageKeys) {
            clone.pages = pages.map((page) => this.stripStateKey(page));
        }
        return clone as unknown as T;
    }

    /**
     * Первый переход владельца на explicit stateKey: fold/tab/numeric записи
     * со старого title-производного пути один раз переносятся на стабильный
     * путь, чтобы состояние пользователя не терялось. Adoption строго
     * одноразовый: если у keyed-пути уже есть любое состояние, перенос был
     * выполнен ранее — повторный запуск украл бы записи живого unkeyed
     * sibling-а, чей title совпадает с legacy-догадкой.
     */
    private adoptLegacyStatePaths(legacyPath: string, path: string) {
        if (legacyPath === path) return;

        const collections: Array<Record<string, unknown>> = [
            this.state.folders,
            this.state.numberInputs,
            this.state.tabs,
        ];
        const keyedPrefix = `${path}/`;
        const alreadyAdopted = collections.some((collection) =>
            Object.keys(collection).some((entryPath) =>
                entryPath === path || entryPath.startsWith(keyedPrefix)));
        if (alreadyAdopted) return;

        let changed = false;
        const legacyPrefix = `${legacyPath}/`;
        collections.forEach((collection) => {
            Object.keys(collection).forEach((entryPath) => {
                if (entryPath !== legacyPath && !entryPath.startsWith(legacyPrefix)) return;
                collection[`${path}${entryPath.slice(legacyPath.length)}`] = collection[entryPath];
                delete collection[entryPath];
                changed = true;
            });
        });

        if (changed) this.schedulePersist();
    }

    private localKeyOfPath(path: string) {
        const part = this.lastPathPart(path);
        const hashIndex = part.lastIndexOf("#");
        return hashIndex > 0 ? part.slice(0, hashIndex) : part;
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
