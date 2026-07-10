export type CreatureKind = "jellyfish";

export type CreatureMaterialProfileId =
    | "moon_jellyfish"
    | "purple_jellyfish";

export type CreatureWorldLayer = "jellyfish";

export type CreatureWorldDefaults = {
    layer: CreatureWorldLayer;
    minScale: number;
    maxScale: number;
    minHeight: number;
    maxHeight: number;
    speed: number;
    bob: number;
};

export type CreatureProfile = {
    id: string;
    label: string;
    kind: CreatureKind;
    assetName: string;
    assetSrc: string;
    materialProfile: CreatureMaterialProfileId;
    world: CreatureWorldDefaults;
    lab: {
        enabled: boolean;
        defaultRole: "raw";
    };
};
