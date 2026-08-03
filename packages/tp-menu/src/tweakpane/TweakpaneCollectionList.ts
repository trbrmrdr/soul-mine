export type TweakpaneCollectionListItem = {
    id: string;
    label: string;
    description?: string;
    selected?: boolean;
    visible?: boolean;
    disabled?: boolean;
    canToggleVisible?: boolean;
    canMoveUp?: boolean;
    canMoveDown?: boolean;
    canDelete?: boolean;
};

export type TweakpaneCollectionMoveDirection = -1 | 1;

export type TweakpaneCollectionListOptions = {
    parent: { addBlade: (params: Record<string, unknown>) => any };
    getItems: () => readonly TweakpaneCollectionListItem[];
    ariaLabel?: string;
    emptyLabel?: string;
    onSelect?: (item: TweakpaneCollectionListItem) => void | Promise<void>;
    onVisibleChange?: (
        item: TweakpaneCollectionListItem,
        visible: boolean,
    ) => void | Promise<void>;
    onMove?: (
        item: TweakpaneCollectionListItem,
        direction: TweakpaneCollectionMoveDirection,
    ) => void | Promise<void>;
    onDelete?: (item: TweakpaneCollectionListItem) => void | Promise<void>;
};

export type TweakpaneCollectionListHandle = {
    readonly api: any;
    readonly element: HTMLDivElement;
    refresh: () => void;
    dispose: () => void;
};

type CollectionAction = "select" | "visible" | "up" | "down" | "delete";

const BLADE_CLASS = "tp-menu-collection-list-blade";
const LIST_CLASS = "tp-menu-collection-list";

function safeId(value: string) {
    return encodeURIComponent(String(value || "item"));
}

/**
 * Adds a compact, host-neutral collection editor to any Tweakpane blade rack.
 * The host remains the only owner of item state; `refresh()` projects the latest
 * `getItems()` result and never keeps a second collection model.
 */
