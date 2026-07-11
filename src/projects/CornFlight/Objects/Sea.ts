import * as THREE from "three";
import type { CornFlightConfig } from "../CornFlightConfig";

type Wave = { x: number; y: number; phase: number; amplitude: number; speed: number };

const randomFactory = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
};

export class CornFlightSea extends THREE.Group {
    private _mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshPhongMaterial> | null = null;
    private _waves: Wave[] = [];
    private _radius = 0;
    private _length = 0;
    private _waveSignature = "";

    constructor(private readonly _config: CornFlightConfig) {
        super();
        this.name = "corn-flight-sea";
        this._rebuild();
    }

    update(delta: number) {
        const mesh = this._mesh;
        if (!mesh) return;
        const position = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i += 1) {
            const wave = this._waves[i];
            wave.phase += wave.speed * delta;
            position.setX(i, wave.x + Math.cos(wave.phase) * wave.amplitude);
            position.setY(i, wave.y + Math.sin(wave.phase) * wave.amplitude);
        }
        position.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        this.rotation.z += this._config.sea.rotationSpeed * delta;
    }

    applyConfig(config: CornFlightConfig) {
        const waveSignature = this._getWaveSignature();
        if (
            config.sea.radius !== this._radius
            || config.sea.length !== this._length
            || waveSignature !== this._waveSignature
        ) {
            this._rebuild();
            return;
        }
        if (!this._mesh) return;
        this.position.y = -config.sea.radius;
        this._mesh.material.color.set(config.palette.blue);
        this._mesh.material.opacity = config.sea.opacity;
        this._mesh.material.wireframe = config.debug.wireframe;
    }

    dispose() {
        this._mesh?.geometry.dispose();
        this._mesh?.material.dispose();
        this._mesh = null;
    }

    private _rebuild() {
        this.dispose();
        this.clear();
        const config = this._config;
        this._radius = config.sea.radius;
        this._length = config.sea.length;
        this._waveSignature = this._getWaveSignature();
        const geometry = new THREE.CylinderGeometry(this._radius, this._radius, this._length, 40, 10);
        geometry.rotateX(-Math.PI / 2);
        const position = geometry.getAttribute("position") as THREE.BufferAttribute;
        position.setUsage(THREE.DynamicDrawUsage);
        const random = randomFactory(73471);
        this._waves = [];
        for (let i = 0; i < position.count; i += 1) {
            this._waves.push({
                x: position.getX(i),
                y: position.getY(i),
                phase: random() * Math.PI * 2,
                amplitude: config.sea.wavesMinAmplitude + random() * (config.sea.wavesMaxAmplitude - config.sea.wavesMinAmplitude),
                speed: config.sea.wavesMinSpeed + random() * (config.sea.wavesMaxSpeed - config.sea.wavesMinSpeed),
            });
        }
        const material = new THREE.MeshPhongMaterial({
            color: config.palette.blue,
            transparent: true,
            opacity: config.sea.opacity,
            flatShading: true,
            wireframe: config.debug.wireframe,
        });
        this._mesh = new THREE.Mesh(geometry, material);
        this._mesh.receiveShadow = true;
        this.add(this._mesh);
        this.position.y = -this._radius;
    }

    private _getWaveSignature() {
        const waves = this._config.sea;
        return [
            waves.wavesMinAmplitude,
            waves.wavesMaxAmplitude,
            waves.wavesMinSpeed,
            waves.wavesMaxSpeed,
        ].join("|");
    }
}
