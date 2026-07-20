import {
    BufferGeometry,
    CircleGeometry,
    Color,
    Float32BufferAttribute,
    Group,
    LineBasicMaterial,
    LineSegments,
    Mesh,
    ShaderMaterial,
    Vector3,
} from "three";
import type { GrassInteractionState } from "../Hero/Hero";
import type { GrassWorldFieldPort } from "./GrassWorldContext";
import { GRASS_INTERACTION_CONTACT_DEBUG_COLORS } from "./GrassGuiMeta";
import type { GrassTrailConfig } from "./GrassTrailConfig";

type ContactDebugState = {
    actor_radius: number;
    actor_bottom_h: number;
    resolved_radius: number;
    resolved_softness: number;
    resolved_pressure: number;
    height_factor: number;
    grass_react_h: number;
    stamp_force: number;
    front_len: number;
    front_dir_x: number;
    front_dir_z: number;
};

// Диск фактического stamp на земле: falloff-кисть как в редакторах террейна.
// Радиальная маска и сектор упреждающего фронта повторяют _sampleStroke
// (без стохастического scatter-шума по текселям).
const PRESSURE_DISC_VERTEX = `
uniform float uDiscRadius;
varying vec2 vLocal;
void main() {
    vLocal = vec2(position.x, position.z) * uDiscRadius;
    vec3 scaled = vec3(position.x * uDiscRadius, position.y, position.z * uDiscRadius);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(scaled, 1.0);
}
`;

const PRESSURE_DISC_FRAGMENT = `
uniform float uCoreRadius;
uniform float uSoftness;
uniform float uFrontLen;
uniform float uPressure;
uniform float uHeightFactor;
uniform float uOpacity;
uniform vec3 uColor;
uniform vec3 uFrontColor;
varying vec2 vLocal;
void main() {
    float radial = length(vLocal);
    float radialMask = 1.0 - smoothstep(uCoreRadius, uCoreRadius + uSoftness, radial);
    float frontMask = 0.0;
    if (uFrontLen > 0.0001 && vLocal.y > 0.0) {
        frontMask = (1.0 - smoothstep(uCoreRadius, uCoreRadius + uSoftness, abs(vLocal.x)))
            * (1.0 - smoothstep(0.0, uFrontLen, vLocal.y));
    }
    float mask = max(radialMask, frontMask);
    float strength = clamp(mask * uHeightFactor * uPressure, 0.0, 1.0);
    if (strength <= 0.004) discard;
    // Сектор упреждения окрашен front-токеном: направление движения читается
    // прямо по диску (тело следа — pressure-цвет, впереди — бирюза).
    float frontShare = clamp((frontMask - radialMask) * 3.0, 0.0, 1.0);
    vec3 color = mix(uColor, uFrontColor, frontShare);
    gl_FragColor = vec4(color, strength * uOpacity);
}
`;

const makeGeometry = (positions: number[]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    return geometry;
};

const makeCircleGeometry = (segments = 48) => {
    const positions: number[] = [];
    for (let index = 0; index < segments; index++) {
        const a0 = index / segments * Math.PI * 2;
        const a1 = (index + 1) / segments * Math.PI * 2;
        positions.push(
            Math.cos(a0), 0, Math.sin(a0),
            Math.cos(a1), 0, Math.sin(a1),
        );
    }
    return makeGeometry(positions);
};

const makeReactionVolumeGeometry = (segments = 32) => {
    const positions: number[] = [];
    for (let index = 0; index < segments; index++) {
        const a0 = index / segments * Math.PI * 2;
        const a1 = (index + 1) / segments * Math.PI * 2;
        positions.push(
            Math.cos(a0), 1, Math.sin(a0),
            Math.cos(a1), 1, Math.sin(a1),
        );
    }
    for (let index = 0; index < 8; index++) {
        const angle = index / 8 * Math.PI * 2;
        const x = Math.cos(angle);
        const z = Math.sin(angle);
        positions.push(x, 0, z, x, 1, z);
    }
    return makeGeometry(positions);
};

const UNIT_VERTICAL_LINE = [0, 0, 0, 0, 1, 0];
const UNIT_FORWARD_LINE = [0, 0, 0, 0, 0, 1];
// Контур зоны упреждающего фронта: боковые границы шириной radius
// и дальняя кромка на расстоянии front_len по направлению движения.
const UNIT_FRONT_FEATHER = [
    -1, 0, 0, -1, 0, 1,
    1, 0, 0, 1, 0, 1,
    -1, 0, 1, 1, 0, 1,
];
const UNIT_TICK = [-0.08, 0, 0, 0.08, 0, 0];
const CONTACT_CROSS = [
    -0.08, 0, 0, 0.08, 0, 0,
    0, 0, -0.08, 0, 0, 0.08,
];

