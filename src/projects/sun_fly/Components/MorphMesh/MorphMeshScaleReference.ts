import * as THREE from "three";

import type { WorldField } from "../WorldField/WorldField";
import type { MorphMeshEnvironmentConfig } from "./MorphMeshEnvironmentConfig";

export class MorphMeshScaleReference extends THREE.Group {
    private readonly _bar = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xff5a3c, emissive: 0x401008, roughness: 0.68 }),
    );
    private readonly _left = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    private readonly _right = this._left.clone();
    private readonly _anchorWorld = new THREE.Vector3();

    constructor() {
        super();
        this.name = "MorphMeshHummingbirdScaleReference";
        this._bar.name = "HummingbirdLengthReference:0.10m";
        this.add(this._bar, this._left, this._right);
        this.visible = false;
    }

    update(environment: MorphMeshEnvironmentConfig, worldField: WorldField, heroWorld?: THREE.Vector3 | null) {
        const scale = environment.scale;
        this.visible = environment.enabled && scale.reference_enabled;
        if (!this.visible) return;

        const metersPerUnit = Math.max(0.001, scale.meters_per_unit);
        const length = scale.reference_length_m / metersPerUnit;
        const thickness = Math.max(length * 0.08, 0.006 / metersPerUnit);
        this._bar.scale.set(length, thickness, thickness);
        this._left.scale.setScalar(thickness * 0.8);
        this._right.scale.copy(this._left.scale);
        this._left.position.set(-length * 0.5, 0, 0);
        this._right.position.set(length * 0.5, 0, 0);

        if (heroWorld) this._anchorWorld.copy(heroWorld);
        else worldField.getHeightTextureCenterWorld(worldField.origin.y, this._anchorWorld);
        this._anchorWorld.x += 0.18 / metersPerUnit;
        this._anchorWorld.y = worldField.sampleHeightWorld(this._anchorWorld) + thickness * 1.5;
        this.position.copy(this.parent?.worldToLocal(this._anchorWorld.clone()) ?? this._anchorWorld);
    }

    dispose() {
        this._bar.geometry.dispose();
        (this._bar.material as THREE.Material).dispose();
        this._left.geometry.dispose();
        (this._left.material as THREE.Material).dispose();
    }
}
