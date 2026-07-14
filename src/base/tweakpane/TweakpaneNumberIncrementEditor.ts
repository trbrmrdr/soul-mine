import { Pane } from "tweakpane";

import "./TweakpaneNumberIncrementEditor.scss";

type NumberInputParams = {
    format?: (value: number) => string;
    label?: string;
    max?: number;
    min?: number;
    options?: unknown;
    step?: number;
    view?: string;
};

export type NumberIncrementRegistration = {
    api: any;
    key: string;
    model: Record<string, any>;
    params?: NumberInputParams;
    path: string;
    savedStep?: number | null;
    onReset: () => void;
    onSave: (step: number) => void;
};

type ValueMapBaseline = {
    map: any;
    key: "draggingScale" | "formatter";
    value: unknown;
};

type ControllerStepBaseline = {
    controller: any;
    value: number;
};

type StepConstraintBaseline = {
    constraint: any;
    value: number;
};

type NumberIncrementEntry = {
    api: any;
    baseStep: number;
    button: HTMLButtonElement;
    controllerSteps: ControllerStepBaseline[];
    customFormat: boolean;
    integerOnly: boolean;
    key: string;
    label: string;
    model: Record<string, any>;
    onReset: () => void;
    onSave: (step: number) => void;
    path: string;
    row: HTMLElement;
    step: number;
    stepConstraint: StepConstraintBaseline | null;
    valueMaps: ValueMapBaseline[];
};

const MIN_STEP = 1e-12;
const MAX_STEP = 1e12;

function finitePositive(value: unknown) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
}

function inferBaseStep(value: number, params?: NumberInputParams) {
    const explicit = finitePositive(params?.step);
    if (explicit !== null) return explicit;
    const magnitude = Math.abs(Number(value) || 0);
    if (magnitude === 0) return 0.1;
    return Math.pow(10, Math.floor(Math.log10(magnitude)) - 1);
}

function isIntegerField(value: number, params?: NumberInputParams) {
    const step = finitePositive(params?.step);
    if (step === null || step < 1 || !Number.isInteger(step)) return false;
    if (!Number.isInteger(value)) return false;
    const bounds = [params?.min, params?.max].filter((item) => item !== undefined);
    return bounds.every((item) => Number.isInteger(Number(item)));
}

function normalizeStep(value: unknown, integerOnly: boolean) {
    const finite = finitePositive(value);
    if (finite === null) return null;
    const clamped = Math.min(MAX_STEP, Math.max(integerOnly ? 1 : MIN_STEP, finite));
    return integerOnly ? Math.max(1, Math.round(clamped)) : clamped;
}

function nearlyEqual(a: number, b: number) {
    const scale = Math.max(1, Math.abs(a), Math.abs(b));
    return Math.abs(a - b) <= scale * 1e-12;
}

function formatExact(value: number) {
    const absolute = Math.abs(value);
    if ((absolute > 0 && absolute < 1e-6) || absolute >= 1e7) {
        return value.toExponential(6).replace(/\.0+(?=e)/, "").replace(/(\.\d*?)0+(?=e)/, "$1");
    }
    return Number(value.toPrecision(12)).toString();
}

const SUPER_DIGITS: Record<string, string> = {
    "-": "⁻",
    "0": "⁰",
    "1": "¹",
    "2": "²",
    "3": "³",
    "4": "⁴",
    "5": "⁵",
    "6": "⁶",
    "7": "⁷",
    "8": "⁸",
    "9": "⁹",
};

function superscript(value: number) {
    return String(value).split("").map((char) => SUPER_DIGITS[char] ?? char).join("");
}

function formatBadge(step: number) {
    const exponent = Math.floor(Math.log10(step));
    const coefficient = step / Math.pow(10, exponent);
    if (nearlyEqual(coefficient, 1)) return `Δ10${superscript(exponent)}`;
    const compactCoefficient = Number(coefficient.toPrecision(3));
    return `Δ${compactCoefficient}e${exponent}`;
}