export class GrassInteractionContactDebugView {
    private readonly _root = new Group();
    private readonly _materials: LineBasicMaterial[] = [];
    private readonly _lines: LineSegments[] = [];
    private readonly _core = this._makeLine(makeCircleGeometry(), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.core);
    private readonly _soft = this._makeLine(makeCircleGeometry(), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.soft);
    private readonly _actor = this._makeLine(makeCircleGeometry(), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.actor);
    private readonly _reach = this._makeLine(makeReactionVolumeGeometry(), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.reach);
    private readonly _pressureDisc = this._makePressureDisc();
    private readonly _contact = this._makeLine(makeGeometry(CONTACT_CROSS), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.contact);
    private readonly _forward = this._makeLine(makeGeometry(UNIT_FORWARD_LINE), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.forward);
    private readonly _front = this._makeLine(makeGeometry(UNIT_FRONT_FEATHER), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.front, 0.6);
    private readonly _height = this._makeLine(makeGeometry(UNIT_VERTICAL_LINE), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.height);
    private readonly _heightMarker = this._makeLine(makeGeometry(UNIT_TICK), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.actor);
    private readonly _pressureBack = this._makeLine(makeGeometry(UNIT_VERTICAL_LINE), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressureBack, 0.42);
    private readonly _pressureFill = this._makeLine(makeGeometry(UNIT_VERTICAL_LINE), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure);
    private readonly _pressureMin = this._makeLine(makeGeometry(UNIT_TICK), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.soft);
    private readonly _pressureMax = this._makeLine(makeGeometry(UNIT_TICK), GRASS_INTERACTION_CONTACT_DEBUG_COLORS.actor);
    private readonly _tmpWorld = new Vector3();
    /**
     * Датум-сплит с DebugGizmoHost: когда host принял sparse-датумы (кольца,
     * вектора, gauges), view оставляет себе только градиентные заливки —
     * Pressure dome и Stamp gradient, которых у host нет.
     */
    private _sharedGizmoActive = false;

    constructor(private readonly _host: Group) {
        this._root.name = "Grass:ContactFootprintDebug";
        this._root.visible = false;
        this._root.frustumCulled = false;
        this._host.add(this._root);
    }

    setSharedGizmoActive(active: boolean) {
        this._sharedGizmoActive = active === true;
    }

