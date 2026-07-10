import { Box3, DoubleSide, Group, ImageUtils, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshPhongMaterial, RawShaderMaterial, ShaderLib, Sphere, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer } from "three";
import { EditsPlaneGeometry } from "../EditsPlaneGeometry";



//Variables for blade mesh
var joints = 10;


import * as noise from '../../../_grass/helper/perlin.js';
import { multiplyQuaternions } from "../../../../helper/GeometryMath";
import options from "../../options";
import { FolderApi } from "tweakpane";
import { easeInOutExpo, easeOutCirc, ftHalf, smoothStep01 } from "../../../../helper/Easing";
import { normalizeChSize } from "../../config";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { hexToVec4Color } from "../../../../helper/ThreeHelper";
import { addTexture } from "../../../../base/TextureLoader";
import { addConfigDebugToggle, addConfigDescriptionList } from "../../../../base/tweakpane/TweakpaneTools";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import { getChunkWindowWidth, getEffectiveWindowChSize } from "../ChunkHelper";
import { perfMonitor } from "../PerfMonitor";
import { GrassChunkRenderer } from "./GrassChunkRenderer";
import type { VisualChunkRuntime } from "../WorldField/VisualChunkRuntime";
import { GrassInteractionField } from "./GrassInteractionField";
import type { GrassInteractionState } from "../Hero/Hero";
import { GRASS_TRAIL_LIMITS } from "./GrassTrailConfig";
import { createGrassConfigDefaults, normalizeGrassConfig, type GrassConfigRoot } from "./GrassConfig";
import {
	GRASS_ANIMATION_INFO,
	GRASS_APPEARANCE_INFO,
	GRASS_DEBUG_INFO_MONITORS,
	GRASS_DENSITY_INFO,
	GRASS_DENSITY_MONITORS,
	GRASS_FIELD_INFO,
	GRASS_INTERACTION_INFO,
	GRASS_OUTLINE_INFO,
	GRASS_RENDER_MODES_INFO,
	GRASS_RESPONSE_GRAPH_MONITORS,
	GRASS_PER_CHUNK_INFO,
	GRASS_PER_CHUNK_MONITORS,
	GRASS_ROOT_INFO,
	GRASS_SHAPE_INFO,
	GRASS_SHAPE_GRAPH_MONITORS,
	GRASS_WIND_GLOW_INFO,
	GRASS_WIND_INTERNALS_INFO,
} from "./GrassGuiMeta";

// Общие исходники шейдера травы: legacy green_mat и per-chunk LOD-варианты
// (GrassChunkRenderer) компилируются из одного текста, различаясь #define'ами.
const GRASS_VERTEX_SRC = `

${require('./../shaders/MorphMesh/noise.glsl')}
${require('./../shaders/helper/ease.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}
${require('./../shaders/WorldField/field_core.glsl')}

${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}

			${require("./../shaders/grass/vertex.glsl")}
			`;
const GRASS_FRAGMENT_SRC = require("./../shaders/grass/fragment.glsl");

export default class Grass extends Group {

	base_geometry: EditsPlaneGeometry | null = null
	instanced_geometry: InstancedBufferGeometry | null = null
	green_mat: RawShaderMaterial | null = null

	getYPosition(x, z) {
		var y = 2 * noise.simplex2(x / 50, z / 50);
		y += 4 * noise.simplex2(x / 100, z / 100);
		y += 0.2 * noise.simplex2(x / 10, z / 10);
		return y;
	};

	config: GrassConfigRoot = createGrassConfigDefaults();

	saveConfig() {
		this._normalizeConfig();
		options.Set('gras_config', this.config);
	}

	private _normalizeConfig() {
		const next = normalizeGrassConfig(this.config);
		const tree = this.config.tree;
		const nextTree = next.tree;
		const outline = tree.outline;
		const animation = tree.animation;
		const windGlow = tree.wind_glow ?? nextTree.wind_glow;
		const perChunk = tree.per_chunk ?? { ...nextTree.per_chunk };
		const interaction = tree.interaction;
		const interactionApplication = interaction.application;
		const interactionPreview = interaction.preview;

		Object.assign(tree, nextTree);
		Object.assign(outline, nextTree.outline);
		tree.outline = outline;
		Object.assign(animation, nextTree.animation);
		tree.animation = animation;
		Object.assign(windGlow, nextTree.wind_glow);
		tree.wind_glow = windGlow;
		Object.assign(perChunk, nextTree.per_chunk);
		tree.per_chunk = perChunk;
		Object.assign(interactionApplication, nextTree.interaction.application);
		Object.assign(interactionPreview, nextTree.interaction.preview);
		Object.assign(interaction, nextTree.interaction);
		interaction.application = interactionApplication;
		interaction.preview = interactionPreview;
		tree.interaction = interaction;
	}

	constructor() {
		super()
		// this.saveConfig();
		this.config = normalizeGrassConfig(options.Read('gras_config', createGrassConfigDefaults()));
		this._normalizeConfig();
		this._interactionField = new GrassInteractionField(this);
	}

	public changeSizeWeed(w = this.config.tree.w, h = this.config.tree.h) {
		// console.log("changeSizeWeed");
		if (!this.base_geometry || !this.instanced_geometry) {
			this._layoutKey = "";
			return;
		}
		this.base_geometry.setAttributes(w, h);

		this.instanced_geometry.setIndex(this.base_geometry.index);
		this.instanced_geometry.attributes.position = this.base_geometry.attributes.position;
		this.instanced_geometry.attributes.uv = this.base_geometry.attributes.uv;
	}

	static guiFolder: FolderApi | null = null
	private _grassMesh: Mesh | null = null;
	private _chunkRenderer: GrassChunkRenderer | null = null;
	private _spawnWidth = 100;
	private _centerSpawnWidth = 100;
	private _layoutKey = "";
	private _interactionField: GrassInteractionField;
	private _interactionShapeInfoFolder: FolderApi | null = null;
	private _densityMonitor = { density_c: 0, density_out: 0, density_k: 0 };
	private _perChunkMonitor = { chunks: 0, instances: 0, pooled: 0, auto_center: 0, auto_outer: 0, auto_total: 0 };
	private _visualChunkRuntime: VisualChunkRuntime | null = null;
	private _syncPerChunkGuiState = () => {};