function decimalDigits(step: number) {
    const normalized = Number(step.toPrecision(12));
    const [coefficient, exponentText = "0"] = normalized.toExponential().split("e");
    const fractionLength = (coefficient.split(".")[1] ?? "").replace(/0+$/, "").length;
    const exponent = Number(exponentText);
    return Math.min(12, Math.max(0, fractionLength - exponent));
}

function createFormatter(step: number) {
    const digits = decimalDigits(step);
    return (value: number) => {
        if (!Number.isFinite(value)) return String(value);
        if (Math.abs(value) >= 1e12 || (Math.abs(value) > 0 && Math.abs(value) < 1e-9)) {
            return value.toExponential(Math.min(8, Math.max(1, digits)));
        }
        return value.toFixed(digits);
    };
}

function draggingScale(step: number) {
    return Math.pow(10, Math.floor(Math.log10(Math.abs(step))) - 1);
}

function findStepConstraint(constraint: any): any | null {
    if (!constraint || typeof constraint !== "object") return null;
    if (typeof constraint.step === "number" && typeof constraint.origin === "number") return constraint;
    const children = Array.isArray(constraint.constraints) ? constraint.constraints : [];
    for (const child of children) {
        const found = findStepConstraint(child);
        if (found) return found;
    }
    return null;
}

function collectControllerBaselines(api: any) {
    const valueController = api?.controller_?.valueController;
    const controllers = [
        valueController,
        valueController?.textController,
        valueController?.sliderController,
    ].filter(Boolean);
    const uniqueControllers = Array.from(new Set<any>(controllers));
    const controllerSteps: ControllerStepBaseline[] = [];
    const valueMaps: ValueMapBaseline[] = [];

    uniqueControllers.forEach((controller) => {
        if (typeof controller?.baseStep_ === "number") {
            controllerSteps.push({ controller, value: controller.baseStep_ });
        }
        const props = controller?.props;
        if (!props || typeof props.get !== "function" || typeof props.set !== "function") return;
        const valueMap = props.valMap_;
        const currentDraggingScale = valueMap && "draggingScale" in valueMap
            ? props.get("draggingScale")
            : null;
        if (typeof currentDraggingScale === "number") {
            valueMaps.push({ map: props, key: "draggingScale", value: currentDraggingScale });
        }
        const formatter = valueMap && "formatter" in valueMap
            ? props.get("formatter")
            : null;
        if (typeof formatter === "function") {
            valueMaps.push({ map: props, key: "formatter", value: formatter });
        }
    });

    const value = api?.controller_?.binding?.value;
    const constraint = findStepConstraint(value?.constraint);
    const stepConstraint = constraint && typeof constraint.step === "number"
        ? { constraint, value: constraint.step }
        : null;

    return { controllerSteps, stepConstraint, valueMaps };
}

export function isEditableScalarNumber(model: Record<string, any>, key: string, params?: NumberInputParams) {
    return typeof model?.[key] === "number"
        && params?.options == null
        && params?.view == null;
}

export class TweakpaneNumberIncrementEditor {
    private readonly _pane: Pane;
    private readonly _entriesByButton = new WeakMap<HTMLButtonElement, NumberIncrementEntry>();
    private readonly _overlay = document.createElement("div");
    private readonly _title = document.createElement("div");
    private readonly _stepValue = document.createElement("output");
    private readonly _customInput = document.createElement("input");
    private readonly _finerTen = document.createElement("button");
    private readonly _finerTwo = document.createElement("button");
    private readonly _coarserTwo = document.createElement("button");
    private readonly _coarserTen = document.createElement("button");
    private readonly _decrement = document.createElement("button");
    private readonly _increment = document.createElement("button");
    private readonly _reset = document.createElement("button");
    private _current: NumberIncrementEntry | null = null;