    update(
        worldField: GrassWorldFieldPort,
        state: GrassInteractionState | null,
        config: GrassTrailConfig,
        debug: ContactDebugState,
    ) {
        if (config.preview.contact_enabled !== true || !state) {
            this.hide();
            return;
        }

        const radius = Math.max(0.001, debug.resolved_radius);
        const softness = Math.max(0, debug.resolved_softness);
        const outerRadius = Math.max(radius, radius + softness);
        const actorRadius = Math.max(0, debug.actor_radius);
        const reachHeight = Math.max(0.001, debug.grass_react_h);
        const actorBottom = Math.max(0, Math.min(reachHeight, debug.actor_bottom_h));
        const pressure = Math.max(0, Math.min(1, debug.stamp_force));
        const gaugeHeight = Math.max(0.45, reachHeight);

        this._tmpWorld.copy(state.position);
        this._tmpWorld.y = worldField.sampleHeightWorld(state.position) + 0.012;
        this._root.position.set(
            this._tmpWorld.x - this._host.position.x,
            this._tmpWorld.y - this._host.position.y,
            this._tmpWorld.z - this._host.position.z,
        );
        this._root.visible = true;

        // Sparse-линии дублируются общим DebugGizmoHost: при активном host они
        // скрыты здесь, чтобы один датум не рисовали два renderer-а.
        const linesVisible = !this._sharedGizmoActive;
        this._core.visible = linesVisible;
        this._core.scale.set(radius, 1, radius);
        this._soft.visible = linesVisible;
        this._soft.scale.set(outerRadius, 1, outerRadius);
        this._actor.visible = linesVisible && actorRadius > 0.001;
        this._actor.scale.set(actorRadius, 1, actorRadius);
        this._actor.position.y = 0.018;
        // Fallback-цилиндр высоты реакции; при активном host его рисует host.
        this._reach.visible = linesVisible;
        this._reach.scale.set(outerRadius, reachHeight, outerRadius);
        this._contact.visible = linesVisible;
        this._contact.scale.setScalar(Math.max(0.55, outerRadius));

        const stampPressure = Math.max(0, debug.resolved_pressure);
        const forwardLength = Math.hypot(state.forward.x, state.forward.z);
        const forwardX = forwardLength > 0.00001 ? state.forward.x / forwardLength : 0;
        const forwardZ = forwardLength > 0.00001 ? state.forward.z / forwardLength : 1;
        this._forward.visible = linesVisible;
        this._forward.rotation.y = Math.atan2(forwardX, forwardZ);
        this._forward.scale.set(1, 1, outerRadius * 1.35);

        // Зона упреждающего фронта живёт вдоль фактического движения записи,
        // а не вдоль forward героя, и видна только когда есть скорость.
        const frontLen = Math.max(0, debug.front_len);
        const frontDirLen = Math.hypot(debug.front_dir_x, debug.front_dir_z);
        this._front.visible = linesVisible && frontLen > 0.01 && frontDirLen > 0.00001;
        if (this._front.visible) {
            this._front.rotation.y = Math.atan2(
                debug.front_dir_x / frontDirLen,
                debug.front_dir_z / frontDirLen,
            );
            this._front.scale.set(radius, 1, frontLen);
            this._front.position.y = 0.01;
        }

        // Градиентный диск фактической записи: ядро → мягкий край → сектор
        // упреждения. Отдельный канал легенды contact_fill.
        const fillEnabled = config.preview.contact_fill !== false;
        this._pressureDisc.visible = fillEnabled;
        if (fillEnabled) {
            const discUniforms = (this._pressureDisc.material as ShaderMaterial).uniforms;
            discUniforms.uDiscRadius.value = outerRadius + frontLen;
            discUniforms.uCoreRadius.value = radius;
            discUniforms.uSoftness.value = softness;
            discUniforms.uFrontLen.value = frontLen;
            discUniforms.uPressure.value = stampPressure;
            discUniforms.uHeightFactor.value = Math.max(0, Math.min(1, debug.height_factor));
            this._pressureDisc.rotation.y = frontLen > 0.01 && frontDirLen > 0.00001
                ? Math.atan2(debug.front_dir_x / frontDirLen, debug.front_dir_z / frontDirLen)
                : this._forward.rotation.y;
            this._pressureDisc.position.y = 0.006;
        }

        this._height.visible = linesVisible;
        this._height.scale.set(1, reachHeight, 1);
        this._heightMarker.visible = linesVisible;
        this._heightMarker.position.set(0, actorBottom, 0);

        const gaugeX = outerRadius + 0.22;
        this._pressureBack.visible = linesVisible;
        this._pressureBack.position.x = gaugeX;
        this._pressureBack.scale.set(1, gaugeHeight, 1);
        this._pressureFill.visible = linesVisible;
        this._pressureFill.position.x = gaugeX;
        this._pressureFill.scale.set(1, Math.max(0.0001, gaugeHeight * pressure), 1);
        this._pressureMin.visible = linesVisible;
        this._pressureMin.position.set(gaugeX, gaugeHeight * config.pulse.pressure_range.min, 0);
        this._pressureMax.visible = linesVisible;
        this._pressureMax.position.set(gaugeX, gaugeHeight * config.pulse.pressure_range.max, 0);
    }

    hide() {
        this._root.visible = false;
    }

    dispose() {
        this._lines.forEach((line) => line.geometry.dispose());
        this._materials.forEach((material) => material.dispose());
        this._pressureDisc.geometry.dispose();
        (this._pressureDisc.material as ShaderMaterial).dispose();
        this._root.removeFromParent();
    }

    private _makePressureDisc() {
        const geometry = new CircleGeometry(1, 64);
        geometry.rotateX(-Math.PI / 2);
        const material = new ShaderMaterial({
            uniforms: {
                uDiscRadius: { value: 1 },
                uCoreRadius: { value: 0.5 },
                uSoftness: { value: 0.2 },
                uFrontLen: { value: 0 },
                uPressure: { value: 1 },
                uHeightFactor: { value: 1 },
                uOpacity: { value: 0.5 },
                uColor: { value: new Color(GRASS_INTERACTION_CONTACT_DEBUG_COLORS.pressure) },
                uFrontColor: { value: new Color(GRASS_INTERACTION_CONTACT_DEBUG_COLORS.front) },
            },
            vertexShader: PRESSURE_DISC_VERTEX,
            fragmentShader: PRESSURE_DISC_FRAGMENT,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        });
        const mesh = new Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 10;
        mesh.visible = false;
        this._root.add(mesh);
        return mesh;
    }

    private _makeLine(geometry: BufferGeometry, color: string, opacity = 0.9) {
        const material = new LineBasicMaterial({
            color,
            transparent: true,
            opacity,
            depthTest: false,
            depthWrite: false,
        });
        const line = new LineSegments(geometry, material);
        line.frustumCulled = false;
        line.renderOrder = 12;
        this._materials.push(material);
        this._lines.push(line);
        this._root.add(line);
        return line;
    }
}
