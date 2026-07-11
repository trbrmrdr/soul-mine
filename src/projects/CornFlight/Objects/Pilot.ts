import * as THREE from "three";
import type { CornFlightPalette } from "../CornFlightConfig";

export class CornFlightPilot extends THREE.Group {
    private readonly _materials: THREE.Material[] = [];
    private readonly _hairs: THREE.Mesh[] = [];
    private _hairPhase = 0;

    constructor(palette: CornFlightPalette) {
        super();
        this.name = "corn-flight-pilot";

        const bodyMaterial = this._lambert(palette.brown);
        const faceMaterial = this._lambert(palette.pink);
        const hairMaterial = this._lambert(palette.brown);

        const body = new THREE.Mesh(new THREE.BoxGeometry(15, 15, 15), bodyMaterial);
        body.position.set(2, -12, 0);
        this.add(body);

        const face = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), faceMaterial);
        this.add(face);

        const hairsTop = new THREE.Group();
        const hairGeometry = new THREE.BoxGeometry(4, 4, 4);
        hairGeometry.translate(0, 2, 0);
        for (let i = 0; i < 12; i += 1) {
            const hair = new THREE.Mesh(hairGeometry, hairMaterial);
            const col = i % 3;
            const row = Math.floor(i / 3);
            hair.position.set(-4 + row * 4, 0, -4 + col * 4);
            hairsTop.add(hair);
            this._hairs.push(hair);
        }
        hairsTop.position.set(-5, 5, 0);
        this.add(hairsTop);

        const glassMaterial = this._lambert(palette.brownDark);
        const glassGeometry = new THREE.BoxGeometry(5, 5, 5);
        const glassRight = new THREE.Mesh(glassGeometry, glassMaterial);
        glassRight.position.set(6, 0, 3);
        const glassLeft = glassRight.clone();
        glassLeft.position.z = -3;
        this.add(glassRight, glassLeft);

        this.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
        });
    }

    update(delta: number, speed: number) {
        this._hairPhase += delta * speed;
        this._hairs.forEach((hair, index) => {
            hair.scale.y = 0.75 + Math.cos(this._hairPhase + index / 3) * 0.25;
        });
    }

    applyPalette(palette: CornFlightPalette) {
        const colors = [palette.brown, palette.pink, palette.brown, palette.brownDark];
        this._materials.forEach((material, index) => {
            (material as THREE.MeshLambertMaterial).color.set(colors[index] ?? palette.brown);
        });
    }

    setWireframe(enabled: boolean) {
        this._materials.forEach((material) => {
            (material as THREE.MeshLambertMaterial).wireframe = enabled;
        });
    }

    dispose() {
        const geometries = new Set<THREE.BufferGeometry>();
        this.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && mesh.geometry) geometries.add(mesh.geometry);
        });
        geometries.forEach((geometry) => geometry.dispose());
        this._materials.forEach((material) => material.dispose());
    }

    private _lambert(color: string) {
        const material = new THREE.MeshLambertMaterial({ color });
        this._materials.push(material);
        return material;
    }
}
