import { Pane } from "tweakpane";

import "./TweakpaneNumberIncrementEditor.scss";
import type { TweakpaneNumericUiFieldHandle } from "./TweakpaneNumericUiState";

type NumberInputParams = {
    format?: (value: number) => string;
    label?: string;
    max?: number;
    min?: number;
    options?: unknown;
    step?: number;
    view?: string;
    x?: PointDimensionParams;
    y?: PointDimensionParams;
    z?: PointDimensionParams;
};

type PointDimensionParams = {
    max?: number;
    min?: number;
    step?: number;
};

export type NumberIncrementRegistration = {
    api: any;
    key: string;
    model: Record<string, any>;
    params?: NumberInputParams;
    path: string;
    savedHardRange?: NumberSliderRange | null;
    savedRange?: NumberSliderRange | null;
    savedStep?: number | null;
    onResetHardRange: () => void;
    onResetRange: () => void;
    onResetStep: () => void;
    onSaveHardRange: (range: NumberSliderRange) => void;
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

type ControllerStepArrayBaseline = {
    controller: any;
    values: number[];
};

type StepConstraintBaseline = {
    constraint: any;
    value: number;
};

type SliderRangeAdapter = {
    baseHardRange: NumberSliderRange;
    controller: any;
    controllerPropsKey: "props" | "sliderProps";
    customProps: any;
    hardRange: NumberSliderRange;
    originalProps: any;
    view: any;
    viewPropsKey: "props_" | "sliderProps_";
};

type NumberIncrementEntry = {
    api: any;
    baseStep: number;
    button: HTMLButtonElement;
    controllerStepArrays: ControllerStepArrayBaseline[];
    controllerSteps: ControllerStepBaseline[];
    customFormat: boolean;
    integerOnly: boolean;
    kind: "interval" | "point2d" | "point3d" | "scalar";
    key: string;
    label: string;
    model: Record<string, any>;
    onResetHardRange: () => void;
    onResetRange: () => void;
    onResetStep: () => void;
    onSaveHardRange: (range: NumberSliderRange) => void;
    onSaveRange: (range: NumberSliderRange) => void;
    onSaveStep: (step: number) => void;
    path: string;
    pointAxes: PointAxis[];
    pointRanges: Partial<Record<PointAxis, NumberSliderRange>>;
    range: NumberSliderRange | null;
    row: HTMLElement;
    sliderRange: SliderRangeAdapter | null;
    step: number;
    stepConstraints: StepConstraintBaseline[];
    valueMaps: ValueMapBaseline[];
};

type PointAxis = "x" | "y" | "z";

type EditablePointValue = {
    axes: PointAxis[];
    values: Record<PointAxis, number>;
};

const MIN_STEP = 1e-12;
const MAX_STEP = 1e12;
const MAX_ABS_BOUND = 1e12;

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

function readIntervalValue(value: unknown): NumberSliderRange | null {
    if (!value || typeof value !== "object") return null;
    const min = Number((value as NumberSliderRange).min);
    const max = Number((value as NumberSliderRange).max);
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
    return { min, max };
}

function readPointValue(value: unknown): EditablePointValue | null {
    if (!value || typeof value !== "object" || "w" in value) return null;
    const candidate = value as Partial<Record<PointAxis, unknown>>;
    const x = Number(candidate.x);
    const y = Number(candidate.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const hasZ = "z" in value;
    const z = hasZ ? Number(candidate.z) : 0;
    if (hasZ && !Number.isFinite(z)) return null;
    return {
        axes: hasZ ? ["x", "y", "z"] : ["x", "y"],
        values: { x, y, z },
    };
}

function readPointRanges(params: NumberInputParams | undefined, axes: PointAxis[]) {
    return axes.reduce<Partial<Record<PointAxis, NumberSliderRange>>>((result, axis) => {
        const axisParams = params?.[axis];
        const min = Number(axisParams?.min);
        const max = Number(axisParams?.max);
        result[axis] = {
            min: Number.isFinite(min) ? min : -Infinity,
            max: Number.isFinite(max) ? max : Infinity,
        };
        return result;
    }, {});
}

function normalizePointValue(
    value: EditablePointValue | null,
    ranges: Partial<Record<PointAxis, NumberSliderRange>>,
) {
    if (!value) return null;
    const normalized = { x: 0, y: 0, z: 0 };
    for (const axis of value.axes) {
        const component = Number(value.values[axis]);
        if (!Number.isFinite(component)) return null;
        const range = ranges[axis];
        normalized[axis] = range ? clamp(component, range.min, range.max) : component;
    }
    return { axes: [...value.axes], values: normalized } as EditablePointValue;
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

function normalizeHardRange(value: NumberSliderRange | null | undefined) {
    if (!value) return null;
    const rawMin = Number(value.min);
    const rawMax = Number(value.max);
    if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax)) return null;
    const min = clamp(rawMin, -MAX_ABS_BOUND, MAX_ABS_BOUND);
    const max = clamp(rawMax, -MAX_ABS_BOUND, MAX_ABS_BOUND);
    if (!(max > min)) return null;
    return { min, max };
}

function normalizeIntervalValue(
    value: NumberSliderRange | null | undefined,
    hardRange: NumberSliderRange | null,
) {
    if (!value) return null;
    let min = Number(value.min);
    let max = Number(value.max);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return null;
    if (hardRange) {
        min = clamp(min, hardRange.min, hardRange.max);
        max = clamp(max, hardRange.min, hardRange.max);
    }
    if (min > max) return null;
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

function collectStepConstraints(constraint: any, found = new Set<any>()) {
    if (!constraint || typeof constraint !== "object" || found.has(constraint)) return found;
    if (typeof constraint.step === "number" && typeof constraint.origin === "number") {
        found.add(constraint);
        return found;
    }
    found.add(constraint);
    if (constraint.edge !== constraint) collectStepConstraints(constraint.edge, found);
    const children = [
        ...(Array.isArray(constraint.constraints) ? constraint.constraints : []),
        ...(Array.isArray(constraint.components) ? constraint.components : []),
    ];
    children.forEach((child) => collectStepConstraints(child, found));
    return found;
}

function firstPositive(values: unknown[]) {
    for (const value of values) {
        const number = finitePositive(value);
        if (number !== null) return number;
    }
    return null;
}

function collectControllerBaselines(api: any) {
    const valueController = api?.controller_?.valueController;
    const textController = valueController?.textController
        ?? valueController?.tc_
        ?? valueController?.textC_
        ?? (Array.isArray(valueController?.acs_) ? valueController : null);
    const axisControllers = Array.isArray(textController?.acs_) ? textController.acs_ : [];
    const controllers = [
        valueController,
        textController,
        valueController?.sliderController,
        valueController?.sc_,
        ...axisControllers,
    ].filter(Boolean);
    const uniqueControllers = Array.from(new Set<any>(controllers));
    const controllerStepArrays: ControllerStepArrayBaseline[] = [];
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

    const pickerBaseSteps = valueController?.pickerC_?.baseSteps_;
    if (Array.isArray(pickerBaseSteps) && pickerBaseSteps.every((value) => typeof value === "number")) {
        controllerStepArrays.push({
            controller: valueController.pickerC_,
            values: [...pickerBaseSteps],
        });
    }

    const value = api?.controller_?.binding?.value;
    const stepConstraints = Array.from(collectStepConstraints(value?.constraint))
        .filter((constraint) => typeof constraint?.step === "number")
        .map((constraint) => ({ constraint, value: constraint.step }));

    return { controllerStepArrays, controllerSteps, stepConstraints, valueMaps };
}

function createSliderRangeAdapter(api: any): SliderRangeAdapter | null {
    const valueController = api?.controller_?.valueController;
    const controller = valueController?.sliderController ?? valueController?.sc_;
    const controllerPropsKey = controller?.props ? "props" : controller?.sliderProps ? "sliderProps" : null;
    const originalProps = controllerPropsKey ? controller?.[controllerPropsKey] : null;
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
    const viewPropsKey = view.props_ ? "props_" : view.sliderProps_ ? "sliderProps_" : null;
    const onPropsChange = view.onChange_ ?? view.onSliderPropsChange_;
    if (!controllerPropsKey || !viewPropsKey || typeof onPropsChange !== "function") return null;
    customProps.emitter.on("change", onPropsChange);

    return {
        baseHardRange: { min: hardMin, max: hardMax },
        controller,
        controllerPropsKey,
        customProps,
        hardRange: { min: hardMin, max: hardMax },
        originalProps,
        view,
        viewPropsKey,
    };
}

export function isEditableScalarNumber(model: Record<string, any>, key: string, params?: NumberInputParams) {
    return typeof model?.[key] === "number"
        && params?.options == null
        && params?.view == null;
}

export function isEditableIntervalNumber(model: Record<string, any>, key: string, params?: NumberInputParams) {
    return readIntervalValue(model?.[key]) !== null
        && params?.options == null
        && params?.view == null;
}

export function isEditablePointNumber(model: Record<string, any>, key: string, params?: NumberInputParams) {
    return readPointValue(model?.[key]) !== null
        && params?.options == null
        && params?.view == null;
}

export class TweakpaneNumberIncrementEditor {
    private readonly _pane: Pane;
    private readonly _entriesByButton = new WeakMap<HTMLButtonElement, NumberIncrementEntry>();
    private readonly _overlay = document.createElement("div");
    private readonly _title = document.createElement("div");
    private readonly _intervalValueSection = document.createElement("section");
    private readonly _intervalMinInput = document.createElement("input");
    private readonly _intervalMaxInput = document.createElement("input");
    private readonly _intervalMinDecrement = document.createElement("button");
    private readonly _intervalMinIncrement = document.createElement("button");
    private readonly _intervalMaxDecrement = document.createElement("button");
    private readonly _intervalMaxIncrement = document.createElement("button");
    private readonly _pointValueSection = document.createElement("section");
    private readonly _pointInputs: Record<PointAxis, HTMLInputElement> = {
        x: document.createElement("input"),
        y: document.createElement("input"),
        z: document.createElement("input"),
    };
    private readonly _pointDecrements: Record<PointAxis, HTMLButtonElement> = {
        x: document.createElement("button"),
        y: document.createElement("button"),
        z: document.createElement("button"),
    };
    private readonly _pointIncrements: Record<PointAxis, HTMLButtonElement> = {
        x: document.createElement("button"),
        y: document.createElement("button"),
        z: document.createElement("button"),
    };
    private readonly _pointRows: Partial<Record<PointAxis, HTMLElement>> = {};
    private readonly _hardRangeSection = document.createElement("section");
    private readonly _hardRangeMinInput = document.createElement("input");
    private readonly _hardRangeMaxInput = document.createElement("input");
    private readonly _hardRangeReset = document.createElement("button");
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
    private readonly _scalarValueRow = document.createElement("div");
    private readonly _stepTitle = document.createElement("strong");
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

    register(registration: NumberIncrementRegistration): TweakpaneNumericUiFieldHandle | null {
        const row = registration.api?.element;
        if (!(row instanceof HTMLElement)) return null;
        const valueHost = row.querySelector(":scope > .tp-lblv_v");
        if (!(valueHost instanceof HTMLElement)) return null;
        if (valueHost.querySelector(":scope > .tp-number-increment-trigger")) return null;

        const modelValue = registration.model[registration.key];
        const intervalValue = readIntervalValue(modelValue);
        const pointValue = intervalValue ? null : readPointValue(modelValue);
        const kind: NumberIncrementEntry["kind"] = intervalValue
            ? "interval"
            : pointValue?.axes.includes("z")
                ? "point3d"
                : pointValue
                    ? "point2d"
                    : "scalar";
        const baselines = collectControllerBaselines(registration.api);
        const sampleValue = intervalValue
            ? (intervalValue.min + intervalValue.max) * 0.5
            : pointValue
                ? pointValue.axes.reduce((sum, axis) => sum + pointValue.values[axis], 0)
                    / pointValue.axes.length
                : Number(modelValue);
        const pointBaseStep = pointValue
            ? firstPositive([
                ...baselines.controllerSteps.map(({ value }) => value),
                ...baselines.controllerStepArrays.flatMap(({ values }) => values),
                ...baselines.stepConstraints.map(({ value }) => value),
                ...pointValue.axes.map((axis) => registration.params?.[axis]?.step),
            ])
            : null;
        const baseStep = pointBaseStep ?? inferBaseStep(sampleValue, registration.params);
        const integerOnly = intervalValue
            ? isIntegerField(intervalValue.min, registration.params)
                && isIntegerField(intervalValue.max, registration.params)
            : pointValue
                ? pointValue.axes.every((axis) => isIntegerField(
                    pointValue.values[axis],
                    registration.params?.[axis],
                ))
                : isIntegerField(sampleValue, registration.params);
        const sliderRange = createSliderRangeAdapter(registration.api);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tp-number-increment-trigger";
        button.setAttribute("aria-label", kind === "interval"
            ? "Настроить значения, диапазон и шаг интервала"
            : pointValue
                ? "Настроить координаты и шаг точки"
                : "Настроить диапазон и шаг числа");
        button.setAttribute("aria-expanded", "false");
        button.setAttribute("aria-haspopup", "dialog");

        const entry: NumberIncrementEntry = {
            api: registration.api,
            baseStep,
            button,
            controllerStepArrays: baselines.controllerStepArrays,
            controllerSteps: baselines.controllerSteps,
            customFormat: typeof registration.params?.format === "function",
            integerOnly,
            key: registration.key,
            kind,
            label: String(registration.params?.label || registration.key),
            model: registration.model,
            onResetHardRange: registration.onResetHardRange,
            onResetRange: registration.onResetRange,
            onResetStep: registration.onResetStep,
            onSaveHardRange: registration.onSaveHardRange,
            onSaveRange: registration.onSaveRange,
            onSaveStep: registration.onSaveStep,
            path: registration.path,
            pointAxes: pointValue?.axes ?? [],
            pointRanges: readPointRanges(registration.params, pointValue?.axes ?? []),
            range: sliderRange ? sliderRange.hardRange : null,
            row,
            sliderRange,
            step: baseStep,
            stepConstraints: baselines.stepConstraints,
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
        const savedHardRange = sliderRange
            ? normalizeHardRange(registration.savedHardRange)
            : null;
        if (savedHardRange && !rangesEqual(savedHardRange, sliderRange!.baseHardRange)) {
            this._setHardRange(entry, savedHardRange, false);
        }
        const savedRange = sliderRange
            ? normalizeRange(registration.savedRange, sliderRange.hardRange)
            : null;
        if (savedRange && !rangesEqual(savedRange, sliderRange!.hardRange)) {
            entry.range = savedRange;
            this._applySliderRange(entry, savedRange);
        }
        this._refreshTrigger(entry);
        // Живой handle для numeric UI state hub: снимки и reset без обхода
        // storage/DOM со стороны внешних проекций.
        return {
            baseStep: entry.baseStep,
            integerOnly: entry.integerOnly,
            kind: entry.kind,
            label: entry.label,
            getHardRange: () => (entry.sliderRange ? { ...entry.sliderRange.hardRange } : null),
            getSliderRange: () => (entry.range ? { ...entry.range } : null),
            getStep: () => entry.step,
            getSupportedHardRange: () => (
                entry.sliderRange ? { ...entry.sliderRange.baseHardRange } : null
            ),
            hasCustomHardRange: () => !!entry.sliderRange
                && !rangesEqual(entry.sliderRange.hardRange, entry.sliderRange.baseHardRange),
            hasCustomRange: () => !!entry.sliderRange && !!entry.range
                && !rangesEqual(entry.range, entry.sliderRange.hardRange),
            hasCustomStep: () => !nearlyEqual(entry.step, entry.baseStep),
            resetHardRange: () => this._resetHardRange(entry),
            resetSliderRange: () => this._resetSliderRange(entry),
            resetStep: () => this._resetStep(entry),
        };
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

        this._intervalValueSection.className = "tp-number-increment-section tp-number-increment-interval-section";
        const intervalHeader = document.createElement("div");
        intervalHeader.className = "tp-number-increment-section-header";
        const intervalTitle = document.createElement("strong");
        intervalTitle.textContent = "Значения интервала";
        intervalHeader.append(intervalTitle);
        this._configureDecimalInput(this._intervalMinInput, "Минимальное значение интервала");
        this._configureDecimalInput(this._intervalMaxInput, "Максимальное значение интервала");
        this._configureEndpointButton(this._intervalMinDecrement, "−", "min", -1);
        this._configureEndpointButton(this._intervalMinIncrement, "+", "min", 1);
        this._configureEndpointButton(this._intervalMaxDecrement, "−", "max", -1);
        this._configureEndpointButton(this._intervalMaxIncrement, "+", "max", 1);
        const intervalRows = document.createElement("div");
        intervalRows.className = "tp-number-increment-interval-values";
        intervalRows.append(
            this._makeIntervalValueRow(
                "Min",
                this._intervalMinDecrement,
                this._intervalMinInput,
                this._intervalMinIncrement,
            ),
            this._makeIntervalValueRow(
                "Max",
                this._intervalMaxDecrement,
                this._intervalMaxInput,
                this._intervalMaxIncrement,
            ),
        );
        this._intervalValueSection.append(intervalHeader, intervalRows);

        this._pointValueSection.className = "tp-number-increment-section tp-number-increment-point-section";
        const pointHeader = document.createElement("div");
        pointHeader.className = "tp-number-increment-section-header";
        const pointTitle = document.createElement("strong");
        pointTitle.textContent = "Координаты точки";
        pointHeader.append(pointTitle);
        const pointRows = document.createElement("div");
        pointRows.className = "tp-number-increment-point-values";
        (["x", "y", "z"] as PointAxis[]).forEach((axis) => {
            const input = this._pointInputs[axis];
            const decrement = this._pointDecrements[axis];
            const increment = this._pointIncrements[axis];
            const axisName = axis.toUpperCase();
            this._configureDecimalInput(input, `Координата ${axisName}`);
            this._configurePointAxisButton(decrement, "−", axis, -1);
            this._configurePointAxisButton(increment, "+", axis, 1);
            const pointRow = this._makePointValueRow(axisName, decrement, input, increment);
            this._pointRows[axis] = pointRow;
            pointRows.append(pointRow);
        });
        this._pointValueSection.append(pointHeader, pointRows);

        this._hardRangeSection.className = "tp-number-increment-section tp-number-increment-hard-range-section";
        const hardRangeHeader = document.createElement("div");
        hardRangeHeader.className = "tp-number-increment-section-header";
        const hardRangeTitle = document.createElement("strong");
        hardRangeTitle.textContent = "Жёсткие границы";
        this._hardRangeReset.textContent = "↺";
        this._hardRangeReset.title = "Вернуть исходные min/max поля";
        this._hardRangeReset.setAttribute("aria-label", this._hardRangeReset.title);
        this._hardRangeReset.addEventListener("click", () => this._resetCurrentHardRange());
        hardRangeHeader.append(hardRangeTitle, this._hardRangeReset);

        const hardRangeInputs = document.createElement("div");
        hardRangeInputs.className = "tp-number-increment-range-inputs";
        this._configureDecimalInput(this._hardRangeMinInput, "Реальный минимум поля");
        this._configureDecimalInput(this._hardRangeMaxInput, "Реальный максимум поля");
        hardRangeInputs.append(
            this._makeInputLabel("Min", this._hardRangeMinInput),
            this._makeInputLabel("Max", this._hardRangeMaxInput),
        );
        this._hardRangeSection.append(hardRangeHeader, hardRangeInputs);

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
        this._stepTitle.textContent = "Шаг";
        this._stepReset.textContent = "↺";
        this._stepReset.title = "Вернуть исходный шаг поля";
        this._stepReset.setAttribute("aria-label", this._stepReset.title);
        this._stepReset.addEventListener("click", () => this._resetCurrentStep());
        stepHeader.append(this._stepTitle, this._stepReset);

        this._scalarValueRow.className = "tp-number-increment-value-row";
        this._decrement.textContent = "−";
        this._decrement.title = "Уменьшить значение на выбранный шаг";
        this._decrement.setAttribute("aria-label", this._decrement.title);
        this._decrement.addEventListener("click", () => this._changeValue(-1));
        this._increment.textContent = "+";
        this._increment.title = "Увеличить значение на выбранный шаг";
        this._increment.setAttribute("aria-label", this._increment.title);
        this._increment.addEventListener("click", () => this._changeValue(1));
        this._stepValue.className = "tp-number-increment-value";
        this._scalarValueRow.append(this._decrement, this._stepValue, this._increment);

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

        stepSection.append(stepHeader, this._scalarValueRow, scaleRow, customRow);

        const footer = document.createElement("div");
        footer.className = "tp-number-increment-footer";
        this._apply.type = "button";
        this._apply.textContent = "Применить";
        this._apply.title = "Применить значения и шаг и закрыть";
        this._apply.setAttribute("aria-label", this._apply.title);
        this._apply.addEventListener("click", () => this._applyAndClose());
        footer.append(this._apply);

        this._overlay.append(
            header,
            this._intervalValueSection,
            this._pointValueSection,
            this._hardRangeSection,
            this._rangeSection,
            stepSection,
            footer,
        );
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

    private _makeIntervalValueRow(
        text: string,
        decrement: HTMLButtonElement,
        input: HTMLInputElement,
        increment: HTMLButtonElement,
    ) {
        const row = document.createElement("label");
        row.className = "tp-number-increment-interval-value-row";
        const caption = document.createElement("span");
        caption.textContent = text;
        row.append(caption, decrement, input, increment);
        return row;
    }

    private _makePointValueRow(
        text: string,
        decrement: HTMLButtonElement,
        input: HTMLInputElement,
        increment: HTMLButtonElement,
    ) {
        const row = document.createElement("label");
        row.className = "tp-number-increment-point-value-row";
        const caption = document.createElement("span");
        caption.textContent = text;
        row.append(caption, decrement, input, increment);
        return row;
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

    private _configureEndpointButton(
        button: HTMLButtonElement,
        text: string,
        endpoint: "max" | "min",
        direction: -1 | 1,
    ) {
        button.type = "button";
        button.textContent = text;
        button.title = `${direction < 0 ? "Уменьшить" : "Увеличить"} ${endpoint} на выбранный шаг`;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", () => this._changeIntervalEndpoint(endpoint, direction));
    }

    private _configurePointAxisButton(
        button: HTMLButtonElement,
        text: string,
        axis: PointAxis,
        direction: -1 | 1,
    ) {
        button.type = "button";
        button.textContent = text;
        button.title = `${direction < 0 ? "Уменьшить" : "Увеличить"} ${axis.toUpperCase()} на выбранный шаг`;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", () => this._changePointAxis(axis, direction));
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
        const hardRange = entry.sliderRange
            ? normalizeHardRange({
                min: this._readDecimal(this._hardRangeMinInput),
                max: this._readDecimal(this._hardRangeMaxInput),
            })
            : null;
        const intervalValue = entry.kind === "interval"
            ? normalizeIntervalValue({
                min: this._readDecimal(this._intervalMinInput),
                max: this._readDecimal(this._intervalMaxInput),
            }, hardRange ?? entry.sliderRange?.hardRange ?? null)
            : null;
        const isPoint = entry.kind === "point2d" || entry.kind === "point3d";
        const rawPointValue: EditablePointValue | null = isPoint
            ? {
                axes: [...entry.pointAxes],
                values: {
                    x: this._readDecimal(this._pointInputs.x),
                    y: this._readDecimal(this._pointInputs.y),
                    z: entry.pointAxes.includes("z")
                        ? this._readDecimal(this._pointInputs.z)
                        : 0,
                },
            }
            : null;
        const pointValue = normalizePointValue(rawPointValue, entry.pointRanges);
        const range = entry.sliderRange
            ? normalizeRange({
                min: this._readDecimal(this._rangeMinInput),
                max: this._readDecimal(this._rangeMaxInput),
            }, hardRange ?? entry.sliderRange.hardRange)
            : null;

        this._customInput.classList.toggle("tp-number-increment-invalid", step === null);
        this._hardRangeMinInput.classList.toggle(
            "tp-number-increment-invalid",
            !!entry.sliderRange && hardRange === null,
        );
        this._hardRangeMaxInput.classList.toggle(
            "tp-number-increment-invalid",
            !!entry.sliderRange && hardRange === null,
        );
        this._intervalMinInput.classList.toggle(
            "tp-number-increment-invalid",
            entry.kind === "interval" && intervalValue === null,
        );
        this._intervalMaxInput.classList.toggle(
            "tp-number-increment-invalid",
            entry.kind === "interval" && intervalValue === null,
        );
        (["x", "y", "z"] as PointAxis[]).forEach((axis) => {
            const active = isPoint && entry.pointAxes.includes(axis);
            this._pointInputs[axis].classList.toggle(
                "tp-number-increment-invalid",
                active && !Number.isFinite(rawPointValue?.values[axis]),
            );
        });
        this._rangeMinInput.classList.toggle("tp-number-increment-invalid", !!entry.sliderRange && range === null);
        this._rangeMaxInput.classList.toggle("tp-number-increment-invalid", !!entry.sliderRange && range === null);
        if (step === null
            || (entry.sliderRange && hardRange === null)
            || (entry.kind === "interval" && intervalValue === null)
            || (isPoint && pointValue === null)
            || (entry.sliderRange && range === null)) {
            const invalidInput = this._overlay.querySelector<HTMLInputElement>(".tp-number-increment-invalid");
            invalidInput?.focus();
            return;
        }

        if (hardRange) this._setHardRange(entry, hardRange, true);
        if (intervalValue) this._setIntervalValue(entry, intervalValue);
        if (pointValue) this._setPointValue(entry, pointValue);
        if (range) this._setRange(entry, range, true);
        this._setStep(entry, step, true);
        this.close();
    }

    private _readDecimal(input: HTMLInputElement) {
        return Number(input.value.trim().replace(",", "."));
    }

    private _resetCurrentStep() {
        if (this._current) this._resetStep(this._current);
    }

    private _resetCurrentRange() {
        if (this._current) this._resetSliderRange(this._current);
    }

    private _resetCurrentHardRange() {
        if (this._current) this._resetHardRange(this._current);
    }

    private _resetStep(entry: NumberIncrementEntry) {
        entry.step = entry.baseStep;
        this._restoreControllerStep(entry);
        entry.onResetStep();
        this._refreshTrigger(entry);
        if (this._current === entry) this._syncOverlay();
    }

    private _resetSliderRange(entry: NumberIncrementEntry) {
        if (!entry.sliderRange) return;
        entry.range = entry.sliderRange.hardRange;
        this._restoreSliderRange(entry);
        entry.onResetRange();
        this._refreshTrigger(entry);
        if (this._current === entry) this._syncOverlay();
    }

    private _resetHardRange(entry: NumberIncrementEntry) {
        if (!entry.sliderRange) return;
        this._setHardRange(entry, entry.sliderRange.baseHardRange, true);
    }

    private _setHardRange(entry: NumberIncrementEntry, value: NumberSliderRange, persist: boolean) {
        const adapter = entry.sliderRange;
        const normalized = normalizeHardRange(value);
        if (!adapter || !normalized) return;

        const previousHardRange = { ...adapter.hardRange };
        const previousVisualRange = entry.range ? { ...entry.range } : previousHardRange;
        const visualFollowedHardRange = rangesEqual(previousVisualRange, previousHardRange);

        // originalProps хранит те же Value, что и DefiniteRangeConstraint
        // Tweakpane. Поэтому это меняет не только шкалу, но и реальный clamp
        // binding.value. Порядок исключает промежуточный min > max.
        if (normalized.min >= previousHardRange.max) {
            adapter.originalProps.set("maxValue", normalized.max);
            adapter.originalProps.set("minValue", normalized.min);
        } else {
            adapter.originalProps.set("minValue", normalized.min);
            adapter.originalProps.set("maxValue", normalized.max);
        }
        adapter.hardRange = normalized;

        const nextVisualRange = visualFollowedHardRange
            ? normalized
            : normalizeRange(previousVisualRange, normalized) ?? normalized;
        entry.range = nextVisualRange;
        if (rangesEqual(nextVisualRange, normalized)) {
            this._restoreSliderRange(entry);
        } else {
            this._applySliderRange(entry, nextVisualRange);
        }

        const bindingValue = entry.api?.controller_?.binding?.value;
        if (entry.kind === "scalar") {
            const current = Number(entry.model[entry.key]);
            const next = clamp(current, normalized.min, normalized.max);
            if (Number.isFinite(current) && !nearlyEqual(current, next)) {
                if (bindingValue && typeof bindingValue.setRawValue === "function") {
                    bindingValue.setRawValue(next, { forceEmit: false, last: true });
                } else {
                    entry.model[entry.key] = next;
                    entry.api?.refresh?.();
                }
            }
        } else if (entry.kind === "interval") {
            const current = readIntervalValue(entry.model[entry.key]);
            const next = normalizeIntervalValue(current, normalized);
            if (next && current && !rangesEqual(current, next)) {
                this._setIntervalValue(entry, next);
            }
        }

        if (persist) {
            if (rangesEqual(normalized, adapter.baseHardRange)) {
                entry.onResetHardRange();
            } else {
                entry.onSaveHardRange(normalized);
            }
            if (!rangesEqual(previousVisualRange, nextVisualRange)) {
                if (rangesEqual(nextVisualRange, normalized)) {
                    entry.onResetRange();
                } else {
                    entry.onSaveRange(nextVisualRange);
                }
            }
        }
        this._refreshTrigger(entry);
        if (this._current === entry) this._syncOverlay();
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
        if (!entry || entry.kind !== "scalar") return;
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

    private _changeIntervalEndpoint(endpoint: "max" | "min", direction: -1 | 1) {
        const entry = this._current;
        if (!entry || entry.kind !== "interval") return;
        const current = readIntervalValue(entry.model[entry.key]);
        if (!current) return;
        const hardRange = entry.sliderRange?.hardRange ?? null;
        const lower = endpoint === "min" ? hardRange?.min ?? -Infinity : current.min;
        const upper = endpoint === "max" ? hardRange?.max ?? Infinity : current.max;
        const nextEndpoint = clamp(
            Number((current[endpoint] + direction * entry.step).toPrecision(15)),
            lower,
            upper,
        );
        this._setIntervalValue(entry, { ...current, [endpoint]: nextEndpoint });
        this._syncOverlay();
    }

    private _changePointAxis(axis: PointAxis, direction: -1 | 1) {
        const entry = this._current;
        if (!entry || !entry.pointAxes.includes(axis)) return;
        const current = readPointValue(entry.model[entry.key]);
        if (!current) return;
        const range = entry.pointRanges[axis] ?? { min: -Infinity, max: Infinity };
        const nextAxis = clamp(
            Number((current.values[axis] + direction * entry.step).toPrecision(15)),
            range.min,
            range.max,
        );
        this._setPointValue(entry, {
            axes: [...current.axes],
            values: { ...current.values, [axis]: nextAxis },
        });
        this._syncOverlay();
    }

    private _setIntervalValue(entry: NumberIncrementEntry, value: NumberSliderRange) {
        const normalized = normalizeIntervalValue(value, entry.sliderRange?.hardRange ?? null);
        if (!normalized) return;
        const current = readIntervalValue(entry.model[entry.key]);
        if (current && rangesEqual(current, normalized)) return;
        const bindingValue = entry.api?.controller_?.binding?.value;
        if (bindingValue && typeof bindingValue.setRawValue === "function") {
            bindingValue.setRawValue(normalized, { forceEmit: false, last: true });
            this._refreshTrigger(entry);
            return;
        }
        entry.model[entry.key] = normalized;
        entry.api?.refresh?.();
        this._refreshTrigger(entry);
    }

    private _setPointValue(entry: NumberIncrementEntry, value: EditablePointValue) {
        const normalized = normalizePointValue(value, entry.pointRanges);
        if (!normalized) return;
        const current = readPointValue(entry.model[entry.key]);
        if (current && normalized.axes.every((axis) => (
            nearlyEqual(current.values[axis], normalized.values[axis])
        ))) return;

        const bindingValue = entry.api?.controller_?.binding?.value;
        if (bindingValue && typeof bindingValue.setRawValue === "function") {
            const currentRaw = bindingValue.rawValue;
            const components = normalized.axes.map((axis) => normalized.values[axis]);
            let nextRaw: any = null;
            if (typeof currentRaw?.constructor === "function") {
                try {
                    nextRaw = new currentRaw.constructor(...components);
                } catch {
                    nextRaw = null;
                }
            }
            if (!nextRaw) {
                nextRaw = Object.fromEntries(
                    normalized.axes.map((axis) => [axis, normalized.values[axis]]),
                );
            }
            bindingValue.setRawValue(nextRaw, { forceEmit: false, last: true });
            this._refreshTrigger(entry);
            return;
        }

        const target = entry.model[entry.key];
        const components = normalized.axes.map((axis) => normalized.values[axis]);
        if (target && typeof target.set === "function") {
            target.set(...components);
        } else if (target && typeof target === "object") {
            normalized.axes.forEach((axis) => {
                target[axis] = normalized.values[axis];
            });
        } else {
            entry.model[entry.key] = Object.fromEntries(
                normalized.axes.map((axis) => [axis, normalized.values[axis]]),
            );
        }
        entry.api?.refresh?.();
        this._refreshTrigger(entry);
    }

    private _applyControllerStep(entry: NumberIncrementEntry, step: number) {
        entry.controllerStepArrays.forEach(({ controller, values }) => {
            controller.baseSteps_ = values.map(() => step);
        });
        entry.controllerSteps.forEach(({ controller }) => {
            controller.baseStep_ = step;
        });
        entry.valueMaps.forEach(({ map, key }) => {
            if (key === "draggingScale") map.set(key, draggingScale(step));
            if (key === "formatter" && !entry.customFormat) map.set(key, createFormatter(step));
        });
        entry.stepConstraints.forEach(({ constraint }) => {
            constraint.step = step;
        });
    }

    private _restoreControllerStep(entry: NumberIncrementEntry) {
        entry.controllerStepArrays.forEach(({ controller, values }) => {
            controller.baseSteps_ = [...values];
        });
        entry.controllerSteps.forEach(({ controller, value }) => {
            controller.baseStep_ = value;
        });
        entry.valueMaps.forEach(({ map, key, value }) => map.set(key, value));
        entry.stepConstraints.forEach(({ constraint, value }) => {
            constraint.step = value;
        });
    }

    private _applySliderRange(entry: NumberIncrementEntry, range: NumberSliderRange) {
        const adapter = entry.sliderRange;
        if (!adapter) return;
        adapter.customProps.set("minValue", range.min);
        adapter.customProps.set("maxValue", range.max);
        adapter.controller[adapter.controllerPropsKey] = adapter.customProps;
        adapter.view[adapter.viewPropsKey] = adapter.customProps;
        adapter.view.update_();
    }

    private _restoreSliderRange(entry: NumberIncrementEntry) {
        const adapter = entry.sliderRange;
        if (!adapter) return;
        adapter.controller[adapter.controllerPropsKey] = adapter.originalProps;
        adapter.view[adapter.viewPropsKey] = adapter.originalProps;
        adapter.view.update_();
    }

    private _refreshTrigger(entry: NumberIncrementEntry) {
        const customStep = !nearlyEqual(entry.step, entry.baseStep);
        const customHardRange = !!entry.sliderRange
            && !rangesEqual(entry.sliderRange.hardRange, entry.sliderRange.baseHardRange);
        const customRange = !!entry.sliderRange
            && !!entry.range
            && !rangesEqual(entry.range, entry.sliderRange.hardRange);
        const rangeText = entry.range
            ? `${formatExact(entry.range.min)}…${formatExact(entry.range.max)}`
            : "без бегунка";
        const hardRangeText = entry.sliderRange
            ? `${formatExact(entry.sliderRange.hardRange.min)}…${formatExact(entry.sliderRange.hardRange.max)}`
            : "без границ";
        const intervalValue = entry.kind === "interval" ? readIntervalValue(entry.model[entry.key]) : null;
        const pointValue = entry.pointAxes.length > 0 ? readPointValue(entry.model[entry.key]) : null;
        const valueText = intervalValue
            ? `Значения: ${formatExact(intervalValue.min)}…${formatExact(intervalValue.max)}; `
            : pointValue
                ? `${pointValue.axes.map((axis) => (
                    `${axis.toUpperCase()} ${formatExact(pointValue.values[axis])}`
                )).join("; ")}; `
                : "";
        entry.button.textContent = "▾";
        entry.button.title = pointValue
            ? `${valueText}общий шаг: ${formatExact(entry.step)}.`
            : `${valueText}границы: ${hardRangeText}; диапазон: ${rangeText}; шаг: ${formatExact(entry.step)}.`;
        entry.button.classList.toggle(
            "tp-number-increment-trigger-custom",
            customStep || customHardRange || customRange,
        );
    }

    private _syncOverlay() {
        const entry = this._current;
        if (!entry) return;
        this._title.textContent = entry.label;
        const isPoint = entry.kind === "point2d" || entry.kind === "point3d";
        this._intervalValueSection.hidden = entry.kind !== "interval";
        this._pointValueSection.hidden = !isPoint;
        this._scalarValueRow.hidden = entry.kind !== "scalar";
        this._stepTitle.textContent = isPoint
            ? `Общий шаг ${entry.pointAxes.map((axis) => axis.toUpperCase()).join("")}`
            : "Шаг";
        if (entry.kind === "interval") {
            const intervalValue = readIntervalValue(entry.model[entry.key]);
            if (intervalValue) {
                this._intervalMinInput.value = formatExact(intervalValue.min);
                this._intervalMaxInput.value = formatExact(intervalValue.max);
                this._intervalMinInput.classList.remove("tp-number-increment-invalid");
                this._intervalMaxInput.classList.remove("tp-number-increment-invalid");
                const hardRange = entry.sliderRange?.hardRange;
                this._intervalMinDecrement.disabled = hardRange
                    ? intervalValue.min <= hardRange.min
                    : false;
                this._intervalMinIncrement.disabled = intervalValue.min >= intervalValue.max;
                this._intervalMaxDecrement.disabled = intervalValue.max <= intervalValue.min;
                this._intervalMaxIncrement.disabled = hardRange
                    ? intervalValue.max >= hardRange.max
                    : false;
            }
        }
        if (isPoint) {
            const pointValue = readPointValue(entry.model[entry.key]);
            (["x", "y", "z"] as PointAxis[]).forEach((axis) => {
                const active = entry.pointAxes.includes(axis);
                const pointRow = this._pointRows[axis];
                if (pointRow) pointRow.hidden = !active;
                const input = this._pointInputs[axis];
                input.classList.remove("tp-number-increment-invalid");
                if (!active || !pointValue) return;
                input.value = formatExact(pointValue.values[axis]);
                const range = entry.pointRanges[axis] ?? { min: -Infinity, max: Infinity };
                this._pointDecrements[axis].disabled = pointValue.values[axis] <= range.min;
                this._pointIncrements[axis].disabled = pointValue.values[axis] >= range.max;
            });
        }
        this._hardRangeSection.hidden = !entry.sliderRange;
        if (entry.sliderRange) {
            const hardRange = entry.sliderRange.hardRange;
            this._hardRangeMinInput.value = formatExact(hardRange.min);
            this._hardRangeMaxInput.value = formatExact(hardRange.max);
            this._hardRangeMinInput.classList.remove("tp-number-increment-invalid");
            this._hardRangeMaxInput.classList.remove("tp-number-increment-invalid");
            this._hardRangeReset.disabled = rangesEqual(
                hardRange,
                entry.sliderRange.baseHardRange,
            );
        }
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
