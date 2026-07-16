export type ColorEnergyStoreSnapshot = Readonly<{
    energy: number;
    capacity: number;
    chargeK: number;
    colorR: number;
    colorG: number;
    colorB: number;
    extractedTotal: number;
    collectedTotal: number;
    spentTotal: number;
    overflowTotal: number;
    inFlight: number;
}>;

const safeAmount = (value: number) => Math.max(0, Number.isFinite(value) ? value : 0);

/** CPU-authoritative ledger ресурса; renderer никогда не владеет gameplay amount. */
export class ColorEnergyStore {
    private _energy = 0;
    private _capacity: number;
    private _colorMassR = 0;
    private _colorMassG = 0;
    private _colorMassB = 0;
    private _extractedTotal = 0;
    private _collectedTotal = 0;
    private _spentTotal = 0;
    private _overflowTotal = 0;
    private _inFlight = 0;

    constructor(capacity: number) {
        this._capacity = Math.max(1, safeAmount(capacity));
    }

    get energy() { return this._energy; }
    get capacity() { return this._capacity; }
    get chargeK() { return this._capacity > 0 ? this._energy / this._capacity : 0; }
    get extractedTotal() { return this._extractedTotal; }
    get collectedTotal() { return this._collectedTotal; }
    get spentTotal() { return this._spentTotal; }
    get overflowTotal() { return this._overflowTotal; }
    get inFlight() { return this._inFlight; }
    get colorR() { return this._energy > 0 ? this._colorMassR / this._energy : 1; }
    get colorG() { return this._energy > 0 ? this._colorMassG / this._energy : 1; }
    get colorB() { return this._energy > 0 ? this._colorMassB / this._energy : 1; }

    setCapacity(capacity: number) {
        this._capacity = Math.max(1, safeAmount(capacity));
        if (this._energy <= this._capacity) return;
        const overflow = this._energy - this._capacity;
        const keepK = this._capacity / Math.max(this._energy, 0.000001);
        this._energy = this._capacity;
        this._colorMassR *= keepK;
        this._colorMassG *= keepK;
        this._colorMassB *= keepK;
        this._overflowTotal += overflow;
    }

    acceptExtraction(amount: number) {
        const accepted = safeAmount(amount);
        this._extractedTotal += accepted;
        this._inFlight += accepted;
        return accepted;
    }

    collect(amount: number, colorR: number, colorG: number, colorB: number) {
        const requested = Math.min(safeAmount(amount), this._inFlight);
        this._inFlight = Math.max(0, this._inFlight - requested);
        const stored = Math.min(requested, Math.max(0, this._capacity - this._energy));
        const overflow = requested - stored;
        this._energy += stored;
        this._colorMassR += stored * Math.max(0, Number.isFinite(colorR) ? colorR : 1);
        this._colorMassG += stored * Math.max(0, Number.isFinite(colorG) ? colorG : 1);
        this._colorMassB += stored * Math.max(0, Number.isFinite(colorB) ? colorB : 1);
        this._collectedTotal += stored;
        this._overflowTotal += overflow;
        return stored;
    }

    canSpend(amount: number) {
        return this._energy + 0.000001 >= safeAmount(amount);
    }

    trySpend(amount: number) {
        const requested = safeAmount(amount);
        if (!this.canSpend(requested)) return false;
        if (requested <= 0) return true;
        const remainK = (this._energy - requested) / Math.max(this._energy, 0.000001);
        this._energy -= requested;
        this._colorMassR *= remainK;
        this._colorMassG *= remainK;
        this._colorMassB *= remainK;
        this._spentTotal += requested;
        if (this._energy <= 0.000001) {
            this._energy = 0;
            this._colorMassR = 0;
            this._colorMassG = 0;
            this._colorMassB = 0;
        }
        return true;
    }

    reset() {
        this._energy = 0;
        this._colorMassR = 0;
        this._colorMassG = 0;
        this._colorMassB = 0;
        this._extractedTotal = 0;
        this._collectedTotal = 0;
        this._spentTotal = 0;
        this._overflowTotal = 0;
        this._inFlight = 0;
    }

    snapshot(): ColorEnergyStoreSnapshot {
        return {
            energy: this.energy,
            capacity: this.capacity,
            chargeK: this.chargeK,
            colorR: this.colorR,
            colorG: this.colorG,
            colorB: this.colorB,
            extractedTotal: this.extractedTotal,
            collectedTotal: this.collectedTotal,
            spentTotal: this.spentTotal,
            overflowTotal: this.overflowTotal,
            inFlight: this.inFlight,
        };
    }
}
