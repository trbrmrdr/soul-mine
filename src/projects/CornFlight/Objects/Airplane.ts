import * as THREE from "three";
import type { CornFlightConfig, CornFlightPalette } from "../CornFlightConfig";
import { CornFlightPilot } from "./Pilot";

export type CornFlightFlightRuntime = {
    inputX: number;
    inputY: number;
    targetY: number;
    responseError: number;
};

export class CornFlightAirplane extends THREE.Group {
    readonly pilot: CornFlightPilot;
    readonly propeller = new THREE.Group();
    readonly collisionHelper: THREE.Mesh;

    private readonly _materials: Record<string, THREE.MeshPhongMaterial>;
    private _crashVelocity = 0;
    private _orbitRadius = 0;

    constructor(private readonly _config: CornFlightConfig) {
        super();
        this.name = "corn-flight-airplane";
        const palette = _config.palette;
        this._materials = {
            red: new THREE.MeshPhongMaterial({ color: palette.red, flatShading: true }),
            white: new THREE.MeshPhongMaterial({ color: palette.white, flatShading: true }),
            brown: new THREE.MeshPhongMaterial({ color: palette.brown, flatShading: true }),
            brownDark: new THREE.MeshPhongMaterial({ color: palette.brownDark, flatShading: true }),
            glass: new THREE.MeshPhongMaterial({ color: palette.white, transparent: true, opacity: 0.3, flatShading: true }),
        };

        const cabinGeometry = new THREE.BoxGeometry(80, 50, 50, 1, 1, 1);
        const cabinPositions = cabinGeometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < cabinPositions.count; i += 1) {
            if (cabinPositions.getX(i) >= 0) continue;
            cabinPositions.setY(i, cabinPositions.getY(i) * 0.8 + 10);
            cabinPositions.setZ(i, cabinPositions.getZ(i) * 0.65);
        }
        cabinPositions.needsUpdate = true;
        cabinGeometry.computeVertexNormals();
        this._addMesh(cabinGeometry, this._materials.red);

        this._addMesh(new THREE.BoxGeometry(20, 50, 50), this._materials.white, [50, 0, 0]);
        this._addMesh(new THREE.BoxGeometry(15, 20, 5), this._materials.red, [-40, 20, 0]);
        this._addMesh(new THREE.BoxGeometry(30, 5, 120), this._materials.red, [0, 15, 0]);
        this._addMesh(new THREE.BoxGeometry(3, 15, 20), this._materials.glass, [5, 27, 0]);