    private readonly _onDocumentPointerDown = (event: PointerEvent) => {
        const target = event.target;
        if (!(target instanceof Node)) return;
        if (this._overlay.contains(target) || this._current?.button.contains(target)) return;
        this.close();
    };

    private readonly _onDocumentKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") this.close();
    };

    private readonly _onWindowResize = () => this.close();
    private readonly _onPaneScroll = () => this.close();

    constructor(pane: Pane) {
        this._pane = pane;
        this._buildOverlay();
        document.addEventListener("pointerdown", this._onDocumentPointerDown, true);
        document.addEventListener("keydown", this._onDocumentKeyDown);
        window.addEventListener("resize", this._onWindowResize);
        pane.element.addEventListener("scroll", this._onPaneScroll, true);
    }

    register(registration: NumberIncrementRegistration) {
        const row = registration.api?.element;
        if (!(row instanceof HTMLElement)) return false;
        const valueHost = row.querySelector(":scope > .tp-lblv_v");
        if (!(valueHost instanceof HTMLElement)) return false;
        if (valueHost.querySelector(":scope > .tp-number-increment-trigger")) return false;

        const baseStep = inferBaseStep(Number(registration.model[registration.key]), registration.params);
        const integerOnly = isIntegerField(Number(registration.model[registration.key]), registration.params);
        const baselines = collectControllerBaselines(registration.api);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tp-number-increment-trigger";
        button.setAttribute("aria-label", "Настроить шаг числа");

        const entry: NumberIncrementEntry = {
            api: registration.api,
            baseStep,
            button,
            controllerSteps: baselines.controllerSteps,
            customFormat: typeof registration.params?.format === "function",
            integerOnly,
            key: registration.key,
            label: String(registration.params?.label || registration.key),
            model: registration.model,
            onReset: registration.onReset,
            onSave: registration.onSave,
            path: registration.path,
            row,
            step: baseStep,
            stepConstraint: baselines.stepConstraint,
            valueMaps: baselines.valueMaps,
        };

        this._entriesByButton.set(button, entry);
        row.classList.add("tp-number-increment-row");
        valueHost.appendChild(button);
        button.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
        button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (this._current === entry && !this._overlay.hidden) {
                this.close();
                return;
            }
            this.open(entry);
        });

        const savedStep = normalizeStep(registration.savedStep, integerOnly);
        if (savedStep !== null && !nearlyEqual(savedStep, baseStep)) {
            entry.step = savedStep;
            this._applyControllerStep(entry, savedStep);
        }
        this._refreshTrigger(entry);
        return true;
    }

    dispose() {
        this.close();
        document.removeEventListener("pointerdown", this._onDocumentPointerDown, true);
        document.removeEventListener("keydown", this._onDocumentKeyDown);
        window.removeEventListener("resize", this._onWindowResize);
        this._pane.element.removeEventListener("scroll", this._onPaneScroll, true);
        this._overlay.remove();
    }

    close() {
        this._overlay.hidden = true;
        this._current?.button.classList.remove("tp-number-increment-trigger-active");
        this._current = null;
    }

    private open(entry: NumberIncrementEntry) {
        this._current?.button.classList.remove("tp-number-increment-trigger-active");
        this._current = entry;
        entry.button.classList.add("tp-number-increment-trigger-active");
        this._overlay.hidden = false;
        this._syncOverlay();
        this._positionOverlay(entry.button);
    }

    private _buildOverlay() {
        this._overlay.className = "tp-number-increment-overlay";
        this._overlay.hidden = true;
        this._overlay.setAttribute("role", "dialog");
        this._overlay.setAttribute("aria-label", "Редактор шага числа");
        this._overlay.addEventListener("pointerdown", (event) => event.stopPropagation());
        this._overlay.addEventListener("mousedown", (event) => event.stopPropagation());
        this._overlay.addEventListener("click", (event) => event.stopPropagation());
        this._overlay.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
        this._overlay.addEventListener("keydown", (event) => {
            if (event.key === "Escape") this.close();
            event.stopPropagation();
        });

        const header = document.createElement("div");
        header.className = "tp-number-increment-header";
        this._title.className = "tp-number-increment-title";
        const close = this._makeButton("×", "Закрыть редактор шага", () => this.close());
        close.classList.add("tp-number-increment-close");
        header.append(this._title, close);

        const valueRow = document.createElement("div");
        valueRow.className = "tp-number-increment-value-row";
        this._decrement.textContent = "−";
        this._decrement.title = "Уменьшить значение на выбранный шаг";
        this._decrement.setAttribute("aria-label", this._decrement.title);
        this._decrement.addEventListener("click", () => this._changeValue(-1));
        this._increment.textContent = "+";
        this._increment.title = "Увеличить значение на выбранный шаг";
        this._increment.setAttribute("aria-label", this._increment.title);
        this._increment.addEventListener("click", () => this._changeValue(1));
        this._stepValue.className = "tp-number-increment-value";
        valueRow.append(this._decrement, this._stepValue, this._increment);

        const scaleRow = document.createElement("div");
        scaleRow.className = "tp-number-increment-scale-row";
        this._configureFactorButton(this._finerTen, "÷10", 0.1);
        this._configureFactorButton(this._finerTwo, "÷2", 0.5);
        this._configureFactorButton(this._coarserTwo, "×2", 2);
        this._configureFactorButton(this._coarserTen, "×10", 10);
        scaleRow.append(this._finerTen, this._finerTwo, this._coarserTwo, this._coarserTen);

        const customRow = document.createElement("div");
        customRow.className = "tp-number-increment-custom-row";
        const customLabel = document.createElement("span");
        customLabel.textContent = "Δ";
        this._customInput.type = "text";
        this._customInput.inputMode = "decimal";
        this._customInput.setAttribute("aria-label", "Точный шаг");
        this._customInput.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            this._applyCustomInput();
        });
        const apply = this._makeButton("✓", "Применить точный шаг", () => this._applyCustomInput());
        this._reset.textContent = "↺";
        this._reset.title = "Вернуть исходный шаг поля";
        this._reset.setAttribute("aria-label", this._reset.title);
        this._reset.addEventListener("click", () => this._resetCurrent());
        customRow.append(customLabel, this._customInput, apply, this._reset);

        this._overlay.append(header, valueRow, scaleRow, customRow);
        document.body.appendChild(this._overlay);
    }

    private _makeButton(text: string, title: string, onClick: () => void) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = text;
        button.title = title;
        button.setAttribute("aria-label", title);
        button.addEventListener("click", onClick);
        return button;
    }

    private _configureFactorButton(button: HTMLButtonElement, text: string, factor: number) {
        button.type = "button";
        button.textContent = text;
        button.title = `Изменить шаг ${text}`;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", () => this._scaleCurrentStep(factor));
    }

    private _scaleCurrentStep(factor: number) {
        const entry = this._current;
        if (!entry) return;
        this._setStep(entry, entry.step * factor, true);
    }

    private _applyCustomInput() {
        const entry = this._current;
        if (!entry) return;
        const value = Number(this._customInput.value.trim().replace(",", "."));
        const normalized = normalizeStep(value, entry.integerOnly);
        if (normalized === null) {
            this._customInput.classList.add("tp-number-increment-invalid");
            this._customInput.focus();
            return;
        }
        this._customInput.classList.remove("tp-number-increment-invalid");
        this._setStep(entry, normalized, true);
    }

    private _resetCurrent() {
        const entry = this._current;
        if (!entry) return;
        entry.step = entry.baseStep;
        this._restoreControllerStep(entry);
        entry.onReset();
        this._refreshTrigger(entry);
        this._syncOverlay();
    }

    private _setStep(entry: NumberIncrementEntry, value: number, persist: boolean) {
        const normalized = normalizeStep(value, entry.integerOnly);
        if (normalized === null) return;
        if (nearlyEqual(normalized, entry.baseStep)) {
            entry.step = entry.baseStep;
            this._restoreControllerStep(entry);
            if (persist) entry.onReset();
        } else {
            entry.step = normalized;
            this._applyControllerStep(entry, normalized);
            if (persist) entry.onSave(normalized);
        }
        this._refreshTrigger(entry);
        if (this._current === entry) this._syncOverlay();
    }

    private _changeValue(direction: -1 | 1) {
        const entry = this._current;
        if (!entry) return;
        const current = Number(entry.model[entry.key]);
        if (!Number.isFinite(current)) return;
        const next = Number((current + direction * entry.step).toPrecision(15));
        const bindingValue = entry.api?.controller_?.binding?.value;
        if (bindingValue && typeof bindingValue.setRawValue === "function") {
            bindingValue.setRawValue(next, { forceEmit: false, last: true });
            return;
        }
        entry.model[entry.key] = next;
        entry.api?.refresh?.();
    }

    private _applyControllerStep(entry: NumberIncrementEntry, step: number) {
        entry.controllerSteps.forEach(({ controller }) => {
            controller.baseStep_ = step;
        });
        entry.valueMaps.forEach(({ map, key }) => {
            if (key === "draggingScale") map.set(key, draggingScale(step));
            if (key === "formatter" && !entry.customFormat) map.set(key, createFormatter(step));
        });
        if (entry.stepConstraint) entry.stepConstraint.constraint.step = step;
    }

    private _restoreControllerStep(entry: NumberIncrementEntry) {
        entry.controllerSteps.forEach(({ controller, value }) => {
            controller.baseStep_ = value;
        });
        entry.valueMaps.forEach(({ map, key, value }) => map.set(key, value));
        if (entry.stepConstraint) entry.stepConstraint.constraint.step = entry.stepConstraint.value;
    }

    private _refreshTrigger(entry: NumberIncrementEntry) {
        const text = formatBadge(entry.step);
        entry.button.textContent = text;
        entry.button.title = `Шаг: ${formatExact(entry.step)}. Нажмите для настройки.`;
        entry.button.classList.toggle("tp-number-increment-trigger-custom", !nearlyEqual(entry.step, entry.baseStep));
    }

    private _syncOverlay() {
        const entry = this._current;
        if (!entry) return;
        this._title.textContent = entry.label;
        this._stepValue.textContent = `Δ ${formatExact(entry.step)}`;
        this._customInput.value = formatExact(entry.step);
        this._customInput.classList.remove("tp-number-increment-invalid");
        const atMinimum = entry.step <= (entry.integerOnly ? 1 : MIN_STEP);
        this._finerTen.disabled = atMinimum;
        this._finerTwo.disabled = atMinimum;
        this._coarserTwo.disabled = entry.step >= MAX_STEP;
        this._coarserTen.disabled = entry.step >= MAX_STEP;
        this._reset.disabled = nearlyEqual(entry.step, entry.baseStep);
    }

    private _positionOverlay(anchor: HTMLElement) {
        const anchorRect = anchor.getBoundingClientRect();
        const width = 286;
        const margin = 8;
        const viewportWidth = Math.max(document.documentElement.clientWidth, window.innerWidth || 0);
        const viewportHeight = Math.max(document.documentElement.clientHeight, window.innerHeight || 0);
        const overlayHeight = this._overlay.offsetHeight || 134;
        let left = anchorRect.left - width - margin;
        if (left < margin) left = anchorRect.right + margin;
        left = Math.max(margin, Math.min(left, viewportWidth - width - margin));
        let top = anchorRect.top;
        if (top + overlayHeight > viewportHeight - margin) {
            top = viewportHeight - overlayHeight - margin;
        }
        this._overlay.style.left = `${Math.max(margin, left)}px`;
        this._overlay.style.top = `${Math.max(margin, top)}px`;
    }
}
