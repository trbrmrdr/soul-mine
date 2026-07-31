import { Vector2, Vector3 } from "three";

export type WorldTravelMode = "HERO_MOVE" | "WORLD_SCROLL";

export const WORLD_TRAVEL_REVISION_REASON = {
    MODE_CONVERSION: 1 << 0,
    TELEPORT: 1 << 1,
    RESET: 1 << 2,
    RENDER_REBASE: 1 << 3,
    DATA_WINDOW_RELOCATION: 1 << 4,
} as const;

export type WorldTravelRevisionReason =
    typeof WORLD_TRAVEL_REVISION_REASON[keyof typeof WORLD_TRAVEL_REVISION_REASON];

const OFFSET_EPSILON_SQ = 1e-12;

/**
 * Runtime-only canonical navigation frame. It owns transforms and revision
 * metadata, never config, UI, camera, chunks, or Hero lifecycle.
 *
 * C = canonical world Hero, L = local/render Hero, R = render rebase:
 * `L = C - R`. Existing WorldField layout offset is the inverse transform,
 * `layoutScrollOffset = -R`.
 */
export class WorldNavigationRuntime {
    /** Unwrapped layout→render presentation offset (legacy-compatible sign). */
    readonly layoutScrollOffset = new Vector2();
    /** WORLD_SCROLL accumulated since the last explicit frame conversion. */
    readonly activeWorldScrollOffset = new Vector3();
    /** Scroll already classified as an invisible render-frame rebase. */
    readonly frozenRenderRebaseOffset = new Vector3();
    /** Total R used by the canonical/local invariant. */
    readonly renderRebaseOffset = new Vector3();

    /** Unwrapped sampling offset A with travel removed. */
    readonly autonomousSamplingOffset = new Vector2();
    /** Unwrapped data-field coordinate of local render origin: B = A - scroll. */
    readonly dataFieldOrigin = new Vector2();

    /** Read-only frame diagnostics, refreshed from ProductionFocus. */
    readonly canonicalWorldPosition = new Vector3();
    readonly localRenderPosition = new Vector3();
    readonly invariantError = new Vector3();

    travelRevision = 0;
    lastRevisionReasonFlags = 0;

    private _samplingOffsetInitialized = false;

    applyWorldScroll(move: Readonly<Vector3>) {
        const dx = Number.isFinite(move.x) ? move.x : 0;
        const dz = Number.isFinite(move.z) ? move.z : 0;
        this.layoutScrollOffset.x -= dx;
        this.layoutScrollOffset.y -= dz;
        this.activeWorldScrollOffset.x += dx;
        this.activeWorldScrollOffset.z += dz;
        this._syncRenderRebaseOffset();
        this._syncDataFieldOrigin();
    }

    /**
     * Mode conversion is a pure frame reclassification. C/L/R and the legacy
     * total layout offset stay bit-for-bit unchanged; old scroll cannot be
     * consumed again as a second movement.
     */
    convertMode(previous: WorldTravelMode, next: WorldTravelMode) {
        if (previous === next) return false;
        const hadActiveScroll = this.activeWorldScrollOffset.lengthSq() > OFFSET_EPSILON_SQ;
        this.frozenRenderRebaseOffset.add(this.activeWorldScrollOffset);
        this.activeWorldScrollOffset.set(0, 0, 0);
        this._syncRenderRebaseOffset();
        this._bumpRevision(
            WORLD_TRAVEL_REVISION_REASON.MODE_CONVERSION
            | (hadActiveScroll ? WORLD_TRAVEL_REVISION_REASON.RENDER_REBASE : 0),
        );
        return true;
    }

    /**
     * Clears both active and frozen frame offsets as part of an atomic world +
     * Hero reset. Callers must first compensate the procedural presentation.
     */
    resetFrame() {
        const hadRebase = this.renderRebaseOffset.lengthSq() > OFFSET_EPSILON_SQ;
        this.layoutScrollOffset.set(0, 0);
        this.activeWorldScrollOffset.set(0, 0, 0);
        this.frozenRenderRebaseOffset.set(0, 0, 0);
        this._syncRenderRebaseOffset();
        this._syncDataFieldOrigin();
        this._bumpRevision(
            WORLD_TRAVEL_REVISION_REASON.RESET
            | (hadRebase ? WORLD_TRAVEL_REVISION_REASON.RENDER_REBASE : 0),
        );
    }

