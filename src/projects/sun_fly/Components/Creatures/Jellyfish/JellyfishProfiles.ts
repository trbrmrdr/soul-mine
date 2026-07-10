import { CreatureProfile } from "../CreatureProfile";

export const PurpleJellyfishProfile: CreatureProfile = {
    id: "purple_jellyfish",
    label: "Purple Striped Jellyfish",
    kind: "jellyfish",
    assetName: "purple_jellyfish",
    assetSrc: "assets/sun_fly/06- Purple.Striped.Jellyfish/81be051e683646d3922b2f6e71eafa11_Textured.gltf",
    materialProfile: "purple_jellyfish",
    world: {
        layer: "jellyfish",
        minScale: 1.6,
        maxScale: 3.0,
        minHeight: 2.5,
        maxHeight: 18,
        speed: 0.16,
        bob: 0.65,
    },
    lab: {
        enabled: true,
        defaultRole: "raw",
    },
};

export const MoonJellyfishProfile: CreatureProfile = {
    id: "moon_jellyfish",
    label: "Moon Jellyfish",
    kind: "jellyfish",
    assetName: "moon_jellyfish",
    assetSrc: "assets/sun_fly/07- Moon.Jellyfish/950707db46634dd7ad3cadb0eb749ab3_Textured.gltf",
    materialProfile: "moon_jellyfish",
    world: {
        layer: "jellyfish",
        minScale: 1.6,
        maxScale: 3.0,
        minHeight: 2.5,
        maxHeight: 18,
        speed: 0.16,
        bob: 0.65,
    },
    lab: {
        enabled: true,
        defaultRole: "raw",
    },
};
