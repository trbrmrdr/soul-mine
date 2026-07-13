import { Camera, Quaternion, Vector3 } from "three";

export type DevelopmentCameraConfig = {
    enabled: boolean;
    followActor: boolean;
    captureInput: boolean;
    speed: number;
    boost: number;
    focusOnEnable: boolean;
    verticalAxis: "world" | "cameraUp" | "actorUp";
};

export type DevelopmentCameraActor = {
    getAnchor: (out: Vector3) => boolean;
    getUp?: (out: Vector3) => boolean;
    getResetDistance?: () => number;
    onInputCaptureChange?: (captured: boolean) => void;
    handoffToGameplay?: (camera: Camera, orbitTarget: Vector3 | null) => boolean;
};

export class DevelopmentCameraController {
    private readonly _anchor = new Vector3();
    private readonly _previousAnchor = new Vector3();
    private readonly _delta = new Vector3();
    private readonly _forward = new Vector3();
    private readonly _gameplayPosition = new Vector3();
    private readonly _gameplayQuaternion = new Quaternion();
    private readonly _gameplayUp = new Vector3(0, 1, 0);
    private readonly _gameplayTarget = new Vector3();
    private _gameplayZoom = 1;
    private _hasGameplayPose = false;
    private _hasGameplayTarget = false;
    private _hasPreviousAnchor = false;
    private _enabled = false;
    private _captured = false;

    setMode(
        enabled: boolean,
        captureInput: boolean,
        actor: DevelopmentCameraActor | null,
        camera: Camera,
        orbitTarget: Vector3 | null,
    ): "enabled" | "disabled" | null {
        let transition: "enabled" | "disabled" | null = null;
        if (this._enabled !== enabled) {
            if (enabled) {
                this.captureGameplayPose(camera, orbitTarget);
                transition = "enabled";
            } else {
                const handedOff = actor?.handoffToGameplay?.(camera, orbitTarget) === true;
                if (!handedOff) this.restoreGameplayPose(camera, orbitTarget);
                else this.clearGameplayPose();
                transition = "disabled";
            }
            this._enabled = enabled;
            this._hasPreviousAnchor = false;
        }
        const captured = enabled && captureInput;
        if (this._captured !== captured) {
            this._captured = captured;
            actor?.onInputCaptureChange?.(captured);
        }
        return transition;
    }

    private captureGameplayPose(camera: Camera, orbitTarget: Vector3 | null) {
        this._gameplayPosition.copy(camera.position);
        this._gameplayQuaternion.copy(camera.quaternion);
        this._gameplayUp.copy(camera.up);
        this._hasGameplayTarget = orbitTarget !== null;
        if (orbitTarget) this._gameplayTarget.copy(orbitTarget);
        this._gameplayZoom = Number((camera as any).zoom) || 1;
        this._hasGameplayPose = true;
    }

    private restoreGameplayPose(camera: Camera, orbitTarget: Vector3 | null) {
        if (!this._hasGameplayPose) return;
        camera.position.copy(this._gameplayPosition);
        camera.quaternion.copy(this._gameplayQuaternion);
        camera.up.copy(this._gameplayUp);
        if (orbitTarget && this._hasGameplayTarget) orbitTarget.copy(this._gameplayTarget);
        if ("zoom" in camera) (camera as any).zoom = this._gameplayZoom;
        (camera as any).updateProjectionMatrix?.();
        this.clearGameplayPose();
    }

    private clearGameplayPose() {
        this._hasGameplayPose = false;
        this._hasGameplayTarget = false;
    }

    updateFollow(
        camera: Camera,
        orbitTarget: Vector3 | null,
        actor: DevelopmentCameraActor | null,
        followActor: boolean,
    ) {
        if (!this._enabled || !followActor || !actor?.getAnchor(this._anchor)) {
            this._hasPreviousAnchor = false;
            return;
        }
        if (this._hasPreviousAnchor) {
            this._delta.copy(this._anchor).sub(this._previousAnchor);
            camera.position.add(this._delta);
            orbitTarget?.add(this._delta);
        }
        this._previousAnchor.copy(this._anchor);
        this._hasPreviousAnchor = true;
    }

    focusActor(orbitTarget: Vector3 | null, actor: DevelopmentCameraActor | null) {
        if (!orbitTarget || !actor?.getAnchor(this._anchor)) return false;
        orbitTarget.copy(this._anchor);
        this._previousAnchor.copy(this._anchor);
        this._hasPreviousAnchor = true;
        return true;
    }

    resetToActor(camera: Camera, orbitTarget: Vector3 | null, actor: DevelopmentCameraActor | null) {
        if (!orbitTarget || !actor?.getAnchor(this._anchor)) return false;
        const configuredDistance = Number(actor.getResetDistance?.());
        const currentDistance = camera.position.distanceTo(orbitTarget);
        const distance = configuredDistance > 0
            ? configuredDistance
            : currentDistance > 0.001 ? currentDistance : 10;
        camera.getWorldDirection(this._forward).normalize();
        orbitTarget.copy(this._anchor);
        camera.position.copy(this._anchor).addScaledVector(this._forward, -distance);
        this._previousAnchor.copy(this._anchor);
        this._hasPreviousAnchor = true;
        return true;
    }
}
