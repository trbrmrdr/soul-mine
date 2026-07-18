const OPEN_COLOR_PICKER_SELECTOR = ".tp-colv.tp-colv-expanded";
const VISIBLE_POPUP_SELECTOR = ".tp-popv.tp-popv-v";
const SWATCH_BUTTON_SELECTOR = ".tp-colswv_b";

export default class TweakpaneColorPickerDismiss {
    constructor(private readonly paneElement: HTMLElement) {
        document.addEventListener("pointerdown", this.onDocumentPointerDown, true);
        window.addEventListener("blur", this.onWindowBlur);
    }

    dispose() {
        document.removeEventListener("pointerdown", this.onDocumentPointerDown, true);
        window.removeEventListener("blur", this.onWindowBlur);
    }

    private readonly onDocumentPointerDown = (event: PointerEvent) => {
        const path = event.composedPath();
        this.getOpenColorPickers().forEach((picker) => {
            if (path.includes(picker)) return;
            this.closePicker(picker);
        });
    };

    private readonly onWindowBlur = () => {
        this.getOpenColorPickers().forEach((picker) => this.closePicker(picker));
    };

    private getOpenColorPickers() {
        return Array.from(this.paneElement.querySelectorAll<HTMLElement>(OPEN_COLOR_PICKER_SELECTOR))
            .filter((picker) => picker.querySelector(VISIBLE_POPUP_SELECTOR));
    }

    private closePicker(picker: HTMLElement) {
        const activeElement = picker.ownerDocument.activeElement;
        if (activeElement instanceof HTMLElement && picker.contains(activeElement)) {
            // Tweakpane обновляет внутренний foldable state своим штатным blur-handler.
            activeElement.blur();
        }
        if (!picker.classList.contains("tp-colv-expanded")) return;

        // Fallback для браузеров, где программный blur не сообщает relatedTarget.
        picker.querySelector<HTMLButtonElement>(SWATCH_BUTTON_SELECTOR)?.click();
    }
}