    markTeleport() {
        const hadActiveScroll = this.activeWorldScrollOffset.lengthSq() > OFFSET_EPSILON_SQ;
        if (hadActiveScroll) {
            this.frozenRenderRebaseOffset.add(this.activeWorldScrollOffset);
            this.activeWorldScrollOffset.set(0, 0, 0);
            this._syncRenderRebaseOffset();
        }
        this._bumpRevision(
            WORLD_TRAVEL_REVISION_REASON.TELEPORT
            | (hadActiveScroll ? WORLD_TRAVEL_REVISION_REASON.RENDER_REBASE : 0),
        );
    }

    markDataWindowRelocation() {
        this._bumpRevision(WORLD_TRAVEL_REVISION_REASON.DATA_WINDOW_RELOCATION);
    }

    /**
     * Converts wrapped shader phase into the unwrapped autonomous data frame.
     * Adding layoutScroll removes travel; closest-period unwrapping prevents
     * large WORLD_SCROLL motion from changing data keys at the same C.
     */
    updateAutonomousSamplingOffset(
        rawSamplingX: number,
        rawSamplingZ: number,
        period: number,
    ) {
        const candidateX = this.layoutScrollOffset.x + rawSamplingX;
        const candidateZ = this.layoutScrollOffset.y + rawSamplingZ;
        const safePeriod = Math.max(0.0001, Math.abs(Number(period) || 0));

        if (!this._samplingOffsetInitialized) {
            this.autonomousSamplingOffset.set(candidateX, candidateZ);
            this._samplingOffsetInitialized = true;
        } else {
            this.autonomousSamplingOffset.set(
                this._unwrapClosest(candidateX, this.autonomousSamplingOffset.x, safePeriod),
                this._unwrapClosest(candidateZ, this.autonomousSamplingOffset.y, safePeriod),
            );
        }
        this._syncDataFieldOrigin();
        return this.autonomousSamplingOffset;
    }

    projectLayoutToDataField(
        layoutX: number,
        layoutZ: number,
        out: Vector2 = new Vector2(),
    ) {
        return out.set(
            layoutX + this.autonomousSamplingOffset.x,
            layoutZ + this.autonomousSamplingOffset.y,
        );
    }

    worldToDataFieldXZ(
        worldX: number,
        worldZ: number,
        origin: Readonly<Vector3>,
        out: Vector2 = new Vector2(),
    ) {
        return out.set(
            worldX - origin.x + this.dataFieldOrigin.x,
            worldZ - origin.z + this.dataFieldOrigin.y,
        );
    }

    dataFieldToWorldPosition(
        fieldX: number,
        fieldZ: number,
        y: number,
        origin: Readonly<Vector3>,
        out: Vector3 = new Vector3(),
    ) {
        return out.set(
            origin.x + fieldX - this.dataFieldOrigin.x,
            y,
            origin.z + fieldZ - this.dataFieldOrigin.y,
        );
    }

    setFramePositions(
        canonicalWorldPosition: Readonly<Vector3>,
        localRenderPosition: Readonly<Vector3>,
    ) {
        this.canonicalWorldPosition.copy(canonicalWorldPosition);
        this.localRenderPosition.copy(localRenderPosition);
        this.invariantError
            .copy(this.canonicalWorldPosition)
            .sub(this.renderRebaseOffset)
            .sub(this.localRenderPosition);
    }

    localRenderToCanonicalWorldPosition(
        localRenderPosition: Readonly<{ x: number; y: number; z: number }>,
        out: Vector3 = new Vector3(),
    ) {
        return out
            .set(localRenderPosition.x, localRenderPosition.y, localRenderPosition.z)
            .add(this.renderRebaseOffset);
    }

    canonicalWorldToLocalRenderPosition(
        canonicalWorldPosition: Readonly<{ x: number; y: number; z: number }>,
        out: Vector3 = new Vector3(),
    ) {
        return out
            .set(canonicalWorldPosition.x, canonicalWorldPosition.y, canonicalWorldPosition.z)
            .sub(this.renderRebaseOffset);
    }

    private _syncRenderRebaseOffset() {
        this.renderRebaseOffset
            .copy(this.activeWorldScrollOffset)
            .add(this.frozenRenderRebaseOffset);
    }

    private _syncDataFieldOrigin() {
        this.dataFieldOrigin.set(
            this.autonomousSamplingOffset.x - this.layoutScrollOffset.x,
            this.autonomousSamplingOffset.y - this.layoutScrollOffset.y,
        );
    }

    private _unwrapClosest(candidate: number, previous: number, period: number) {
        const delta = candidate - previous;
        return previous + delta - Math.round(delta / period) * period;
    }

    private _bumpRevision(reasonFlags: number) {
        this.travelRevision += 1;
        this.lastRevisionReasonFlags = reasonFlags;
    }
}

export default WorldNavigationRuntime;
