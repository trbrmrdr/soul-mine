import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";

const randomFactory = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
};

export class CornFlightSky extends THREE.Group {
    private readonly _material: THREE.MeshPhongMaterial;
    private readonly _clouds: THREE.Group[] = [];
    private _count = 0;
    private _layoutSignature = "";

    constructor(private readonly _config: CornFlightConfig) {
        super();
        this.name = "corn-flight-sky";
        this._material = new THREE.MeshPhongMaterial({ color: _config.palette.white, flatShading: true });
        this._rebuild();
    }

    update(delta: number, speed: number) {
        this.rotation.z += this._config.sky.rotationSpeed * speed * delta;
        this._clouds.forEach((cloud, cloudIndex) => {
            cloud.children.forEach((block, blockIndex) => {
                block.rotation.z += delta * 0.04 * (blockIndex + 1);
                block.rotation.y += delta * 0.025 * (cloudIndex % 3 + 1);
            });
        });
    }

    applyConfig(config: CornFlightConfig) {
        if (this._getLayoutSignature() !== this._layoutSignature) this._rebuild();
        this.position.y = -config.sea.radius;
        this._material.color.set(config.palette.white);
        this._material.wireframe = config.debug.wireframe;
    }

    dispose() {
        const geometries = new Set<THREE.BufferGeometry>();
        this.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && mesh.geometry) geometries.add(mesh.geometry);
        });
        geometries.forEach((geometry) => geometry.dispose());
        this._material.dispose();
    }

    private _rebuild() {
        const oldGeometries = new Set<THREE.BufferGeometry>();
        this.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.isMesh && mesh.geometry) oldGeometries.add(mesh.geometry);
        });
        this.clear();
        oldGeometries.forEach((geometry) => geometry.dispose());
        this._clouds.length = 0;

        const config = this._config;
        this._count = config.sky.cloudCount;
        this._layoutSignature = this._getLayoutSignature();
        const random = randomFactory(92821);
        const blockGeometry = new THREE.BoxGeometry(20, 20, 20);
        const step = Math.PI * 2 / this._count;
        for (let i = 0; i < this._count; i += 1) {
            const cloud = new THREE.Group();
            const blockCount = 3 + Math.floor(random() * 3);
            for (let blockIndex = 0; blockIndex < blockCount; blockIndex += 1) {
                const block = new THREE.Mesh(blockGeometry.clone(), this._material);
                block.position.set(blockIndex * 15, random() * 10, random() * 10);
                block.rotation.set(0, random() * Math.PI * 2, random() * Math.PI * 2);
                const blockScale = 0.1 + random() * 0.9;
                block.scale.setScalar(blockScale);
                block.castShadow = true;
                block.receiveShadow = true;
                cloud.add(block);
            }
            const angle = step * i;
            const height = config.sky.minHeight + random() * config.sky.heightSpread;
            cloud.position.set(
                Math.cos(angle) * height,
                Math.sin(angle) * height,
                config.sky.minDepth + random() * config.sky.depthSpread,
            );
            cloud.rotation.z = angle + Math.PI / 2;
            const scale = config.sky.minScale + random() * (config.sky.maxScale - config.sky.minScale);
            cloud.scale.setScalar(scale);
            this._clouds.push(cloud);
            this.add(cloud);
        }
        blockGeometry.dispose();
        this.position.y = -config.sea.radius;
    }

    private _getLayoutSignature() {
        const sky = this._config.sky;
        return [
            sky.cloudCount,
            sky.minHeight,
            sky.heightSpread,
            sky.minDepth,
            sky.depthSpread,
            sky.minScale,
            sky.maxScale,
        ].join("|");
    }
}
