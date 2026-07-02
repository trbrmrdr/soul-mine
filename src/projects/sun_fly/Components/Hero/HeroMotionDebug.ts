import { Vector3 } from "three";

import { HeroMotionDebugVector } from "./HeroMotionTypes";

export type HeroMotionDebugVectors = ReturnType<typeof createHeroMotionDebugVectors>;

export function createHeroMotionDebugVectors() {
    return {
        inputTarget: new Vector3(),
        flow: new Vector3(),
        input: new Vector3(),
        inertia: new Vector3(),
        applied: new Vector3(),
        effective: new Vector3(),
        jump: new Vector3(),
        lift: new Vector3(),
        gravity: new Vector3(),
        slope: new Vector3(),
        fieldFlow: new Vector3(),
        fieldNormal: new Vector3(),
        dive: new Vector3(),
        drag: new Vector3(),
        penetration: new Vector3(),
        hold: new Vector3(),
        boundary: new Vector3(),
        stick: new Vector3(),
        contactN: new Vector3(),
        contactT: new Vector3(),
        env: new Vector3(),
        total: new Vector3(),
    };
}

export function createHeroMotionDebugVectorList(vectors: HeroMotionDebugVectors): HeroMotionDebugVector[] {
    return [
        { key: "input_target", vector: vectors.inputTarget, color: "#35b3ff", radius: 0.0014 },
        { key: "flow", vector: vectors.flow, color: "#b744ff", radius: 0.0016 },
        { key: "input", vector: vectors.input, color: "#30e3ff", radius: 0.0018 },
        { key: "inertia", vector: vectors.inertia, color: "#3afc78", radius: 0.0018 },
        { key: "applied", vector: vectors.applied, color: "#00f5b8", radius: 0.0017 },
        { key: "effective", vector: vectors.effective, color: "#00ffd5", radius: 0.0020 },
        { key: "jump", vector: vectors.jump, color: "#ffd047", radius: 0.0019 },
        { key: "lift", vector: vectors.lift, color: "#ffe69b", radius: 0.0018 },
        { key: "gravity", vector: vectors.gravity, color: "#ff5c5c", radius: 0.0019 },
        { key: "slope", vector: vectors.slope, color: "#70e000", radius: 0.0019 },
        { key: "field_flow", vector: vectors.fieldFlow, color: "#b744ff", radius: 0.0021 },
        { key: "field_normal", vector: vectors.fieldNormal, color: "#facc15", radius: 0.0021 },
        { key: "dive", vector: vectors.dive, color: "#ff8a2b", radius: 0.0018 },
        { key: "drag", vector: vectors.drag, color: "#ff79c6", radius: 0.0016 },
        { key: "penetration", vector: vectors.penetration, color: "#ff4d6d", radius: 0.0018 },
        { key: "hold", vector: vectors.hold, color: "#facc15", radius: 0.0019 },
        { key: "boundary", vector: vectors.boundary, color: "#fbbf24", radius: 0.0020 },
        { key: "stick", vector: vectors.stick, color: "#ffd166", radius: 0.0018 },
        { key: "contact_n", vector: vectors.contactN, color: "#fff38d", radius: 0.0019 },
        { key: "contact_t", vector: vectors.contactT, color: "#ffe57a", radius: 0.0018 },
        { key: "env", vector: vectors.env, color: "#7dd3fc", radius: 0.0016 },
        { key: "total", vector: vectors.total, color: "#ffffff", radius: 0.0022 },
    ];
}
