import { Vector3 } from "three";

export type HeroWorldPlacementUpdate = {
    target: Readonly<Vector3>;
    editorDelta: number;
    sampleVelocity: boolean;
    cruiseSpeed: number;
    boostMultiplier: number;
};

/**
 * Small runtime-only state for canonical Hero placement after the app has
 * projected C into the current local/render frame L. It never owns config,
 * TransformControls, navigation/rebase, physics or persistence.
 */
export class HeroWorldPlacementState {
    readonly target = new Vector3();
    readonly dragVelocity = new Vector3();
    readonly previousTarget = new Vector3();
    active = false;
    releasePinPending = false;
    speedCap = 0;
    private _hasPrevious = false;

    update(input: HeroWorldPlacementUpdate) {
        const began = !this.active;
        this.releasePinPending = false;
        this.speedCap = Math.max(
            1,
            Math.max(0, Number(input.cruiseSpeed) || 0)
                * Math.max(1, Number(input.boostMultiplier) || 0),
        ) * 2;

        if (began) {
            this.active = true;
            this.dragVelocity.set(0, 0, 0);
            this.previousTarget.copy(input.target);
            this._hasPrevious = true;
        } else if (input.sampleVelocity && this._hasPrevious) {
            const dt = Math.max(
                1 / 240,
                Math.min(0.1, Number(input.editorDelta) || 0),
            );
            this.dragVelocity
                .copy(input.target)
                .sub(this.previousTarget)
                .multiplyScalar(1 / dt);
            const speed = this.dragVelocity.length();
            if (speed > this.speedCap) {
                this.dragVelocity.multiplyScalar(this.speedCap / speed);
            }
        } else {
            const dt = Math.max(
                0,
                Math.min(0.1, Number(input.editorDelta) || 0),
            );
            this.dragVelocity.multiplyScalar(Math.exp(-dt * 12));
            if (this.dragVelocity.lengthSq() < 0.000001) {
                this.dragVelocity.set(0, 0, 0);
            }
        }

        this.target.copy(input.target);
        this.previousTarget.copy(input.target);
        this._hasPrevious = true;
        return began;
    }

    pin(position: Vector3) {
        const pinActive = this.active || this.releasePinPending;
        if (pinActive) position.copy(this.target);
        return pinActive;
    }

    finish() {
        const wasActive = this.active;
        this.active = false;
        if (wasActive) this.releasePinPending = true;
        this._hasPrevious = false;
        this.dragVelocity.set(0, 0, 0);
        return wasActive;
    }

    /**
     * Release owns one rendered live frame so the committed target is observable.
     * A paused clock keeps the terminal pin until simulation actually resumes.
     */
    completeFrame(simulationDelta: number) {
        if (
            !this.active
            && this.releasePinPending
            && Math.max(0, Number(simulationDelta) || 0) > 0
        ) {
            this.releasePinPending = false;
        }
    }

    get pinActive() {
        return this.active || this.releasePinPending;
    }

    reset() {
        this.active = false;
        this.releasePinPending = false;
        this._hasPrevious = false;
        this.dragVelocity.set(0, 0, 0);
        this.target.set(0, 0, 0);
        this.previousTarget.set(0, 0, 0);
        this.speedCap = 0;
    }
}

export default HeroWorldPlacementState;
