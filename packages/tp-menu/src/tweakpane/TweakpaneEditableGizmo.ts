import "./TweakpaneEditableGizmo.scss";

/**
 * Minimal UI-facing projection of an editable transform. Scene ownership,
 * cameras and Three.js objects deliberately remain in the host application.
 */
export type TweakpaneEditableTransformMetadata = Readonly<{
    id: string;
    label: string;
    operation: string;
    valueKind: string;
    space: string;
    axes: readonly string[];
    frame: string;
    debugGate: string;
    activationHint?: string;
    visibilityHint?: string;
    color: string;
}>;

export type TweakpaneEditableGizmoRegistration = {
    input: { element?: HTMLElement; disabled?: boolean };
    metadata: TweakpaneEditableTransformMetadata;
    /** Короткая явная подпись для нескольких смыслов рядом с одним owner-блоком. */
    buttonText?: string;
    isActive: () => boolean;
    setActive: (active: boolean) => void;
    isAvailable?: () => boolean;
};

export type TweakpaneEditableGizmoHandle = {
    dispose: () => void;
    sync: () => void;
};

/** Adds the scene-editor selector only to an explicitly registered input. */
export function registerTweakpaneEditableGizmo(
    registration: TweakpaneEditableGizmoRegistration,
): TweakpaneEditableGizmoHandle {
    const row = registration.input.element;
    const valueHost = row?.querySelector(":scope > .tp-lblv_v");
    if (!(row instanceof HTMLElement) || !(valueHost instanceof HTMLElement)) {
        return { dispose: () => {}, sync: () => {} };
    }

    const existing = Array.from(
        valueHost.querySelectorAll(":scope > .tp-editable-gizmo-trigger"),
    ).find((candidate) => (
        (candidate as HTMLElement).dataset.editableGizmoId === registration.metadata.id
    ));
    if (existing instanceof HTMLButtonElement) {
        return { dispose: () => {}, sync: () => {} };
    }

    const button = document.createElement("button");
    const previousValueHostPaddingRight = valueHost.style.paddingRight;
    button.type = "button";
    button.className = "tp-editable-gizmo-trigger";
    const buttonText = registration.buttonText?.trim() || "⌖";
    button.textContent = buttonText;
    if (buttonText !== "⌖") {
        button.classList.add("tp-editable-gizmo-trigger-labeled");
        const width = Math.max(13, Math.min(72, 9 + buttonText.length * 6));
        button.style.width = `${width}px`;
        button.style.minWidth = `${width}px`;
        valueHost.style.paddingRight = `${width + 4}px`;
    }
    button.dataset.editableGizmoId = registration.metadata.id;
    button.dataset.editableGizmoOperation = registration.metadata.operation;
    button.dataset.editableGizmoValueKind = registration.metadata.valueKind;
    button.dataset.editableGizmoSpace = registration.metadata.space;
    button.dataset.editableGizmoAxes = registration.metadata.axes.join("");
    button.style.setProperty("--tp-editable-gizmo-color", registration.metadata.color);
    button.setAttribute("aria-pressed", "false");

    const sync = () => {
        const available = registration.isAvailable?.() ?? true;
        const active = available && registration.isActive();
        button.disabled = !available || registration.input.disabled === true;
        button.classList.toggle("tp-editable-gizmo-trigger-active", active);
        button.setAttribute("aria-pressed", String(active));
        const visibilityHint = registration.metadata.visibilityHint
            ?? "видимость гизмо — только ⌖ (или D Off); Escape завершает только drag, клик в пустоту гизмо не прячет";
        const activationHint = registration.metadata.activationHint
            ?? `D: ${registration.metadata.debugGate}`;
        button.title = available
            ? `${registration.metadata.label} · ${registration.metadata.operation} / ${registration.metadata.valueKind} · ${registration.metadata.frame} · ${activationHint} · ${visibilityHint}`
            : `${registration.metadata.label} · сначала включите ${activationHint}`;
        button.setAttribute("aria-label", button.title);
    };

    const onPointerDown = (event: PointerEvent) => {
        event.preventDefault();
        event.stopPropagation();
    };
    const onClick = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (button.disabled) return;
        registration.setActive(!registration.isActive());
        sync();
    };
    button.addEventListener("pointerdown", onPointerDown);
    button.addEventListener("click", onClick);
    row.classList.add("tp-editable-gizmo-row");
    if (valueHost.querySelector(":scope > .tp-number-increment-trigger")) {
        row.classList.add("tp-editable-gizmo-with-number-editor");
    }
    valueHost.appendChild(button);
    sync();

    return {
        sync,
        dispose: () => {
            button.removeEventListener("pointerdown", onPointerDown);
            button.removeEventListener("click", onClick);
            button.remove();
            if (buttonText !== "⌖") {
                valueHost.style.paddingRight = previousValueHostPaddingRight;
            }
            row.classList.remove(
                "tp-editable-gizmo-row",
                "tp-editable-gizmo-with-number-editor",
            );
        },
    };
}
