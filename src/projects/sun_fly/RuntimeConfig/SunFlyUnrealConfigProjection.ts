import type {
    ConfigBridgeClientEvent,
    ConfigOwnerChange,
    ProjectConfigBridgeClient,
} from "../../../base/settings/bridge";

export const SUNFLY_CLOUD_FIELD_OWNER = "sunfly.cloud-field";
export const SUNFLY_SKY_TIME_HOUR_PATH = "/sky_time/hour";

type CloudSkyTimeTarget = {
    sky_time: {
        hour: number;
    };
};

type ConfigProjectionClient = Pick<ProjectConfigBridgeClient, "subscribe" | "proposePatch">;

type SunFlyUnrealConfigProjectionOptions = {
    client: ConfigProjectionClient;
    cloudFieldConfig: CloudSkyTimeTarget;
    refreshGui?: () => void;
};

/**
 * Projects Unreal-authoritative values into the existing mutable browser config.
 * Tweakpane may mutate its bound target before on-change fires; proposeSkyTimeHourDraft
 * immediately restores the last acknowledged value and commits only after server ack.
 */
export class SunFlyUnrealConfigProjection {
    private readonly _client: ConfigProjectionClient;
    private readonly _cloudFieldConfig: CloudSkyTimeTarget;
    private readonly _refreshGui: () => void;
    private _authoritativeHour: number | null = null;
    private _disposeSubscription: (() => void) | null = null;

    constructor(options: SunFlyUnrealConfigProjectionOptions) {
        this._client = options.client;
        this._cloudFieldConfig = options.cloudFieldConfig;
        this._refreshGui = options.refreshGui || (() => undefined);
    }

    get authoritativeHour() {
        return this._authoritativeHour;
    }

    attach() {
        if (!this._disposeSubscription) {
            this._disposeSubscription = this._client.subscribe((event) => this._handleEvent(event));
        }
        return () => this.detach();
    }

    detach() {
        this._disposeSubscription?.();
        this._disposeSubscription = null;
    }

    proposeSkyTimeHourDraft(draftValue: unknown) {
        const draft = Number(draftValue);
        if (!Number.isFinite(draft)) throw new Error("Sky time draft must be finite");
        if (this._authoritativeHour == null) {
            throw new Error("Sky time cannot be proposed before the Unreal snapshot");
        }

        // Tweakpane already wrote draftValue into the mutable target. Undo that write
        // until Unreal returns the normalized authoritative value.
        this._writeAuthoritativeHour(this._authoritativeHour);
        return this._client.proposePatch([{
            ownerId: SUNFLY_CLOUD_FIELD_OWNER,
            op: "replace",
            path: SUNFLY_SKY_TIME_HOUR_PATH,
            value: draft,
        }]);
    }

    private _handleEvent(event: ConfigBridgeClientEvent) {
        if (event.type === "snapshot") {
            const owner = event.snapshot.owners[SUNFLY_CLOUD_FIELD_OWNER] as any;
            const hour = Number(owner?.sky_time?.hour);
            if (Number.isFinite(hour)) this._acceptAuthoritativeHour(hour);
            return;
        }
        if (event.type === "applied" || event.type === "changed") {
            this._acceptChangeList(event.message.changes);
            return;
        }
        if (event.type === "rejected" && this._authoritativeHour != null) {
            this._writeAuthoritativeHour(this._authoritativeHour);
        }
    }

    private _acceptChangeList(changes: ConfigOwnerChange[]) {
        const change = changes.find((entry) => (
            entry.ownerId === SUNFLY_CLOUD_FIELD_OWNER
            && entry.op === "replace"
            && entry.path === SUNFLY_SKY_TIME_HOUR_PATH
        ));
        const hour = Number(change?.value);
        if (Number.isFinite(hour)) this._acceptAuthoritativeHour(hour);
    }

    private _acceptAuthoritativeHour(hour: number) {
        this._authoritativeHour = hour;
        this._writeAuthoritativeHour(hour);
    }

    private _writeAuthoritativeHour(hour: number) {
        this._cloudFieldConfig.sky_time.hour = hour;
        this._refreshGui();
    }
}