        const propellerHub = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 10), this._materials.brown);
        const bladeGeometry = new THREE.BoxGeometry(1, 80, 10);
        const bladeA = new THREE.Mesh(bladeGeometry, this._materials.brownDark);
        bladeA.position.x = 8;
        const bladeB = bladeA.clone();
        bladeB.rotation.x = Math.PI / 2;
        propellerHub.add(bladeA, bladeB);
        this.propeller.add(propellerHub);
        this.propeller.position.set(60, 0, 0);
        this.add(this.propeller);

        const wheelMaterial = this._materials.brownDark;
        const wheelGeometry = new THREE.BoxGeometry(24, 24, 4);
        const wheelRight = new THREE.Mesh(wheelGeometry, wheelMaterial);
        wheelRight.position.set(25, -28, 25);
        const wheelLeft = wheelRight.clone();
        wheelLeft.position.z = -25;
        const wheelBack = wheelRight.clone();
        wheelBack.scale.setScalar(0.5);
        wheelBack.position.set(-35, -5, 0);
        this.add(wheelRight, wheelLeft, wheelBack);

        this.pilot = new CornFlightPilot(palette);
        this.pilot.position.set(-10, 27, 0);
        this.add(this.pilot);

        this.collisionHelper = new THREE.Mesh(
            new THREE.SphereGeometry(50, 16, 10),
            new THREE.MeshBasicMaterial({ color: "#ffef66", wireframe: true, transparent: true, opacity: 0.45 }),
        );
        this.collisionHelper.visible = false;
        this.add(this.collisionHelper);

        this.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (!mesh.isMesh || mesh === this.collisionHelper) return;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
        });
        this.applyConfig(_config);
    }

    update(
        delta: number,
        inputX: number,
        inputY: number,
        collisionX: number,
        collisionY: number,
        runtime: CornFlightFlightRuntime,
    ) {
        const config = this._config.airplane;
        const targetX = inputX * config.rangeX + collisionX;
        const targetY = this._orbitRadius + config.defaultHeight + inputY * config.rangeY + collisionY;
        const response = 1 - Math.exp(-config.response * delta);
        const errorX = targetX - this.position.x;
        const errorY = targetY - this.position.y;
        this.position.x += errorX * response;
        this.position.y += errorY * response;
        this.rotation.z = errorY * config.rollFactor;
        this.rotation.x = -errorY * config.pitchFactor;
        this.rotation.y = errorX * config.pitchFactor * 0.7;
        this.updatePresentation(delta);

        runtime.inputX = inputX;
        runtime.inputY = inputY;
        runtime.targetY = targetY;
        runtime.responseError = Math.hypot(errorX, errorY);
    }

    updateTransfer(delta: number) {
        this.updatePresentation(delta, 1.2, 1.25);
    }

    /** Обновляет только внутреннюю анимацию, не становясь writer-ом world transform. */
    updatePresentation(delta: number, propellerScale = 1, hairScale = 1) {
        this.propeller.rotation.x += delta * this._config.airplane.propellerSpeed * propellerScale;
        this.pilot.update(delta, this._config.airplane.hairSpeed * hairScale);
    }

    updateChase(
        delta: number,
        turnInput: number,
        verticalInput: number,
        altitude: number,
        runtime: CornFlightFlightRuntime,
    ) {
        const config = this._config.airplane;
        const response = 1 - Math.exp(-config.response * delta);
        this.position.x = THREE.MathUtils.lerp(this.position.x, 0, response);
        this.position.y = THREE.MathUtils.lerp(
            this.position.y,
            this._orbitRadius + config.defaultHeight + altitude,
            response,
        );
        this.position.z = THREE.MathUtils.lerp(this.position.z, 0, response);
        this.rotation.x = THREE.MathUtils.lerp(this.rotation.x, -verticalInput * 0.16, response);
        this.rotation.y = THREE.MathUtils.lerp(this.rotation.y, 0, response);
        this.rotation.z = THREE.MathUtils.lerp(this.rotation.z, -turnInput * 0.48, response);
        this.updatePresentation(delta);

        runtime.inputX = turnInput;
        runtime.inputY = verticalInput;
        runtime.targetY = this._orbitRadius + config.defaultHeight + altitude;
        runtime.responseError = Math.abs(runtime.targetY - this.position.y);
    }

    setOrbitRadius(radius: number) {
        this._orbitRadius = Math.max(0, radius);
    }

    updateCrash(delta: number) {
        this._crashVelocity = Math.min(260, this._crashVelocity + 170 * delta);
        const response = 1 - Math.exp(-2.4 * delta);
        this.rotation.z += (-Math.PI / 2 - this.rotation.z) * response;
        this.rotation.x += delta * 0.55;
        this.position.y -= this._crashVelocity * delta;
        this.propeller.rotation.x += delta * Math.max(2, this._config.airplane.propellerSpeed * 0.35);
    }

    resetPose() {
        this._crashVelocity = 0;
        this.position.set(0, this._orbitRadius + this._config.airplane.defaultHeight, 0);
        this.rotation.set(0, 0, 0);
    }

    applyConfig(config: CornFlightConfig) {
        this.scale.setScalar(config.airplane.scale);
        if (!Number.isFinite(this.position.y) || this.position.y === 0) {
            this.position.y = this._orbitRadius + config.airplane.defaultHeight;
        }
        this.applyPalette(config.palette);
        this.setWireframe(config.debug.wireframe);
        this.collisionHelper.visible = config.debug.showCollisionRadii;
    }

    applyPalette(palette: CornFlightPalette) {
        this._materials.red.color.set(palette.red);
        this._materials.white.color.set(palette.white);
        this._materials.brown.color.set(palette.brown);
        this._materials.brownDark.color.set(palette.brownDark);
        this._materials.glass.color.set(palette.white);
        this.pilot.applyPalette(palette);
    }

    setWireframe(enabled: boolean) {
        Object.values(this._materials).forEach((material) => {
            material.wireframe = enabled;
        });
        this.pilot.setWireframe(enabled);
    }

    dispose() {
        const geometries = new Set<THREE.BufferGeometry>();
        this.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && mesh.geometry) geometries.add(mesh.geometry);
        });
        geometries.forEach((geometry) => geometry.dispose());
        Object.values(this._materials).forEach((material) => material.dispose());
        (this.collisionHelper.material as THREE.Material).dispose();
        this.pilot.dispose();
    }

    private _addMesh(
        geometry: THREE.BufferGeometry,
        material: THREE.Material,
        position: [number, number, number] = [0, 0, 0],
    ) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(...position);
        this.add(mesh);
        return mesh;
    }
}