export function addTweakpaneCollectionList(
    options: TweakpaneCollectionListOptions,
): TweakpaneCollectionListHandle | null {
    if (typeof document === "undefined") return null;

    const api = options.parent.addBlade({
        view: "text",
        label: "",
        value: "",
        parse: (value: unknown) => String(value ?? ""),
    });
    const bladeElement = api?.element instanceof HTMLElement ? api.element : null;
    const valueHost = bladeElement?.querySelector(":scope > .tp-lblv_v") as HTMLElement | null;
    if (!bladeElement || !valueHost) {
        api?.dispose?.();
        return null;
    }

    bladeElement.classList.add(BLADE_CLASS);
    valueHost.replaceChildren();
    const root = valueHost.ownerDocument.createElement("div");
    root.className = LIST_CLASS;
    root.setAttribute("role", "listbox");
    root.setAttribute("aria-label", options.ariaLabel || "Collection items");
    valueHost.appendChild(root);

    let disposed = false;
    let rowCleanups: Array<() => void> = [];

    const clearRows = () => {
        rowCleanups.forEach((cleanup) => cleanup());
        rowCleanups = [];
        root.replaceChildren();
    };

    const bind = (
        element: HTMLElement,
        type: string,
        listener: EventListener,
    ) => {
        element.addEventListener(type, listener);
        rowCleanups.push(() => element.removeEventListener(type, listener));
    };

    const focusRelative = (itemId: string, offset: number) => {
        const buttons = Array.from(
            root.querySelectorAll<HTMLButtonElement>('button[data-collection-action="select"]'),
        );
        if (!buttons.length) return;
        const currentIndex = buttons.findIndex((button) => button.dataset.itemId === itemId);
        const nextIndex = Math.max(0, Math.min(buttons.length - 1, currentIndex + offset));
        buttons[nextIndex]?.focus({ preventScroll: true });
    };

    const run = (
        callback: (() => void | Promise<void>) | null,
        context: string,
    ) => {
        if (!callback || disposed) return;
        try {
            const result = callback();
            if (result && typeof (result as Promise<void>).then === "function") {
                void (result as Promise<void>).then(
                    () => refresh(),
                    (error) => console.error(`[TP-menu collection] ${context}`, error),
                );
            } else {
                refresh();
            }
        } catch (error) {
            console.error(`[TP-menu collection] ${context}`, error);
        }
    };

    const makeActionButton = ({
        action,
        item,
        label,
        text,
        disabled,
        onActivate,
    }: {
        action: CollectionAction;
        item: TweakpaneCollectionListItem;
        label: string;
        text: string;
        disabled: boolean;
        onActivate: () => void | Promise<void>;
    }) => {
        const button = root.ownerDocument.createElement("button");
        button.type = "button";
        button.className = `${LIST_CLASS}__action`;
        button.dataset.collectionAction = action;
        button.dataset.itemId = item.id;
        button.disabled = disabled;
        button.textContent = text;
        button.title = label;
        button.setAttribute("aria-label", label);
        button.setAttribute("aria-disabled", String(disabled));
        bind(button, "pointerdown", ((event: Event) => event.stopPropagation()) as EventListener);
        bind(button, "click", ((event: Event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!button.disabled) run(onActivate, `${action}:${item.id}`);
        }) as EventListener);
        return button;
    };

    const refresh = () => {
        if (disposed) return;
        const active = root.ownerDocument.activeElement as HTMLElement | null;
        const focusItemId = root.contains(active) ? active?.dataset.itemId ?? null : null;
        const focusAction = root.contains(active)
            ? active?.dataset.collectionAction as CollectionAction | undefined
            : undefined;
        clearRows();

        const items = [...options.getItems()];
        if (!items.length) {
            const empty = root.ownerDocument.createElement("div");
            empty.className = `${LIST_CLASS}__empty`;
            empty.textContent = options.emptyLabel || "No items";
            root.appendChild(empty);
            return;
        }

        items.forEach((item, index) => {
            const id = String(item.id || "").trim();
            if (!id) throw new Error("TP-menu collection item id is required");
            const disabled = item.disabled === true;
            const row = root.ownerDocument.createElement("div");
            row.className = `${LIST_CLASS}__row`;
            row.dataset.itemId = id;
            row.dataset.selected = String(item.selected === true);
            row.dataset.visible = String(item.visible !== false);
            row.dataset.hasVisibility = String(options.onVisibleChange != null);
            row.setAttribute("role", "none");
            row.id = `${LIST_CLASS}-${safeId(id)}`;

            if (options.onVisibleChange) {
                const visible = item.visible !== false;
                const visibility = makeActionButton({
                    action: "visible",
                    item,
                    label: visible ? `Hide ${item.label}` : `Show ${item.label}`,
                    text: visible ? "●" : "○",
                    disabled: disabled || item.canToggleVisible === false,
                    onActivate: () => options.onVisibleChange?.(item, !visible),
                });
                visibility.classList.add(`${LIST_CLASS}__visibility`);
                visibility.setAttribute("aria-pressed", String(visible));
                row.appendChild(visibility);
            }

            const select = makeActionButton({
                action: "select",
                item,
                label: `Select ${item.label}`,
                text: "",
                disabled: disabled || !options.onSelect,
                onActivate: () => options.onSelect?.(item),
            });
            select.classList.add(`${LIST_CLASS}__select`);
            select.setAttribute("role", "option");
            select.setAttribute("aria-selected", String(item.selected === true));
            const label = root.ownerDocument.createElement("span");
            label.className = `${LIST_CLASS}__label`;
            label.textContent = item.label;
            select.appendChild(label);
            if (item.description) {
                const description = root.ownerDocument.createElement("span");
                description.className = `${LIST_CLASS}__description`;
                description.textContent = item.description;
                select.appendChild(description);
            }
            bind(select, "keydown", ((event: KeyboardEvent) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                    event.preventDefault();
                    event.stopPropagation();
                    const direction: TweakpaneCollectionMoveDirection = event.key === "ArrowUp" ? -1 : 1;
                    if (event.altKey && options.onMove) {
                        const allowed = direction < 0
                            ? index > 0 && item.canMoveUp !== false
                            : index < items.length - 1 && item.canMoveDown !== false;
                        if (allowed) run(() => options.onMove?.(item, direction), `move:${item.id}`);
                    } else {
                        focusRelative(id, direction);
                    }
                } else if ((event.key === "Delete" || event.key === "Backspace") && options.onDelete) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!disabled && item.canDelete !== false) {
                        run(() => options.onDelete?.(item), `delete:${item.id}`);
                    }
                } else if (event.key === "Home" || event.key === "End") {
                    event.preventDefault();
                    event.stopPropagation();
                    const target = event.key === "Home" ? 0 : items.length - 1;
                    const buttons = root.querySelectorAll<HTMLButtonElement>(
                        'button[data-collection-action="select"]',
                    );
                    buttons[target]?.focus({ preventScroll: true });
                }
            }) as EventListener);
            row.appendChild(select);

            const actions = root.ownerDocument.createElement("div");
            actions.className = `${LIST_CLASS}__actions`;
            if (options.onMove) {
                actions.appendChild(makeActionButton({
                    action: "up",
                    item,
                    label: `Move ${item.label} up`,
                    text: "↑",
                    disabled: disabled || index === 0 || item.canMoveUp === false,
                    onActivate: () => options.onMove?.(item, -1),
                }));
                actions.appendChild(makeActionButton({
                    action: "down",
                    item,
                    label: `Move ${item.label} down`,
                    text: "↓",
                    disabled: disabled || index === items.length - 1 || item.canMoveDown === false,
                    onActivate: () => options.onMove?.(item, 1),
                }));
            }
            if (options.onDelete) {
                const remove = makeActionButton({
                    action: "delete",
                    item,
                    label: `Delete ${item.label}`,
                    text: "×",
                    disabled: disabled || item.canDelete === false,
                    onActivate: () => options.onDelete?.(item),
                });
                remove.dataset.tone = "danger";
                actions.appendChild(remove);
            }
            if (actions.childElementCount > 0) row.appendChild(actions);
            root.appendChild(row);
        });

        if (focusItemId && focusAction) {
            const focusTarget = Array.from(root.querySelectorAll<HTMLButtonElement>("button"))
                .find((button) => (
                    button.dataset.itemId === focusItemId
                    && button.dataset.collectionAction === focusAction
                ));
            focusTarget?.focus({ preventScroll: true });
        }
    };

    const originalDispose = typeof api?.dispose === "function" ? api.dispose.bind(api) : null;
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        clearRows();
        root.remove();
        originalDispose?.();
    };
    if (originalDispose) api.dispose = dispose;

    refresh();
    return { api, element: root, refresh, dispose };
}
