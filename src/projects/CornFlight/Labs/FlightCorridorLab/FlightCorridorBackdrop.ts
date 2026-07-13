import * as THREE from "three";

export class FlightCorridorBackdrop extends THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> {
    constructor(count = 560) {
        const positions = new Float32Array(count * 3);
        let seed = 812381;
        const random = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 0xffffffff;
        };
        for (let index = 0; index < count; index += 1) {
            const radius = 900 + random() * 2700;
            const azimuth = random() * Math.PI * 2;
            const elevation = Math.asin(random() * 2 - 1);
            const offset = index * 3;
            positions[offset] = Math.cos(elevation) * Math.cos(azimuth) * radius;
            positions[offset + 1] = Math.sin(elevation) * radius;
            positions[offset + 2] = Math.cos(elevation) * Math.sin(azimuth) * radius;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const material = new THREE.PointsMaterial({
            color: "#8a5cff",
            size: 22,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
            sizeAttenuation: true,
            fog: true,
            blending: THREE.AdditiveBlending,
        });
        super(geometry, material);
        this.name = "corn-flight-corridor-backdrop-smoke";
        this.frustumCulled = false;
        this.renderOrder = -10;
    }

    apply(opacity: number, depth: number) {
        this.material.opacity = THREE.MathUtils.clamp(opacity, 0, 1);
        this.scale.setScalar(Math.max(0.1, depth / 1450));
    }

    update(delta: number, speed: number) {
        this.rotation.y += delta * speed;
        this.rotation.x += delta * speed * 0.21;
    }

    dispose() {
        this.geometry.dispose();
        this.material.dispose();
    }
}