	initGUI(chunkRuntime: VisualChunkRuntime | null = null) {
		this._visualChunkRuntime = chunkRuntime;
		var gui = Grass.guiFolder = options.gui.addFolder({
			title: "Grass",
			expanded: false
		});
		gui.addInput(this.config.tree, "enabled").on('change', () => {
			this.config.tree.enabled = this.config.tree.enabled !== false;
			this.visible = this.config.tree.enabled;
			if (this._grassMesh) {
				this._grassMesh.visible = this.config.tree.enabled;
			}
			if (!this.config.tree.enabled) {
				this.releaseHeavyResources();
			}
			this.saveConfig();
			if (this.config.tree.enabled) {
				this._layoutKey = "";
			}
		});
		addConfigDescriptionList({ folder: gui, expanded: false, items: GRASS_ROOT_INFO });

		const bladeRenderFolder = gui.addFolder({
			title: "Blade Render",
			expanded: false
		});
		bladeRenderFolder.addInput(this.config.tree, "ch_size", { label: "ch_size", min: 1, max: 31, step: 2 }).on('change', () => {
			this.config.tree.ch_size = normalizeChSize(this.config.tree.ch_size, 1);
			this.saveConfig();
			this._layoutKey = "";
		});
		bladeRenderFolder.addInput(this.config.tree, "ch_size_c", { label: "ch_size_c", min: 1, max: 31, step: 2 }).on('change', () => {
			this.config.tree.ch_size_c = normalizeChSize(this.config.tree.ch_size_c, 1);
			this.saveConfig();
			this._layoutKey = "";
		});
		bladeRenderFolder.addInput(this.config.tree, "w", { label: "blade_w", min: 0, max: 0.05, step: 0.0001 }).on('change', (ev) => {
			this.saveConfig()
			this.changeSizeWeed();
		})


		bladeRenderFolder.addInput(this.config.tree, "h", { label: "blade_h", min: 0, max: 2, step: 0.01 }).on('change', (ev) => {
			this.saveConfig();
			this.changeSizeWeed();
		})
		bladeRenderFolder.addInput(this.config.tree, 'fill', { label: 'fill' }).on('change', () => { this.saveConfig(); });
		bladeRenderFolder.addInput(this.config.tree, 'color_b', { label: 'bottom' }).on('change', () => { this.saveConfig(); });
		bladeRenderFolder.addInput(this.config.tree, 'color_t', { label: 'top' }).on('change', () => { this.saveConfig(); });
		addConfigDescriptionList({ folder: bladeRenderFolder, expanded: false, items: [
			...GRASS_SHAPE_INFO,
			...GRASS_APPEARANCE_INFO,
		] });

		const renderModesFolder = gui.addFolder({
			title: "Render Modes",
			expanded: false
		});
		addConfigDescriptionList({ folder: renderModesFolder, expanded: false, items: GRASS_RENDER_MODES_INFO });
		const outlineFolder = renderModesFolder.addFolder({
			title: "Outline",
			expanded: false
		});
		outlineFolder.addInput(this.config.tree.outline, 'enabled', { label: 'enable' }).on('change', () => { this.saveConfig(); });
		outlineFolder.addInput(this.config.tree.outline, 'width', { min: 0.01, max: 0.95, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		outlineFolder.addInput(this.config.tree.outline, 'color').on('change', () => { this.saveConfig(); });
		outlineFolder.addInput(this.config.tree.outline, 'glowColor', { label: 'glow' }).on('change', () => { this.saveConfig(); });
		addConfigDescriptionList({ folder: outlineFolder, expanded: false, items: GRASS_OUTLINE_INFO });

		const animationFolder = renderModesFolder.addFolder({
			title: "Color Pulse",
			expanded: false
		});
		animationFolder.addInput(this.config.tree.animation, 'enabled', { label: 'enable' }).on('change', () => { this.saveConfig(); });
		animationFolder.addInput(this.config.tree.animation, 'color').on('change', () => { this.saveConfig(); });
		animationFolder.addInput(this.config.tree.animation, 'mix', { label: 'mix', min: 0, max: 1, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		animationFolder.addInput(this.config.tree.animation, 'duration', { label: 'dur', min: 0.1, max: 20, step: 0.01 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		animationFolder.addInput(this.config.tree.animation, 'pause', { label: 'pause', min: 0, max: 20, step: 0.01 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		animationFolder.addInput(this.config.tree.animation, 'softness', { label: 'soft', min: 0.001, max: 0.45, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		animationFolder.addInput(this.config.tree.animation, 'scatter', { label: 'scatter', min: 0, max: 1, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		addConfigDescriptionList({ folder: animationFolder, expanded: false, items: GRASS_ANIMATION_INFO });

		const windGlowFolder = renderModesFolder.addFolder({
			title: "Wind Glow",
			expanded: false
		});
		windGlowFolder.addInput(this.config.tree.wind_glow, 'enabled', { label: 'enable' }).on('change', () => { this.saveConfig(); });
		windGlowFolder.addInput(this.config.tree.wind_glow, 'down_color', { label: 'down' }).on('change', () => { this.saveConfig(); });
		windGlowFolder.addInput(this.config.tree.wind_glow, 'up_color', { label: 'up' }).on('change', () => { this.saveConfig(); });
		windGlowFolder.addInput(this.config.tree.wind_glow, 'mix', { label: 'mix', min: 0, max: 1, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		windGlowFolder.addInput(this.config.tree.wind_glow, 'threshold', { label: 'threshold', min: 0, max: 0.25, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		windGlowFolder.addInput(this.config.tree.wind_glow, 'softness', { label: 'soft', min: 0.001, max: 0.25, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		windGlowFolder.addInput(this.config.tree.wind_glow, 'echo', { label: 'echo', min: 0.001, max: 2, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		windGlowFolder.addInput(this.config.tree.wind_glow, 'tip_start', { label: 'tip', min: 0, max: 0.98, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		addConfigDescriptionList({ folder: windGlowFolder, expanded: false, items: GRASS_WIND_GLOW_INFO });

		const interactionFolder = gui.addFolder({
			title: "Interaction",
			expanded: false
		});
		const interactionSpaceFolder = interactionFolder.addFolder({ title: "Space", expanded: false });
		const interactionShapeFolder = interactionFolder.addFolder({ title: "Manual Legacy", expanded: false });
		const interactionActorFolder = interactionFolder.addFolder({ title: "Actor Auto", expanded: false });
		const interactionResponseFolder = interactionFolder.addFolder({ title: "Timing", expanded: false });
		const interactionApplicationFolder = interactionFolder.addFolder({ title: "Bend Application", expanded: false });
		const interactionDebugFolder = interactionFolder.addFolder({ title: "Debug", expanded: false });
		const trail = this.config.tree.interaction;
		const trailApplication = trail.application;
		const trailPreview = trail.preview;
		let syncInteractionModeFolders = () => {};
		const saveTrail = () => {
			this._normalizeConfig();
			this.saveConfig();
			syncInteractionModeFolders();
		};
		interactionFolder.addInput(trail, 'enabled', { label: 'enable' }).on('change', saveTrail);
		interactionFolder.addInput(trail, 'mode', {
			label: 'mode',
			options: {
				legacy: "legacy",
				actor: "actor",
			},
		}).on('change', saveTrail);
		addConfigDescriptionList({ folder: interactionFolder, expanded: false, items: GRASS_INTERACTION_INFO.root });
		addConfigDebugToggle({
			folder: interactionFolder,
			model: trailPreview as unknown as Record<string, any>,
			key: "enabled",
			title: "D",
			tooltip: "Grass interaction debug",
			onChange: saveTrail,
		});
		interactionSpaceFolder.addInput(trail, 'ch_size', { label: 'ch_size', min: GRASS_TRAIL_LIMITS.ch_size.min, max: GRASS_TRAIL_LIMITS.ch_size.max, step: GRASS_TRAIL_LIMITS.ch_size.step }).on('change', saveTrail);
		interactionSpaceFolder.addInput(trail, 'resolution', { min: GRASS_TRAIL_LIMITS.resolution.min, max: GRASS_TRAIL_LIMITS.resolution.max, step: GRASS_TRAIL_LIMITS.resolution.step }).on('change', saveTrail);
		addConfigDescriptionList({ folder: interactionSpaceFolder, expanded: false, items: GRASS_INTERACTION_INFO.space });
		interactionShapeFolder.addInput(trail, 'radius', { min: GRASS_TRAIL_LIMITS.radius.min, max: GRASS_TRAIL_LIMITS.radius.max, step: GRASS_TRAIL_LIMITS.radius.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'softness', { min: GRASS_TRAIL_LIMITS.softness.min, max: GRASS_TRAIL_LIMITS.softness.max, step: GRASS_TRAIL_LIMITS.softness.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'scatter', { min: GRASS_TRAIL_LIMITS.scatter.min, max: GRASS_TRAIL_LIMITS.scatter.max, step: GRASS_TRAIL_LIMITS.scatter.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'center_back', { label: 'c_back', min: GRASS_TRAIL_LIMITS.center_back.min, max: GRASS_TRAIL_LIMITS.center_back.max, step: GRASS_TRAIL_LIMITS.center_back.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'spread', { label: 'spread', min: GRASS_TRAIL_LIMITS.spread.min, max: GRASS_TRAIL_LIMITS.spread.max, step: GRASS_TRAIL_LIMITS.spread.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'thinness', { label: 'thin', min: GRASS_TRAIL_LIMITS.thinness.min, max: GRASS_TRAIL_LIMITS.thinness.max, step: GRASS_TRAIL_LIMITS.thinness.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'react_height', { label: 'r_height', min: GRASS_TRAIL_LIMITS.react_height.min, max: GRASS_TRAIL_LIMITS.react_height.max, step: GRASS_TRAIL_LIMITS.react_height.step }).on('change', saveTrail);
		this._interactionShapeInfoFolder = addConfigDescriptionList({
			folder: interactionShapeFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.shape,
			model: this._interactionField.debugState,
			monitors: GRASS_SHAPE_GRAPH_MONITORS,
		});
		interactionActorFolder.addInput(trail, 'actor_radius_scale', { label: 'radius_k', min: GRASS_TRAIL_LIMITS.actorScale.min, max: GRASS_TRAIL_LIMITS.actorScale.max, step: GRASS_TRAIL_LIMITS.actorScale.step }).on('change', saveTrail);
		interactionActorFolder.addInput(trail, 'actor_height_scale', { label: 'height_k', min: GRASS_TRAIL_LIMITS.actorScale.min, max: GRASS_TRAIL_LIMITS.actorScale.max, step: GRASS_TRAIL_LIMITS.actorScale.step }).on('change', saveTrail);
		interactionActorFolder.addInput(trail, 'actor_pressure_gain', { label: 'pressure_k', min: GRASS_TRAIL_LIMITS.actorPressure.min, max: GRASS_TRAIL_LIMITS.actorPressure.max, step: GRASS_TRAIL_LIMITS.actorPressure.step }).on('change', saveTrail);
		interactionActorFolder.addInput(trail, 'actor_softness_scale', { label: 'edge_k', min: GRASS_TRAIL_LIMITS.actorScale.min, max: GRASS_TRAIL_LIMITS.actorScale.max, step: GRASS_TRAIL_LIMITS.actorScale.step }).on('change', saveTrail);
		addConfigDescriptionList({
			folder: interactionActorFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.actor,
			model: this._interactionField.debugState,
			monitors: GRASS_SHAPE_GRAPH_MONITORS,
		});
		interactionResponseFolder.addInput(trail, 'pressure', { label: 'pressure', min: GRASS_TRAIL_LIMITS.pressure.min, max: GRASS_TRAIL_LIMITS.pressure.max, step: GRASS_TRAIL_LIMITS.pressure.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'open', { label: 'open', min: GRASS_TRAIL_LIMITS.open.min, max: GRASS_TRAIL_LIMITS.open.max, step: GRASS_TRAIL_LIMITS.open.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'turn', { label: 'turn', min: GRASS_TRAIL_LIMITS.turn.min, max: GRASS_TRAIL_LIMITS.turn.max, step: GRASS_TRAIL_LIMITS.turn.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'close', { label: 'close', min: GRASS_TRAIL_LIMITS.close.min, max: GRASS_TRAIL_LIMITS.close.max, step: GRASS_TRAIL_LIMITS.close.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'speed_start', { label: 'spd_from', min: GRASS_TRAIL_LIMITS.speed.min, max: GRASS_TRAIL_LIMITS.speed.max, step: GRASS_TRAIL_LIMITS.speed.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'speed_end', { label: 'spd_to', min: GRASS_TRAIL_LIMITS.speed.min, max: GRASS_TRAIL_LIMITS.speed.max, step: GRASS_TRAIL_LIMITS.speed.step }).on('change', saveTrail);
		addConfigDescriptionList({
			folder: interactionResponseFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.response,
			model: this._interactionField.debugState,
			monitors: GRASS_RESPONSE_GRAPH_MONITORS,
		});
		interactionApplicationFolder.addInput(trail, 'tilt', { min: GRASS_TRAIL_LIMITS.tilt.min, max: GRASS_TRAIL_LIMITS.tilt.max, step: GRASS_TRAIL_LIMITS.tilt.step }).on('change', saveTrail);
		interactionApplicationFolder.addInput(trailApplication, 'mix_override_enabled', { label: 'mix_dbg' }).on('change', saveTrail);
		interactionApplicationFolder.addInput(trailApplication, 'mix_override', { label: 'mix', min: GRASS_TRAIL_LIMITS.applicationMix.min, max: GRASS_TRAIL_LIMITS.applicationMix.max, step: GRASS_TRAIL_LIMITS.applicationMix.step }).on('change', saveTrail);
		interactionApplicationFolder.addInput(trailApplication, 'trail_only', { label: 'trail_only' }).on('change', saveTrail);
		addConfigDescriptionList({ folder: interactionApplicationFolder, expanded: false, items: GRASS_INTERACTION_INFO.application });
		interactionDebugFolder.addInput(trailPreview, 'height', { label: 'plane_h', min: GRASS_TRAIL_LIMITS.previewHeight.min, max: GRASS_TRAIL_LIMITS.previewHeight.max, step: GRASS_TRAIL_LIMITS.previewHeight.step }).on('change', saveTrail);
		interactionDebugFolder.addInput(trailPreview, 'opacity', { label: 'opacity', min: GRASS_TRAIL_LIMITS.previewOpacity.min, max: GRASS_TRAIL_LIMITS.previewOpacity.max, step: GRASS_TRAIL_LIMITS.previewOpacity.step }).on('change', saveTrail);
		interactionDebugFolder.addInput(trailPreview, 'mode', {
			label: 'view',
				options: {
					applied: "applied",
					direction: "direction",
					stored: "stored",
					age: "age",
					time_left: "time_left",
					raw: "raw",
			},
		}).on('change', saveTrail);
		addConfigDescriptionList({
			folder: interactionDebugFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.debug,
			model: this._interactionField.debugState,
			monitors: GRASS_DEBUG_INFO_MONITORS,
		});
		syncInteractionModeFolders = () => {
			const isActorMode = trail.mode === "actor";
			interactionShapeFolder.disabled = isActorMode;
			interactionActorFolder.disabled = !isActorMode;
		};
		syncInteractionModeFolders();

		const fieldFolder = gui.addFolder({ title: "Advanced / World Follow", expanded: false });
		fieldFolder.addInput(this.config.tree, 'flowMul', { label: "flow_follow", min: 0, max: 5, step: 0.001 }).on('change', () => { this.saveConfig(); });
		addConfigDescriptionList({ folder: fieldFolder, expanded: false, items: GRASS_FIELD_INFO });

		const windInternalsFolder = gui.addFolder({ title: "Grass Wind", expanded: false });
		windInternalsFolder.addInput(this.config.tree, 'uTest_1', { label: "wind_speed" }).on('change', () => { this.saveConfig(); });
		windInternalsFolder.addInput(this.config.tree, 'wind_wave_scale', { label: "wind_wave", min: 0.02, max: 8, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		windInternalsFolder.addInput(this.config.tree, 'uTest_2', { label: "wind_noise" }).on('change', () => { this.saveConfig(); });
		windInternalsFolder.addInput(this.config.tree, 'uTest_3', { label: "wind_strength" }).on('change', () => { this.saveConfig(); });
		addConfigDescriptionList({ folder: windInternalsFolder, expanded: false, items: GRASS_WIND_INTERNALS_INFO });

		const densityFolder = gui.addFolder({ title: "Density", expanded: false });
		densityFolder.addInput(this.config.tree, "prt_grass", { label: "center_count", min: 0, max: 1e+6, step: 1 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
			this._layoutKey = "";
		})
		densityFolder.addInput(this.config.tree, "prt_grass_out", { label: "outer_count", min: 0, max: 1e+6, step: 1 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
			this._layoutKey = "";
		})
		densityFolder.addInput(this.config.tree, "border_blend", { label: "border_blend", min: 0, max: 0.5, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		})
		addConfigDescriptionList({
			folder: densityFolder,
			expanded: false,
			items: GRASS_DENSITY_INFO,
			model: this._densityMonitor,
			monitors: GRASS_DENSITY_MONITORS,
		});

		const perChunkFolder = gui.addFolder({ title: "Per-chunk (proto)", expanded: false });
		const perChunkControls: any[] = [];
		let perChunkGuiStateKey = "";
		let perChunkEnabledInput: any = null;
		const addPerChunkControl = (api: any) => {
			perChunkControls.push(api);
			return api;
		};
		const syncPerChunkGuiState = () => {
			const runtimeReady = this._visualChunkRuntime?.config.enabled === true;
			const perChunkEnabled = this.config.tree.per_chunk.enabled === true;
			const nextKey = `${runtimeReady ? 1 : 0}|${perChunkEnabled ? 1 : 0}`;
			if (nextKey === perChunkGuiStateKey) return;
			perChunkGuiStateKey = nextKey;
			if (perChunkEnabledInput) {
				perChunkEnabledInput.disabled = !runtimeReady;
			}
			perChunkControls.forEach(api => {
				api.disabled = !runtimeReady || !perChunkEnabled;
			});
			(perChunkFolder as any)?.refresh?.();
		};
		const savePerChunk = () => {
			this._normalizeConfig();
			this.saveConfig();
			this._syncPerChunkGuiState();
		};
		// ⓘ: описания per-chunk режима + live-мониторы (chunks/instances/auto totals).
		addConfigDescriptionList({
			folder: perChunkFolder,
			expanded: false,
			items: GRASS_PER_CHUNK_INFO,
			model: this._perChunkMonitor,
			monitors: GRASS_PER_CHUNK_MONITORS,
		});
		perChunkEnabledInput = perChunkFolder.addInput(this.config.tree.per_chunk, "enabled", { label: "enabled" }).on('change', savePerChunk);
		addPerChunkControl(perChunkFolder.addInput(this.config.tree.per_chunk, "center_per_chunk", { label: "center/chunk", min: 0, max: 20000, step: 10 }).on('change', savePerChunk));
		addPerChunkControl(perChunkFolder.addInput(this.config.tree.per_chunk, "outer_per_chunk", { label: "outer/chunk", min: 0, max: 20000, step: 10 }).on('change', savePerChunk));
		addPerChunkControl(perChunkFolder.addInput(this.config.tree.per_chunk, "fade_ch", { label: "fade_ch", min: 0, max: 8, step: 1 }).on('change', savePerChunk));
		addPerChunkControl(perChunkFolder.addInput(this.config.tree.per_chunk, "lod_mid_density", { label: "mid density", min: 0, max: 1, step: 0.05 }).on('change', savePerChunk));
		addPerChunkControl(perChunkFolder.addInput(this.config.tree.per_chunk, "lod_far_density", { label: "far density", min: 0, max: 1, step: 0.05 }).on('change', savePerChunk));
		addPerChunkControl(perChunkFolder.addInput(this.config.tree.per_chunk, "max_chunks", { label: "max chunks", min: 9, max: 1024, step: 1 }).on('change', savePerChunk));
		this._syncPerChunkGuiState = syncPerChunkGuiState;
		this._syncPerChunkGuiState();
		// Мониторы живут внутри локального ⓘ (TWEAKPANE_INFO_RULES §1),
		// а не отдельным хвостом под группой.

	}

	private _isEnabled() {
		return this.config.tree.enabled !== false;
	}

	private _disposeCurrentGrass() {
		const meshGeometry = this._grassMesh?.geometry;
		this._grassMesh?.removeFromParent();
		if (meshGeometry && meshGeometry !== this.instanced_geometry) {
			meshGeometry.dispose();
		}
		this.base_geometry?.dispose();
		this.instanced_geometry?.dispose();
		this.green_mat?.dispose();
		// Chunk-материалы шарят uniform-map с green_mat — после его пересоздания
		// рендерер обязан пересобраться от нового map (лениво в update).
		this._chunkRenderer?.dispose();
		this._chunkRenderer = null;
		this._grassMesh = null;
		this.base_geometry = null;
		this.instanced_geometry = null;
		this.green_mat = null;
		this.offsets_start = [];
		this._layoutKey = "";
	}

	public releaseHeavyResources() {
		this._disposeCurrentGrass();
		this._interactionField.reset();
		this.visible = false;
	}

	offsets_start: number[] = [];
	initWeed(
		width = 100,
		particlesCenter = this.config.tree.prt_grass,
		particlesOuter = this.config.tree.prt_grass_out
	): Group {
		const nextSpawnWidth = Math.max(1, Number(width) || 1);
		const centerSpawnWidth = Math.min(nextSpawnWidth, Math.max(1, Number(this._centerSpawnWidth) || 1));
		const nextLayoutKey = `${particlesCenter}|${particlesOuter}|${nextSpawnWidth.toFixed(6)}|${centerSpawnWidth.toFixed(6)}`;
		this._spawnWidth = nextSpawnWidth;
		this._centerSpawnWidth = centerSpawnWidth;
		this._layoutKey = nextLayoutKey;
		this.visible = this._isEnabled();
		if (!this._isEnabled()) {
			return this;
		}

		perfMonitor.count("grass_rebuild");
		perfMonitor.gauge("grass_instances", particlesCenter + particlesOuter);

		//Define base geometry that will be instanced. We use a plane for an individual blade of grass
		var base_geometry = new EditsPlaneGeometry(this.config.tree.w, this.config.tree.h, 1, joints);
		// this.base_geometry.translateY(options.tree.h / 2);
		// var base_material = new MeshPhongMaterial({ color: "#ff0000", side: DoubleSide });
		// var base_blade = new Mesh(base_geometry, base_material);

		//From:
		//https://github.com/mrdoob/js/blob/master/examples/webgl_buffergeometry_instancing_dynamic.html
		var instanced_geometry = new InstancedBufferGeometry();

		//----------ATTRIBUTES----------//
		instanced_geometry.setIndex(base_geometry.index);
		instanced_geometry.attributes.position = base_geometry.attributes.position;
		instanced_geometry.attributes.uv = base_geometry.attributes.uv;

		// Each instance has its own data for position, rotation and scale

		//Temp variables
		var quaternion_0 = new Vector4();
		var quaternion_1 = new Vector4();
		var x, y, z, w;

		//The min and max angle for the growth direction (in radians)
		var min = -0.35;
		var max = 0.35;
		const safeCenterParticles = Math.max(0, Math.floor(Number(particlesCenter) || 0));
		const rawOuterParticles = Math.max(0, Math.floor(Number(particlesOuter) || 0));
		const fullHalf = nextSpawnWidth * 0.5;
		const centerHalf = Math.min(fullHalf, centerSpawnWidth * 0.5);
		const hasOuterRing = centerHalf < fullHalf - 0.0001;
		const safeOuterParticles = hasOuterRing ? rawOuterParticles : 0;
		const totalParticles = safeCenterParticles + safeOuterParticles;
		// Center and outer ring must stay spatially stable inside the same grass window.
		// Overlapping wrap regions make those zones visibly drift as separate sectors,
		// so each region keeps its own non-overlapping wrap bounds.
		const sideStripHalfX = Math.max(0.0001, (fullHalf - centerHalf) * 0.5);
		const sideStripHalfZ = Math.max(0.0001, fullHalf);
		const sideStripCenterOffsetX = centerHalf + sideStripHalfX;
		const topBottomStripHalfX = Math.max(0.0001, centerHalf);
		const topBottomStripHalfZ = Math.max(0.0001, (fullHalf - centerHalf) * 0.5);
		const topBottomStripCenterOffsetZ = centerHalf + topBottomStripHalfZ;
		const verticalStripWeight = fullHalf / Math.max(fullHalf + centerHalf, 0.0001);
		const offsetArray = new Float32Array(totalParticles * 3);
		const orientationArray = new Float32Array(totalParticles * 4);
		const regionRectArray = new Float32Array(totalParticles * 4);
		const stretchArray = new Float32Array(totalParticles);
		const halfRootAngleSinArray = new Float32Array(totalParticles);
		const halfRootAngleCosArray = new Float32Array(totalParticles);

		//For each instance of the grass blade
		for (var i = 0; i < totalParticles; i++) {
			const offsetIndex = i * 3;
			const rectIndex = i * 4;
			const orientationIndex = i * 4;
			//Offset of the roots
			if (i < safeCenterParticles) {
				x = Math.random() * centerSpawnWidth - centerSpawnWidth / 2;
				z = Math.random() * centerSpawnWidth - centerSpawnWidth / 2;
				regionRectArray[rectIndex + 0] = 0;
				regionRectArray[rectIndex + 1] = 0;
				regionRectArray[rectIndex + 2] = centerHalf;
				regionRectArray[rectIndex + 3] = centerHalf;
			} else {
				const useVerticalStrip = Math.random() < verticalStripWeight;
				if (useVerticalStrip) {
					const isLeft = Math.random() < 0.5;
					const centerX = isLeft ? -sideStripCenterOffsetX : sideStripCenterOffsetX;
					x = centerX + (Math.random() * 2 - 1) * sideStripHalfX;
					z = (Math.random() * 2 - 1) * sideStripHalfZ;
					regionRectArray[rectIndex + 0] = centerX;
					regionRectArray[rectIndex + 1] = 0;
					regionRectArray[rectIndex + 2] = sideStripHalfX;
					regionRectArray[rectIndex + 3] = sideStripHalfZ;
				} else {
					const isTop = Math.random() < 0.5;
					const centerZ = isTop ? -topBottomStripCenterOffsetZ : topBottomStripCenterOffsetZ;
					x = (Math.random() * 2 - 1) * topBottomStripHalfX;
					z = centerZ + (Math.random() * 2 - 1) * topBottomStripHalfZ;
					regionRectArray[rectIndex + 0] = 0;
					regionRectArray[rectIndex + 1] = centerZ;
					regionRectArray[rectIndex + 2] = topBottomStripHalfX;
					regionRectArray[rectIndex + 3] = topBottomStripHalfZ;
				}
			}
			// y = this.getYPosition(x, z);
			offsetArray[offsetIndex + 0] = x;
			offsetArray[offsetIndex + 1] = 0;
			offsetArray[offsetIndex + 2] = z;

			//@ts-checkDefine random growth directions
			//Rotate around Y
			var angle = Math.PI - Math.random() * (2 * Math.PI);
			halfRootAngleSinArray[i] = Math.sin(0.5 * angle);
			halfRootAngleCosArray[i] = Math.cos(0.5 * angle);

			var RotationAxis = new Vector3(0, 1, 0);
			x = RotationAxis.x * Math.sin(angle / 2.0);
			y = RotationAxis.y * Math.sin(angle / 2.0);
			z = RotationAxis.z * Math.sin(angle / 2.0);
			w = Math.cos(angle / 2.0);
			quaternion_0.set(x, y, z, w).normalize();

			//Rotate around X
			angle = Math.random() * (max - min) + min;
			// angle = 3.14/2;
			RotationAxis = new Vector3(1, 0, 0);
			x = RotationAxis.x * Math.sin(angle / 2.0);
			y = RotationAxis.y * Math.sin(angle / 2.0);
			z = RotationAxis.z * Math.sin(angle / 2.0);
			w = Math.cos(angle / 2.0);
			quaternion_1.set(x, y, z, w).normalize();

			//Combine rotations to a single quaternion
			quaternion_0 = multiplyQuaternions(quaternion_0, quaternion_1);

			//Rotate around Z
			angle = Math.random() * (max - min) + min;
			// angle = 3.14/2;
			RotationAxis = new Vector3(0, 0, 1);
			x = RotationAxis.x * Math.sin(angle / 2.0);
			y = RotationAxis.y * Math.sin(angle / 2.0);
			z = RotationAxis.z * Math.sin(angle / 2.0);
			w = Math.cos(angle / 2.0);
			quaternion_1.set(x, y, z, w).normalize();

			//Combine rotations to a single quaternion
			quaternion_0 = multiplyQuaternions(quaternion_0, quaternion_1);

			orientationArray[orientationIndex + 0] = quaternion_0.x;
			orientationArray[orientationIndex + 1] = quaternion_0.y;
			orientationArray[orientationIndex + 2] = quaternion_0.z;
			orientationArray[orientationIndex + 3] = quaternion_0.w;

			//Define variety in height
			// if (i < particles / 3) {
			// stretches.push(1. );
			// } else {
			stretchArray[i] = Math.random();
			// }
		}

		var offsetAttribute = new InstancedBufferAttribute(offsetArray, 3);
		var regionRectAttribute = new InstancedBufferAttribute(regionRectArray, 4);
		var stretchAttribute = new InstancedBufferAttribute(stretchArray, 1);
		var halfRootAngleSinAttribute = new InstancedBufferAttribute(halfRootAngleSinArray, 1);
		var halfRootAngleCosAttribute = new InstancedBufferAttribute(halfRootAngleCosArray, 1);
		var orientationAttribute = new InstancedBufferAttribute(orientationArray, 4);

		instanced_geometry.setAttribute('offset', offsetAttribute);
		instanced_geometry.setAttribute('regionRect', regionRectAttribute);
		instanced_geometry.setAttribute('orientation', orientationAttribute);
		instanced_geometry.setAttribute('stretch', stretchAttribute);
		instanced_geometry.setAttribute('halfRootAngleSin', halfRootAngleSinAttribute);
		instanced_geometry.setAttribute('halfRootAngleCos', halfRootAngleCosAttribute);


		const green_mat = new RawShaderMaterial({
			// wireframe:true,
			// lights: true,

			// depthTest: true,
			// depthWrite: true,

			side: DoubleSide,
			uniforms: {
				...({
					time: { value: 0.0 },
					amplitude: { value: 0 },
					frequency: { value: 0 },
					speed: { value: new Vector2() },
					uFieldOffset: { value: new Vector2() },
					uDPosMap_time: { value: null },
					uDpos: { value: new Vector3(-5, -0.02, 0) },
				} as WorldFieldUniforms),
				...({
					uTexture_height: { value: null },
					uTexture_size: { value: 0 },
					uTexture_px: { value: 0 },
					uTexture_offset: { value: new Vector2() },
					uMeshFieldOffset: { value: new Vector2() },
				} as WorldFieldHeightTextureUniforms),
				uGrassWindowSize: { value: nextSpawnWidth },
				uCenterHalf: { value: centerHalf },
				uBorderBlend: { value: 0 },

				map: { value: addTexture("grass/weed", "./assets/grass/weed.png") },
				alphaMap: { value: addTexture("grass/weed_alpha", "./assets/grass/weed_alpha.png") },
					_h: { value: this.config.tree.h },

					uFlowOffset: { value: new Vector2() },
					uInteractionRootOffset: { value: new Vector2() },
					uInteractionWindowCenter: { value: new Vector2() },

					uColor_B: { value: hexToVec4Color(this.config.tree.color_b) },
				uColor_T: { value: hexToVec4Color(this.config.tree.color_t) },
				uFillEnabled: { value: this.config.tree.fill ? 1 : 0 },
				uOutlineEnabled: { value: this.config.tree.outline.enabled ? 1 : 0 },
				uOutlineWidth: { value: this.config.tree.outline.width },
				uOutlineColor: { value: hexToVec4Color(this.config.tree.outline.color) },
				uOutlineGlowColor: { value: hexToVec4Color(this.config.tree.outline.glowColor) },
				uAnimationEnabled: { value: this.config.tree.animation.enabled ? 1 : 0 },
				uAnimationColor: { value: hexToVec4Color(this.config.tree.animation.color) },
				uAnimationMix: { value: this.config.tree.animation.mix },
				uAnimationDuration: { value: this.config.tree.animation.duration },
				uAnimationPause: { value: this.config.tree.animation.pause },
				uAnimationSoftness: { value: this.config.tree.animation.softness },
				uAnimationScatter: { value: this.config.tree.animation.scatter },
				uWindGlowEnabled: { value: this.config.tree.wind_glow.enabled ? 1 : 0 },
				uWindGlowDownColor: { value: hexToVec4Color(this.config.tree.wind_glow.down_color) },
				uWindGlowUpColor: { value: hexToVec4Color(this.config.tree.wind_glow.up_color) },
				uWindGlowMix: { value: this.config.tree.wind_glow.mix },
				uWindGlowThreshold: { value: this.config.tree.wind_glow.threshold },
				uWindGlowSoftness: { value: this.config.tree.wind_glow.softness },
				uWindGlowEcho: { value: this.config.tree.wind_glow.echo },
				uWindGlowTipStart: { value: this.config.tree.wind_glow.tip_start },
					uInteractionMap: { value: this._interactionField.texture },
					uInteractionTexelSize: { value: new Vector2(1, 1) },
				uInteractionEnabled: { value: this.config.tree.interaction.enabled ? 1 : 0 },
				uInteractionMaxTilt: { value: this.config.tree.interaction.tilt },
				uInteractionCloseTime: { value: this.config.tree.interaction.close },
				uInteractionDebugMixEnabled: { value: this.config.tree.interaction.application.mix_override_enabled ? 1 : 0 },
				uInteractionDebugMix: { value: this.config.tree.interaction.application.mix_override },
				uInteractionDebugTrailOnly: { value: this.config.tree.interaction.application.trail_only ? 1 : 0 },
				uInteractionThin: { value: 0.0 },
				uInteractionWindowSize: { value: nextSpawnWidth },

				uTest_1: { value: this.config.tree.uTest_1 },
				uTest_2: { value: this.config.tree.uTest_2 },
				uTest_3: { value: this.config.tree.uTest_3 },
				uWindWaveScale: { value: this.config.tree.wind_wave_scale },
			},
			vertexShader: GRASS_VERTEX_SRC,
			fragmentShader: GRASS_FRAGMENT_SRC,
			// side: DoubleSide
		});


		var mesh = new Mesh(instanced_geometry, green_mat);

		this._disposeCurrentGrass();
		this.base_geometry = base_geometry;
		this.instanced_geometry = instanced_geometry;
		this.green_mat = green_mat;
		this._grassMesh = mesh;
		this._layoutKey = nextLayoutKey;
		this.add(mesh);

		//Show base geometry
		// this.add(base_blade);

		let half_w3 = new Vector3(nextSpawnWidth * 0.5, nextSpawnWidth * 0.5, nextSpawnWidth * 0.5)
		mesh.geometry.boundingBox = new Box3(half_w3.clone().multiplyScalar(-1), half_w3.clone());
		mesh.geometry.boundingSphere = new Sphere(new Vector3(), half_w3.x * 2)
		return this;
	}

	_flowOffset = new Vector2()
	_interactionRootOffset = new Vector2()
	_interactionWindowCenter = new Vector2()
	_interactionWindowFieldCenter = new Vector2()
	_interactionTexelSize = new Vector2(1, 1)
	_meshFieldCenter = new Vector2()
	_interactionContactField = new Vector2()
	_interactionCarrierContact = new Vector2()
	_interactionLegacyCenter = new Vector2()
	_interactionCarrierCenter = new Vector2()
	private _getWindowWidth(morphMesh: MorphMesh) {
		return getChunkWindowWidth(morphMesh.worldField, this.config.tree.ch_size, 1);
	}

	private _getCenterWindowWidth(morphMesh: MorphMesh) {
		return Math.min(
			this._getWindowWidth(morphMesh),
			getChunkWindowWidth(morphMesh.worldField, this.config.tree.ch_size_c, 1)
		);
	}

	private _getZoneDensities(windowWidth: number, centerWidth: number) {
		const safeWindowWidth = Math.max(0.0001, Number(windowWidth) || 0.0001);
		const safeCenterWidth = Math.min(safeWindowWidth, Math.max(0.0001, Number(centerWidth) || 0.0001));
		const centerArea = Math.max(0.0001, safeCenterWidth * safeCenterWidth);
		const fullArea = Math.max(0.0001, safeWindowWidth * safeWindowWidth);
		const outerArea = Math.max(0.0001, fullArea - centerArea);
		const hasOuterRing = safeCenterWidth < safeWindowWidth - 0.0001;
		return {
			center: this.config.tree.prt_grass / centerArea,
			outer: hasOuterRing ? this.config.tree.prt_grass_out / outerArea : 0,
			hasOuterRing,
		};
	}

	private _getGrassMaxDensity(windowWidth: number, centerWidth: number) {
		const densities = this._getZoneDensities(windowWidth, centerWidth);
		return Math.max(densities.center, densities.outer);
	}

	private _getInteractionThin(windowWidth: number, centerWidth: number) {
		const density = this._getGrassMaxDensity(windowWidth, centerWidth);
		const t = smoothStep01((density - 18) / (92 - 18));
		return Math.min(0.34, t * 0.34);
	}

	private _getInteractionWindowWidth(morphMesh: MorphMesh) {
		return Math.max(
			this._getWindowWidth(morphMesh),
			getChunkWindowWidth(morphMesh.worldField, this.config.tree.interaction.ch_size, 1)
		);
	}

	update(renderer: WebGLRenderer, delta: number, elapsed: number, morphMesh: MorphMesh, heroInteraction: GrassInteractionState | null, chunkRuntime: VisualChunkRuntime | null = null) {
		this._visualChunkRuntime = chunkRuntime;
		this._normalizeConfig();
		this._syncPerChunkGuiState();
		const enabled = this._isEnabled();
		this.visible = enabled;
		if (this._grassMesh) {
			this._grassMesh.visible = enabled;
		}
		if (!enabled) {
			this.releaseHeavyResources();
			return;
		}

		const nextSpawnWidth = this._getWindowWidth(morphMesh);
		const nextCenterSpawnWidth = this._getCenterWindowWidth(morphMesh);
		const nextInteractionWidth = this._getInteractionWindowWidth(morphMesh);
		const nextInteractionThin = this._getInteractionThin(nextSpawnWidth, nextCenterSpawnWidth);
		this._interactionField.setDebugUiState({
			showHeightMeter: this.config.tree.interaction.preview.enabled === true,
		});
		// Phase 4: при включённом per-chunk legacy-буферы не строятся вовсе
		// (0 инстансов) — материал остаётся источником общих uniforms, а сотни
		// тысяч инстансов не занимают память. Переключение флага меняет layout key
		// и пересобирает нужный вариант автоматически.
		const perChunkEnabled = this.config.tree.per_chunk.enabled === true && chunkRuntime?.frameActive === true;
		const legacyCenterCount = perChunkEnabled ? 0 : this.config.tree.prt_grass;
		const legacyOuterCount = perChunkEnabled ? 0 : this.config.tree.prt_grass_out;
		const nextLayoutKey = `${legacyCenterCount}|${legacyOuterCount}|${nextSpawnWidth.toFixed(6)}|${nextCenterSpawnWidth.toFixed(6)}`;
		this._centerSpawnWidth = nextCenterSpawnWidth;
		if (!this.green_mat || this._layoutKey !== nextLayoutKey) {
			try {
				this.initWeed(nextSpawnWidth, legacyCenterCount, legacyOuterCount);
			} catch (ex) {
				console.error("Grass rebuild failed", ex);
				this._layoutKey = nextLayoutKey;
				return;
			}
		}

		if (!this.green_mat) return;
		morphMesh.worldField.bindMaterialUniforms(this.green_mat);
		this.position.copy(morphMesh.position);

			const flow = morphMesh.worldField.getFieldShiftWorld(this.config.tree.flowMul);
			this._flowOffset.set(flow.x, flow.z);
			this.green_mat.uniforms.uFlowOffset.value.copy(this._flowOffset);
			const interactionRootOffset = morphMesh.worldField.getFieldShiftWorld(1.0);
			this._interactionRootOffset.set(interactionRootOffset.x, interactionRootOffset.z);
			this.green_mat.uniforms.uInteractionRootOffset.value.copy(this._interactionRootOffset);

			if (this.config.tree.interaction.enabled) {
				this._interactionField.update(
				renderer,
				delta,
				elapsed,
				heroInteraction,
				morphMesh.worldField,
				nextInteractionWidth,
				this.config.tree.interaction,
				this.config.tree.h,
			);
		} else {
			this._interactionField.reset();
		}

		morphMesh.worldField.worldToFieldPosition(morphMesh.position, this._meshFieldCenter);
		this._interactionField.getWindowCenterField(this._interactionWindowFieldCenter);
		this._interactionWindowCenter
			.copy(this._interactionWindowFieldCenter)
			.sub(this._meshFieldCenter);
		this.green_mat.uniforms.uInteractionWindowCenter.value.copy(this._interactionWindowCenter);
		this._interactionField.getTexelSize(this._interactionTexelSize);
		this.green_mat.uniforms.uInteractionTexelSize.value.copy(this._interactionTexelSize);

		const debugState = this._interactionField.debugState;
		if (heroInteraction) {
			morphMesh.worldField.worldToFieldPosition(heroInteraction.position, this._interactionContactField);
			debugState.contact_field_x = this._interactionContactField.x;
			debugState.contact_field_z = this._interactionContactField.y;
		} else {
			this._interactionContactField.set(0, 0);
			debugState.contact_field_x = 0;
			debugState.contact_field_z = 0;
		}
		debugState.mesh_field_x = this._meshFieldCenter.x;
		debugState.mesh_field_z = this._meshFieldCenter.y;
		debugState.window_field_x = this._interactionWindowFieldCenter.x;
		debugState.window_field_z = this._interactionWindowFieldCenter.y;
		debugState.flow_x = this._flowOffset.x;
		debugState.flow_z = this._flowOffset.y;
		debugState.interaction_root_x = this._interactionRootOffset.x;
		debugState.interaction_root_z = this._interactionRootOffset.y;
		this._interactionCarrierContact.copy(this._interactionContactField).sub(this._meshFieldCenter).add(this._flowOffset);
		this._interactionLegacyCenter.copy(this._interactionWindowFieldCenter).sub(this._meshFieldCenter);
		this._interactionCarrierCenter
			.copy(this._interactionWindowFieldCenter)
			.sub(this._meshFieldCenter);
		debugState.carrier_contact_x = this._interactionCarrierContact.x;
		debugState.carrier_contact_z = this._interactionCarrierContact.y;
		debugState.center_legacy_x = this._interactionLegacyCenter.x;
		debugState.center_legacy_z = this._interactionLegacyCenter.y;
		debugState.center_carrier_x = this._interactionCarrierCenter.x;
		debugState.center_carrier_z = this._interactionCarrierCenter.y;
		debugState.local_legacy_x = this._interactionCarrierContact.x - this._interactionLegacyCenter.x;
		debugState.local_legacy_z = this._interactionCarrierContact.y - this._interactionLegacyCenter.y;
		debugState.local_carrier_x = this._interactionCarrierContact.x - this._interactionCarrierCenter.x;
		debugState.local_carrier_z = this._interactionCarrierContact.y - this._interactionCarrierCenter.y;
		debugState.root_delta_x = this._flowOffset.x - this._interactionRootOffset.x;
		debugState.root_delta_z = this._flowOffset.y - this._interactionRootOffset.y;
		debugState.root_delta_len = Math.hypot(debugState.root_delta_x, debugState.root_delta_z);
		debugState.center_delta_x = this._interactionCarrierCenter.x - this._interactionLegacyCenter.x;
		debugState.center_delta_z = this._interactionCarrierCenter.y - this._interactionLegacyCenter.y;
		debugState.center_delta_len = Math.hypot(debugState.center_delta_x, debugState.center_delta_z);
		debugState.grass_window = nextSpawnWidth;
		debugState.trail_window = nextInteractionWidth;
		debugState.window_ratio = nextInteractionWidth > 0.000001 ? nextSpawnWidth / nextInteractionWidth : 1;

		this.green_mat.uniforms.uColor_B.value = hexToVec4Color(this.config.tree.color_b);
		this.green_mat.uniforms.uColor_T.value = hexToVec4Color(this.config.tree.color_t);
		this.green_mat.uniforms.uFillEnabled.value = this.config.tree.fill ? 1 : 0;
		this.green_mat.uniforms.uOutlineEnabled.value = this.config.tree.outline.enabled ? 1 : 0;
		this.green_mat.uniforms.uOutlineWidth.value = this.config.tree.outline.width;
		this.green_mat.uniforms.uOutlineColor.value = hexToVec4Color(this.config.tree.outline.color);
		this.green_mat.uniforms.uOutlineGlowColor.value = hexToVec4Color(this.config.tree.outline.glowColor);
		this.green_mat.uniforms.uAnimationEnabled.value = this.config.tree.animation.enabled ? 1 : 0;
		this.green_mat.uniforms.uAnimationColor.value = hexToVec4Color(this.config.tree.animation.color);
		this.green_mat.uniforms.uAnimationMix.value = this.config.tree.animation.mix;
		this.green_mat.uniforms.uAnimationDuration.value = this.config.tree.animation.duration;
		this.green_mat.uniforms.uAnimationPause.value = this.config.tree.animation.pause;
		this.green_mat.uniforms.uAnimationSoftness.value = this.config.tree.animation.softness;
		this.green_mat.uniforms.uAnimationScatter.value = this.config.tree.animation.scatter;
		this.green_mat.uniforms.uWindGlowEnabled.value = this.config.tree.wind_glow.enabled ? 1 : 0;
		this.green_mat.uniforms.uWindGlowDownColor.value = hexToVec4Color(this.config.tree.wind_glow.down_color);
		this.green_mat.uniforms.uWindGlowUpColor.value = hexToVec4Color(this.config.tree.wind_glow.up_color);
		this.green_mat.uniforms.uWindGlowMix.value = this.config.tree.wind_glow.mix;
		this.green_mat.uniforms.uWindGlowThreshold.value = this.config.tree.wind_glow.threshold;
		this.green_mat.uniforms.uWindGlowSoftness.value = this.config.tree.wind_glow.softness;
		this.green_mat.uniforms.uWindGlowEcho.value = this.config.tree.wind_glow.echo;
		this.green_mat.uniforms.uWindGlowTipStart.value = this.config.tree.wind_glow.tip_start;
		this.green_mat.uniforms.uInteractionMap.value = this._interactionField.texture;
		this.green_mat.uniforms.uInteractionEnabled.value = this.config.tree.interaction.enabled ? 1 : 0;
		this.green_mat.uniforms.uInteractionMaxTilt.value = this.config.tree.interaction.tilt;
		this.green_mat.uniforms.uInteractionCloseTime.value = this.config.tree.interaction.close;
		this.green_mat.uniforms.uInteractionDebugMixEnabled.value = this.config.tree.interaction.application.mix_override_enabled ? 1 : 0;
		this.green_mat.uniforms.uInteractionDebugMix.value = this.config.tree.interaction.application.mix_override;
		this.green_mat.uniforms.uInteractionDebugTrailOnly.value = this.config.tree.interaction.application.trail_only ? 1 : 0;
		this.green_mat.uniforms.uInteractionThin.value = nextInteractionThin;
		this.green_mat.uniforms.uInteractionWindowSize.value = nextInteractionWidth;

		this.green_mat.uniforms.uTest_1.value = this.config.tree.uTest_1;
		this.green_mat.uniforms.uTest_2.value = this.config.tree.uTest_2;
		this.green_mat.uniforms.uTest_3.value = this.config.tree.uTest_3;
		this.green_mat.uniforms.uWindWaveScale.value = this.config.tree.wind_wave_scale;

		this.green_mat.uniforms._h.value = this.config.tree.h;
		this.green_mat.uniforms.uGrassWindowSize.value = nextSpawnWidth;
		const zoneDensities = this._getZoneDensities(nextSpawnWidth, nextCenterSpawnWidth);
		this._densityMonitor.density_c = zoneDensities.center;
		this._densityMonitor.density_out = zoneDensities.outer;
		this._densityMonitor.density_k = zoneDensities.outer > 0.0001 ? zoneDensities.center / zoneDensities.outer : 0;
		this.green_mat.uniforms.uCenterHalf.value = Math.min(nextSpawnWidth, nextCenterSpawnWidth) * 0.5;
		this.green_mat.uniforms.uBorderBlend.value = zoneDensities.hasOuterRing
			? this.config.tree.border_blend * nextCenterSpawnWidth
			: 0;
		// this.time += 1 / 100;
		// this.green_mat.uniforms.time.value = this.time;

		// this.updateWeed(morphMesh);

		this._updatePerChunk(morphMesh, chunkRuntime);
	}

	// Phase 3: per-chunk путь за флагом. Legacy-меш скрывается, чанковые меши
	// живут в той же группе и читают те же uniforms (цвета/ветер/interaction
	// обновлены выше обычным кодом update).
	private _updatePerChunk(
		morphMesh: MorphMesh,
		chunkRuntime: VisualChunkRuntime | null,
	) {
		const perChunkCfg = this.config.tree.per_chunk;
		const active = perChunkCfg.enabled === true && !!chunkRuntime?.frameActive && !!this.green_mat;

		if (!active) {
			if (this._chunkRenderer) {
				this._chunkRenderer.visible = false;
				this._chunkRenderer.releaseAll();
			}
			if (this._grassMesh) this._grassMesh.visible = this._isEnabled();
			return;
		}

		if (this._grassMesh) this._grassMesh.visible = false;
		if (!this._chunkRenderer) {
			this._chunkRenderer = new GrassChunkRenderer({
				uniforms: this.green_mat!.uniforms,
				vertexShader: GRASS_VERTEX_SRC,
				fragmentShader: GRASS_FRAGMENT_SRC,
			});
			this.add(this._chunkRenderer);
		}
		this._chunkRenderer.visible = true;

		const worldField = morphMesh.worldField;
		const chunkSize = Math.max(1, Number(worldField.chunkConfig.chunkSize) || 1);
		// Phase 4: явная плотность per chunk (при загрузке старых сейвов
		// normalizeGrassConfig выводит её из legacy prt_grass/prt_grass_out).
		const centerPerChunk = Math.max(0, Math.floor(perChunkCfg.center_per_chunk));
		const outerPerChunk = Math.max(0, Math.floor(perChunkCfg.outer_per_chunk));
		const grassRadiusCh = Math.floor(getEffectiveWindowChSize(worldField, this.config.tree.ch_size, 1) * 0.5);
		const centerRadiusCh = Math.floor(getEffectiveWindowChSize(worldField, this.config.tree.ch_size_c, 1) * 0.5);

		this._chunkRenderer.update({
			runtime: chunkRuntime!,
			chunkSize,
			meshFieldCenter: this._meshFieldCenter,
			amplitude: worldField.amplitude,
			grassRadiusCh,
			centerRadiusCh,
			fadeCh: perChunkCfg.fade_ch,
			centerPerChunk,
			outerPerChunk,
			lodMidDensity: perChunkCfg.lod_mid_density,
			lodFarDensity: perChunkCfg.lod_far_density,
			maxChunks: perChunkCfg.max_chunks,
			bladeW: this.config.tree.w,
			bladeH: this.config.tree.h,
		});

		this._perChunkMonitor.chunks = this._chunkRenderer.monitors.chunks;
		this._perChunkMonitor.instances = this._chunkRenderer.monitors.instances;
		this._perChunkMonitor.pooled = this._chunkRenderer.monitors.pooled;
		// Оценка тоталов из per-chunk плотности (для сравнения с legacy-числами).
		const windowChunks = (2 * grassRadiusCh + 1) ** 2;
		const centerChunks = Math.min(windowChunks, (2 * centerRadiusCh + 1) ** 2);
		this._perChunkMonitor.auto_center = centerPerChunk * centerChunks;
		this._perChunkMonitor.auto_outer = outerPerChunk * Math.max(0, windowChunks - centerChunks);
		this._perChunkMonitor.auto_total = this._perChunkMonitor.auto_center + this._perChunkMonitor.auto_outer;
	}

	dispose() {
		this._interactionField.dispose();
		this._disposeCurrentGrass();
		this.removeFromParent();
	}

}
