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
    savedRange?: NumberSliderRange | null;
    savedStep?: number | null;
    onResetRange: () => void;
    onResetStep: () => void;
    onSaveRange: (range: NumberSliderRange) => void;
    onSaveStep: (step: number) => void;
};

export type NumberSliderRange = {
    max: number;
    min: number;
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

type SliderRangeAdapter = {
    controller: any;
    customProps: any;
    hardRange: NumberSliderRange;
    originalProps: any;
    view: any;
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
    onResetRange: () => void;
    onResetStep: () => void;
    onSaveRange: (range: NumberSliderRange) => void;
    onSaveStep: (step: number) => void;
    path: string;
    range: NumberSliderRange | null;
    row: HTMLElement;
    sliderRange: SliderRangeAdapter | null;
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

function rangesEqual(a: NumberSliderRange, b: NumberSliderRange) {
    return nearlyEqual(a.min, b.min) && nearlyEqual(a.max, b.max);
}

function clamp(value: number, min: number, max: number) {
    return Math.min(max, Math.max(min, value));
}

function normalizeRange(value: NumberSliderRange | null | undefined, hardRange: NumberSliderRange) {
    if (!value) return null;
    const rawMin = Number(value.min);
    const rawMax = Number(value.max);
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) return null;
    const min = clamp(rawMin, hardRange.min, hardRange.max);
    const max = clamp(rawMax, hardRange.min, hardRange.max);
    if (!(max > min)) return null;
    return { min, max };
}

function formatExact(value: number) {
    const absolute = Math.abs(value);
    if ((absolute > 0 && absolute < 1e-6) || absolute >= 1e7) {
        return value.toExponential(6).replace(/\.0+(?=e)/, "").replace(/(\.\d*?)0+(?=e)/, "$1");
    }
    return Number(value.toPrecision(12)).toString();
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

function createSliderRangeAdapter(api: any): SliderRangeAdapter | null {
    const controller = api?.controller_?.valueController?.sliderController;
    const originalProps = controller?.props;
    const view = controller?.view;
    if (!controller || !originalProps || !view) return null;
    if (typeof originalProps.get !== "function") return null;

    const hardMin = Number(originalProps.get("minValue"));
    const hardMax = Number(originalProps.get("maxValue"));
    if (!Number.isFinite(hardMin) || !Number.isFinite(hardMax) || !(hardMax > hardMin)) return null;

    const ValueMap = originalProps.constructor;
    if (!ValueMap || typeof ValueMap.fromObject !== "function") return null;
    const customProps = ValueMap.fromObject({ minValue: hardMin, maxValue: hardMax });
    if (!customProps?.emitter || typeof customProps.emitter.on !== "function") return null;
    if (typeof view.onChange_ !== "function" || typeof view.update_ !== "function") return null;
    customProps.emitter.on("change", view.onChange_);

    return {
        controller,
        customProps,
        hardRange: { min: hardMin, max: hardMax },
        originalProps,
        view,
    };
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
    private readonly _rangeSection = document.createElement("section");
    private readonly _rangeMinInput = document.createElement("input");
    private readonly _rangeMaxInput = document.createElement("input");
    private readonly _rangeFinerTen = document.createElement("button");
    private readonly _rangeFinerTwo = document.createElement("button");
    private readonly _rangeCoarserTwo = document.createElement("button");
    private readonly _rangeCoarserTen = document.createElement("button");
    private readonly _rangeReset = document.createElement("button");
    private readonly _stepValue = document.createElement("output");
    private readonly _customInput = document.createElement("input");
    private readonly _finerTen = document.createElement("button");
    private readonly _finerTwo = document.createElement("button");
    private readonly _coarserTwo = document.createElement("button");
    private readonly _coarserTen = document.createElement("button");
    private readonly _decrement = document.createElement("button");
    private readonly _increment = document.createElement("button");
    private readonly _stepReset = document.createElement("button");
    private readonly _apply = document.createElement("button");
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
        const sliderRange = createSliderRangeAdapter(registration.api);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tp-number-increment-trigger";
        button.setAttribute("aria-label", "Настроить диапазон и шаг числа");
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-haspopup", "dialog");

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
            onResetRange: registration.onResetRange,
            onResetStep: registration.onResetStep,
            onSaveRange: registration.onSaveRange,
            onSaveStep: registration.onSaveStep,
            path: registration.path,
            range: sliderRange ? sliderRange.hardRange : null,
            row,
            sliderRange,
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
        const savedRange = sliderRange
            ? normalizeRange(registration.savedRange, sliderRange.hardRange)
            : null;
        if (savedRange && !rangesEqual(savedRange, sliderRange!.hardRange)) {
            entry.range = savedRange;
            this._applySliderRange(entry, savedRange);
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
        this._current?.button.setAttribute("aria-expanded", "false");
        this._current = null;
    }

    private open(entry: NumberIncrementEntry) {
        this._current?.button.classList.remove("tp-number-increment-trigger-active");
        this._current = entry;
        entry.button.classList.add("tp-number-increment-trigger-active");
        entry.button.setAttribute("aria-expanded", "true");
        this._overlay.hidden = false;
        this._syncOverlay();
        this._positionOverlay(entry.button);
    }

    private _buildOverlay() {
        this._overlay.className = "tp-number-increment-overlay";
        this._overlay.hidden = true;
        this._overlay.setAttribute("role", "dialog");
        this._overlay.setAttribute("aria-label", "Редактор диапазона и шага числа");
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
        const close = this._makeButton("×", "Закрыть редактор числа", () => this.close());
        close.classList.add("tp-number-increment-close");
        header.append(this._title, close);

        this._rangeSection.className = "tp-number-increment-section tp-number-increment-range-section";
        const rangeHeader = document.createElement("div");
        rangeHeader.className = "tp-number-increment-section-header";
        const rangeTitle = document.createElement("strong");
        rangeTitle.textContent = "Диапазон бегунка";
        this._rangeReset.textContent = "↺";
        this._rangeReset.title = "Вернуть исходный диапазон бегунка";
        this._rangeReset.setAttribute("aria-label", this._rangeReset.title);
        this._rangeReset.addEventListener("click", () => this._resetCurrentRange());
        rangeHeader.append(rangeTitle, this._rangeReset);

        const rangeInputs = document.createElement("div");
        rangeInputs.className = "tp-number-increment-range-inputs";
        this._configureDecimalInput(this._rangeMinInput, "Нижняя граница бегунка");
        this._configureDecimalInput(this._rangeMaxInput, "Верхняя граница бегунка");
        rangeInputs.append(
            this._makeInputLabel("От", this._rangeMinInput),
            this._makeInputLabel("До", this._rangeMaxInput),
        );

        const rangeScaleRow = document.createElement("div");
        rangeScaleRow.className = "tp-number-increment-scale-row";
        this._configureRangeFactorButton(this._rangeFinerTen, "÷10", 0.1);
        this._configureRangeFactorButton(this._rangeFinerTwo, "÷2", 0.5);
        this._configureRangeFactorButton(this._rangeCoarserTwo, "×2", 2);
        this._configureRangeFactorButton(this._rangeCoarserTen, "×10", 10);
        rangeScaleRow.append(
            this._rangeFinerTen,
            this._rangeFinerTwo,
            this._rangeCoarserTwo,
            this._rangeCoarserTen,
        );
        this._rangeSection.append(rangeHeader, rangeInputs, rangeScaleRow);

        const stepSection = document.createElement("section");
        stepSection.className = "tp-number-increment-section";
        const stepHeader = document.createElement("div");
        stepHeader.className = "tp-number-increment-section-header";
        const stepTitle = document.createElement("strong");
        stepTitle.textContent = "Шаг";
        this._stepReset.textContent = "↺";
        this._stepReset.title = "Вернуть исходный шаг поля";
        this._stepReset.setAttribute("aria-label", this._stepReset.title);
        this._stepReset.addEventListener("click", () => this._resetCurrentStep());
        stepHeader.append(stepTitle, this._stepReset);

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
        this._configureDecimalInput(this._customInput, "Точный шаг");
        customRow.append(customLabel, this._customInput);

        stepSection.append(stepHeader, valueRow, scaleRow, customRow);

        const footer = document.createElement("div");
        footer.className = "tp-number-increment-footer";
        this._apply.type = "button";
        this._apply.textContent = "Применить";
        this._apply.title = "Применить диапазон и шаг и закрыть";
        this._apply.setAttribute("aria-label", this._apply.title);
        this._apply.addEventListener("click", () => this._applyAndClose());
        footer.append(this._apply);

        this._overlay.append(header, this._rangeSection, stepSection, footer);
        document.body.appendChild(this._overlay);
    }

    private _configureDecimalInput(input: HTMLInputElement, ariaLabel: string) {
        input.type = "text";
        input.inputMode = "decimal";
        input.setAttribute("aria-label", ariaLabel);
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            this._applyAndClose();
        });
    }

    private _makeInputLabel(text: string, input: HTMLInputElement) {
        const label = document.createElement("label");
        const caption = document.createElement("span");
        caption.textContent = text;
        label.append(caption, input);
        return label;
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

    private _configureRangeFactorButton(button: HTMLButtonElement, text: string, factor: number) {
        button.type = "button";
        button.textContent = text;
        button.title = `Изменить верхнюю границу ${text}`;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", () => this._scaleCurrentRange(factor));
    }

    private _scaleCurrentStep(factor: number) {
        const entry = this._current;
        if (!entry) return;
        this._setStep(entry, entry.step * factor, true);
    }

    private _scaleCurrentRange(factor: number) {
        const entry = this._current;
        if (!entry?.sliderRange || !entry.range) return;
        const hardRange = entry.sliderRange.hardRange;
        let nextMax = clamp(entry.range.max * factor, hardRange.min, hardRange.max);
        if (!(nextMax > entry.range.min)) {
            nextMax = clamp(
                entry.range.min + (entry.range.max - entry.range.min) * factor,
                hardRange.min,
                hardRange.max,
            );
        }
        if (!(nextMax > entry.range.min)) return;
        this._setRange(entry, { min: entry.range.min, max: nextMax }, true);
    }

    private _applyAndClose() {
        const entry = this._current;
        if (!entry) return;

        const step = normalizeStep(this._readDecimal(this._customInput), entry.integerOnly);
        const range = entry.sliderRange
            ? normalizeRange({
                min: this._readDecimal(this._rangeMinInput),
                max: this._readDecimal(this._rangeMaxInput),
            }, entry.sliderRange.hardRange)
            : null;

        this._customInput.classList.toggle("tp-number-increment-invalid", step === null);
        this._rangeMinInput.classList.toggle("tp-number-increment-invalid", !!entry.sliderRange && range === null);
        this._rangeMaxInput.classList.toggle("tp-number-increment-invalid", !!entry.sliderRange && range === null);
        if (step === null || (entry.sliderRange && range === null)) {
            const invalidInput = this._overlay.querySelector<HTMLInputElement>(".tp-number-increment-invalid");
            invalidInput?.focus();
            return;
        }

        if (range) this._setRange(entry, range, true);
        this._setStep(entry, step, true);
        this.close();
    }

    private _readDecimal(input: HTMLInputElement) {
        return Number(input.value.trim().replace(",", "."));
    }

    private _resetCurrentStep() {
        const entry = this._current;
        if (!entry) return;
        entry.step = entry.baseStep;
        this._restoreControllerStep(entry);
        entry.onResetStep();
        this._refreshTrigger(entry);
        this._syncOverlay();
    }

    private _resetCurrentRange() {
        const entry = this._current;
        if (!entry?.sliderRange) return;
        entry.range = entry.sliderRange.hardRange;
        this._restoreSliderRange(entry);
        entry.onResetRange();
        this._refreshTrigger(entry);
        this._syncOverlay();
    }

    private _setRange(entry: NumberIncrementEntry, value: NumberSliderRange, persist: boolean) {
        const adapter = entry.sliderRange;
        if (!adapter) return;
        const normalized = normalizeRange(value, adapter.hardRange);
        if (!normalized) return;
        if (rangesEqual(normalized, adapter.hardRange)) {
            entry.range = adapter.hardRange;
            this._restoreSliderRange(entry);
            if (persist) entry.onResetRange();
        } else {
            entry.range = normalized;
            this._applySliderRange(entry, normalized);
            if (persist) entry.onSaveRange(normalized);
        }
        this._refreshTrigger(entry);
        if (this._current === entry) this._syncOverlay();
    }

    private _setStep(entry: NumberIncrementEntry, value: number, persist: boolean) {
        const normalized = normalizeStep(value, entry.integerOnly);
        if (normalized === null) return;
        if (nearlyEqual(normalized, entry.baseStep)) {
            entry.step = entry.baseStep;
            this._restoreControllerStep(entry);
            if (persist) entry.onResetStep();
        } else {
            entry.step = normalized;
            this._applyControllerStep(entry, normalized);
            if (persist) entry.onSaveStep(normalized);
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

    private _applySliderRange(entry: NumberIncrementEntry, range: NumberSliderRange) {
        const adapter = entry.sliderRange;
        if (!adapter) return;
        adapter.customProps.set("minValue", range.min);
        adapter.customProps.set("maxValue", range.max);
        adapter.controller.props = adapter.customProps;
        adapter.view.props_ = adapter.customProps;
        adapter.view.update_();
    }

    private _restoreSliderRange(entry: NumberIncrementEntry) {
        const adapter = entry.sliderRange;
        if (!adapter) return;
        adapter.controller.props = adapter.originalProps;
        adapter.view.props_ = adapter.originalProps;
        adapter.view.update_();
    }

    private _refreshTrigger(entry: NumberIncrementEntry) {
        const customStep = !nearlyEqual(entry.step, entry.baseStep);
        const customRange = !!entry.sliderRange
            && !!entry.range
            && !rangesEqual(entry.range, entry.sliderRange.hardRange);
        const rangeText = entry.range
            ? `${formatExact(entry.range.min)}…${formatExact(entry.range.max)}`
            : "без бегунка";
        entry.button.textContent = "▾";
        entry.button.title = `Диапазон: ${rangeText}; шаг: ${formatExact(entry.step)}.`;
        entry.button.classList.toggle("tp-number-increment-trigger-custom", customStep || customRange);
    }

    private _syncOverlay() {
        const entry = this._current;
        if (!entry) return;
        this._title.textContent = entry.label;
        this._rangeSection.hidden = !entry.sliderRange;
        if (entry.sliderRange && entry.range) {
            this._rangeMinInput.value = formatExact(entry.range.min);
            this._rangeMaxInput.value = formatExact(entry.range.max);
            this._rangeMinInput.classList.remove("tp-number-increment-invalid");
            this._rangeMaxInput.classList.remove("tp-number-increment-invalid");
            this._rangeReset.disabled = rangesEqual(entry.range, entry.sliderRange.hardRange);
            const hardRange = entry.sliderRange.hardRange;
            const canShrink = entry.range.max > entry.range.min;
            this._rangeFinerTen.disabled = !canShrink;
            this._rangeFinerTwo.disabled = !canShrink;
            this._rangeCoarserTwo.disabled = entry.range.max >= hardRange.max;
            this._rangeCoarserTen.disabled = entry.range.max >= hardRange.max;
        }
        this._stepValue.textContent = `Δ ${formatExact(entry.step)}`;
        this._customInput.value = formatExact(entry.step);
        this._customInput.classList.remove("tp-number-increment-invalid");
        const atMinimum = entry.step <= (entry.integerOnly ? 1 : MIN_STEP);
        this._finerTen.disabled = atMinimum;
        this._finerTwo.disabled = atMinimum;
        this._coarserTwo.disabled = entry.step >= MAX_STEP;
        this._coarserTen.disabled = entry.step >= MAX_STEP;
        this._stepReset.disabled = nearlyEqual(entry.step, entry.baseStep);
    }

    private _positionOverlay(anchor: HTMLElement) {
        const anchorRect = anchor.getBoundingClientRect();
        const width = 272;
        const margin = 8;
        const viewportWidth = Math.max(document.documentElement.clientWidth, window.innerWidth || 0);
        const viewportHeight = Math.max(document.documentElement.clientHeight, window.innerHeight || 0);
        const overlayHeight = this._overlay.offsetHeight || 250;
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
