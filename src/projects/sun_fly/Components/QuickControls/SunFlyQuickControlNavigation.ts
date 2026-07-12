import type { FolderApi } from "tweakpane";

export const SUNFLY_QUICK_CONTROL_TARGETS = {
    grassEnabled: "sunfly.grass.enabled",
} as const;

export type SunFlyQuickControlTargetId = typeof SUNFLY_QUICK_CONTROL_TARGETS[keyof typeof SUNFLY_QUICK_CONTROL_TARGETS];
export type SunFlyQuickControlRevealMode = "reveal" | "focus";

type TweakpaneElementApi = {
    readonly element: HTMLElement;
};

type SunFlyQuickControlTarget = {
    root: FolderApi;
    ancestors: readonly FolderApi[];
    target: TweakpaneElementApi;
};

const TARGET_FLASH_CLASS = "sunfly-quick-control-target-flash";
const targets = new Map<SunFlyQuickControlTargetId, SunFlyQuickControlTarget>();
const flashTimers = new WeakMap<HTMLElement, number>();

const asFolder = (value: unknown): FolderApi | null => {
    if (!value || typeof value !== "object") return null;
    const candidate = value as Partial<FolderApi>;
    return Array.isArray(candidate.children) && typeof candidate.expanded === "boolean"
        ? candidate as FolderApi
        : null;
};

const collapseUnrelatedFolders = (root: FolderApi, keepOpen: ReadonlySet<FolderApi>) => {
    const visit = (folder: FolderApi) => {
        folder.children.forEach((child) => {
            const childFolder = asFolder(child);
            if (!childFolder) return;
            childFolder.expanded = keepOpen.has(childFolder);
            visit(childFolder);
        });
    };
    visit(root);
};

const flashTarget = (element: HTMLElement) => {
    const previousTimer = flashTimers.get(element);
    if (previousTimer !== undefined) window.clearTimeout(previousTimer);
    element.classList.remove(TARGET_FLASH_CLASS);
    void element.offsetWidth;
    element.classList.add(TARGET_FLASH_CLASS);
    const timer = window.setTimeout(() => {
        element.classList.remove(TARGET_FLASH_CLASS);
        flashTimers.delete(element);
    }, 1050);
    flashTimers.set(element, timer);
};

export function registerSunFlyQuickControlTarget(
    id: SunFlyQuickControlTargetId,
    target: SunFlyQuickControlTarget,
) {
    targets.set(id, target);
    return () => {
        if (targets.get(id) === target) targets.delete(id);
    };
}

export function revealSunFlyQuickControlTarget(
    id: SunFlyQuickControlTargetId,
    mode: SunFlyQuickControlRevealMode = "reveal",
) {
    if (typeof document === "undefined") return false;
    const entry = targets.get(id);
    const targetElement = entry?.target.element;
    if (!entry || !targetElement?.isConnected || !entry.root.element?.isConnected) return false;

    if (mode === "focus") {
        collapseUnrelatedFolders(entry.root, new Set(entry.ancestors));
    }
    entry.ancestors.forEach((folder) => {
        folder.expanded = true;
    });

    const reveal = () => {
        targetElement.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        flashTarget(targetElement);
    };
    if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => requestAnimationFrame(reveal));
    } else {
        reveal();
    }
    return true;
}
