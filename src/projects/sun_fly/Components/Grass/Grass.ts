import { Box3, Camera, Color, DataTexture, DoubleSide, Group, ImageUtils, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshPhongMaterial, RawShaderMaterial, RGBAFormat, ShaderLib, Sphere, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer } from "three";
import { EditsPlaneGeometry } from "../EditsPlaneGeometry";



//Variables for blade mesh
var joints = 10;


import * as noise from '../../../_grass/helper/perlin.js';
import { multiplyQuaternions } from "../../../../helper/GeometryMath";
import options from "../../options";
import { FolderApi } from "tweakpane";
import { easeInOutExpo, easeOutCirc, ftHalf, smoothStep01 } from "../../../../helper/Easing";
import { hexToVec4Color } from "../../../../helper/ThreeHelper";
import { addTexture } from "../../../../base/TextureLoader";
import { addConfigDebugToggle, addConfigDescriptionList, addConfigEnableToggle, addConfigResetButton, addTweakpaneCanonicalFolderToggle, addTweakpaneFolderLink, linkTweakpaneNumberBindings, registerTweakpaneProjectSaveOwner, type DebugLegendItem } from "../../../../base/tweakpane/TweakpaneTools";
import { addConfigSectionBlade } from "../../../../base/tweakpane/TweakpaneSectionTools";
import { evalCurve } from "../../../../base/tweakpane/MotionCurve";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import { GrassCameraTileRenderer, type GrassLodDebugSnapshot } from "./GrassCameraTileRenderer";
import { IslandGrassRenderer } from "./IslandGrassRenderer";
import {
	resolveIslandSurfaceContext,
	type IslandSurfaceContext,
	type IslandSurfaceInput,
} from "../IslandField/IslandFieldSurfaceContext";
import { GRASS_DENSITY_QUALITY_OPTIONS, sampleGrassDensityMap } from "./GrassDensityMap";
import { GrassInteractionField, type GrassInteractionDebugSnapshot } from "./GrassInteractionField";
import type { DebugGizmoOwnerProvider } from "../../../../base/debug/DebugGizmoHost";
import type { WorldLayerSnapshotProvider } from "../WorldField/WorldLayerSnapshot";
import { GrassDebugGizmoAdapter } from "./GrassDebugGizmoAdapter";
import {
	GrassGroundWorldLayerAdapter,
	GrassIslandWorldLayerAdapter,
} from "./GrassWorldLayerAdapters";
import { GrassPulsePropagationField, type GrassPulseSpreadDebugSnapshot } from "./GrassPulsePropagationField";
import type { GrassInteractionState } from "../Hero/Hero";
import { getGrassIslandReachWorld } from "./GrassInteractionMath";
import { GRASS_TRAIL_LIMITS } from "./GrassTrailConfig";
import {
	createGrassConfigDefaults,
	GRASS_ENERGY_TRANSFER_LIMITS,
	GRASS_PER_CHUNK_MAX,
	GRASS_TOTAL_INSTANCE_MAX,
	GRASS_VISUAL_DEPTH_LIMITS,
	GRASS_WIND_LOADED_POSE_LIMITS,
	normalizeGrassConfig,
	type GrassConfigRoot,
	type GrassIslandSurfaceConfig,
	type GrassWindConfig,
} from "./GrassConfig";
import { normalizeChSize } from "../../config";
import {
	GRASS_ANIMATION_INFO,
	GRASS_APPEARANCE_INFO,
	GRASS_DEBUG_INFO_MONITORS,
	GRASS_GUI,
	GRASS_INTERACTION_INFO,
	GRASS_INTERACTION_CONTACT_DEBUG_LEGEND,
	GRASS_INTERACTION_SPACE_MONITORS,
	GRASS_INTERACTION_ISLAND_INFO,
	GRASS_INTERACTION_ISLAND_PROPAGATION_INFO,
	GRASS_INTERACTION_ISLAND_ENVELOPE_INFO,
	GRASS_INTERACTION_ISLAND_APPEARANCE_INFO,
	GRASS_INTERACTION_ISLAND_DIAGNOSTICS_INFO,
	GRASS_INTERACTION_ISLAND_DEBUG_LEGEND,
	GRASS_INTERACTION_ISLAND_SPREAD_MONITORS,
	GRASS_INTERACTION_ISLAND_SPACE_INFO,
	GRASS_INTERACTION_ISLAND_SPACE_MONITORS,
	GRASS_INTERACTION_PULSE_DEBUG_LEGEND,
	GRASS_INTERACTION_PULSE_INFO,
	GRASS_INTERACTION_PULSE_MONITORS,
	GRASS_OUTLINE_INFO,
	GRASS_RENDER_MODES_INFO,
	GRASS_RESPONSE_GRAPH_MONITORS,
	GRASS_CAMERA_TILES_DEBUG_LEGEND,
	GRASS_CAMERA_TILES_DEBUG_COLORS,
	GRASS_CAMERA_TILES_INFO,
	GRASS_CAMERA_TILES_MONITORS,
	GRASS_CHUNK_INTERACTION_ATLAS_INFO,
	GRASS_CHUNK_LAYOUT_MODE_INFO,
	GRASS_CHUNK_LEGACY_INFO,
	GRASS_CHUNK_LOD_TRANSITION_INFO,
	GRASS_CHUNK_POPULATION_INFO,
	GRASS_CHUNK_REPRESENTATION_INFO,
	GRASS_CHUNK_STREAM_INFO,
	GRASS_CHUNK_VERTICAL_INFO,
	GRASS_BLADE_RENDERER_INFO,
	GRASS_DISTRIBUTION_INFO,
	GRASS_ISLAND_SURFACE_INFO,
	GRASS_ISLAND_SURFACE_MONITORS,
	GRASS_DENSITY_MAP_INFO,
	GRASS_ENERGY_TRANSFER_INFO,
	GRASS_GROUND_MASK_INFO,
	GRASS_INTERACTION_PREVIEW_DEBUG_LEGEND,
	GRASS_ROOT_INFO,
	GRASS_SHAPE_INFO,
	GRASS_SHAPE_GRAPH_MONITORS,
	GRASS_VISUAL_DEPTH_INFO,
	GRASS_WIND_ADVANCED_INFO,
	GRASS_WIND_ELASTIC_INFO,
	GRASS_WIND_GLOW_INFO,
	GRASS_WIND_INFO,
	GRASS_WIND_LEGACY_RESPONSE_INFO,
	GRASS_WIND_LOADED_POSE_INFO,
	GRASS_WIND_LOCAL_INFO,
	GRASS_WIND_MONITORS,
} from "./GrassGuiMeta";
import {
	applyGrassVisualDepthUniforms,
	createGrassVisualDepthUniforms,
	GRASS_FRAGMENT_SRC,
	GRASS_ROOT_DENSITY_ATTRIBUTE,
	GRASS_VERTEX_SRC,
} from "./GrassBladeMaterial";
import {
	GRASS_GUI_TARGETS,
	type GrassGuiFolderHandle,
	type GrassGuiTargetId,
	type GrassGuiTargetRegistrar,
} from "./GrassGuiNavigation";
import {
	GrassEnergySurfaceState,
	createGrassEnergyTargetPort,
	type GrassEnergySurfacePort,
	type GrassEnergyTarget,
	type GrassEnergyTargetHandle,
	type GrassEnergyTargetPort,
	type GrassEnergyTargetRequest,
} from "./GrassEnergyPorts";
import { ChunkLayerControl } from "../WorldField/ChunkLayerControl";
import { ChunkLayerTraceView } from "../WorldField/ChunkLayerTraceView";
import {
	GRASS_STATIC_WORLD_CONTEXT,
	resolveGrassWorldContext,
	type GrassWorldFieldPort,
	type GrassWorldContext,
	type GrassWorldInput,
} from "./GrassWorldContext";
import {
	resolveGrassWindContext,
	type GrassResolvedWindState,
	type GrassSurfaceWindSyncState,
	type GrassWindContext,
	type GrassWindInput,
} from "./GrassWindContext";
import {
	computeGrassWindLoadedPoseLoad,
	grassWindDegreesToRadians,
} from "./GrassWindResponse";
import { GrassChunkRepresentationAdapter } from "./GrassChunkRepresentation";
import { GrassAuthoredSchematicSource } from "./GrassAuthoredSchematicSource";
import {
	computeSurfaceRepresentationWeight,
	resolveSurfaceVerticalLod,
	type SurfaceVerticalLod,
} from "../WorldField/SurfaceVerticalLodPolicy";
import { SUN_FLY_STORAGE_KEYS } from "../../RuntimeConfig/SunFlyStorageKeys";

const GRASS_LOD_CURVE_SAMPLES = 64;
const GRASS_WIND_SURFACE_SAMPLE_OFFSET = 0.15;

const GRASS_LAYOUT_STYLE_ID = "grass-render-layout-compact-style";
const decorateGrassRenderLayoutFolder = (folder: FolderApi) => {
	if (typeof document === "undefined") return;
	const root = (folder as any)?.element as HTMLElement | undefined;
	root?.classList.add("grass-render-layout-compact");
	if (document.getElementById(GRASS_LAYOUT_STYLE_ID)) return;
	const style = document.createElement("style");
	style.id = GRASS_LAYOUT_STYLE_ID;
	style.textContent = `
.grass-render-layout-compact .tp-lblv_v {
	width: 132px !important;
	min-width: 132px !important;
	max-width: 132px !important;
}
.grass-render-layout-compact .tp-txtv_i {
	font-variant-numeric: tabular-nums;
}
`;
	document.head.appendChild(style);
};

type GrassZoneBudget = {
	mode: "Legacy Center / Outer" | "Full Tiles N / M / F" | "Camera Tiles Center / Outer" | "Camera Tiles N / M / F";
	layoutMode: "Center / Outer" | "Near / Mid / Far";
	rendererMode: "Legacy full window" | "Full tile layout" | "Camera culled tiles";
	cameraTiles: boolean;
	experimental: boolean;
	chunkWorld: number;
	windowTiles: number;
	nearTiles: number;
	midTiles: number;
	nearChunks: number;
	midChunks: number;
	farChunks: number;
	nearInstances: number;
	midInstances: number;
	farInstances: number;
	totalInstances: number;
	requestedInstances: number;
	budgetLimited: boolean;
	maxPerChunk: number;
};

type StableGrassRenderLayout = {
	spawnWidth: number;
	centerSpawnWidth: number;
	zoneBudget: GrassZoneBudget;
};

export type GrassQuickLayoutPatch = {
	densityQuality?: number;
	densityCoverage?: number;
	densitySoftness?: number;
	nearWindow?: number;
	midWindow?: number;
	farWindow?: number;
	nearPerChunk?: number;
	midPerChunk?: number;
	farPerChunk?: number;
};

export type GrassQuickVisualPatch = {
	bladeWidth?: number;
	bladeHeight?: number;
	fill?: boolean;
	bottomColor?: string;
	topColor?: string;
	outlineEnabled?: boolean;
	outlineWidth?: number;
	outlineColor?: string;
	outlineGlowColor?: string;
	pulseEnabled?: boolean;
	windGlowEnabled?: boolean;
};

export type GrassQuickInteractionPatch = {
	pressurePulseEnabled?: boolean;
	pressurePulseMix?: number;
	islandInfluenceEnabled?: boolean;
	islandInfluenceRadius?: number;
	islandInfluenceSpeed?: number;
	islandInfluenceMix?: number;
};

export type GrassWindPatch = Partial<GrassWindConfig>;
export type GrassLodMapSnapshot = GrassLodDebugSnapshot & {
	lodCurveSamples: Uint8Array;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const mixNumber = (from: number, to: number, t: number) => from + (to - from) * t;
const shortestAngleDelta = (from: number, to: number) => {
	let delta = (to - from) % (Math.PI * 2);
	if (delta > Math.PI) delta -= Math.PI * 2;
	if (delta < -Math.PI) delta += Math.PI * 2;
	return delta;
};

const bindGrassDebugLegendChannels = (
	legend: readonly DebugLegendItem[],
	model: Record<string, boolean>,
	keys: readonly string[],
	onChange: () => void,
): DebugLegendItem[] => legend.map((item, index) => {
	const key = keys[index];
	return {
		...item,
		channel: {
			isEnabled: () => model[key] !== false,
			setEnabled: (enabled) => {
				model[key] = enabled;
				onChange();
			},
		},
	};
});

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
	private readonly _energySurfaceState = new GrassEnergySurfaceState();
	readonly energySurfacePort: GrassEnergySurfacePort = this._energySurfaceState;
	readonly energyTargetPort: GrassEnergyTargetPort = createGrassEnergyTargetPort({
		isAvailable: () => this.config.tree.enabled !== false
			&& this._cameraTileRenderer?.isEnergyTargetLookupAvailable() === true,
		getUnavailableReason: () => this.config.tree.enabled === false
			? "Grass is disabled"
			: this._cameraTileRenderer?.getEnergyTargetLookupUnavailableReason()
				?? "Grass camera-tile roots are not allocated",
		findTarget: (request, out) => this._findEnergyTarget(request, out),
		resolveTarget: (handle, out) => this._resolveEnergyTarget(handle, out),
	});
	readonly worldLayerSnapshotProviders: readonly WorldLayerSnapshotProvider[];
	readonly debugGizmoProvider: DebugGizmoOwnerProvider;
	private _guiFolder: FolderApi | null = null;
	private _windGuiFolder: FolderApi | null = null;
	private _interactionActorGuiFolder: FolderApi | null = null;
	private _interactionActorGuiAncestors: FolderApi[] = [];
	private _guiAncestors: FolderApi[] = [];
	private _guiTargetRegistrar: GrassGuiTargetRegistrar | null = null;
	private _islandSurfaceGuiHandle: GrassGuiFolderHandle | null = null;
	private _energyTransferGuiHandle: GrassGuiFolderHandle | null = null;
	private _syncWindGuiMode = () => {};

	saveConfig() {
		this._normalizeConfig();
		options.Set(SUN_FLY_STORAGE_KEYS.grass, this.config);
	}

	applyRuntimePresetConfig(changedPaths: string[]) {
		const applyAll = changedPaths.length === 0;
		const touches = (...prefixes: string[]) => applyAll || changedPaths.some((path) => (
			prefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}.`))
		));

		if (this._renderLayoutApplyTimer !== null) {
			clearTimeout(this._renderLayoutApplyTimer);
			this._renderLayoutApplyTimer = null;
		}
		if (this._islandSurfaceApplyTimer !== null) {
			clearTimeout(this._islandSurfaceApplyTimer);
			this._islandSurfaceApplyTimer = null;
		}
		this._renderLayoutEditing = false;
		this._normalizeConfig();
		if (touches("tree.wind")) {
			this._syncWindGuiMode();
		}

		if (touches("tree.w", "tree.h")) {
			this.changeSizeWeed();
		}
		if (touches(
			"tree.ch_size",
			"tree.ch_size_c",
			"tree.camera_tiles.enabled",
			"tree.camera_tiles.experimental_enabled",
			"tree.camera_tiles.mid_ch_size",
			"tree.camera_tiles.near_per_chunk",
			"tree.camera_tiles.mid_per_chunk",
			"tree.camera_tiles.far_per_chunk",
		)) {
			this._layoutKey = "";
			this._stableRenderLayout = null;
		}
		if (touches("tree.island_surface")) {
			Object.assign(this._islandSurfaceRuntimeConfig, this.config.tree.island_surface);
		}
		if (
			touches("tree.interaction.pulse.island")
			&& !this.config.tree.interaction.pulse.island.enabled
		) {
			this._pulsePropagationField.reset();
		}
		if (touches("tree.camera_tiles.lod_transition.curve")) {
			this._syncLodTransitionCurveTexture();
		}

		const enabled = this.config.tree.enabled !== false;
		this.visible = enabled;
		if (this._grassMesh) this._grassMesh.visible = enabled;
		if (!enabled) this.releaseHeavyResources();
	}

	private _normalizeConfig() {
		const next = normalizeGrassConfig(this.config);
		const tree = this.config.tree;
		const nextTree = next.tree;
		const outline = tree.outline;
		const visualDepth = tree.visual_depth ?? { ...nextTree.visual_depth };
		const visualDepthHeightScale = visualDepth.height_scale ?? { ...nextTree.visual_depth.height_scale };
		const visualDepthWidthScale = visualDepth.width_scale ?? { ...nextTree.visual_depth.width_scale };
		const visualDepthNaturalEdgeDensity = visualDepth.natural_edge_density
			?? { ...nextTree.visual_depth.natural_edge_density };
		const energyTransfer = tree.energy_transfer ?? { ...nextTree.energy_transfer };
		const animation = tree.animation;
		const windGlow = tree.wind_glow ?? nextTree.wind_glow;
		const wind = tree.wind ?? { ...nextTree.wind };
		const windLoadedPose = wind.loaded_pose ?? { ...nextTree.wind.loaded_pose };
		const cameraTiles = tree.camera_tiles ?? { ...nextTree.camera_tiles };
		const islandSurface = tree.island_surface ?? { ...nextTree.island_surface };
		const cameraTilesDebug = cameraTiles.debug ?? { ...nextTree.camera_tiles.debug };
		const streamFade = cameraTiles.stream_fade ?? { ...nextTree.camera_tiles.stream_fade };
		const lodTransition = cameraTiles.lod_transition ?? { ...nextTree.camera_tiles.lod_transition };
		const densityMap = cameraTiles.density_map ?? { ...nextTree.camera_tiles.density_map };
		const groundMask = cameraTiles.ground_mask ?? { ...nextTree.camera_tiles.ground_mask };
		const verticalLod = cameraTiles.vertical_lod ?? { ...nextTree.camera_tiles.vertical_lod };
		const interaction = tree.interaction;
		const interactionPulse = interaction.pulse;
		const interactionPulseDebugChannels = interactionPulse.debug_channels ?? { ...nextTree.interaction.pulse.debug_channels };
		const interactionPulseIsland = interactionPulse.island ?? { ...nextTree.interaction.pulse.island };
		const interactionPulseIslandDebugChannels = interactionPulseIsland.debug_channels ?? { ...nextTree.interaction.pulse.island.debug_channels };
		const interactionApplication = interaction.application;
		const interactionPreview = interaction.preview;

		Object.assign(tree, nextTree);
		Object.assign(outline, nextTree.outline);
		tree.outline = outline;
		Object.assign(visualDepthHeightScale, nextTree.visual_depth.height_scale);
		Object.assign(visualDepthWidthScale, nextTree.visual_depth.width_scale);
		Object.assign(visualDepthNaturalEdgeDensity, nextTree.visual_depth.natural_edge_density);
		Object.assign(visualDepth, nextTree.visual_depth);
		visualDepth.height_scale = visualDepthHeightScale;
		visualDepth.width_scale = visualDepthWidthScale;
		visualDepth.natural_edge_density = visualDepthNaturalEdgeDensity;
		tree.visual_depth = visualDepth;
		Object.assign(energyTransfer, nextTree.energy_transfer);
		tree.energy_transfer = energyTransfer;
		Object.assign(animation, nextTree.animation);
		tree.animation = animation;
		Object.assign(windGlow, nextTree.wind_glow);
		tree.wind_glow = windGlow;
		Object.assign(windLoadedPose, nextTree.wind.loaded_pose);
		Object.assign(wind, nextTree.wind);
		wind.loaded_pose = windLoadedPose;
		tree.wind = wind;
		Object.assign(cameraTilesDebug, nextTree.camera_tiles.debug);
		Object.assign(streamFade, nextTree.camera_tiles.stream_fade);
		Object.assign(lodTransition, nextTree.camera_tiles.lod_transition);
		Object.assign(densityMap, nextTree.camera_tiles.density_map);
		Object.assign(groundMask, nextTree.camera_tiles.ground_mask);
		Object.assign(verticalLod, nextTree.camera_tiles.vertical_lod);
		Object.assign(cameraTiles, nextTree.camera_tiles);
		cameraTiles.debug = cameraTilesDebug;
		cameraTiles.stream_fade = streamFade;
		cameraTiles.lod_transition = lodTransition;
		cameraTiles.density_map = densityMap;
		cameraTiles.ground_mask = groundMask;
		cameraTiles.vertical_lod = verticalLod;
		tree.camera_tiles = cameraTiles;
		Object.assign(islandSurface, nextTree.island_surface);
		tree.island_surface = islandSurface;
		Object.assign(interactionApplication, nextTree.interaction.application);
		Object.assign(interactionPreview, nextTree.interaction.preview);
		Object.assign(interactionPulseDebugChannels, nextTree.interaction.pulse.debug_channels);
		Object.assign(interactionPulseIslandDebugChannels, nextTree.interaction.pulse.island.debug_channels);
		Object.assign(interactionPulseIsland, nextTree.interaction.pulse.island);
		interactionPulseIsland.debug_channels = interactionPulseIslandDebugChannels;
		Object.assign(interactionPulse, nextTree.interaction.pulse);
		interactionPulse.debug_channels = interactionPulseDebugChannels;
		interactionPulse.island = interactionPulseIsland;
		Object.assign(interaction, nextTree.interaction);
		interaction.pulse = interactionPulse;
		interaction.application = interactionApplication;
		interaction.preview = interactionPreview;
		tree.interaction = interaction;
	}

	constructor(worldInput: GrassWorldInput = null) {
		super()
		// this.saveConfig();
		this.config = normalizeGrassConfig(options.Read(SUN_FLY_STORAGE_KEYS.grass, createGrassConfigDefaults()));
		this._normalizeConfig();
		const initialWorld = resolveGrassWorldContext(worldInput);
		if (initialWorld.worldField) {
			this.authoredSchematicSource.setWorldContext(initialWorld);
		}
		Object.assign(this._islandSurfaceRuntimeConfig, this.config.tree.island_surface);
		// Persist normalized/back-filled per-chunk settings immediately. Раньше
		// миграция жила только в памяти до первого ручного GUI change.
		options.Set(SUN_FLY_STORAGE_KEYS.grass, this.config);
		this._lodTransitionCurveTexture.minFilter = LinearFilter;
		this._lodTransitionCurveTexture.magFilter = LinearFilter;
		this._lodTransitionCurveTexture.generateMipmaps = false;
		this._lodTransitionCurveTexture.name = "grass_lod_transition_curve";
		this._syncLodTransitionCurveTexture();
		this._interactionField = new GrassInteractionField(this);
		this._debugGizmoAdapter = new GrassDebugGizmoAdapter(
			this.config,
			(active) => this._interactionField.setSharedDebugGizmoActive(active),
		);
		this.debugGizmoProvider = this._debugGizmoAdapter.provider;
		this.worldLayerSnapshotProviders = [
			this._groundWorldLayerAdapter,
			this._islandWorldLayerAdapter,
		];
		this._pulsePropagationField = new GrassPulsePropagationField();
		this.add(this._chunkTrace);
	}

	private _syncLodTransitionCurveTexture() {
		const curve = this.config.tree.camera_tiles.lod_transition.curve;
		const unchanged = this._lodTransitionCurveInitialized
			&& Math.abs(curve[0] - this._lodTransitionCurveState[0]) <= 0.0000001
			&& Math.abs(curve[1] - this._lodTransitionCurveState[1]) <= 0.0000001
			&& Math.abs(curve[2] - this._lodTransitionCurveState[2]) <= 0.0000001
			&& Math.abs(curve[3] - this._lodTransitionCurveState[3]) <= 0.0000001;
		if (unchanged) return;
		for (let index = 0; index < 4; index++) this._lodTransitionCurveState[index] = curve[index];
		this._lodTransitionCurveInitialized = true;
		for (let index = 0; index < GRASS_LOD_CURVE_SAMPLES; index++) {
			const value = Math.round(evalCurve(curve, index / (GRASS_LOD_CURVE_SAMPLES - 1)) * 255);
			const offset = index * 4;
			this._lodTransitionCurveData[offset] = value;
			this._lodTransitionCurveData[offset + 1] = value;
			this._lodTransitionCurveData[offset + 2] = value;
			this._lodTransitionCurveData[offset + 3] = 255;
		}
		this._lodTransitionCurveTexture.needsUpdate = true;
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
	private _surfaceLayoutGuiFolder: FolderApi | null = null;
	private _localChunkLayoutGuiFolder: FolderApi | null = null;
	/** null до первого update: порт мира ещё не приходил. */
	private _lastWorldAttached: boolean | null = null;
	private _chunkLayerControl: ChunkLayerControl | null = null;
	/** Read-only descriptor стадий Representation для Chunk Folder и карты. */
	readonly chunkRepresentationProvider = new GrassChunkRepresentationAdapter({
		isEnabled: () => this.config.tree.enabled !== false,
		isWorldAttached: () => this._lastWorldAttached === true,
		isSchematicSourceAvailable: () => (
			this._lastWorldAttached === true && this._cameraTileRenderer != null
		),
		getSchematicSourceUnavailableReason: () => this._lastWorldAttached === true
			? "GrassDensityField is unavailable until Camera Tiles have published a frame"
			: GRASS_STATIC_WORLD_CONTEXT.unavailableReason ?? "Grass world port is not attached",
		sampleSchematicDensity: (fieldX, fieldZ, chunkWorld) => (
			this._cameraTileRenderer?.sampleDensityMapAtField(
				fieldX,
				fieldZ,
				chunkWorld,
				this.config.tree.camera_tiles.density_map,
				this._densityMapPeriod,
			) ?? 0
		),
		isExperimentalLayout: () => this.config.tree.camera_tiles.experimental_enabled === true,
		isTileRendererActive: () => this._cameraTileRenderer != null,
		getAcceptedInstanceCount: () => this._cameraTileMonitor.instances,
		getSubmittedInstanceCount: () => this._cameraTileMonitor.visible_instances,
		getNearPerChunk: () => this.config.tree.camera_tiles.near_per_chunk,
		getMidPerChunk: () => this.config.tree.camera_tiles.mid_per_chunk,
		getFarPerChunk: () => this.config.tree.camera_tiles.far_per_chunk,
		getTopologyRevision: () => this._cameraTileMonitor.rebuilds,
	});
	/** Owner-authored density source; independent from production Enable/records. */
	readonly authoredSchematicSource = new GrassAuthoredSchematicSource(() => this.config);
	private readonly _chunkTrace = new ChunkLayerTraceView("GrassChunkLayoutTrace");
	private _grassMesh: Mesh | null = null;
	private _cameraTileRenderer: GrassCameraTileRenderer | null = null;
	private _islandGrassRenderer: IslandGrassRenderer | null = null;
	private _spawnWidth = 100;
	private _centerSpawnWidth = 100;
	private _layoutKey = "";
	private _interactionField: GrassInteractionField;
	private readonly _groundWorldLayerAdapter = new GrassGroundWorldLayerAdapter();
	private readonly _islandWorldLayerAdapter = new GrassIslandWorldLayerAdapter();
	private readonly _debugGizmoAdapter: GrassDebugGizmoAdapter;
	private _pulsePropagationField: GrassPulsePropagationField;
	private _pulseSpreadMaskWorldField: GrassWorldFieldPort | null = null;
	private _pulseSpreadMaskChunkWorld = 1;
	private readonly _samplePulseSpreadMask = (fieldX: number, fieldZ: number) => {
		if (!this._pulseSpreadMaskWorldField) return 0;
		return this._sampleEffectiveGrassDensityAtField(
			this._pulseSpreadMaskWorldField,
			fieldX,
			fieldZ,
			this._pulseSpreadMaskChunkWorld,
		);
	};
	private _interactionShapeInfoFolder: FolderApi | null = null;
	private readonly _renderLayoutGuiSyncers: Array<() => void> = [];
	private readonly _disposeQuickControlTargets: Array<() => void> = [];
	private _islandSurfaceQuickTargetRegistered = false;
	private readonly _islandSurfaceRuntimeConfig: GrassIslandSurfaceConfig = {
		...createGrassConfigDefaults().tree.island_surface,
	};
	private _islandSurfaceApplyTimer: ReturnType<typeof setTimeout> | null = null;
	private _renderLayoutEditing = false;
	private _renderLayoutApplyTimer: ReturnType<typeof setTimeout> | null = null;
	private _stableRenderLayout: StableGrassRenderLayout | null = null;
	private _legacyRebuilds = 0;
	private _densityMapPeriod = 0;
	private _windPhase = 0;
	private _ambientPulseTime = 0;
	private readonly _lodTransitionCurveData = new Uint8Array(GRASS_LOD_CURVE_SAMPLES * 4);
	private readonly _lodTransitionCurveTexture = new DataTexture(
		this._lodTransitionCurveData,
		GRASS_LOD_CURVE_SAMPLES,
		1,
		RGBAFormat,
	);
	private readonly _lodTransitionCurveState = new Float64Array(4);
	private _lodTransitionCurveInitialized = false;
	/** Вертикальная политика: стабильный tier + плавный вес детализации. */
	private _verticalLodTier: SurfaceVerticalLod = "near";
	private _verticalDetail = 1;
	private readonly _verticalCameraPosition = new Vector3();
	/** Переиспользуемые рамки Y-границ для planned trace (без аллокаций). */
	private readonly _verticalTraceLevels = [
		{ id: "near_end", height: 0, color: GRASS_CAMERA_TILES_DEBUG_COLORS.near, alpha: 0.85 },
		{ id: "fit_end", height: 0, color: GRASS_CAMERA_TILES_DEBUG_COLORS.mid, alpha: 0.6 },
		{ id: "far_end", height: 0, color: GRASS_CAMERA_TILES_DEBUG_COLORS.far, alpha: 0.35 },
	];
	private readonly _emptyVerticalTraceLevels: typeof this._verticalTraceLevels = [];
	private _windStateInitialized = false;
	private _smoothedWindDirectionRad = Math.PI * 0.25;
	private _smoothedWindSpeed = 0;
	private _smoothedWindStrength = 0;
	private _smoothedWindWaveScale = 1;
	private readonly _windSamplePosition = new Vector3();
	private readonly _resolvedWindState: GrassResolvedWindState = {
		directionToDeg: 45,
		horizontalSpeed: 0,
		worldHorizontalSpeed: 0,
	};
	private readonly _surfaceWindSyncState: GrassSurfaceWindSyncState = {
		directionDeg: 45,
		speed: 0,
		bendStrength: 0,
		waveScale: 1,
	};
	private readonly _windMonitor = {
		source: "Local",
		pose_mode: "Legacy direct bend",
		direction_deg: 45,
		physical_speed: 0,
		wind_load: 0,
		equilibrium_deg: 0,
		bend_strength: 0,
		phase: 0,
	};
	private _cameraTileMonitor = {
		mode: "Center / Outer",
		layout_mode: "Center / Outer",
		renderer_mode: "Legacy full window",
		layout_state: "stable",
		chunk_world: 0,
		near_chunks: 0,
		mid_chunks: 0,
		far_chunks: 0,
		tiles: 0,
		visible_tiles: 0,
		instances: 0,
		requested_instances: 0,
		budget_cap: GRASS_TOTAL_INSTANCE_MAX,
		budget_limited: "no",
		root_layout: "legacy random",
		transition_blend_ch: 0,
		transition_blend_world: 0,
		visible_instances: 0,
		center_tiles: 0,
		outer_tiles: 0,
		near_tiles: 0,
		mid_tiles: 0,
		far_tiles: 0,
		near_instances: 0,
		mid_instances: 0,
		far_instances: 0,
		near_tile_range: "0..0",
		mid_tile_range: "0..0",
		far_tile_range: "0..0",
		visible_near_tiles: 0,
		visible_mid_tiles: 0,
		visible_far_tiles: 0,
		visible_near_instances: 0,
		visible_mid_instances: 0,
		visible_far_instances: 0,
		rebuilds: 0,
		stream_updates: 0,
		stream_active: 0,
		stream_k: 1,
		vertical_lod: "Off",
		altitude_cells: 0,
		vertical_detail: 1,
		island_grass_records: 0,
		island_grass_visible_records: 0,
		island_grass_instances: 0,
		island_grass_resident_instances: 0,
		island_grass_visible_instances: 0,
		island_grass_requested_instances: 0,
		island_grass_rebuilds: 0,
		island_grass_budget_limited: "no",
		island_grass_buffer_kb: 0,
	};
	private _islandGrassMonitor = {
		records: 0,
		visible_records: 0,
		instances: 0,
		resident_instances: 0,
		visible_instances: 0,
		requested_instances: 0,
		rebuilds: 0,
		budget_limited: "no",
		buffer_kb: 0,
	};

	applyChunkGuiConfig() {
		if (this._renderLayoutApplyTimer !== null) {
			clearTimeout(this._renderLayoutApplyTimer);
			this._renderLayoutApplyTimer = null;
		}
		this._renderLayoutEditing = false;
		this._stableRenderLayout = null;
		this._normalizeConfig();
		Object.assign(this._islandSurfaceRuntimeConfig, this.config.tree.island_surface);
		const enabled = this.config.tree.enabled !== false;
		this.visible = enabled;
		if (this._grassMesh) {
			this._grassMesh.visible = enabled;
		}
		if (!enabled) {
			this.releaseHeavyResources();
		}
		this._syncRenderLayoutGuiModes();
		this._chunkLayerControl?.refresh();
		this.saveConfig();
		(options.gui as any)?.refresh?.();
	}

	setEnabled(enabled: boolean) {
		this.config.tree.enabled = enabled === true;
		this.applyChunkGuiConfig();
	}

	setDensityMapEnabled(enabled: boolean) {
		this.config.tree.camera_tiles.density_map.enabled = enabled === true;
		this.applyChunkGuiConfig();
	}

	setGroundMaskMode(mode: "off" | "replace" | "multiply") {
		this.config.tree.camera_tiles.ground_mask.mode = mode;
		this.applyChunkGuiConfig();
	}

	setIslandSurfaceEnabled(enabled: boolean) {
		this.config.tree.island_surface.enabled = enabled;
		this._normalizeConfig();
		Object.assign(this._islandSurfaceRuntimeConfig, this.config.tree.island_surface);
		this.saveConfig();
		this._chunkLayerControl?.refresh();
		(options.gui as any)?.refresh?.();
	}

	setWindEnabled(enabled: boolean) {
		this.applyWindPatch({ enabled }, true);
	}

	applyWindPatch(patch: GrassWindPatch, commit = true) {
		Object.assign(this.config.tree.wind, patch);
		this._normalizeConfig();
		this._syncWindGuiMode();
		if (!commit) return;
		options.Set(SUN_FLY_STORAGE_KEYS.grass, this.config);
		(this._windGuiFolder as any)?.refresh?.();
	}

	/** Навигационная цель для canonical-ссылки `Grass / Grass Wind`. */
	getWindGuiFolder() {
		return this._windGuiFolder;
	}

	getInteractionActorGuiHandle() {
		return this._interactionActorGuiFolder
			? { folder: this._interactionActorGuiFolder, ancestors: [...this._interactionActorGuiAncestors] }
			: null;
	}

	/** Каноническая Grass-owned Folder переноса энергии для cross-owner ссылок `↗`. */
	get energyTransferGuiHandle() {
		return this._energyTransferGuiHandle;
	}

	/** Точная локальная подпапка `Grass on Islands` внутри `Chunks · Grass`. */
	get islandSurfaceGuiHandle() {
		return this._islandSurfaceGuiHandle;
	}

	private _findEnergyTarget(request: GrassEnergyTargetRequest, out: GrassEnergyTarget) {
		if (this.config.tree.enabled === false
			|| !this._cameraTileRenderer?.findEnergyTarget(request, out)) {
			return false;
		}
		this._applyEnergyTargetTransfer(out);
		return true;
	}

	private _resolveEnergyTarget(handle: GrassEnergyTargetHandle, out: GrassEnergyTarget) {
		if (this.config.tree.enabled === false
			|| !this._cameraTileRenderer?.resolveEnergyTarget(handle, out)) {
			return false;
		}
		this._applyEnergyTargetTransfer(out);
		return true;
	}

	private _applyEnergyTargetTransfer(out: GrassEnergyTarget) {
		const transfer = this.config.tree.energy_transfer;
		out.transferDurationSeconds = transfer.duration;
		out.bladeFlow = transfer.flow;
		out.meetAt = transfer.meet_at;
		// CameraTileRenderer возвращает production-root через прежний `position`.
		// Порт публикует три caller-owned Vector3; аллокаций на target query нет.
		out.rootPosition.copy(out.position);
		out.tipPosition.copy(out.rootPosition);
		out.tipPosition.y += Math.max(0, this.config.tree.h);
		// Первый production target остаётся статической точкой вдоль blade. Точный
		// wind/contact-bent tip будет общим GLSL helper на следующем этапе.
		const bladePoint = transfer.flow === "meet" ? transfer.meet_at : 1;
		out.position.copy(out.rootPosition).lerp(out.tipPosition, bladePoint);
	}

	/** Host сообщает, способен ли он потреблять asset-free schematic density. */
	setGrassSchematicHostAvailability(available: boolean, unavailableReason = "") {
		this.chunkRepresentationProvider.setSchematicHostAvailability(available, unavailableReason);
		this._chunkLayerControl?.refresh();
	}

	applyQuickLayoutPatch(patch: GrassQuickLayoutPatch, commit = true) {
		if (!commit) return;
		const tree = this.config.tree;
		const tiles = tree.camera_tiles;
		const density = tiles.density_map;
		if (patch.densityQuality !== undefined) density.samples_per_chunk = patch.densityQuality;
		if (patch.densityCoverage !== undefined) density.coverage = patch.densityCoverage;
		if (patch.densitySoftness !== undefined) density.softness = patch.densitySoftness;
		if (patch.nearWindow !== undefined) tree.ch_size_c = patch.nearWindow;
		if (patch.midWindow !== undefined) tiles.mid_ch_size = patch.midWindow;
		if (patch.farWindow !== undefined) tree.ch_size = patch.farWindow;
		if (patch.nearPerChunk !== undefined) tiles.near_per_chunk = patch.nearPerChunk;
		if (patch.midPerChunk !== undefined) tiles.mid_per_chunk = patch.midPerChunk;
		if (patch.farPerChunk !== undefined) tiles.far_per_chunk = patch.farPerChunk;

		if (patch.nearWindow !== undefined) this._applyRenderLayoutWindowChange("near");
		else if (patch.midWindow !== undefined) this._applyRenderLayoutWindowChange("mid");
		else if (patch.farWindow !== undefined) this._applyRenderLayoutWindowChange("far");
		else this.applyChunkGuiConfig();
	}

	applyQuickVisualPatch(patch: GrassQuickVisualPatch, commit = true) {
		const tree = this.config.tree;
		const sizeChanged = patch.bladeWidth !== undefined || patch.bladeHeight !== undefined;
		if (patch.bladeWidth !== undefined) tree.w = patch.bladeWidth;
		if (patch.bladeHeight !== undefined) tree.h = patch.bladeHeight;
		if (patch.fill !== undefined) tree.fill = patch.fill;
		if (patch.bottomColor !== undefined) tree.color_b = patch.bottomColor;
		if (patch.topColor !== undefined) tree.color_t = patch.topColor;
		if (patch.outlineEnabled !== undefined) tree.outline.enabled = patch.outlineEnabled;
		if (patch.outlineWidth !== undefined) tree.outline.width = patch.outlineWidth;
		if (patch.outlineColor !== undefined) tree.outline.color = patch.outlineColor;
		if (patch.outlineGlowColor !== undefined) tree.outline.glowColor = patch.outlineGlowColor;
		if (patch.pulseEnabled !== undefined) tree.animation.enabled = patch.pulseEnabled;
		if (patch.windGlowEnabled !== undefined) tree.wind_glow.enabled = patch.windGlowEnabled;
		this._normalizeConfig();
		if (sizeChanged) this.changeSizeWeed();
		if (!commit) return;
		options.Set(SUN_FLY_STORAGE_KEYS.grass, this.config);
		(options.gui as any)?.refresh?.();
	}

	applyQuickInteractionPatch(patch: GrassQuickInteractionPatch, commit = true) {
		const pulse = this.config.tree.interaction.pulse;
		const island = pulse.island;
		if (patch.pressurePulseEnabled !== undefined) pulse.enabled = patch.pressurePulseEnabled;
		if (patch.pressurePulseMix !== undefined) pulse.mix = patch.pressurePulseMix;
		if (patch.islandInfluenceEnabled !== undefined) island.enabled = patch.islandInfluenceEnabled;
		if (patch.islandInfluenceRadius !== undefined) island.radius = patch.islandInfluenceRadius;
		if (patch.islandInfluenceSpeed !== undefined) island.speed = patch.islandInfluenceSpeed;
		if (patch.islandInfluenceMix !== undefined) island.mix = patch.islandInfluenceMix;
		this._normalizeConfig();
		if (!island.enabled) this._pulsePropagationField.reset();
		if (!commit) return;
		options.Set(SUN_FLY_STORAGE_KEYS.grass, this.config);
		(options.gui as any)?.refresh?.();
	}

	private _registerQuickControlTarget(
		id: GrassGuiTargetId,
		ancestors: FolderApi[],
		target: any,
	) {
		const dispose = this._guiTargetRegistrar?.(id, {
			ancestors: [...this._guiAncestors, ...ancestors],
			target,
		});
		if (typeof dispose === "function") this._disposeQuickControlTargets.push(dispose);
	}

	private _applyHeavyRenderLayoutChange(
		ev: { last?: boolean } | undefined,
		apply: () => void = () => this.applyChunkGuiConfig(),
	) {
		// Tweakpane пишет промежуточное значение прямо в config. Runtime пока
		// продолжает использовать последний стабильный layout и не создаёт
		// новую пачку typed arrays на каждом пикселе drag-а.
		this._renderLayoutEditing = true;
		if (this._renderLayoutApplyTimer !== null) {
			clearTimeout(this._renderLayoutApplyTimer);
			this._renderLayoutApplyTimer = null;
		}
		// Нельзя полагаться только на last=true: NumberText/drag может потерять
		// финальное событие при blur, fold или синхронизации второй GUI-копии.
		// Поэтому любое последнее по времени событие становится commit после
		// короткой паузы, а продолжающийся drag просто переносит этот commit.
		this._renderLayoutApplyTimer = setTimeout(() => {
			this._renderLayoutApplyTimer = null;
			this._renderLayoutEditing = false;
			apply();
		}, ev?.last === false ? 220 : 140);
	}

	private _saveRenderMaterialChange(ev?: { last?: boolean }) {
		if (ev?.last === false) return;
		this._normalizeConfig();
		this.saveConfig();
		(options.gui as any)?.refresh?.();
	}

	private _scheduleIslandSurfaceApply(event?: { last?: boolean }) {
		if (this._islandSurfaceApplyTimer !== null) {
			clearTimeout(this._islandSurfaceApplyTimer);
			this._islandSurfaceApplyTimer = null;
		}
		if (event?.last !== false) {
			this._commitIslandSurfaceConfig();
			return;
		}
		// Number drag/wheel may not deliver a final event after blur. Keep the old
		// runtime layout during editing and commit only the last value once.
		this._islandSurfaceApplyTimer = setTimeout(() => {
			this._islandSurfaceApplyTimer = null;
			this._commitIslandSurfaceConfig();
		}, 220);
	}

	private _commitIslandSurfaceConfig() {
		this._normalizeConfig();
		Object.assign(this._islandSurfaceRuntimeConfig, this.config.tree.island_surface);
		this.saveConfig();
		this._chunkLayerControl?.refresh();
		(options.gui as any)?.refresh?.();
	}

	private _syncRenderLayoutGuiModes() {
		this._renderLayoutGuiSyncers.forEach(sync => sync());
	}

	private _applyRenderLayoutWindowChange(changed: "near" | "mid" | "far") {
		let near = normalizeChSize(this.config.tree.ch_size_c, 1);
		let mid = normalizeChSize(this.config.tree.camera_tiles.mid_ch_size, near);
		let far = normalizeChSize(this.config.tree.ch_size, mid);

		if (changed === "near") {
			if (near > mid) mid = near;
			if (mid > far) far = mid;
		} else if (changed === "mid") {
			if (mid < near) near = mid;
			if (mid > far) far = mid;
		} else {
			if (far < mid) mid = far;
			if (mid < near) near = mid;
		}

		this.config.tree.ch_size_c = near;
		this.config.tree.camera_tiles.mid_ch_size = mid;
		this.config.tree.ch_size = far;
		this.applyChunkGuiConfig();
	}

	get surfaceLayoutGuiFolder() {
		return this._surfaceLayoutGuiFolder;
	}

	get localChunkLayoutGuiFolder() {
		return this._localChunkLayoutGuiFolder;
	}

	addDistributionGui(folder: FolderApi) {
		addConfigDescriptionList({ folder, expanded: false, items: GRASS_DISTRIBUTION_INFO });
		const densityFolder = folder.addFolder({ title: "Density Map", expanded: false });
		addConfigDescriptionList({ folder: densityFolder, expanded: false, items: GRASS_DENSITY_MAP_INFO });
		addConfigResetButton({
			folder: densityFolder,
			target: this.config.tree.camera_tiles.density_map as unknown as Record<string, any>,
			getDefaults: () => normalizeGrassConfig(createGrassConfigDefaults()).tree.camera_tiles.density_map,
			onReset: () => this.applyChunkGuiConfig(),
			tooltip: "Reset Grass density map",
		});
		// Подписи одинаковых полей как у Trees/Morph (Единообразие owner-групп).
		const densityBindings = [
			densityFolder.addInput(this.config.tree.camera_tiles.density_map, "enabled", { label: "enabled" }).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev)),
			densityFolder.addInput(this.config.tree.camera_tiles.density_map, "samples_per_chunk", { label: "quality", options: GRASS_DENSITY_QUALITY_OPTIONS }).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev)),
			densityFolder.addInput(this.config.tree.camera_tiles.density_map, "scale_ch", { label: "patch size, chunks", min: 0.25, max: 32, step: 0.05 }).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev)),
			densityFolder.addInput(this.config.tree.camera_tiles.density_map, "coverage", { label: "coverage", min: 0, max: 1, step: 0.01 }).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev)),
			densityFolder.addInput(this.config.tree.camera_tiles.density_map, "softness", { label: "edge softness", min: 0.01, max: 0.5, step: 0.01 }).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev)),
			densityFolder.addInput(this.config.tree.camera_tiles.density_map, "seed", { label: "Density Seed", min: 0, max: 9999, step: 1 }).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev)),
		];
		addConfigEnableToggle({
			folder: densityFolder,
			getEnabled: () => this.config.tree.camera_tiles.density_map.enabled === true,
			setEnabled: (enabled) => this.setDensityMapEnabled(enabled),
			tooltip: "Включает density-map, которая определяет заполнение травой внутри активных чанков",
			sourceBinding: densityBindings[0],
		});

		addConfigSectionBlade({
			folder,
			title: "Ground Height Mask",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_GROUND_MASK_INFO },
			reset: {
				target: this.config.tree.camera_tiles.ground_mask as unknown as Record<string, any>,
				getDefaults: () => normalizeGrassConfig(createGrassConfigDefaults()).tree.camera_tiles.ground_mask,
				onReset: () => this.applyChunkGuiConfig(),
			},
		});
		const groundMaskBinding = folder.addInput(this.config.tree.camera_tiles.ground_mask, "mode", {
			label: "mode",
			options: { Off: "off", "Height only": "replace", "Height × Density": "multiply" },
		}).on("change", (ev) => this._applyHeavyRenderLayoutChange(ev));

		// Camera Tiles и Organic Roots всегда включены (normalize форсирует),
		// поэтому Density-поля больше не дизейблятся по режиму.
		if (this._guiFolder) {
			const rootAncestors = [this._guiFolder, folder];
			const densityAncestors = [...rootAncestors, densityFolder];
			this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassDensity, densityAncestors, densityBindings[0]);
			this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassDensityQuality, densityAncestors, densityBindings[1]);
			this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassDensityCoverage, densityAncestors, densityBindings[3]);
			this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassDensitySoftness, densityAncestors, densityBindings[4]);
			this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassGroundMask, rootAncestors, groundMaskBinding);
		}
		return folder;
	}

	getChunkLayerControl() {
		if (this._chunkLayerControl) return this._chunkLayerControl;
		const tree = this.config.tree;
		const tiles = tree.camera_tiles;
		const interaction = tree.interaction;
		const islandSurface = tree.island_surface;
		const applyWindow = (band: "near" | "mid" | "far") => (event?: { last?: boolean }) => {
			this._applyHeavyRenderLayoutChange(event, () => this._applyRenderLayoutWindowChange(band));
		};
		const heavy = (event?: { last?: boolean }) => this._applyHeavyRenderLayoutChange(event);
		const material = (event?: { last?: boolean }) => this._saveRenderMaterialChange(event);
		const interactionStorage = () => {
			this._normalizeConfig();
			this.saveConfig();
			this._chunkLayerControl?.refresh();
			(options.gui as any)?.refresh?.();
		};
		const islandSurfaceStorage = (event?: { last?: boolean }) => {
			this._scheduleIslandSurfaceApply(event);
		};
		this._chunkLayerControl = new ChunkLayerControl({
			id: "grass",
			title: "Grass Chunks",
			tabTitle: "Grass",
			accent: GRASS_GUI.accent,
			distributionSource: "Density Map × Ground Height Mask",
				enabled: {
					id: "enabled", label: "Grass Layer",
				model: tree as unknown as Record<string, any>, key: "enabled", kind: "boolean",
				onChange: () => this.applyChunkGuiConfig(), quick: true,
			},
			info: [...GRASS_CAMERA_TILES_INFO],
			monitors: {
				model: this._cameraTileMonitor,
				items: [...GRASS_CAMERA_TILES_MONITORS],
			},
			debug: {
				model: tiles.debug as unknown as Record<string, any>, key: "enabled",
				tooltip: "Grass chunk traces; production grass may remain disabled",
				legend: GRASS_CAMERA_TILES_DEBUG_LEGEND,
				onChange: () => this.saveConfig(),
				heightOffset: {
					id: "debug_height_offset",
						label: "Trace Height Offset, world",
					model: tiles.debug as unknown as Record<string, any>,
					key: "height_offset",
					min: -20,
					max: 20,
					step: 0.05,
					onChange: () => this.saveConfig(),
				},
			},
			reset: {
				target: tree as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = normalizeGrassConfig(createGrassConfigDefaults()).tree;
					return {
						ch_size: defaults.ch_size,
						ch_size_c: defaults.ch_size_c,
						camera_tiles: {
							experimental_enabled: defaults.camera_tiles.experimental_enabled,
							mid_ch_size: defaults.camera_tiles.mid_ch_size,
							near_per_chunk: defaults.camera_tiles.near_per_chunk,
							mid_per_chunk: defaults.camera_tiles.mid_per_chunk,
							far_per_chunk: defaults.camera_tiles.far_per_chunk,
							transition_blend_ch: defaults.camera_tiles.transition_blend_ch,
							edge_fade_ch: defaults.camera_tiles.edge_fade_ch,
							stream_fade: defaults.camera_tiles.stream_fade,
							lod_transition: defaults.camera_tiles.lod_transition,
							vertical_lod: { ...defaults.camera_tiles.vertical_lod },
							debug: defaults.camera_tiles.debug,
						},
						island_surface: { ...defaults.island_surface },
						interaction: {
							ch_size: defaults.interaction.ch_size,
							resolution: defaults.interaction.resolution,
						},
						border_blend: defaults.border_blend,
					};
				},
				onReset: () => this.applyChunkGuiConfig(),
				tooltip: "Reset Grass chunk layout (Сбросить чанки травы)",
			},
				bands: [
					{ band: "near", title: "Near", min: 1, max: 31, getOuterWindow: () => tree.ch_size_c, setOuterWindow: value => { tree.ch_size_c = value; }, disabled: () => !tiles.experimental_enabled, onChange: applyWindow("near") },
					{ band: "mid", title: "Mid", min: 1, max: 31, getOuterWindow: () => tiles.mid_ch_size, setOuterWindow: value => { tiles.mid_ch_size = value; }, disabled: () => !tiles.experimental_enabled, onChange: applyWindow("mid") },
					{ band: "far", title: "Far", min: 1, max: 31, getOuterWindow: () => tree.ch_size, setOuterWindow: value => { tree.ch_size = value; }, disabled: () => !tiles.experimental_enabled, onChange: applyWindow("far") },
			],
			sections: [
				{
					// Вертикаль по общему SurfaceVerticalLodPolicy: только вес
					// детализации и off-гейт, без rebuild — onChange дешёвый.
					id: "vertical_lod",
					title: "Vertical LOD (Вертикаль)",
					info: GRASS_CHUNK_VERTICAL_INFO,
					reset: {
						target: tiles.vertical_lod as unknown as Record<string, any>,
						getDefaults: () => ({ ...createGrassConfigDefaults().tree.camera_tiles.vertical_lod }),
						onReset: material,
						tooltip: "Reset Grass vertical LOD",
					},
					fields: [
						{ id: "vertical_enabled", label: "Enabled", model: tiles.vertical_lod as unknown as Record<string, any>, key: "enabled", kind: "boolean", onChange: material, quick: true },
						// Пороги — только целые клетки, шаг 1 (Единообразие owner-групп).
						{ id: "vertical_near_end", label: "near end, cells", model: tiles.vertical_lod as unknown as Record<string, any>, key: "near_end_cells", min: 0, max: 64, step: 1, onChange: material },
						{ id: "vertical_fit_end", label: "fit end, cells", model: tiles.vertical_lod as unknown as Record<string, any>, key: "fit_end_cells", min: 0, max: 128, step: 1, onChange: material },
						{ id: "vertical_far_end", label: "far end, cells", model: tiles.vertical_lod as unknown as Record<string, any>, key: "far_end_cells", min: 0, max: 256, step: 1, onChange: material },
						{ id: "vertical_hysteresis", label: "hysteresis, cells", model: tiles.vertical_lod as unknown as Record<string, any>, key: "hysteresis_cells", min: 0, max: 4, step: 0.05, onChange: material },
						{ id: "vertical_smoothing", label: "smoothing, s", model: tiles.vertical_lod as unknown as Record<string, any>, key: "smoothing_s", min: 0, max: 5, step: 0.05, onChange: material },
					],
				},
				{
					id: "mode", title: "Distribution / Generation (Распределение / Генерация)",
					info: GRASS_CHUNK_LAYOUT_MODE_INFO,
					reset: {
						target: tiles as unknown as Record<string, any>,
						getDefaults: () => {
							const defaults = createGrassConfigDefaults().tree.camera_tiles;
							return {
								experimental_enabled: defaults.experimental_enabled,
							};
						},
						onReset: () => this.applyChunkGuiConfig(),
						tooltip: "Reset Grass layout mode",
					},
					// Camera Tiles (frustum-инвариант канона) и Organic Roots
					// (canonical identity) всегда включены — приёмка 2026-07-21,
					// переключателей нет; normalize форсирует оба ключа.
					fields: [
						{ id: "experimental", label: "N / M / F Layout", model: tiles as unknown as Record<string, any>, key: "experimental_enabled", kind: "boolean", onChange: () => this.applyChunkGuiConfig(), quick: true },
					],
				},
					{
						id: "island_surface",
						title: "Grass on Islands",
						info: GRASS_ISLAND_SURFACE_INFO,
						monitors: {
							model: this._cameraTileMonitor,
							items: GRASS_ISLAND_SURFACE_MONITORS,
						},
						headerEnableFieldId: "island_grass_enabled",
						reset: {
							target: islandSurface as unknown as Record<string, any>,
							getDefaults: () => ({
								...normalizeGrassConfig(createGrassConfigDefaults()).tree.island_surface,
							}),
							onReset: () => this._commitIslandSurfaceConfig(),
							tooltip: "Reset Grass on Islands",
						},
						fields: [
							{ id: "island_grass_enabled", label: "Enabled", model: islandSurface as unknown as Record<string, any>, key: "enabled", kind: "boolean", onChange: islandSurfaceStorage, quick: true },
							{ id: "island_use_density_map", label: "Grass Density Map", model: islandSurface as unknown as Record<string, any>, key: "use_density_map", kind: "boolean", onChange: islandSurfaceStorage },
							{ id: "island_interaction_enabled", label: "Direct Contact", model: islandSurface as unknown as Record<string, any>, key: "interaction_enabled", kind: "boolean", onChange: islandSurfaceStorage },
							{ id: "island_density_scale", label: "Density Scale", model: islandSurface as unknown as Record<string, any>, key: "density_scale", min: 0, max: 2, step: 0.01, onChange: islandSurfaceStorage, quick: true },
							{ id: "island_edge_inset", label: "Edge Inset", model: islandSurface as unknown as Record<string, any>, key: "edge_inset", min: 0, max: 0.45, step: 0.01, onChange: islandSurfaceStorage },
							{ id: "island_max_instances", label: "Max Instances", model: islandSurface as unknown as Record<string, any>, key: "max_instances", min: 0, max: 100_000, step: 100, onChange: islandSurfaceStorage, quick: true },
						],
					},
					{
						id: "population", title: "Quality (Качество)",
						info: GRASS_CHUNK_POPULATION_INFO,
						reset: {
							target: tiles as unknown as Record<string, any>,
							getDefaults: () => {
								const defaults = createGrassConfigDefaults().tree.camera_tiles;
								return {
									near_per_chunk: defaults.near_per_chunk,
									mid_per_chunk: defaults.mid_per_chunk,
									far_per_chunk: defaults.far_per_chunk,
								};
							},
							onReset: () => this.applyChunkGuiConfig(),
							tooltip: "Reset Grass population",
						},
						fields: [
						{ id: "near_per_chunk", label: "Near / Chunk", model: tiles as unknown as Record<string, any>, key: "near_per_chunk", min: 0, max: GRASS_PER_CHUNK_MAX, step: 1, onChange: heavy, quick: true },
						{ id: "mid_per_chunk", label: "Mid / Chunk", model: tiles as unknown as Record<string, any>, key: "mid_per_chunk", min: 0, max: GRASS_PER_CHUNK_MAX, step: 1, onChange: heavy, quick: true },
						{ id: "far_per_chunk", label: "Far / Chunk", model: tiles as unknown as Record<string, any>, key: "far_per_chunk", min: 0, max: GRASS_PER_CHUNK_MAX, step: 1, disabled: () => !tiles.experimental_enabled, onChange: heavy, quick: true },
						],
					},
				{
					id: "stream_transition", title: "Edge Transition (Переход края)",
					info: GRASS_CHUNK_STREAM_INFO,
					reset: {
						target: tiles.stream_fade as unknown as Record<string, any>,
						getDefaults: () => ({ ...createGrassConfigDefaults().tree.camera_tiles.stream_fade }),
						onReset: () => this.applyChunkGuiConfig(),
						tooltip: "Reset Grass streaming edge",
					},
					fields: [
						{ id: "stream_mode", label: "Driver", model: tiles.stream_fade as unknown as Record<string, any>, key: "mode", kind: "select", options: { Time: "time", Depth: "depth", Hybrid: "hybrid" }, onChange: material, quick: true },
						{ id: "stream_time", label: "Time, s", model: tiles.stream_fade as unknown as Record<string, any>, key: "time", min: 0, max: 10, step: 0.01, onChange: material, quick: true },
						{ id: "stream_depth", label: "Depth, ch", model: tiles.stream_fade as unknown as Record<string, any>, key: "depth_ch", min: 0, max: 8, step: 0.05, onChange: material, quick: true },
					], curves: [
						{ id: "stream_curve", model: tiles.stream_fade as unknown as Record<string, any>, presetKey: "curve_preset", curveKey: "curve", labelPreset: "curve", labelCurve: "curve4", onChange: () => material({ last: true }) },
					],
				},
				{
					id: "lod_transition", title: "LOD Density Transition", advanced: true,
					info: GRASS_CHUNK_LOD_TRANSITION_INFO,
					reset: {
						target: tiles as unknown as Record<string, any>,
						getDefaults: () => {
							const defaults = createGrassConfigDefaults().tree.camera_tiles;
							return {
								transition_blend_ch: defaults.transition_blend_ch,
								edge_fade_ch: defaults.edge_fade_ch,
								lod_transition: { ...defaults.lod_transition },
							};
						},
						onReset: () => this.applyChunkGuiConfig(),
						tooltip: "Reset Grass LOD transition",
					},
					fields: [
						{ id: "transition_blend", label: "Blend, ch", model: tiles as unknown as Record<string, any>, key: "transition_blend_ch", min: 0, max: 3, step: 0.05, onChange: material, quick: true },
						{ id: "edge_fade", label: "Outer Edge Fade, ch", model: tiles as unknown as Record<string, any>, key: "edge_fade_ch", min: 0, max: 8, step: 0.05, onChange: material, quick: true },
					], curves: [
						{ id: "lod_curve", model: tiles.lod_transition as unknown as Record<string, any>, presetKey: "curve_preset", curveKey: "curve", labelPreset: "curve", labelCurve: "curve4", onChange: () => material({ last: true }) },
					],
				},
				{
					id: "interaction_storage",
					title: "Interaction Atlas",
					advanced: true,
					info: GRASS_CHUNK_INTERACTION_ATLAS_INFO,
					reset: {
						target: interaction as unknown as Record<string, any>,
						getDefaults: () => {
							const defaults = createGrassConfigDefaults().tree.interaction;
							return {
								ch_size: defaults.ch_size,
								resolution: defaults.resolution,
							};
						},
						onReset: interactionStorage,
						tooltip: "Reset Interaction Atlas",
					},
					// Сборка атласа всегда инкрементальная (Dirty Chunks) — приёмка
					// A/B пройдена, переключателя нет.
					fields: [
						{ id: "interaction_window", label: "Trail Window, ch", model: interaction as unknown as Record<string, any>, key: "ch_size", min: GRASS_TRAIL_LIMITS.ch_size.min, max: GRASS_TRAIL_LIMITS.ch_size.max, step: GRASS_TRAIL_LIMITS.ch_size.step, onChange: interactionStorage },
						{ id: "interaction_resolution", label: "Atlas Resolution", model: interaction as unknown as Record<string, any>, key: "resolution", min: GRASS_TRAIL_LIMITS.resolution.min, max: GRASS_TRAIL_LIMITS.resolution.max, step: GRASS_TRAIL_LIMITS.resolution.step, onChange: interactionStorage },
					],
				},
				{
					// Legacy-блок Center/Outer: скрыт, пока активен новый N/M/F
					// layout (правило legacy-блоков «Единообразия owner-групп»);
					// удаляется вместе со всем legacy-путём отдельным проходом.
					id: "legacy_transition", title: "Legacy Edge", advanced: true,
					foldable: true,
					visible: () => tiles.experimental_enabled !== true,
					info: GRASS_CHUNK_LEGACY_INFO,
					reset: {
						target: tree as unknown as Record<string, any>,
						getDefaults: () => ({ border_blend: createGrassConfigDefaults().tree.border_blend }),
						onReset: () => this.applyChunkGuiConfig(),
						tooltip: "Reset legacy Grass edge",
					},
					fields: [
						{ id: "border_blend", label: "Legacy Blend", model: tree as unknown as Record<string, any>, key: "border_blend", min: 0, max: 0.5, step: 0.01, onChange: material },
					],
				},
				],
				representation: {
					getSnapshot: () => this.chunkRepresentationProvider.getChunkRepresentationSnapshot(),
					info: GRASS_CHUNK_REPRESENTATION_INFO,
				},
			});
		return this._chunkLayerControl;
	}

	addChunkLayoutGui(folder: FolderApi, registerLocalQuickTarget = false) {
		this._surfaceLayoutGuiFolder = folder;
		if (registerLocalQuickTarget) this._localChunkLayoutGuiFolder = folder;
		decorateGrassRenderLayoutFolder(folder);
		const control = this.getChunkLayerControl();
		control.mount(folder);
		if (registerLocalQuickTarget && this._guiFolder) {
			const target = control.getMountedFieldTarget("island_grass_enabled", folder);
			const islandFolder = target?.ancestors[target.ancestors.length - 1] ?? null;
			if (target && islandFolder) {
				this._islandSurfaceGuiHandle = {
					folder: islandFolder,
					ancestors: [this._guiFolder, folder, ...target.ancestors.slice(0, -1)],
					beforeReveal: () => { folder.expanded = true; },
				};
			}
			if (target && !this._islandSurfaceQuickTargetRegistered) {
				this._registerQuickControlTarget(
					GRASS_GUI_TARGETS.grassIslandSurfaceEnabled,
					[this._guiFolder, folder, ...target.ancestors],
					target.binding,
				);
				this._islandSurfaceQuickTargetRegistered = true;
			}
		}
		return folder;
	}

	initGUI(
		parentFolder: FolderApi = options.gui as unknown as FolderApi,
		ancestors: FolderApi[] = [],
		registerGuiTarget: GrassGuiTargetRegistrar | null = null,
	) {
		if (this._guiFolder) return this._guiFolder;
		this._guiTargetRegistrar = registerGuiTarget;
		this._guiAncestors = [...ancestors];
		this._disposeQuickControlTargets.splice(0).forEach((dispose) => dispose());
		this._islandSurfaceQuickTargetRegistered = false;
		this._islandSurfaceGuiHandle = null;
		this._energyTransferGuiHandle = null;
		var gui = this._guiFolder = Grass.guiFolder = parentFolder.addFolder({
			title: GRASS_GUI.folder,
			expanded: false
		});
		registerTweakpaneProjectSaveOwner(gui, {
			storageKeys: SUN_FLY_STORAGE_KEYS.grass,
		});
		const grassEnabledBinding = gui.addInput(this.config.tree, "enabled", { label: "enabled" }).on("change", () => this.applyChunkGuiConfig());
		addConfigEnableToggle({
			folder: gui,
			getEnabled: () => this.config.tree.enabled !== false,
			setEnabled: (enabled) => this.setEnabled(enabled),
			tooltip: "Включает или освобождает всю runtime-систему травы",
			sourceBinding: grassEnabledBinding,
		});
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassEnabled, [gui], grassEnabledBinding);
		addConfigDescriptionList({ folder: gui, expanded: false, items: GRASS_ROOT_INFO });
		const chunksFolder = gui.addFolder({
			title: "Chunks · Grass",
			expanded: false,
		});
		this.addChunkLayoutGui(chunksFolder, true);
		addTweakpaneCanonicalFolderToggle({
			folder: gui,
			target: chunksFolder,
			tooltip: "Показать или скрыть Chunks · Grass",
		});
		addConfigResetButton({
			folder: gui,
			target: this.config.tree as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree as unknown as Record<string, any>,
			tooltip: "Reset all Grass settings",
			onReset: () => {
				this._pulsePropagationField.reset();
				this.changeSizeWeed();
				this.applyChunkGuiConfig();
			},
		});
		const distributionFolder = gui.addFolder({
			title: "Distribution",
			expanded: false,
		});
		this.addDistributionGui(distributionFolder);

		const bladeRenderFolder = gui.addFolder({
			title: GRASS_GUI.bladeRenderFolder,
			expanded: false
		});
		addConfigDescriptionList({ folder: bladeRenderFolder, expanded: false, items: GRASS_BLADE_RENDERER_INFO });
		let syncBladeRenderMode = () => {};
		let syncVisualDepthControls = () => {};
		addConfigResetButton({
			folder: bladeRenderFolder,
			target: this.config.tree as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree;
				return {
					w: defaults.w,
					h: defaults.h,
					fill: defaults.fill,
					color_b: defaults.color_b,
					color_t: defaults.color_t,
					outline: { ...defaults.outline },
					visual_depth: {
						...defaults.visual_depth,
						height_scale: { ...defaults.visual_depth.height_scale },
						width_scale: { ...defaults.visual_depth.width_scale },
						natural_edge_density: { ...defaults.visual_depth.natural_edge_density },
					},
				};
			},
			tooltip: "Reset Blade Renderer",
				onReset: () => {
					this.changeSizeWeed();
					this.saveConfig();
					syncBladeRenderMode();
					syncVisualDepthControls();
				},
		});
		addConfigSectionBlade({
			folder: bladeRenderFolder,
			title: "Geometry",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_SHAPE_INFO },
			reset: {
				target: this.config.tree as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = createGrassConfigDefaults().tree;
					return { w: defaults.w, h: defaults.h };
				},
				tooltip: "Reset Grass blade geometry",
				onReset: () => {
					this.changeSizeWeed();
					this.saveConfig();
				},
			},
		});
		const bladeWidthInput = bladeRenderFolder.addInput(this.config.tree, "w", { label: "blade_w", min: 0, max: 0.05, step: 0.0001 }).on('change', (ev) => {
			this.saveConfig()
			this.changeSizeWeed();
		})


		const bladeHeightInput = bladeRenderFolder.addInput(this.config.tree, "h", { label: "blade_h", min: 0, max: 2, step: 0.01 }).on('change', (ev) => {
			this.saveConfig();
			this.changeSizeWeed();
		})
		const visualDepthFolder = bladeRenderFolder.addFolder({
			title: "Visual Depth",
			expanded: false,
		});
		addConfigDescriptionList({
			folder: visualDepthFolder,
			expanded: false,
			items: GRASS_VISUAL_DEPTH_INFO,
		});
		addConfigResetButton({
			folder: visualDepthFolder,
			target: this.config.tree.visual_depth as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.visual_depth as unknown as Record<string, any>,
			tooltip: "Reset Grass Visual Depth",
			onReset: () => {
				this.saveConfig();
				syncVisualDepthControls();
			},
		});
		const visualDepthEnabledInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'enabled',
			{ label: 'enabled' },
		).on('change', () => {
			this.saveConfig();
			syncVisualDepthControls();
		});
		addConfigEnableToggle({
			folder: visualDepthFolder,
			getEnabled: () => this.config.tree.visual_depth.enabled === true,
			setEnabled: (enabled) => {
				this.config.tree.visual_depth.enabled = enabled;
				this.saveConfig();
				syncVisualDepthControls();
			},
			tooltip: "Включает A1 shape, natural edge и fake lighting без изменения roots",
			sourceBinding: visualDepthEnabledInput,
		});
		addConfigSectionBlade({
			folder: visualDepthFolder,
			title: "Shape & Orientation",
			accent: GRASS_GUI.accent,
		});
		const fastOrientationInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'fast_orientation',
			{ label: 'fast_orientation' },
		).on('change', () => this.saveConfig());
		const heightScaleInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'height_scale',
			{ label: 'height_scale', ...GRASS_VISUAL_DEPTH_LIMITS.height_scale },
		).on('change', () => this.saveConfig());
		const widthScaleInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'width_scale',
			{ label: 'width_scale', ...GRASS_VISUAL_DEPTH_LIMITS.width_scale },
		).on('change', () => this.saveConfig());
		addConfigSectionBlade({
			folder: visualDepthFolder,
			title: "Natural Edge",
			accent: GRASS_GUI.accent,
		});
		const naturalEdgeEnabledInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'natural_edge_enabled',
			{ label: 'natural_edge' },
		).on('change', () => {
			this.saveConfig();
			syncVisualDepthControls();
		});
		const naturalEdgeDensityInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'natural_edge_density',
			{ label: 'density_range', ...GRASS_VISUAL_DEPTH_LIMITS.natural_edge_density },
		).on('change', () => this.saveConfig());
		const naturalEdgeMinHeightInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'natural_edge_min_height',
			{ label: 'min_height', ...GRASS_VISUAL_DEPTH_LIMITS.natural_edge_min_height },
		).on('change', () => this.saveConfig());
		addConfigSectionBlade({
			folder: visualDepthFolder,
			title: "Fake Lighting",
			accent: GRASS_GUI.accent,
		});
		const textureContrastInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'texture_contrast',
			{ label: 'texture_contrast', ...GRASS_VISUAL_DEPTH_LIMITS.texture_contrast },
		).on('change', () => this.saveConfig());
		const rootAoStrengthInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'root_ao_strength',
			{ label: 'root_ao', ...GRASS_VISUAL_DEPTH_LIMITS.root_ao_strength },
		).on('change', () => this.saveConfig());
		const rootAoHeightInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'root_ao_height',
			{ label: 'ao_height', ...GRASS_VISUAL_DEPTH_LIMITS.root_ao_height },
		).on('change', () => this.saveConfig());
		const sideLightStrengthInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'side_light_strength',
			{ label: 'side_light', ...GRASS_VISUAL_DEPTH_LIMITS.side_light_strength },
		).on('change', () => this.saveConfig());
		const sideLightDirectionInput = visualDepthFolder.addInput(
			this.config.tree.visual_depth,
			'side_light_direction_deg',
			{ label: 'light_direction', ...GRASS_VISUAL_DEPTH_LIMITS.side_light_direction_deg },
		).on('change', () => this.saveConfig());
		const visualDepthBindings = [
			heightScaleInput,
			widthScaleInput,
			naturalEdgeEnabledInput,
			naturalEdgeDensityInput,
			naturalEdgeMinHeightInput,
			textureContrastInput,
			rootAoStrengthInput,
			rootAoHeightInput,
			sideLightStrengthInput,
			sideLightDirectionInput,
		];
		syncVisualDepthControls = () => {
			const enabled = this.config.tree.visual_depth.enabled === true;
			visualDepthBindings.forEach((binding) => { binding.disabled = !enabled; });
			const edgeEnabled = enabled && this.config.tree.visual_depth.natural_edge_enabled === true;
			naturalEdgeDensityInput.disabled = !edgeEnabled;
			naturalEdgeMinHeightInput.disabled = !edgeEnabled;
			// A0 orientation остаётся независимой для точного Legacy/Fast A/B.
			fastOrientationInput.disabled = false;
		};
		syncVisualDepthControls();
		const baseStyleFolder = bladeRenderFolder.addFolder({
			title: "Base Style",
			expanded: false,
		});
		addConfigDescriptionList({
			folder: baseStyleFolder,
			expanded: false,
			items: [...GRASS_APPEARANCE_INFO, ...GRASS_OUTLINE_INFO],
		});
		addConfigResetButton({
			folder: baseStyleFolder,
			target: this.config.tree as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree;
				return {
					fill: defaults.fill,
					color_b: defaults.color_b,
					color_t: defaults.color_t,
					outline: { ...defaults.outline },
				};
			},
			tooltip: "Reset Grass blade style",
			onReset: () => {
				this.saveConfig();
				syncBladeRenderMode();
			},
		});
		const readBladeBaseStyle = () => this.config.tree.outline.enabled
			? "outline"
			: this.config.tree.fill ? "gradient" : "texture";
		const thisGrass = this;
		const bladeBaseStyle = {
			get type(): string {
				return readBladeBaseStyle();
			},
			set type(type: string) {
				const outline = type === "outline";
				thisGrass.config.tree.outline.enabled = outline;
				if (!outline) thisGrass.config.tree.fill = type === "gradient";
			},
		};
		const baseStyleInput = baseStyleFolder.addInput(bladeBaseStyle, 'type', {
			label: 'type',
			options: {
				Texture: "texture",
				"Gradient Fill": "gradient",
				Outline: "outline",
			},
		}).on('change', () => {
			this.saveConfig();
			syncBladeRenderMode();
		});
		const bottomColorInput = baseStyleFolder.addInput(this.config.tree, 'color_b', { label: 'bottom' }).on('change', () => { this.saveConfig(); });
		const topColorInput = baseStyleFolder.addInput(this.config.tree, 'color_t', { label: 'top' }).on('change', () => { this.saveConfig(); });
		const outlineWidthInput = baseStyleFolder.addInput(this.config.tree.outline, 'width', { label: 'outline_w', min: 0.01, max: 0.95, step: 0.001 }).on('change', () => {
			this._normalizeConfig();
			this.saveConfig();
		});
		const outlineColorInput = baseStyleFolder.addInput(this.config.tree.outline, 'color', { label: 'outline' }).on('change', () => { this.saveConfig(); });
		const outlineGlowInput = baseStyleFolder.addInput(this.config.tree.outline, 'glowColor', { label: 'glow' }).on('change', () => { this.saveConfig(); });
		syncBladeRenderMode = () => {
			const type = readBladeBaseStyle();
			baseStyleInput.refresh();
			const gradient = type === "gradient";
			const outline = type === "outline";
			bottomColorInput.hidden = !gradient;
			topColorInput.hidden = !gradient;
			outlineWidthInput.hidden = !outline;
			outlineColorInput.hidden = !outline;
			outlineGlowInput.hidden = !outline;
		};
		syncBladeRenderMode();
		const bladeGeometryAncestors = [gui, bladeRenderFolder];
		const bladeStyleAncestors = [gui, bladeRenderFolder, baseStyleFolder];
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassBladeWidth, bladeGeometryAncestors, bladeWidthInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassBladeHeight, bladeGeometryAncestors, bladeHeightInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassFill, bladeStyleAncestors, baseStyleInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassBottomColor, bladeStyleAncestors, bottomColorInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassTopColor, bladeStyleAncestors, topColorInput);

		const energyTransferFolder = gui.addFolder({
			title: GRASS_GUI.energyTransferFolder,
			expanded: false,
		});
		const energyTransfer = this.config.tree.energy_transfer;
		let syncEnergyTransferMode = () => {};
		const saveEnergyTransfer = () => {
			this._normalizeConfig();
			this.saveConfig();
			syncEnergyTransferMode();
		};
		addConfigDescriptionList({
			folder: energyTransferFolder,
			expanded: false,
			items: GRASS_ENERGY_TRANSFER_INFO,
		});
		addConfigResetButton({
			folder: energyTransferFolder,
			target: energyTransfer as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.energy_transfer as unknown as Record<string, any>,
			tooltip: "Reset Grass Energy Transfer",
			onReset: saveEnergyTransfer,
		});
		const energyTransferDurationInput = energyTransferFolder.addInput(energyTransfer, "duration", {
			label: "duration",
			...GRASS_ENERGY_TRANSFER_LIMITS.duration,
		}).on("change", saveEnergyTransfer);
		const energyTransferFlowInput = energyTransferFolder.addInput(energyTransfer, "flow", {
			label: "flow",
			options: {
				"Tip → Root": "tip_to_root",
				"Root → Tip": "root_to_tip",
				Meet: "meet",
			},
		}).on("change", saveEnergyTransfer);
		const energyTransferMeetAtInput = energyTransferFolder.addInput(energyTransfer, "meet_at", {
			label: "meet_at",
			...GRASS_ENERGY_TRANSFER_LIMITS.meet_at,
		}).on("change", saveEnergyTransfer);
		syncEnergyTransferMode = () => {
			energyTransferFlowInput.refresh();
			energyTransferMeetAtInput.hidden = energyTransfer.flow !== "meet";
		};
		syncEnergyTransferMode();
		this._energyTransferGuiHandle = {
			folder: energyTransferFolder,
			ancestors: [...this._guiAncestors, gui],
			beforeReveal: () => { gui.expanded = true; },
		};
		const energyTransferAncestors = [gui, energyTransferFolder];
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassEnergyTransferRoot, energyTransferAncestors, energyTransferFolder);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassEnergyTransferDuration, energyTransferAncestors, energyTransferDurationInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassEnergyTransferFlow, energyTransferAncestors, energyTransferFlowInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassEnergyTransferMeetAt, energyTransferAncestors, energyTransferMeetAtInput);

		const renderModesFolder = gui.addFolder({
			title: "Color Effects",
			expanded: false
		});
		addConfigDescriptionList({ folder: renderModesFolder, expanded: false, items: GRASS_RENDER_MODES_INFO });
		const outlineAncestors = bladeStyleAncestors;
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassOutlineEnabled, outlineAncestors, baseStyleInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassOutlineWidth, outlineAncestors, outlineWidthInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassOutlineColor, outlineAncestors, outlineColorInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassOutlineGlowColor, outlineAncestors, outlineGlowInput);

		const animationFolder = renderModesFolder.addFolder({
			title: "Ambient Pulse (Legacy)",
			expanded: false
		});
		addConfigResetButton({
			folder: animationFolder,
			target: this.config.tree.animation as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.animation as unknown as Record<string, any>,
			tooltip: "Reset Ambient Pulse",
			onReset: () => this.saveConfig(),
		});
		const pulseEnabledInput = animationFolder.addInput(this.config.tree.animation, 'enabled', { label: 'enable' }).on('change', () => { this.saveConfig(); });
		addConfigEnableToggle({
			folder: animationFolder,
			getEnabled: () => this.config.tree.animation.enabled === true,
			setEnabled: (enabled) => {
				this.config.tree.animation.enabled = enabled;
				this.saveConfig();
			},
			tooltip: "Включает legacy-пульсацию цвета травы",
			sourceBinding: pulseEnabledInput,
		});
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
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassPulseEnabled, [gui, renderModesFolder, animationFolder], pulseEnabledInput);

		const windGlowFolder = renderModesFolder.addFolder({
			title: "Wind Glow",
			expanded: false
		});
		addConfigResetButton({
			folder: windGlowFolder,
			target: this.config.tree.wind_glow as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.wind_glow as unknown as Record<string, any>,
			tooltip: "Reset Wind Glow",
			onReset: () => this.saveConfig(),
		});
		const windGlowEnabledInput = windGlowFolder.addInput(this.config.tree.wind_glow, 'enabled', { label: 'enable' }).on('change', () => { this.saveConfig(); });
		addConfigEnableToggle({
			folder: windGlowFolder,
			getEnabled: () => this.config.tree.wind_glow.enabled === true,
			setEnabled: (enabled) => {
				this.config.tree.wind_glow.enabled = enabled;
				this.saveConfig();
			},
			tooltip: "Добавляет цветовую реакцию травы на силу ветра",
			sourceBinding: windGlowEnabledInput,
		});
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
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindGlowEnabled, [gui, renderModesFolder, windGlowFolder], windGlowEnabledInput);

		const interactionFolder = gui.addFolder({
			title: "Interaction",
			expanded: false
		});
		const trail = this.config.tree.interaction;
		const trailPulse = trail.pulse;
		const trailPulseIsland = trailPulse.island;
		const trailApplication = trail.application;
		const trailPreview = trail.preview;
		const saveTrail = () => {
			this._normalizeConfig();
			this.saveConfig();
		};
		addConfigResetButton({
			folder: interactionFolder,
			target: trail as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.interaction as unknown as Record<string, any>,
			tooltip: "Reset all Grass Interaction settings",
			onReset: saveTrail,
		});
		const interactionEnabledInput = interactionFolder.addInput(trail, 'enabled', { label: 'enable' }).on('change', saveTrail);
		addConfigEnableToggle({
			folder: interactionFolder,
			getEnabled: () => trail.enabled === true,
			setEnabled: (enabled) => {
				trail.enabled = enabled;
				saveTrail();
			},
			tooltip: "Включает карту контакта и деформацию травы от персонажа",
			sourceBinding: interactionEnabledInput,
		});
		addConfigDescriptionList({ folder: interactionFolder, expanded: false, items: GRASS_INTERACTION_INFO.root });
		const interactionSpaceFolder = interactionFolder.addFolder({ title: "Space", expanded: false });
		const interactionShapeFolder = interactionFolder.addFolder({ title: "Contact Footprint", expanded: false });
		const interactionActorFolder = interactionFolder.addFolder({ title: "Actor Bounds & Response", expanded: false });
		this._interactionActorGuiFolder = interactionActorFolder;
		this._interactionActorGuiAncestors = [...this._guiAncestors, gui, interactionFolder];
		const interactionResponseFolder = interactionFolder.addFolder({ title: "Timing", expanded: false });
		const interactionPulseFolder = renderModesFolder.addFolder({ title: "Pressure Pulse", expanded: false });
		const interactionDebugFolder = interactionFolder.addFolder({ title: "Debug", expanded: false });
		// Сборка атласа всегда инкрементальная (Dirty Chunks) — приёмка A/B
		// пройдена, переключателя нет; Full Atlas остался внутренним эталоном.
		addConfigResetButton({
			folder: interactionSpaceFolder,
			target: trail as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.interaction;
				return { ch_size: defaults.ch_size, resolution: defaults.resolution };
			},
			tooltip: "Reset Interaction Space",
			onReset: saveTrail,
		});
		interactionSpaceFolder.addInput(trail, 'ch_size', { label: 'ch_size', min: GRASS_TRAIL_LIMITS.ch_size.min, max: GRASS_TRAIL_LIMITS.ch_size.max, step: GRASS_TRAIL_LIMITS.ch_size.step }).on('change', saveTrail);
		interactionSpaceFolder.addInput(trail, 'resolution', { min: GRASS_TRAIL_LIMITS.resolution.min, max: GRASS_TRAIL_LIMITS.resolution.max, step: GRASS_TRAIL_LIMITS.resolution.step }).on('change', saveTrail);
		const interactionSpaceInfo = addConfigDescriptionList({
			folder: interactionSpaceFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.space,
			model: this._interactionField.debugState,
			monitors: GRASS_INTERACTION_SPACE_MONITORS,
			lazyMonitors: true,
			includeGraphs: true,
		});
		const syncAtlasMetrics = () => {
			this._interactionField.setAtlasMetricsEnabled(interactionSpaceInfo.expanded === true);
		};
		interactionSpaceInfo.on('fold', syncAtlasMetrics);
		syncAtlasMetrics();
		interactionShapeFolder.addInput(trail, 'radius', { label: 'min_radius', min: GRASS_TRAIL_LIMITS.radius.min, max: GRASS_TRAIL_LIMITS.radius.max, step: GRASS_TRAIL_LIMITS.radius.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'softness', { label: 'min_edge', min: GRASS_TRAIL_LIMITS.softness.min, max: GRASS_TRAIL_LIMITS.softness.max, step: GRASS_TRAIL_LIMITS.softness.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'front_fade', { label: 'front_fade', min: GRASS_TRAIL_LIMITS.front_fade.min, max: GRASS_TRAIL_LIMITS.front_fade.max, step: GRASS_TRAIL_LIMITS.front_fade.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'scatter', { min: GRASS_TRAIL_LIMITS.scatter.min, max: GRASS_TRAIL_LIMITS.scatter.max, step: GRASS_TRAIL_LIMITS.scatter.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'center_back', { label: 'c_back', min: GRASS_TRAIL_LIMITS.center_back.min, max: GRASS_TRAIL_LIMITS.center_back.max, step: GRASS_TRAIL_LIMITS.center_back.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'spread', { label: 'spread', min: GRASS_TRAIL_LIMITS.spread.min, max: GRASS_TRAIL_LIMITS.spread.max, step: GRASS_TRAIL_LIMITS.spread.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'thinness', { label: 'thin', min: GRASS_TRAIL_LIMITS.thinness.min, max: GRASS_TRAIL_LIMITS.thinness.max, step: GRASS_TRAIL_LIMITS.thinness.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'react_height', { label: 'min_reach_h', min: GRASS_TRAIL_LIMITS.react_height.min, max: GRASS_TRAIL_LIMITS.react_height.max, step: GRASS_TRAIL_LIMITS.react_height.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'pressure', { label: 'pressure', min: GRASS_TRAIL_LIMITS.pressure.min, max: GRASS_TRAIL_LIMITS.pressure.max, step: GRASS_TRAIL_LIMITS.pressure.step }).on('change', saveTrail);
		interactionShapeFolder.addInput(trail, 'tilt', { label: 'max_tilt', min: GRASS_TRAIL_LIMITS.tilt.min, max: GRASS_TRAIL_LIMITS.tilt.max, step: GRASS_TRAIL_LIMITS.tilt.step }).on('change', saveTrail);
		addConfigDebugToggle({
			folder: interactionShapeFolder,
			model: trailPreview as unknown as Record<string, any>,
			key: "contact_enabled",
			title: "D",
			tooltip: "World-space Contact Footprint, height reach and stamp gradient",
			// Градиентная заливка — независимый канал легенды с маской в config;
			// её можно выключать и из агрегированной легенды корневого Grass D.
			legend: GRASS_INTERACTION_CONTACT_DEBUG_LEGEND.map((item) => (
				item.id === "grass_contact_pressure_fill"
					? {
						...item,
						channel: {
							isEnabled: () => trailPreview.contact_fill !== false,
							setEnabled: (enabled: boolean) => {
								trailPreview.contact_fill = enabled;
								saveTrail();
							},
						},
					}
					: item
			)),
			onChange: saveTrail,
		});
		addConfigResetButton({
			folder: interactionShapeFolder,
			target: trail as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.interaction;
				return {
					radius: defaults.radius,
					softness: defaults.softness,
					front_fade: defaults.front_fade,
					scatter: defaults.scatter,
					center_back: defaults.center_back,
					spread: defaults.spread,
					thinness: defaults.thinness,
					react_height: defaults.react_height,
					pressure: defaults.pressure,
					tilt: defaults.tilt,
				};
			},
			tooltip: "Reset Contact Footprint",
			onReset: () => {
				const previewDefaults = createGrassConfigDefaults().tree.interaction.preview;
				trailPreview.contact_enabled = previewDefaults.contact_enabled;
				trailPreview.contact_fill = previewDefaults.contact_fill;
				saveTrail();
			},
		});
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
		addConfigResetButton({
			folder: interactionActorFolder,
			target: trail as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.interaction;
				return {
					actor_radius_scale: defaults.actor_radius_scale,
					actor_height_scale: defaults.actor_height_scale,
					actor_pressure_gain: defaults.actor_pressure_gain,
					actor_softness_scale: defaults.actor_softness_scale,
				};
			},
			tooltip: "Reset Actor Response",
			onReset: saveTrail,
		});
		addConfigDescriptionList({
			folder: interactionActorFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.actor,
			model: this._interactionField.debugState,
			monitors: GRASS_SHAPE_GRAPH_MONITORS,
		});
		const interactionOpenBinding = interactionResponseFolder.addInput(trail, 'open', { label: 'open', min: GRASS_TRAIL_LIMITS.open.min, max: GRASS_TRAIL_LIMITS.open.max, step: GRASS_TRAIL_LIMITS.open.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'turn', { label: 'turn', min: GRASS_TRAIL_LIMITS.turn.min, max: GRASS_TRAIL_LIMITS.turn.max, step: GRASS_TRAIL_LIMITS.turn.step }).on('change', saveTrail);
		const interactionCloseBinding = interactionResponseFolder.addInput(trail, 'close', { label: 'close', min: GRASS_TRAIL_LIMITS.close.min, max: GRASS_TRAIL_LIMITS.close.max, step: GRASS_TRAIL_LIMITS.close.step }).on('change', saveTrail);
		interactionResponseFolder.addInput(trail, 'speed_range', { label: 'speed', min: GRASS_TRAIL_LIMITS.speed.min, max: GRASS_TRAIL_LIMITS.speed.max, step: GRASS_TRAIL_LIMITS.speed.step }).on('change', saveTrail);
		addConfigResetButton({
			folder: interactionResponseFolder,
			target: trail as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.interaction;
				return { open: defaults.open, turn: defaults.turn, close: defaults.close, speed_range: defaults.speed_range };
			},
			tooltip: "Reset Interaction Timing",
			onReset: saveTrail,
		});
		addConfigDescriptionList({
			folder: interactionResponseFolder,
			expanded: false,
			items: GRASS_INTERACTION_INFO.response,
			model: this._interactionField.debugState,
			monitors: GRASS_RESPONSE_GRAPH_MONITORS,
		});
		addConfigDebugToggle({
			folder: interactionPulseFolder,
			model: trailPulse as unknown as Record<string, any>,
			key: "debug_map_enabled",
			title: "D",
			tooltip: "Contact Trail map in Debug Map Dock",
			legend: bindGrassDebugLegendChannels(
				GRASS_INTERACTION_PULSE_DEBUG_LEGEND,
				trailPulse.debug_channels as unknown as Record<string, boolean>,
				["trail", "pressure", "fresh", "output"],
				saveTrail,
			),
			onChange: saveTrail,
		});
		// После группового reset link-флаги снова true — пересинхронизировать
		// связанные тайминги от текущих open/close.
		const pulseLinkSyncs: Array<() => void> = [];
		addConfigResetButton({
			folder: interactionPulseFolder,
			target: trailPulse as unknown as Record<string, any>,
			getDefaults: () => {
				const { island: _island, ...defaults } = createGrassConfigDefaults().tree.interaction.pulse;
				return defaults as unknown as Record<string, any>;
			},
			tooltip: "Reset Pressure Pulse",
			onReset: () => {
				pulseLinkSyncs.forEach((sync) => sync());
				syncPulseModeVisibility();
				saveTrail();
			},
		});
		const interactionPulseEnabledInput = interactionPulseFolder.addInput(trailPulse, 'enabled', { label: 'enable' }).on('change', saveTrail);
		addConfigEnableToggle({
			folder: interactionPulseFolder,
			getEnabled: () => trailPulse.enabled === true,
			setEnabled: (enabled) => {
				trailPulse.enabled = enabled;
				saveTrail();
			},
			tooltip: "Добавляет цветовую реакцию контакта поверх рассчитанной карты следа",
			sourceBinding: interactionPulseEnabledInput,
		});
		// Принципиальный переключатель механизма закраски — на корневом уровне
		// группы. Поля конверта (travel/fade/soft) видимы только в Impulse.
		let syncPulseModeVisibility = () => {};
		interactionPulseFolder.addInput(trailPulse, 'mode', {
			label: 'mode',
			options: {
				"Press · от прижатия": "press",
				"Impulse · по касанию": "impulse",
			},
		}).on('change', () => {
			syncPulseModeVisibility();
			saveTrail();
		});
		interactionPulseFolder.addInput(trailPulse, 'color', { label: 'color' }).on('change', saveTrail);
		const interactionPulseMixInput = interactionPulseFolder.addInput(trailPulse, 'mix', { label: 'mix', min: GRASS_TRAIL_LIMITS.pulseMix.min, max: GRASS_TRAIL_LIMITS.pulseMix.max, step: GRASS_TRAIL_LIMITS.pulseMix.step }).on('change', saveTrail);
		const pulseTravelBinding = interactionPulseFolder.addInput(trailPulse, 'travel_time', { label: 'travel, s', min: GRASS_TRAIL_LIMITS.pulseTravel.min, max: GRASS_TRAIL_LIMITS.pulseTravel.max, step: GRASS_TRAIL_LIMITS.pulseTravel.step }).on('change', saveTrail);
		const pulseFadeBinding = interactionPulseFolder.addInput(trailPulse, 'fade_time', { label: 'fade, s', min: GRASS_TRAIL_LIMITS.pulseFade.min, max: GRASS_TRAIL_LIMITS.pulseFade.max, step: GRASS_TRAIL_LIMITS.pulseFade.step }).on('change', saveTrail);
		// Синхрон «прижимание ↔ заливка»: тайминги заливки по умолчанию связаны
		// с таймингами памяти следа (правило связанных чисел). Ручная правка
		// отвязывает, ↺ восстанавливает связь, ↗ ведёт к источнику в Timing.
		const pulseTimingSourceAncestors = [gui, interactionFolder, interactionResponseFolder];
		const travelLink = linkTweakpaneNumberBindings({
			targetBinding: pulseTravelBinding,
			targetModel: trailPulse as unknown as Record<string, any>,
			targetKey: "travel_time",
			sourceBinding: interactionOpenBinding,
			sourceModel: trail as unknown as Record<string, any>,
			sourceKey: "open",
			linkModel: trailPulse as unknown as Record<string, any>,
			linkKey: "travel_link_open",
			sourceAncestors: pulseTimingSourceAncestors,
			sourceTooltip: "Open Timing / open — вход заливки связан со входом изгиба",
			restoreTooltip: "Restore link to Timing / open (вернуть синхрон входа)",
			onChange: saveTrail,
		});
		const fadeLink = linkTweakpaneNumberBindings({
			targetBinding: pulseFadeBinding,
			targetModel: trailPulse as unknown as Record<string, any>,
			targetKey: "fade_time",
			sourceBinding: interactionCloseBinding,
			sourceModel: trail as unknown as Record<string, any>,
			sourceKey: "close",
			linkModel: trailPulse as unknown as Record<string, any>,
			linkKey: "fade_link_close",
			sourceAncestors: pulseTimingSourceAncestors,
			sourceTooltip: "Open Timing / close — затухание заливки связано с восстановлением травы",
			restoreTooltip: "Restore link to Timing / close (вернуть синхрон затухания)",
			onChange: saveTrail,
		});
		pulseLinkSyncs.push(
			() => travelLink.restoreLink(),
			() => fadeLink.restoreLink(),
		);
		const pulseSoftBinding = interactionPulseFolder.addInput(trailPulse, 'softness', { label: 'soft', min: GRASS_TRAIL_LIMITS.pulseSoftness.min, max: GRASS_TRAIL_LIMITS.pulseSoftness.max, step: GRASS_TRAIL_LIMITS.pulseSoftness.step }).on('change', saveTrail);
		syncPulseModeVisibility = () => {
			const impulse = trailPulse.mode === "impulse";
			pulseTravelBinding.hidden = !impulse;
			pulseFadeBinding.hidden = !impulse;
			pulseSoftBinding.hidden = !impulse;
		};
		syncPulseModeVisibility();
		interactionPulseFolder.addInput(trailPulse, 'pressure_range', { label: 'pressure', min: GRASS_TRAIL_LIMITS.pulsePressure.min, max: GRASS_TRAIL_LIMITS.pulsePressure.max, step: GRASS_TRAIL_LIMITS.pulsePressure.step }).on('change', saveTrail);
		const interactionPulseInfoFolder = addConfigDescriptionList({
			folder: interactionPulseFolder,
			expanded: false,
			items: GRASS_INTERACTION_PULSE_INFO,
			model: this._interactionField.debugState,
			monitors: GRASS_INTERACTION_PULSE_MONITORS,
			lazyMonitors: true,
			includeGraphs: true,
		});
		const syncPulseMetrics = () => {
			this._interactionField.setPulseMetricsEnabled(interactionPulseInfoFolder.expanded === true);
		};
		interactionPulseInfoFolder.on('fold', syncPulseMetrics);
		syncPulseMetrics();
		const interactionPulseIslandFolder = renderModesFolder.addFolder({ title: "Island Influence", expanded: false });
		addConfigEnableToggle({
			folder: interactionPulseIslandFolder,
			getEnabled: () => trailPulseIsland.enabled === true,
			setEnabled: (enabled) => {
				trailPulseIsland.enabled = enabled;
				saveTrail();
			},
			tooltip: "Включает распространение цветового импульса по поверхности острова",
		});
		addConfigDebugToggle({
			folder: interactionPulseIslandFolder,
			model: trailPulseIsland as unknown as Record<string, any>,
			key: "debug_map_enabled",
			title: "D",
			tooltip: "Island Influence map in Debug Map Dock",
			legend: bindGrassDebugLegendChannels(
				GRASS_INTERACTION_ISLAND_DEBUG_LEGEND,
				trailPulseIsland.debug_channels as unknown as Record<string, boolean>,
				["passable", "reachable", "seed", "frontier", "active"],
				saveTrail,
			),
			onChange: saveTrail,
		});
		addConfigResetButton({
			folder: interactionPulseIslandFolder,
			target: trailPulseIsland as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.interaction.pulse.island as unknown as Record<string, any>,
			tooltip: "Reset Island Influence",
			onReset: saveTrail,
		});
		addConfigDescriptionList({
			folder: interactionPulseIslandFolder,
			expanded: false,
			items: GRASS_INTERACTION_ISLAND_INFO,
		});
		const getIslandDefaults = () => createGrassConfigDefaults().tree.interaction.pulse.island;
		addConfigSectionBlade({
			folder: interactionPulseIslandFolder,
			title: "Propagation",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_INTERACTION_ISLAND_PROPAGATION_INFO },
			reset: {
				target: trailPulseIsland as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = getIslandDefaults();
					return { radius: defaults.radius, speed: defaults.speed, life: defaults.life };
				},
				tooltip: "Reset Island propagation",
				onReset: saveTrail,
			},
		});
		const interactionPulseIslandRadiusInput = interactionPulseIslandFolder.addInput(trailPulseIsland, 'radius', { label: 'radius, wu', min: GRASS_TRAIL_LIMITS.islandRadius.min, max: GRASS_TRAIL_LIMITS.islandRadius.max, step: GRASS_TRAIL_LIMITS.islandRadius.step }).on('change', saveTrail);
		const interactionPulseIslandSpeedInput = interactionPulseIslandFolder.addInput(trailPulseIsland, 'speed', { label: 'speed, wu/s', min: GRASS_TRAIL_LIMITS.islandSpeed.min, max: GRASS_TRAIL_LIMITS.islandSpeed.max, step: GRASS_TRAIL_LIMITS.islandSpeed.step }).on('change', saveTrail);
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'life', { label: 'life, s', min: GRASS_TRAIL_LIMITS.islandLife.min, max: GRASS_TRAIL_LIMITS.islandLife.max, step: GRASS_TRAIL_LIMITS.islandLife.step }).on('change', saveTrail);
		addConfigSectionBlade({
			folder: interactionPulseIslandFolder,
			title: "Color Envelope",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_INTERACTION_ISLAND_ENVELOPE_INFO },
			reset: {
				target: trailPulseIsland as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = getIslandDefaults();
					return {
						fade_in_time: defaults.fade_in_time,
						end_falloff_width: defaults.end_falloff_width,
						release_time: defaults.release_time,
					};
				},
				tooltip: "Reset Island color envelope",
				onReset: saveTrail,
			},
		});
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'fade_in_time', { label: 'fade_in, s', min: GRASS_TRAIL_LIMITS.islandFadeIn.min, max: GRASS_TRAIL_LIMITS.islandFadeIn.max, step: GRASS_TRAIL_LIMITS.islandFadeIn.step }).on('change', saveTrail);
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'end_falloff_width', { label: 'edge_fade, wu', min: GRASS_TRAIL_LIMITS.islandEndFalloff.min, max: GRASS_TRAIL_LIMITS.islandEndFalloff.max, step: GRASS_TRAIL_LIMITS.islandEndFalloff.step }).on('change', saveTrail);
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'release_time', { label: 'release, s', min: GRASS_TRAIL_LIMITS.islandRelease.min, max: GRASS_TRAIL_LIMITS.islandRelease.max, step: GRASS_TRAIL_LIMITS.islandRelease.step }).on('change', saveTrail);
		addConfigSectionBlade({
			folder: interactionPulseIslandFolder,
			title: "Appearance",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_INTERACTION_ISLAND_APPEARANCE_INFO },
			reset: {
				target: trailPulseIsland as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = getIslandDefaults();
					return { color: defaults.color, mix: defaults.mix };
				},
				tooltip: "Reset Island appearance",
				onReset: saveTrail,
			},
		});
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'color', { label: 'color' }).on('change', saveTrail);
		const interactionPulseIslandMixInput = interactionPulseIslandFolder.addInput(trailPulseIsland, 'mix', { label: 'mix', min: GRASS_TRAIL_LIMITS.islandMix.min, max: GRASS_TRAIL_LIMITS.islandMix.max, step: GRASS_TRAIL_LIMITS.islandMix.step }).on('change', saveTrail);
		addConfigSectionBlade({
			folder: interactionPulseIslandFolder,
			title: "Connectivity & Grid",
			accent: GRASS_GUI.accent,
			info: {
				items: GRASS_INTERACTION_ISLAND_SPACE_INFO,
				model: this._pulsePropagationField.debugState,
				monitors: GRASS_INTERACTION_ISLAND_SPACE_MONITORS,
			},
			reset: {
				target: trailPulseIsland as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = getIslandDefaults();
					return { connect: defaults.connect, cells_per_chunk: defaults.cells_per_chunk };
				},
				tooltip: "Reset Island connectivity and grid",
				onReset: saveTrail,
			},
		});
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'connect', { label: 'connect', min: GRASS_TRAIL_LIMITS.islandConnect.min, max: GRASS_TRAIL_LIMITS.islandConnect.max, step: GRASS_TRAIL_LIMITS.islandConnect.step }).on('change', saveTrail);
		interactionPulseIslandFolder.addInput(trailPulseIsland, 'cells_per_chunk', { label: 'cells_ch', min: GRASS_TRAIL_LIMITS.islandCellsPerChunk.min, max: GRASS_TRAIL_LIMITS.islandCellsPerChunk.max, step: GRASS_TRAIL_LIMITS.islandCellsPerChunk.step }).on('change', saveTrail);
		addTweakpaneFolderLink({
			folder: interactionPulseIslandFolder,
			target: interactionSpaceFolder,
			targetAncestors: [interactionFolder],
			tooltip: "Открыть Interaction / Space — источник окна карты (ch_size, лимит 31 чанк)",
		});
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassPressurePulseEnabled, [gui, renderModesFolder, interactionPulseFolder], interactionPulseEnabledInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassPressurePulseDebugMap, [gui, renderModesFolder, interactionPulseFolder], interactionPulseFolder);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassPressurePulseMix, [gui, renderModesFolder, interactionPulseFolder], interactionPulseMixInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassIslandInfluenceEnabled, [gui, renderModesFolder, interactionPulseIslandFolder], interactionPulseIslandFolder);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassIslandInfluenceDebugMap, [gui, renderModesFolder, interactionPulseIslandFolder], interactionPulseIslandFolder);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassIslandInfluenceRadius, [gui, renderModesFolder, interactionPulseIslandFolder], interactionPulseIslandRadiusInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassIslandInfluenceSpeed, [gui, renderModesFolder, interactionPulseIslandFolder], interactionPulseIslandSpeedInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassIslandInfluenceMix, [gui, renderModesFolder, interactionPulseIslandFolder], interactionPulseIslandMixInput);
		const interactionPulseIslandDiagnostics = addConfigSectionBlade({
			folder: interactionPulseIslandFolder,
			title: "Diagnostics",
			accent: GRASS_GUI.accent,
			info: {
				items: GRASS_INTERACTION_ISLAND_DIAGNOSTICS_INFO,
				model: this._pulsePropagationField.debugState,
				monitors: GRASS_INTERACTION_ISLAND_SPREAD_MONITORS,
			},
		});
		const syncIslandMetrics = () => {
			this._pulsePropagationField.setMetricsEnabled(interactionPulseIslandDiagnostics.infoFolder?.expanded === true);
		};
		interactionPulseIslandDiagnostics.infoFolder?.on('fold', syncIslandMetrics);
		syncIslandMetrics();
		addConfigDebugToggle({
			folder: interactionDebugFolder,
			model: trailPreview as unknown as Record<string, any>,
			key: "enabled",
			title: "D",
			tooltip: "Interaction 3D preview plane and height meter",
			legend: GRASS_INTERACTION_PREVIEW_DEBUG_LEGEND,
			onChange: saveTrail,
		});
		interactionDebugFolder.addInput(trailApplication, 'mix_override_enabled', { label: 'mix_dbg' }).on('change', saveTrail);
		interactionDebugFolder.addInput(trailApplication, 'mix_override', { label: 'mix', min: GRASS_TRAIL_LIMITS.applicationMix.min, max: GRASS_TRAIL_LIMITS.applicationMix.max, step: GRASS_TRAIL_LIMITS.applicationMix.step }).on('change', saveTrail);
		interactionDebugFolder.addInput(trailApplication, 'trail_only', { label: 'trail_only' }).on('change', saveTrail);
		addConfigResetButton({
			folder: interactionDebugFolder,
			target: trail as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.interaction;
				return {
					application: defaults.application,
					preview: {
						...defaults.preview,
						contact_enabled: trailPreview.contact_enabled,
					},
				};
			},
			tooltip: "Reset Interaction Debug",
			onReset: saveTrail,
		});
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
		const wind = this.config.tree.wind;
		const loadedPose = wind.loaded_pose;
		const windFolder = this._windGuiFolder = gui.addFolder({ title: "Grass Wind", expanded: false });
		const saveWind = () => this.saveConfig();
		addConfigDescriptionList({
			folder: windFolder,
			expanded: false,
			items: GRASS_WIND_INFO,
			model: this._windMonitor,
			monitors: GRASS_WIND_MONITORS,
		});
		addConfigResetButton({
			folder: windFolder,
			target: wind as unknown as Record<string, any>,
			getDefaults: () => createGrassConfigDefaults().tree.wind as unknown as Record<string, any>,
			tooltip: "Reset Grass Wind",
			onReset: () => {
				this._normalizeConfig();
				options.Set(SUN_FLY_STORAGE_KEYS.grass, this.config);
				(windFolder as any).refresh?.();
				this._syncWindGuiMode();
			},
		});
		const windEnabledInput = windFolder.addInput(wind, 'enabled').on('change', saveWind);
		addConfigEnableToggle({
			folder: windFolder,
			getEnabled: () => wind.enabled === true,
			setEnabled: (enabled) => this.setWindEnabled(enabled),
			tooltip: "Подключает Grass к локальному или общему источнику ветра",
			sourceBinding: windEnabledInput,
		});
		addConfigSectionBlade({
			folder: windFolder,
			title: "Local Source",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_WIND_LOCAL_INFO },
			reset: {
				target: wind as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = createGrassConfigDefaults().tree.wind;
					return {
						local_direction_deg: defaults.local_direction_deg,
						local_speed: defaults.local_speed,
					};
				},
				tooltip: "Reset local Grass wind source",
				onReset: saveWind,
			},
		});
		const windDirectionInput = windFolder.addInput(wind, 'local_direction_deg', { min: 0, max: 360, step: 0.1 }).on('change', saveWind);
		const windSpeedInput = windFolder.addInput(wind, 'local_speed', { min: 0, max: 20, step: 0.01 }).on('change', saveWind);

		const loadedPoseFolder = windFolder.addFolder({
			title: "Loaded Wind Pose · A/B",
			expanded: false,
		});
		addConfigDescriptionList({
			folder: loadedPoseFolder,
			expanded: false,
			items: GRASS_WIND_LOADED_POSE_INFO,
		});
		addConfigResetButton({
			folder: loadedPoseFolder,
			target: loadedPose as unknown as Record<string, any>,
			getDefaults: () => ({
				...createGrassConfigDefaults().tree.wind.loaded_pose,
			}),
			tooltip: "Reset Loaded Wind Pose",
			onReset: () => {
				saveWind();
				this._syncWindGuiMode();
			},
		});
		const loadedPoseEnabledInput = loadedPoseFolder.addInput(
			loadedPose,
			'enabled',
			{ label: 'enabled' },
		).on('change', () => {
			saveWind();
			this._syncWindGuiMode();
		});
		addConfigEnableToggle({
			folder: loadedPoseFolder,
			getEnabled: () => loadedPose.enabled === true,
			setEnabled: (enabled) => {
				loadedPose.enabled = enabled;
				saveWind();
				this._syncWindGuiMode();
			},
			tooltip: "A/B: удерживает траву вокруг нагруженной ветровой позы",
			sourceBinding: loadedPoseEnabledInput,
		});
		const loadedPoseMaxLeanInput = loadedPoseFolder.addInput(
			loadedPose,
			'max_lean_deg',
			{
				label: 'max lean, deg',
				...GRASS_WIND_LOADED_POSE_LIMITS.max_lean_deg,
			},
		).on('change', saveWind);
		const loadedPoseFullSpeedInput = loadedPoseFolder.addInput(
			loadedPose,
			'full_lean_speed',
			{
				label: 'full lean speed',
				...GRASS_WIND_LOADED_POSE_LIMITS.full_lean_speed,
			},
		).on('change', saveWind);
		const loadedPoseGustInput = loadedPoseFolder.addInput(
			loadedPose,
			'gust_motion',
			{
				label: 'gust motion',
				...GRASS_WIND_LOADED_POSE_LIMITS.gust_motion,
			},
		).on('change', saveWind);
		const loadedPoseSpringInput = loadedPoseFolder.addInput(
			loadedPose,
			'spring',
			{
				label: 'spring',
				...GRASS_WIND_LOADED_POSE_LIMITS.spring,
			},
		).on('change', saveWind);

		const windResponseFolder = windFolder.addFolder({ title: "Legacy Response", expanded: false });
		addConfigDescriptionList({
			folder: windResponseFolder,
			expanded: false,
			items: GRASS_WIND_LEGACY_RESPONSE_INFO,
		});
		addConfigResetButton({
			folder: windResponseFolder,
			target: wind as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.wind;
				return {
					bend_gain: defaults.bend_gain,
					variation: defaults.variation,
				};
			},
			tooltip: "Reset legacy Grass wind response",
			onReset: saveWind,
		});
		const windBendInput = windResponseFolder.addInput(
			wind,
			'bend_gain',
			{ label: 'bend, rad', min: 0, max: Math.PI / 3, step: 0.001 },
		).on('change', saveWind);
		const windVariationInput = windResponseFolder.addInput(
			wind,
			'variation',
			{ label: 'variation', min: 0, max: 1, step: 0.001 },
		).on('change', saveWind);
		const windElasticFolder = windFolder.addFolder({ title: "Elastic Return · A/B", expanded: false });
		addConfigDescriptionList({ folder: windElasticFolder, expanded: false, items: GRASS_WIND_ELASTIC_INFO });
		addConfigResetButton({
			folder: windElasticFolder,
			target: wind as unknown as Record<string, any>,
			getDefaults: () => {
				const defaults = createGrassConfigDefaults().tree.wind;
				return {
					elastic_return_enabled: defaults.elastic_return_enabled,
					elasticity: defaults.elasticity,
					elastic_damping: defaults.elastic_damping,
				};
			},
			tooltip: "Reset Grass elastic return",
			onReset: () => {
				saveWind();
				this._syncWindGuiMode();
			},
		});
		const windElasticEnabledInput = windElasticFolder.addInput(
			wind,
			'elastic_return_enabled',
			{ label: 'enabled' },
		).on('change', () => {
			saveWind();
			this._syncWindGuiMode();
		});
		addConfigEnableToggle({
			folder: windElasticFolder,
			getEnabled: () => wind.elastic_return_enabled === true,
			setEnabled: (enabled) => {
				wind.elastic_return_enabled = enabled;
				saveWind();
				this._syncWindGuiMode();
			},
			tooltip: "A/B: добавляет упругий перегиб после спада локального порыва",
			sourceBinding: windElasticEnabledInput,
		});
		const windElasticityInput = windElasticFolder.addInput(
			wind,
			'elasticity',
			{ label: 'elasticity', min: 0, max: 1, step: 0.001 },
		).on('change', saveWind);
		const windElasticDampingInput = windElasticFolder.addInput(
			wind,
			'elastic_damping',
			{ label: 'damping', min: 0, max: 1, step: 0.001 },
		).on('change', saveWind);
		this._syncWindGuiMode = () => {
			const loadedPoseEnabled = loadedPose.enabled === true;
			windResponseFolder.hidden = loadedPoseEnabled;
			windElasticFolder.hidden = loadedPoseEnabled;
			const legacyElasticEnabled = wind.elastic_return_enabled === true;
			windElasticityInput.disabled = !legacyElasticEnabled;
			windElasticDampingInput.disabled = !legacyElasticEnabled;
		};
		this._syncWindGuiMode();
		addConfigSectionBlade({
			folder: windFolder,
			title: "Advanced",
			accent: GRASS_GUI.accent,
			info: { items: GRASS_WIND_ADVANCED_INFO },
			reset: {
				target: wind as unknown as Record<string, any>,
				getDefaults: () => {
					const defaults = createGrassConfigDefaults().tree.wind;
					return {
						wave_scale: defaults.wave_scale,
						smoothing_time: defaults.smoothing_time,
						phase_scale: defaults.phase_scale,
					};
				},
				tooltip: "Reset advanced Grass wind",
				onReset: saveWind,
			},
		});
		const windWaveInput = windFolder.addInput(
			wind,
			'wave_scale',
			{ label: 'wave, window', min: 0.02, max: 4, step: 0.001 },
		).on('change', saveWind);
		const windSmoothingInput = windFolder.addInput(
			wind,
			'smoothing_time',
			{ label: 'response, s', min: 0, max: 2, step: 0.01 },
		).on('change', saveWind);
		const windPhaseInput = windFolder.addInput(wind, 'phase_scale', { label: 'phase', min: 0, max: 2, step: 0.01 }).on('change', saveWind);
		const windAncestors = [gui, windFolder];
		const loadedPoseAncestors = [gui, windFolder, loadedPoseFolder];
		const windResponseAncestors = [gui, windFolder, windResponseFolder];
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindRoot, windAncestors, windFolder);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindEnabled, windAncestors, windEnabledInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLocalDirection, windAncestors, windDirectionInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLocalSpeed, windAncestors, windSpeedInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLoadedPoseEnabled, loadedPoseAncestors, loadedPoseEnabledInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLoadedPoseMaxLean, loadedPoseAncestors, loadedPoseMaxLeanInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLoadedPoseFullSpeed, loadedPoseAncestors, loadedPoseFullSpeedInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLoadedPoseGustMotion, loadedPoseAncestors, loadedPoseGustInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindLoadedPoseSpring, loadedPoseAncestors, loadedPoseSpringInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindPhaseScale, windAncestors, windPhaseInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindBendGain, windResponseAncestors, windBendInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindVariation, windResponseAncestors, windVariationInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindWaveScale, windAncestors, windWaveInput);
		this._registerQuickControlTarget(GRASS_GUI_TARGETS.grassWindSmoothingTime, windAncestors, windSmoothingInput);

		return gui;
	}

	private _isEnabled() {
		return this.config.tree.enabled !== false;
	}

	private _usesTileRenderer() {
		return this.config.tree.camera_tiles.enabled === true
			|| this.config.tree.camera_tiles.experimental_enabled === true;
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
		// Camera-tile material шарит uniform-map с green_mat — после его
		// пересоздания renderer обязан пересобраться от нового map.
		this._cameraTileRenderer?.dispose();
		this._cameraTileRenderer = null;
		this._islandGrassRenderer?.dispose();
		this._islandGrassRenderer = null;
		this._clearIslandGrassMonitors();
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
		this._pulsePropagationField.reset();
		this.visible = false;
	}

	private _disableAfterAllocationFailure(error: unknown) {
		console.error(
			`Grass allocation failed; renderer disabled to keep the page alive (hard cap ${GRASS_TOTAL_INSTANCE_MAX}).`,
			error,
		);
		this.config.tree.enabled = false;
		this.config.tree.camera_tiles.experimental_enabled = false;
		this._renderLayoutEditing = false;
		this._stableRenderLayout = null;
		this.saveConfig();
		this.releaseHeavyResources();
		(options.gui as any)?.refresh?.();
	}

	offsets_start: number[] = [];
	initWeed(
		width = 100,
		particlesCenter = this._usesTileRenderer()
			? 0
			: Math.round(this.config.tree.camera_tiles.near_per_chunk * this.config.tree.ch_size_c ** 2),
		particlesOuter = this._usesTileRenderer()
			? 0
			: Math.round(
				this.config.tree.camera_tiles.mid_per_chunk
				* Math.max(0, this.config.tree.ch_size ** 2 - this.config.tree.ch_size_c ** 2),
			)
	): Group {
		const nextSpawnWidth = Math.max(1, Number(width) || 1);
		const centerSpawnWidth = Math.min(nextSpawnWidth, Math.max(1, Number(this._centerSpawnWidth) || 1));
		const fullHalf = nextSpawnWidth * 0.5;
		const centerHalf = Math.min(fullHalf, centerSpawnWidth * 0.5);
		const hasOuterRing = centerHalf < fullHalf - 0.0001;
		const requestedCenterParticles = Math.max(0, Math.floor(Number(particlesCenter) || 0));
		const requestedOuterParticles = hasOuterRing
			? Math.max(0, Math.floor(Number(particlesOuter) || 0))
			: 0;
		const requestedTotalParticles = requestedCenterParticles + requestedOuterParticles;
		const safeScale = requestedTotalParticles > GRASS_TOTAL_INSTANCE_MAX
			? GRASS_TOTAL_INSTANCE_MAX / requestedTotalParticles
			: 1;
		const safeCenterParticles = Math.floor(requestedCenterParticles * safeScale);
		const safeOuterParticles = Math.floor(requestedOuterParticles * safeScale);
		const totalParticles = safeCenterParticles + safeOuterParticles;
		const nextLayoutKey = `${safeCenterParticles}|${safeOuterParticles}|${nextSpawnWidth.toFixed(6)}|${centerSpawnWidth.toFixed(6)}`;
		this._spawnWidth = nextSpawnWidth;
		this._centerSpawnWidth = centerSpawnWidth;
		this._layoutKey = nextLayoutKey;
		this.visible = this._isEnabled();
		if (!this._isEnabled()) {
			return this;
		}
		this._legacyRebuilds++;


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
		const rootDensityArray = new Uint8Array(totalParticles);
		rootDensityArray.fill(255);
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
		var rootDensityAttribute = new InstancedBufferAttribute(rootDensityArray, 1, true);
		var halfRootAngleSinAttribute = new InstancedBufferAttribute(halfRootAngleSinArray, 1);
		var halfRootAngleCosAttribute = new InstancedBufferAttribute(halfRootAngleCosArray, 1);
		var orientationAttribute = new InstancedBufferAttribute(orientationArray, 4);

		instanced_geometry.setAttribute('offset', offsetAttribute);
		instanced_geometry.setAttribute('regionRect', regionRectAttribute);
		instanced_geometry.setAttribute('orientation', orientationAttribute);
		instanced_geometry.setAttribute('stretch', stretchAttribute);
		instanced_geometry.setAttribute(GRASS_ROOT_DENSITY_ATTRIBUTE, rootDensityAttribute);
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
				uGrassTileSize: { value: nextSpawnWidth },
				uCenterHalf: { value: centerHalf },
				uMidHalf: { value: centerHalf },
				uBorderBlend: { value: 0 },
				uLodTransitionBlend: { value: 0 },
				uLodTransitionCurveMap: { value: this._lodTransitionCurveTexture },
				uLodExperimental: { value: 0 },
					uVerticalDetail: { value: 1 },
					uOuterEdgeFade: { value: 0 },
				uOrganicRootsEnabled: { value: 0 },
				uGrassGroundMaskEnabled: { value: 0 },
				uGroundHeightMaskEnabled: { value: 0 },
				uGroundHeightMaskMode: { value: 1 },
				uGroundHeightMaskMin: { value: -0.1 },
				uGroundHeightMaskMax: { value: 0.1 },
				uGroundHeightMaskInvert: { value: 0 },
				uGroundHeightMaskStrength: { value: 1 },
				uGroundHeightMaskCutoff: { value: 0.5 },
				uGroundHeightMaskSoftness: { value: 0.08 },

				map: { value: addTexture("grass/weed", "./assets/grass/weed.png") },
				alphaMap: { value: addTexture("grass/weed_alpha", "./assets/grass/weed_alpha.png") },
					_h: { value: this.config.tree.h },
					...createGrassVisualDepthUniforms(this.config.tree.visual_depth),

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
				uWindGlowEnabled: { value: this.config.tree.wind.enabled && this.config.tree.wind_glow.enabled ? 1 : 0 },
				uWindGlowDownColor: { value: hexToVec4Color(this.config.tree.wind_glow.down_color) },
				uWindGlowUpColor: { value: hexToVec4Color(this.config.tree.wind_glow.up_color) },
				uWindGlowMix: { value: this.config.tree.wind_glow.mix },
				uWindGlowThreshold: { value: this.config.tree.wind_glow.threshold },
				uWindGlowSoftness: { value: this.config.tree.wind_glow.softness },
				uWindGlowEcho: { value: this.config.tree.wind_glow.echo },
				uWindGlowTipStart: { value: this.config.tree.wind_glow.tip_start },
				uWindGlowActivity: { value: 0 },
					uInteractionMap: { value: this._interactionField.texture },
					uInteractionTexelSize: { value: new Vector2(1, 1) },
				uInteractionEnabled: { value: this.config.tree.interaction.enabled ? 1 : 0 },
				uInteractionMaxTilt: { value: this.config.tree.interaction.tilt },
				uInteractionDebugMixEnabled: { value: this.config.tree.interaction.application.mix_override_enabled ? 1 : 0 },
				uInteractionDebugMix: { value: this.config.tree.interaction.application.mix_override },
					uInteractionDebugTrailOnly: { value: this.config.tree.interaction.application.trail_only ? 1 : 0 },
					uInteractionThin: { value: 0.0 },
					uInteractionWindowSize: { value: nextSpawnWidth },
					uInteractionPulseEnabled: { value: this.config.tree.interaction.enabled && this.config.tree.interaction.pulse.enabled ? 1 : 0 },
					uInteractionPulseMode: { value: this.config.tree.interaction.pulse.mode === "press" ? 1 : 0 },
					uInteractionPulseColor: { value: hexToVec4Color(this.config.tree.interaction.pulse.color) },
					uInteractionPulseIslandColor: { value: hexToVec4Color(this.config.tree.interaction.pulse.island.color) },
					uInteractionPulseMix: { value: this.config.tree.interaction.pulse.mix },
					uInteractionPulseTravelTime: { value: this.config.tree.interaction.pulse.travel_time },
					uInteractionPulseFadeTime: { value: this.config.tree.interaction.pulse.fade_time },
					uInteractionPulseSoftness: { value: this.config.tree.interaction.pulse.softness },
					uInteractionPulsePressureMin: { value: this.config.tree.interaction.pulse.pressure_range.min },
					uInteractionPulsePressureMax: { value: this.config.tree.interaction.pulse.pressure_range.max },
					uInteractionPulseSpreadEnabled: { value: 0 },
					uInteractionPulseSpreadMap: { value: this._pulsePropagationField.texture },
					uInteractionPulseSpreadTexelSize: { value: new Vector2(1, 1) },
					uInteractionPulseSpreadMix: { value: this.config.tree.interaction.pulse.island.mix },
					uInteractionPulseSpreadFadeInTime: { value: this.config.tree.interaction.pulse.island.fade_in_time },
					uInteractionPulseSpreadEndFalloffWidth: { value: this.config.tree.interaction.pulse.island.end_falloff_width },
					uInteractionPulseSpreadReleaseTime: { value: this.config.tree.interaction.pulse.island.release_time },
					uInteractionPulseSpreadReach: { value: getGrassIslandReachWorld(this.config.tree.interaction.pulse.island) },
					uInteractionPulseElapsed: { value: 0 },

				uAmbientPulseTime: { value: this._ambientPulseTime },
				uWindVariation: { value: this.config.tree.wind.variation },
				uWindBendStrength: { value: this.config.tree.wind.bend_gain },
				uWindWaveScale: { value: this.config.tree.wind.wave_scale },
				uWindElasticEnabled: { value: this.config.tree.wind.elastic_return_enabled ? 1 : 0 },
				uWindElasticity: { value: this.config.tree.wind.elasticity },
				uWindElasticDamping: { value: this.config.tree.wind.elastic_damping },
				uWindLoadedPoseEnabled: { value: this.config.tree.wind.loaded_pose.enabled ? 1 : 0 },
				uWindLoadedPoseLoad: { value: 0 },
				uWindLoadedPoseMaxLean: {
					value: grassWindDegreesToRadians(this.config.tree.wind.loaded_pose.max_lean_deg),
				},
				uWindLoadedPoseGustMotion: { value: this.config.tree.wind.loaded_pose.gust_motion },
				uWindLoadedPoseSpring: { value: this.config.tree.wind.loaded_pose.spring },
				uWindDirection: { value: new Vector2(1, 1).normalize() },
				uWindPhase: { value: this._windPhase },
			},
			vertexShader: GRASS_VERTEX_SRC,
			fragmentShader: GRASS_FRAGMENT_SRC,
			// side: DoubleSide
		});
		green_mat.name = "Grass:LegacyInstancedSurface";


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
	private readonly _fieldShiftScratch = new Vector3()
	_interactionRootOffset = new Vector2()
	_interactionWindowCenter = new Vector2()
	_interactionWindowFieldCenter = new Vector2()
	_interactionTexelSize = new Vector2(1, 1)
	_meshFieldCenter = new Vector2()
	_interactionContactField = new Vector2()
	_interactionCarrierContact = new Vector2()
	_interactionLegacyCenter = new Vector2()
	_interactionCarrierCenter = new Vector2()
	private _getWindowWidth(world: GrassWorldContext) {
		return world.getWindowWidth(this.config.tree.ch_size);
	}

	private _getCenterWindowWidth(world: GrassWorldContext) {
		return Math.min(
			this._getWindowWidth(world),
			world.getWindowWidth(this.config.tree.ch_size_c)
		);
	}

	private _getZoneChunkCounts(world: GrassWorldContext) {
		const windowTiles = world.getWindowChSize(this.config.tree.ch_size, 1);
		const nearTiles = Math.min(
			windowTiles,
			world.getWindowChSize(this.config.tree.ch_size_c, 1),
		);
		const midTiles = Math.max(
			nearTiles,
			Math.min(
				windowTiles,
				world.getWindowChSize(this.config.tree.camera_tiles.mid_ch_size, nearTiles),
			),
		);
		const experimental = this.config.tree.camera_tiles.experimental_enabled === true;
		const nearChunks = nearTiles * nearTiles;
		const totalChunks = windowTiles * windowTiles;
		const midWindowChunks = experimental ? midTiles * midTiles : totalChunks;
		return {
			windowTiles,
			nearTiles,
			midTiles,
			nearChunks,
			midChunks: Math.max(0, midWindowChunks - nearChunks),
			farChunks: experimental ? Math.max(0, totalChunks - midWindowChunks) : 0,
		};
	}

	private _getZoneBudget(world: GrassWorldContext): GrassZoneBudget {
		const counts = this._getZoneChunkCounts(world);
		const cameraTiles = this.config.tree.camera_tiles.enabled === true;
		const experimental = this.config.tree.camera_tiles.experimental_enabled === true;
		const requestedNearInstances = Math.round(this.config.tree.camera_tiles.near_per_chunk * counts.nearChunks);
		const requestedMidInstances = Math.round(this.config.tree.camera_tiles.mid_per_chunk * counts.midChunks);
		const requestedFarInstances = experimental
			? Math.round(this.config.tree.camera_tiles.far_per_chunk * counts.farChunks)
			: 0;
		const requestedInstances = requestedNearInstances + requestedMidInstances + requestedFarInstances;
		const budgetScale = requestedInstances > GRASS_TOTAL_INSTANCE_MAX
			? GRASS_TOTAL_INSTANCE_MAX / requestedInstances
			: 1;
		const nearInstances = Math.floor(requestedNearInstances * budgetScale);
		const midInstances = Math.floor(requestedMidInstances * budgetScale);
		const farInstances = Math.floor(requestedFarInstances * budgetScale);
		const maxPerChunk = budgetScale * Math.max(
			this.config.tree.camera_tiles.near_per_chunk,
			this.config.tree.camera_tiles.mid_per_chunk,
			experimental ? this.config.tree.camera_tiles.far_per_chunk : 0,
		);

		return {
			mode: cameraTiles
				? experimental ? "Camera Tiles N / M / F" : "Camera Tiles Center / Outer"
				: experimental ? "Full Tiles N / M / F" : "Legacy Center / Outer",
			layoutMode: experimental ? "Near / Mid / Far" : "Center / Outer",
			rendererMode: cameraTiles
				? "Camera culled tiles"
				: experimental ? "Full tile layout" : "Legacy full window",
			cameraTiles,
			experimental,
			chunkWorld: Math.max(1, Number(world.getChunkWorldSize()) || 1),
			windowTiles: counts.windowTiles,
			nearTiles: counts.nearTiles,
			midTiles: counts.midTiles,
			nearChunks: counts.nearChunks,
			midChunks: counts.midChunks,
			farChunks: counts.farChunks,
			nearInstances,
			midInstances,
			farInstances,
			totalInstances: nearInstances + midInstances + farInstances,
			requestedInstances,
			budgetLimited: budgetScale < 0.999999,
			maxPerChunk,
		};
	}

	private _getInteractionThin(zoneBudget: GrassZoneBudget) {
		const density = zoneBudget.maxPerChunk / Math.max(0.0001, zoneBudget.chunkWorld ** 2);
		const t = smoothStep01((density - 18) / (92 - 18));
		return Math.min(0.34, t * 0.34);
	}

	// Minimal shared-map integration hook. Preview and CPU compactor use the
	// same deterministic field sampler/config; no second debug-only map exists.
	public isDensityMapEnabled() {
		return this.config.tree.enabled !== false
			&& (this.config.tree.camera_tiles.experimental_enabled === true
				|| this.config.tree.camera_tiles.enabled === true)
			&& this.config.tree.camera_tiles.organic_roots_enabled === true
			&& this.config.tree.camera_tiles.density_map.enabled === true;
	}

	public isLodTransitionMapAvailable() {
		return this._isEnabled()
			&& this._cameraTileRenderer != null
			&& this._cameraTileRenderer.visible;
	}

	public getLodTransitionMapSnapshot(): GrassLodMapSnapshot | null {
		if (!this.isLodTransitionMapAvailable() || !this._cameraTileRenderer) return null;
		return {
			...this._cameraTileRenderer.getLodDebugSnapshot(),
			lodCurveSamples: this._lodTransitionCurveData,
		};
	}

	public isDensityMapDebugEnabled() {
		return (this.config.tree.camera_tiles.experimental_enabled === true
				|| this.config.tree.camera_tiles.enabled === true)
			&& this.config.tree.camera_tiles.organic_roots_enabled === true
			&& this.config.tree.camera_tiles.density_map.enabled === true
			&& this.config.tree.camera_tiles.debug.enabled === true;
	}

	public sampleDensityMapAtField(fieldX: number, fieldZ: number, chunkWorld: number) {
		if (this._cameraTileRenderer) {
			return this._cameraTileRenderer.sampleDensityMapAtField(
				fieldX,
				fieldZ,
				chunkWorld,
				this.config.tree.camera_tiles.density_map,
				this._densityMapPeriod,
			);
		}
		return sampleGrassDensityMap(
			fieldX,
			fieldZ,
			chunkWorld,
			this.config.tree.camera_tiles.density_map,
			this._densityMapPeriod,
		);
	}

	public isPulseSpreadDebugMapEnabled() {
		return this.config.tree.interaction.pulse.island.debug_map_enabled === true;
	}

	public isPulseContactDebugMapEnabled() {
		return this.config.tree.interaction.pulse.debug_map_enabled === true;
	}

	public isPulseContactMapAvailable() {
		return this.config.tree.enabled !== false
			&& this.config.tree.interaction.enabled === true
			&& this._interactionField.getDebugSnapshot() !== null;
	}

	public getPulseContactDebugSnapshot(): GrassInteractionDebugSnapshot | null {
		return this._interactionField.getDebugSnapshot();
	}

	public samplePulseContactDebugAtField(fieldX: number, fieldZ: number) {
		return this._interactionField.sampleDebugPacked(fieldX, fieldZ);
	}

	public getPulseContactDebugChannels() {
		return this.config.tree.interaction.pulse.debug_channels;
	}

	public isPulseSpreadMapAvailable() {
		return this.config.tree.enabled !== false
			&& this.config.tree.interaction.enabled === true
			&& this.config.tree.interaction.pulse.island.enabled === true
			&& this._pulsePropagationField.ready;
	}

	public getPulseSpreadDebugChannels() {
		return this.config.tree.interaction.pulse.island.debug_channels;
	}

	public getPulseSpreadDebugSnapshot(): GrassPulseSpreadDebugSnapshot | null {
		return this._pulsePropagationField.getDebugSnapshot();
	}

	public samplePulseSpreadDebugAtField(fieldX: number, fieldZ: number) {
		return this._pulsePropagationField.sampleDebugPacked(fieldX, fieldZ);
	}

	private _sampleEffectiveGrassDensityAtField(
		worldField: GrassWorldFieldPort,
		fieldX: number,
		fieldZ: number,
		chunkWorld: number,
	) {
		const ownDensity = this.isDensityMapEnabled()
			? this.sampleDensityMapAtField(fieldX, fieldZ, chunkWorld)
			: 1;
		const groundMode = this.config.tree.camera_tiles.ground_mask.mode;
		if (groundMode === "off") return ownDensity;
		const groundDensity = worldField.sampleGroundHeightMaskAtField(fieldX, fieldZ);
		return groundMode === "replace" ? groundDensity : ownDensity * groundDensity;
	}

	private _getPulseSpreadMaskKey(worldField: GrassWorldFieldPort, chunkWorld: number) {
		const tiles = this.config.tree.camera_tiles;
		const density = tiles.density_map;
		const densityEnabled = this.isDensityMapEnabled();
		const groundMode = tiles.ground_mask.mode;
		return [
			densityEnabled ? 1 : 0,
			densityEnabled ? density.scale_ch : "-",
			densityEnabled ? density.coverage : "-",
			densityEnabled ? density.softness : "-",
			densityEnabled ? density.seed : "-",
			densityEnabled ? density.samples_per_chunk : "-",
			chunkWorld.toFixed(5),
			worldField.getWorldPeriod().toFixed(5),
			groundMode,
			groundMode === "off" ? "-" : worldField.getGroundHeightMaskKey(),
		].join("|");
	}

	private _getInteractionWindowWidth(world: GrassWorldContext, grassWindowWidth = this._getWindowWidth(world)) {
		return Math.max(
			grassWindowWidth,
			world.getWindowWidth(this.config.tree.interaction.ch_size)
		);
	}

	update(
		renderer: WebGLRenderer,
		delta: number,
		elapsed: number,
		worldInput: GrassWorldInput,
		heroInteraction: GrassInteractionState | null,
		camera: Camera | null = null,
		windInput: GrassWindInput = null,
		islandInput: IslandSurfaceInput = null,
	) {
		const world = resolveGrassWorldContext(worldInput);
		this.authoredSchematicSource.setWorldContext(world);
		const wind = resolveGrassWindContext(windInput);
		const islandField = resolveIslandSurfaceContext(islandInput);
		this._syncWorldAvailability(world);
		this._normalizeConfig();
		this._syncLodTransitionCurveTexture();
		const enabled = this._isEnabled();
		const energyContactUnavailableReason = !enabled
			? "Grass is disabled"
			: !this.config.tree.interaction.enabled
				? "Grass Interaction is disabled"
				: !world.worldField
					? "Grass world port is unavailable"
					: !heroInteraction
						? "No Grass contact producer attached"
						: "Grass contact update has not completed";
		this._energySurfaceState.beginFrame(
			this.config.tree.energy_transfer,
			energyContactUnavailableReason,
		);
		const traceEnabled = this.config.tree.camera_tiles.debug.enabled === true;
		world.getAnchorPosition(this.position);
		world.worldToFieldPosition(this.position, this._meshFieldCenter);
		this._densityMapPeriod = world.getWorldPeriod();
		if (this._grassMesh) {
			this._grassMesh.visible = enabled;
		}

		let nextSpawnWidth: number;
		let nextCenterSpawnWidth: number;
		let zoneBudget: GrassZoneBudget;
		if (this._renderLayoutEditing && this._stableRenderLayout) {
			nextSpawnWidth = this._stableRenderLayout.spawnWidth;
			nextCenterSpawnWidth = this._stableRenderLayout.centerSpawnWidth;
			zoneBudget = this._stableRenderLayout.zoneBudget;
		} else {
			nextSpawnWidth = this._getWindowWidth(world);
			nextCenterSpawnWidth = this._getCenterWindowWidth(world);
			zoneBudget = this._getZoneBudget(world);
			this._stableRenderLayout = {
				spawnWidth: nextSpawnWidth,
				centerSpawnWidth: nextCenterSpawnWidth,
				zoneBudget,
			};
		}
		// Tile renderer читает structural carrier world-port. Без него честный
		// fallback — legacy-окно над пустой плоскостью.
		const tileRendererActive = (zoneBudget.experimental || zoneBudget.cameraTiles)
			&& world.worldField != null;
		this._syncVerticalLod(world, camera, zoneBudget.chunkWorld, delta);
		// Слой гаснет только когда сглаженный вес дошёл до нуля — off не режет
		// последние травинки посреди их alpha-рампы.
		const verticalOff = this._verticalLodTier === "off" && this._verticalDetail <= 0.012;

		const traceCenterX = this.config.tree.camera_tiles.organic_roots_enabled
			? Math.round(this._meshFieldCenter.x / zoneBudget.chunkWorld) * zoneBudget.chunkWorld - this._meshFieldCenter.x
			: 0;
		const traceCenterZ = this.config.tree.camera_tiles.organic_roots_enabled
			? Math.round(this._meshFieldCenter.y / zoneBudget.chunkWorld) * zoneBudget.chunkWorld - this._meshFieldCenter.y
			: 0;
		// Y-границы вертикали рисуются рамками тех же tier-токенов, что XZ-сетка.
		const verticalLodConfig = this.config.tree.camera_tiles.vertical_lod;
		let verticalTraceLevels = this._emptyVerticalTraceLevels;
		if (traceEnabled && verticalLodConfig.enabled) {
			this._verticalTraceLevels[0].height = verticalLodConfig.near_end_cells * zoneBudget.chunkWorld;
			this._verticalTraceLevels[1].height = verticalLodConfig.fit_end_cells * zoneBudget.chunkWorld;
			this._verticalTraceLevels[2].height = verticalLodConfig.far_end_cells * zoneBudget.chunkWorld;
			verticalTraceLevels = this._verticalTraceLevels;
		}
		this._chunkTrace.update(
			traceEnabled,
			zoneBudget.chunkWorld,
			[
				{ id: "near", outerWindow: zoneBudget.nearTiles, color: GRASS_CAMERA_TILES_DEBUG_COLORS.near },
				{ id: "mid", outerWindow: zoneBudget.midTiles, color: GRASS_CAMERA_TILES_DEBUG_COLORS.mid },
				{ id: "far", outerWindow: zoneBudget.windowTiles, color: GRASS_CAMERA_TILES_DEBUG_COLORS.far },
			],
			Math.abs(world.getTerrainAmplitude())
				+ 0.08
				+ this.config.tree.camera_tiles.debug.height_offset,
			traceCenterX,
			traceCenterZ,
			verticalTraceLevels,
		);
		if (!enabled) {
			this.releaseHeavyResources();
			this._chunkTrace.visible = traceEnabled;
			this.visible = traceEnabled;
			if (world.worldField) {
				this._syncWorldLayerAdapters(world.worldField, islandField, zoneBudget, false, tileRendererActive);
			}
			this.chunkRepresentationProvider.refresh();
			this._chunkLayerControl?.refreshRepresentation();
			this._debugGizmoAdapter.sync(world.worldField, null, this._interactionField.debugState);
			return;
		}
		this.visible = true;
		// N/M/F использует один и тот же tile-layout с оптимизацией камеры и без
		// неё. Legacy-мегабуфер остаётся только для Center/Outer без Camera Tiles.
		this._cameraTileMonitor.layout_state = this._renderLayoutEditing ? "pending" : "stable";
		this._cameraTileMonitor.root_layout = tileRendererActive
			? this.config.tree.camera_tiles.organic_roots_enabled ? "canonical field chunks" : "R2 fallback"
			: "legacy random";
		this._cameraTileMonitor.transition_blend_ch = zoneBudget.experimental
			? this.config.tree.camera_tiles.transition_blend_ch
			: 0;
		this._cameraTileMonitor.transition_blend_world = zoneBudget.experimental
			? this.config.tree.camera_tiles.transition_blend_ch * zoneBudget.chunkWorld
			: 0;
		const nextInteractionWidth = this._getInteractionWindowWidth(world, nextSpawnWidth);
		const nextInteractionThin = this._getInteractionThin(zoneBudget);
		this._interactionField.setDebugUiState({
			showHeightMeter: this.config.tree.interaction.preview.enabled === true,
		});
		const legacyCenterCount = tileRendererActive ? 0 : zoneBudget.nearInstances;
		const legacyOuterCount = tileRendererActive ? 0 : zoneBudget.midInstances;
		const nextLayoutKey = `${legacyCenterCount}|${legacyOuterCount}|${nextSpawnWidth.toFixed(6)}|${nextCenterSpawnWidth.toFixed(6)}`;
		this._centerSpawnWidth = nextCenterSpawnWidth;
		if (!this.green_mat || this._layoutKey !== nextLayoutKey) {
			try {
				this.initWeed(nextSpawnWidth, legacyCenterCount, legacyOuterCount);
			} catch (ex) {
				this._disableAfterAllocationFailure(ex);
				return;
			}
		}

		if (!this.green_mat) return;
		world.bindMaterialUniforms(this.green_mat);
		world.getAnchorPosition(this.position);

		// Trail-memory и волна распространения живут в field-space концентрического
		// WorldField; без порта мира они честно простаивают.
		const interactionWorldField = world.worldField;
		world.getFieldShiftWorld(this._fieldShiftScratch);
		this._interactionRootOffset.set(this._fieldShiftScratch.x, this._fieldShiftScratch.z);
		this._flowOffset.copy(this._interactionRootOffset);
		this.green_mat.uniforms.uInteractionRootOffset.value.copy(this._interactionRootOffset);

		if (this.config.tree.interaction.enabled && interactionWorldField) {
			this._interactionField.update(
				renderer,
				delta,
				elapsed,
				heroInteraction,
				interactionWorldField,
				nextInteractionWidth,
				this.config.tree.interaction,
				this.config.tree.h,
			);
			this._energySurfaceState.publishContact(
				this._interactionField.getResolvedEnergyContact(),
			);
		} else {
			this._interactionField.reset();
		}

		this._interactionField.getWindowCenterField(this._interactionWindowFieldCenter);
		const pulseIsland = this.config.tree.interaction.pulse.island;
		const pulseSpreadEnabled = this.config.tree.interaction.enabled
			&& pulseIsland.enabled
			&& interactionWorldField != null;
		if (pulseSpreadEnabled && interactionWorldField) {
			const chunkWorld = Math.max(0.25, Number(world.getChunkWorldSize()) || 0.25);
			this._pulseSpreadMaskWorldField = interactionWorldField;
			this._pulseSpreadMaskChunkWorld = chunkWorld;
			this._pulsePropagationField.update({
				elapsed,
				windowCenterX: this._interactionWindowFieldCenter.x,
				windowCenterZ: this._interactionWindowFieldCenter.y,
				windowSize: nextInteractionWidth,
				chunkSize: chunkWorld,
				samplesPerChunk: pulseIsland.cells_per_chunk > 0
					? pulseIsland.cells_per_chunk
					: this.config.tree.camera_tiles.density_map.samples_per_chunk,
				maskKey: this._getPulseSpreadMaskKey(interactionWorldField, chunkWorld),
				pulsePressureMin: this.config.tree.interaction.pulse.pressure_range.min,
				pulsePressureMax: this.config.tree.interaction.pulse.pressure_range.max,
				pulseTravelTime: this.config.tree.interaction.pulse.travel_time,
				pulseSoftness: this.config.tree.interaction.pulse.softness,
				seeds: this._interactionField.getPulseSeeds(),
				config: pulseIsland,
				sampleEffectiveDensity: this._samplePulseSpreadMask,
			});
		} else {
			this._pulsePropagationField.reset();
		}
		this._interactionWindowCenter
			.copy(this._interactionWindowFieldCenter)
			.sub(this._meshFieldCenter);
		this.green_mat.uniforms.uInteractionWindowCenter.value.copy(this._interactionWindowCenter);
		this._interactionField.getTexelSize(this._interactionTexelSize);
		this.green_mat.uniforms.uInteractionTexelSize.value.copy(this._interactionTexelSize);

		const debugState = this._interactionField.debugState;
		if (heroInteraction) {
			world.worldToFieldPosition(heroInteraction.position, this._interactionContactField);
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
		applyGrassVisualDepthUniforms(this.green_mat, this.config.tree.visual_depth);
		this.green_mat.uniforms.uAnimationEnabled.value = this.config.tree.animation.enabled ? 1 : 0;
		this.green_mat.uniforms.uAnimationColor.value = hexToVec4Color(this.config.tree.animation.color);
		this.green_mat.uniforms.uAnimationMix.value = this.config.tree.animation.mix;
		this.green_mat.uniforms.uAnimationDuration.value = this.config.tree.animation.duration;
		this.green_mat.uniforms.uAnimationPause.value = this.config.tree.animation.pause;
		this.green_mat.uniforms.uAnimationSoftness.value = this.config.tree.animation.softness;
		this.green_mat.uniforms.uAnimationScatter.value = this.config.tree.animation.scatter;
		this.green_mat.uniforms.uWindGlowEnabled.value = this.config.tree.wind.enabled && this.config.tree.wind_glow.enabled ? 1 : 0;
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
		this.green_mat.uniforms.uInteractionDebugMixEnabled.value = this.config.tree.interaction.application.mix_override_enabled ? 1 : 0;
		this.green_mat.uniforms.uInteractionDebugMix.value = this.config.tree.interaction.application.mix_override;
			this.green_mat.uniforms.uInteractionDebugTrailOnly.value = this.config.tree.interaction.application.trail_only ? 1 : 0;
			this.green_mat.uniforms.uInteractionThin.value = nextInteractionThin;
			this.green_mat.uniforms.uInteractionWindowSize.value = nextInteractionWidth;
			this.green_mat.uniforms.uInteractionPulseEnabled.value = this.config.tree.interaction.enabled && this.config.tree.interaction.pulse.enabled ? 1 : 0;
			this.green_mat.uniforms.uInteractionPulseMode.value = this.config.tree.interaction.pulse.mode === "press" ? 1 : 0;
			this.green_mat.uniforms.uInteractionPulseColor.value = hexToVec4Color(this.config.tree.interaction.pulse.color);
			this.green_mat.uniforms.uInteractionPulseIslandColor.value = hexToVec4Color(this.config.tree.interaction.pulse.island.color);
			this.green_mat.uniforms.uInteractionPulseMix.value = this.config.tree.interaction.pulse.mix;
			this.green_mat.uniforms.uInteractionPulseTravelTime.value = this.config.tree.interaction.pulse.travel_time;
			this.green_mat.uniforms.uInteractionPulseFadeTime.value = this.config.tree.interaction.pulse.fade_time;
			this.green_mat.uniforms.uInteractionPulseSoftness.value = this.config.tree.interaction.pulse.softness;
					this.green_mat.uniforms.uInteractionPulsePressureMin.value = this.config.tree.interaction.pulse.pressure_range.min;
					this.green_mat.uniforms.uInteractionPulsePressureMax.value = this.config.tree.interaction.pulse.pressure_range.max;
				this.green_mat.uniforms.uInteractionPulseSpreadEnabled.value = pulseSpreadEnabled && this._pulsePropagationField.ready ? 1 : 0;
				this.green_mat.uniforms.uInteractionPulseSpreadMap.value = this._pulsePropagationField.texture;
				const pulseSpreadResolution = Math.max(1, this._pulsePropagationField.resolution);
				this.green_mat.uniforms.uInteractionPulseSpreadTexelSize.value.set(
					1 / pulseSpreadResolution,
					1 / pulseSpreadResolution,
				);
				this.green_mat.uniforms.uInteractionPulseSpreadMix.value = pulseIsland.mix;
				this.green_mat.uniforms.uInteractionPulseSpreadFadeInTime.value = pulseIsland.fade_in_time;
				this.green_mat.uniforms.uInteractionPulseSpreadEndFalloffWidth.value = pulseIsland.end_falloff_width;
				this.green_mat.uniforms.uInteractionPulseSpreadReleaseTime.value = pulseIsland.release_time;
				this.green_mat.uniforms.uInteractionPulseSpreadReach.value = getGrassIslandReachWorld(pulseIsland);
				this.green_mat.uniforms.uInteractionPulseElapsed.value = elapsed;

		this._updateWindUniforms(this.green_mat, delta, world, heroInteraction, wind);

		this.green_mat.uniforms._h.value = this.config.tree.h;
		this.green_mat.uniforms.uGrassWindowSize.value = nextSpawnWidth;
		this.green_mat.uniforms.uCenterHalf.value = Math.min(nextSpawnWidth, nextCenterSpawnWidth) * 0.5;
		this.green_mat.uniforms.uMidHalf.value = zoneBudget.midTiles * zoneBudget.chunkWorld * 0.5;
		this.green_mat.uniforms.uLodExperimental.value = zoneBudget.experimental ? 1 : 0;
		this.green_mat.uniforms.uVerticalDetail.value = this._verticalDetail;
		// Растворение внешнего края окна: чанки → world units, не шире полуокна.
		this.green_mat.uniforms.uOuterEdgeFade.value = Math.min(
			this.config.tree.camera_tiles.edge_fade_ch * zoneBudget.chunkWorld,
			nextSpawnWidth * 0.5,
		);
		this.green_mat.uniforms.uOrganicRootsEnabled.value = this.config.tree.camera_tiles.organic_roots_enabled ? 1 : 0;
		this.green_mat.uniforms.uGrassGroundMaskEnabled.value = this.config.tree.camera_tiles.ground_mask.mode === "off" ? 0 : 1;
		this.green_mat.uniforms.uLodTransitionBlend.value = zoneBudget.experimental
			? this.config.tree.camera_tiles.transition_blend_ch * zoneBudget.chunkWorld
			: 0;
		this.green_mat.uniforms.uBorderBlend.value = zoneBudget.midChunks > 0
			? this.config.tree.border_blend * nextCenterSpawnWidth
			: 0;
		// this.time += 1 / 100;
		// this.green_mat.uniforms.time.value = this.time;

		// this.updateWeed(morphMesh);

		this._updateCameraTiles(world, camera, zoneBudget, delta, tileRendererActive);
		this._updateIslandGrass(islandField, camera, zoneBudget, heroInteraction);
		// Вертикальный off: рендер наземной травы гаснет (стоимость draw = 0),
		// но буферы и streaming сохраняются для мгновенного возврата; гистерезис
		// не даёт миганию на границе. Островная трава живёт своей политикой.
		if (verticalOff) {
			if (this._grassMesh) this._grassMesh.visible = false;
			if (this._cameraTileRenderer) this._cameraTileRenderer.visible = false;
		}
		if (world.worldField) {
			this._syncWorldLayerAdapters(world.worldField, islandField, zoneBudget, true, tileRendererActive);
		}
		this.chunkRepresentationProvider.refresh();
		this._chunkLayerControl?.refreshRepresentation();
		this._debugGizmoAdapter.sync(world.worldField, heroInteraction, this._interactionField.debugState);
	}

	/**
	 * Вертикальная политика по общему SurfaceVerticalLodPolicy: высота камеры
	 * над фактической поверхностью в клетках → стабильный tier near/fit/far/off
	 * с гистерезисом + плавный вес детализации. Полёт по Y меняет только
	 * качество представления; XZ identity и retained records не пересеиваются.
	 */
	private _syncVerticalLod(
		world: GrassWorldContext,
		camera: Camera | null,
		chunkWorld: number,
		delta: number,
	) {
		const config = this.config.tree.camera_tiles.vertical_lod;
		const worldField = world.worldField;
		if (!config.enabled || !camera || !worldField) {
			this._verticalLodTier = "near";
			this._verticalDetail = 1;
			this._cameraTileMonitor.vertical_lod = !config.enabled
				? "Off"
				: !camera ? "No camera" : "No world port";
			this._cameraTileMonitor.altitude_cells = 0;
			this._cameraTileMonitor.vertical_detail = 1;
			return;
		}
		camera.getWorldPosition(this._verticalCameraPosition);
		const surfaceY = worldField.sampleHeightWorld(this._verticalCameraPosition);
		const altitudeWorld = Math.max(0, this._verticalCameraPosition.y - surfaceY);
		const altitudeCells = altitudeWorld / Math.max(0.0001, chunkWorld);
		this._verticalLodTier = resolveSurfaceVerticalLod(
			altitudeCells,
			this._verticalLodTier,
			config,
		);
		// «Затянутые границы»: применённый вес догоняет цель экспоненциально,
		// поэтому даже при быстром подъёме травинки проходят свою alpha-рампу
		// за smoothing_s, а не за кадр пересечения границы.
		const targetDetail = computeSurfaceRepresentationWeight(altitudeCells, config);
		const smoothing = Math.max(0, config.smoothing_s);
		const responseK = smoothing <= 0.0001
			? 1
			: 1 - Math.exp(-Math.max(0, delta) / smoothing);
		this._verticalDetail += (targetDetail - this._verticalDetail) * responseK;
		if (Math.abs(targetDetail - this._verticalDetail) < 0.001) {
			this._verticalDetail = targetDetail;
		}
		this._cameraTileMonitor.vertical_lod = this._verticalLodTier;
		this._cameraTileMonitor.altitude_cells = altitudeCells;
		this._cameraTileMonitor.vertical_detail = this._verticalDetail;
	}

	/** Representation читает доступность порта мира между кадрами. */
	private _syncWorldAvailability(world: GrassWorldContext) {
		const attached = world.worldField != null;
		if (this._lastWorldAttached === attached) return;
		this._lastWorldAttached = attached;
		this._chunkLayerControl?.refresh();
	}

	/** Future scene wiring: общий host регистрирует provider и гасит legacy view. */
	setDebugGizmoHostAttached(attached: boolean) {
		this._debugGizmoAdapter.setHostAttached(attached);
	}

	private _syncWorldLayerAdapters(
		worldField: GrassWorldFieldPort,
		islandField: IslandSurfaceContext,
		zoneBudget: GrassZoneBudget,
		enabled: boolean,
		tileRendererActive: boolean,
	) {
		this._groundWorldLayerAdapter.sync({
			enabled,
			available: tileRendererActive,
			worldField,
			renderer: this._cameraTileRenderer,
			chunkWorld: zoneBudget.chunkWorld,
			windowTiles: zoneBudget.windowTiles,
			nearTiles: zoneBudget.nearTiles,
			midTiles: zoneBudget.midTiles,
			focusFieldX: this._meshFieldCenter.x,
			focusFieldZ: this._meshFieldCenter.y,
			requestedInstances: zoneBudget.requestedInstances,
			candidateInstances: zoneBudget.totalInstances,
			maxInstances: GRASS_TOTAL_INSTANCE_MAX,
		});
		this._islandWorldLayerAdapter.sync({
			enabled: enabled && this._islandSurfaceRuntimeConfig.enabled === true,
			worldField,
			islandField,
			renderer: this._islandGrassRenderer,
			maxInstances: this._islandSurfaceRuntimeConfig.max_instances,
		});
	}

	private _updateWindUniforms(
		material: RawShaderMaterial,
		delta: number,
		world: GrassWorldContext,
		heroInteraction: GrassInteractionState | null,
		windContext: GrassWindContext,
	) {
		const dt = Math.max(0, Math.min(0.1, delta));
		if (this.config.tree.animation.enabled) {
			this._ambientPulseTime = (this._ambientPulseTime + dt) % 4096;
		}
		material.uniforms.uAmbientPulseTime.value = this._ambientPulseTime;

		const wind = this.config.tree.wind;
		// Legacy Surface Wind sync приходит через wind-port, а не через world-port
		// и не прямым чтением MorphMesh Environment.
		const syncEnvironmentWind = windContext.getSurfaceWindSync(this._surfaceWindSyncState);
		const localWindDirection = syncEnvironmentWind
			? this._surfaceWindSyncState.directionDeg
			: wind.local_direction_deg;
		const localWindSpeed = syncEnvironmentWind
			? this._surfaceWindSyncState.speed
			: wind.local_speed;
		const localWindStrength = syncEnvironmentWind
			? this._surfaceWindSyncState.bendStrength
			: wind.bend_gain;
		const localWaveScale = syncEnvironmentWind
			? this._surfaceWindSyncState.waveScale
			: wind.wave_scale;
		const consumerMode = windContext.available ? windContext.getConsumerMode() : "off";
		let targetDirectionDeg = localWindDirection;
		let targetPhysicalSpeed = localWindSpeed;
		let targetBendStrength = localWindStrength;
		let targetWaveScale = localWaveScale;
		let source = syncEnvironmentWind ? "Local · Surface Legacy" : "Local · Grass";

		if (windContext.available) {
			const windSamplePosition = this._windSamplePosition.copy(
				heroInteraction?.position ?? this.position,
			);
			if (world.worldField) {
				windSamplePosition.y = world.worldField.sampleHeightWorld(windSamplePosition)
					+ GRASS_WIND_SURFACE_SAMPLE_OFFSET;
			}
			const resolved = windContext.resolveDirectionalWind(
				localWindDirection,
				localWindSpeed,
				windSamplePosition,
				this._resolvedWindState,
			);
			targetDirectionDeg = resolved.directionToDeg;
			targetPhysicalSpeed = resolved.horizontalSpeed;
			const referenceSpeed = windContext.getReferenceSpeed();
			const worldBendStrength = wind.bend_gain
				* Math.max(0, Math.min(
					2.5,
					resolved.worldHorizontalSpeed / referenceSpeed,
				));
			if (consumerMode === "world") {
				targetBendStrength = worldBendStrength;
				targetWaveScale = wind.wave_scale;
				source = "World";
			} else if (consumerMode === "blend") {
				const blend = clamp01(windContext.getConsumerMix());
				targetBendStrength = mixNumber(localWindStrength, worldBendStrength, blend);
				targetWaveScale = mixNumber(localWaveScale, wind.wave_scale, blend);
				source = syncEnvironmentWind ? "Blend · Surface + World" : "Blend · Grass + World";
			} else if (consumerMode === "off") {
				targetPhysicalSpeed = 0;
				targetBendStrength = 0;
				targetWaveScale = wind.wave_scale;
				source = "Off · Consumer";
			}
		} else {
			// Заглушка «без ветра»: порт не даёт мировых значений, трава неподвижна.
			targetPhysicalSpeed = 0;
			targetBendStrength = 0;
			source = "Off · No wind provider";
		}

		if (!wind.enabled) {
			targetPhysicalSpeed = 0;
			targetBendStrength = 0;
			source = "Off · Grass";
		}
		const targetDirectionRad = targetDirectionDeg * Math.PI / 180;
		const immediate = !wind.enabled || consumerMode === "off";
		const response = Math.max(0, wind.smoothing_time);
		const responseK = immediate || response <= 0.0001
			? 1
			: 1 - Math.exp(-dt / response);
		if (!this._windStateInitialized) {
			this._smoothedWindDirectionRad = targetDirectionRad;
			this._smoothedWindSpeed = targetPhysicalSpeed;
			this._smoothedWindStrength = targetBendStrength;
			this._smoothedWindWaveScale = targetWaveScale;
			this._windStateInitialized = true;
		} else {
			this._smoothedWindDirectionRad += shortestAngleDelta(
				this._smoothedWindDirectionRad,
				targetDirectionRad,
			) * responseK;
			this._smoothedWindSpeed = mixNumber(this._smoothedWindSpeed, targetPhysicalSpeed, responseK);
			this._smoothedWindStrength = mixNumber(this._smoothedWindStrength, targetBendStrength, responseK);
			this._smoothedWindWaveScale = mixNumber(this._smoothedWindWaveScale, targetWaveScale, responseK);
		}
		this._windPhase = (
			this._windPhase + dt * this._smoothedWindSpeed * wind.phase_scale
		) % 4096;

		const loadedPose = wind.loaded_pose;
		const loadedPoseEnabled = wind.enabled && loadedPose.enabled;
		const loadedPoseLoad = loadedPoseEnabled
			? computeGrassWindLoadedPoseLoad(
				this._smoothedWindSpeed,
				loadedPose.full_lean_speed,
			)
			: 0;
		const loadedPoseMaxLean = grassWindDegreesToRadians(loadedPose.max_lean_deg);
		const loadedPoseEquilibrium = loadedPoseMaxLean * loadedPoseLoad;

		material.uniforms.uWindVariation.value = wind.variation;
		material.uniforms.uWindBendStrength.value = this._smoothedWindStrength;
		material.uniforms.uWindWaveScale.value = this._smoothedWindWaveScale;
		material.uniforms.uWindElasticEnabled.value = wind.elastic_return_enabled ? 1 : 0;
		material.uniforms.uWindElasticity.value = wind.elasticity;
		material.uniforms.uWindElasticDamping.value = wind.elastic_damping;
		material.uniforms.uWindLoadedPoseEnabled.value = loadedPoseEnabled ? 1 : 0;
		material.uniforms.uWindLoadedPoseLoad.value = loadedPoseLoad;
		material.uniforms.uWindLoadedPoseMaxLean.value = loadedPoseMaxLean;
		material.uniforms.uWindLoadedPoseGustMotion.value = loadedPose.gust_motion;
		material.uniforms.uWindLoadedPoseSpring.value = loadedPose.spring;
		material.uniforms.uWindDirection.value.set(
			Math.cos(this._smoothedWindDirectionRad),
			Math.sin(this._smoothedWindDirectionRad),
		);
		material.uniforms.uWindPhase.value = this._windPhase;
		const bendActivity = clamp01(Math.abs(this._smoothedWindStrength) / (Math.PI / 3));
		// Glow visualizes the bend that is actually applied by the shader. Phase
		// speed only moves that bend through the field; it must not independently
		// gate or desynchronise the colour mask.
		const windGlowActivity = loadedPoseEnabled
			? (loadedPoseMaxLean > 0.0001 ? loadedPoseLoad : 0)
			: bendActivity;
		material.uniforms.uWindGlowActivity.value = windGlowActivity;
		// В нулевой активности vertex shader не должен делать три noise sample
		// только потому, что художественный Wind Glow разрешён в конфиге.
		material.uniforms.uWindGlowEnabled.value = wind.enabled
			&& this.config.tree.wind_glow.enabled
			&& windGlowActivity > 0.0001
			? 1
			: 0;
		this._windMonitor.source = source;
		this._windMonitor.pose_mode = loadedPoseEnabled
			? "Loaded Wind Pose v2"
			: wind.elastic_return_enabled
				? "Legacy + Elastic Return"
				: "Legacy direct bend";
		this._windMonitor.direction_deg = (
			(this._smoothedWindDirectionRad * 180 / Math.PI) % 360 + 360
		) % 360;
		this._windMonitor.physical_speed = this._smoothedWindSpeed;
		this._windMonitor.wind_load = loadedPoseLoad;
		this._windMonitor.equilibrium_deg = loadedPoseEquilibrium * 180 / Math.PI;
		this._windMonitor.bend_strength = loadedPoseEnabled
			? loadedPoseEquilibrium
			: this._smoothedWindStrength;
		this._windMonitor.phase = this._windPhase;
	}

	private _updateIslandGrass(
		islandField: IslandSurfaceContext,
		camera: Camera | null,
		zoneBudget: GrassZoneBudget,
		heroInteraction: GrassInteractionState | null,
	) {
		const config = this._islandSurfaceRuntimeConfig;
		const active = config.enabled === true
			&& islandField?.config.enabled === true
			&& this.green_mat != null;
		if (!active) {
			this._islandGrassRenderer?.dispose();
			this._islandGrassRenderer = null;
			this._clearIslandGrassMonitors();
			return;
		}
		if (!this._islandGrassRenderer) {
			this._islandGrassRenderer = new IslandGrassRenderer({
				uniforms: this.green_mat!.uniforms,
				vertexShader: GRASS_VERTEX_SRC,
				fragmentShader: GRASS_FRAGMENT_SRC,
			});
			this.add(this._islandGrassRenderer);
		}
		this._islandGrassRenderer.update({
			islandField,
			camera,
			config,
			nearPerChunk: this.config.tree.camera_tiles.near_per_chunk,
			midPerChunk: this.config.tree.camera_tiles.mid_per_chunk,
			farPerChunk: zoneBudget.experimental
				? this.config.tree.camera_tiles.far_per_chunk
				: this.config.tree.camera_tiles.mid_per_chunk,
			bladeW: this.config.tree.w,
			bladeH: this.config.tree.h,
			densityKey: [
				this.config.tree.camera_tiles.density_map.enabled ? 1 : 0,
				this.config.tree.camera_tiles.density_map.scale_ch,
				this.config.tree.camera_tiles.density_map.coverage,
				this.config.tree.camera_tiles.density_map.softness,
				this.config.tree.camera_tiles.density_map.seed,
				this.config.tree.camera_tiles.density_map.samples_per_chunk,
				this._densityMapPeriod,
			].join("|"),
			sampleDensityAtField: config.use_density_map
				? (fieldX, fieldZ) => this.sampleDensityMapAtField(
					fieldX,
					fieldZ,
					zoneBudget.chunkWorld,
				)
				: null,
			heroInteraction,
			interaction: {
				enabled: config.interaction_enabled === true
					&& this.config.tree.interaction.enabled === true,
				radius: this.config.tree.interaction.radius,
				softness: this.config.tree.interaction.softness,
				reactHeight: this.config.tree.interaction.react_height,
				pressure: this.config.tree.interaction.pressure,
			},
		});
		Object.assign(this._islandGrassMonitor, this._islandGrassRenderer.monitors);
		this._copyIslandGrassMonitors();
	}

	private _clearIslandGrassMonitors() {
		Object.assign(this._islandGrassMonitor, {
			records: 0,
			visible_records: 0,
			instances: 0,
			resident_instances: 0,
			visible_instances: 0,
			requested_instances: 0,
			rebuilds: 0,
			budget_limited: "no",
			buffer_kb: 0,
		});
		this._copyIslandGrassMonitors();
	}

	private _copyIslandGrassMonitors() {
		this._cameraTileMonitor.island_grass_records = this._islandGrassMonitor.records;
		this._cameraTileMonitor.island_grass_visible_records = this._islandGrassMonitor.visible_records;
		this._cameraTileMonitor.island_grass_instances = this._islandGrassMonitor.instances;
		this._cameraTileMonitor.island_grass_resident_instances = this._islandGrassMonitor.resident_instances;
		this._cameraTileMonitor.island_grass_visible_instances = this._islandGrassMonitor.visible_instances;
		this._cameraTileMonitor.island_grass_requested_instances = this._islandGrassMonitor.requested_instances;
		this._cameraTileMonitor.island_grass_rebuilds = this._islandGrassMonitor.rebuilds;
		this._cameraTileMonitor.island_grass_budget_limited = this._islandGrassMonitor.budget_limited;
		this._cameraTileMonitor.island_grass_buffer_kb = this._islandGrassMonitor.buffer_kb;
	}

	// Постоянная решётка render-tiles. Она не читает WorldField.activeChunks и
	// не создаёт/удаляет меши от полёта. N/M/F использует её всегда: Camera
	// Tiles лишь включает ручной frustum-test фактической render/debug/XR камеры.
	private _updateCameraTiles(
		world: GrassWorldContext,
		camera: Camera | null,
		zoneBudget: GrassZoneBudget,
		delta: number,
		tileRendererActive: boolean,
	) {
		const active = tileRendererActive && !!this.green_mat && world.worldField != null;

		if (!active) {
			this._cameraTileRenderer?.dispose();
			this._cameraTileRenderer = null;
			Object.assign(this._cameraTileMonitor, {
				mode: zoneBudget.mode,
				layout_mode: zoneBudget.layoutMode,
				renderer_mode: zoneBudget.rendererMode,
				chunk_world: zoneBudget.chunkWorld,
				near_chunks: zoneBudget.nearChunks,
				mid_chunks: zoneBudget.midChunks,
				far_chunks: zoneBudget.farChunks,
				tiles: 0,
				visible_tiles: 0,
				instances: zoneBudget.totalInstances,
				requested_instances: zoneBudget.requestedInstances,
				budget_cap: GRASS_TOTAL_INSTANCE_MAX,
				budget_limited: zoneBudget.budgetLimited ? "yes" : "no",
				visible_instances: zoneBudget.totalInstances,
				center_tiles: 0,
				outer_tiles: 0,
				near_tiles: 0,
				mid_tiles: 0,
				far_tiles: 0,
				near_instances: zoneBudget.nearInstances,
				mid_instances: zoneBudget.midInstances,
				far_instances: zoneBudget.farInstances,
				near_tile_range: "n/a",
				mid_tile_range: "n/a",
				far_tile_range: "n/a",
				visible_near_tiles: 0,
				visible_mid_tiles: 0,
				visible_far_tiles: 0,
				visible_near_instances: zoneBudget.nearInstances,
				visible_mid_instances: zoneBudget.midInstances,
				visible_far_instances: zoneBudget.farInstances,
				rebuilds: this._legacyRebuilds,
				stream_updates: 0,
				stream_active: 0,
				stream_k: 1,
			});
			if (this._grassMesh) this._grassMesh.visible = this._isEnabled();
			return;
		}

		if (this._grassMesh) this._grassMesh.visible = false;
		if (!this._cameraTileRenderer) {
			this._cameraTileRenderer = new GrassCameraTileRenderer({
				uniforms: this.green_mat!.uniforms,
				vertexShader: GRASS_VERTEX_SRC,
				fragmentShader: GRASS_FRAGMENT_SRC,
			});
			this.add(this._cameraTileRenderer);
		}
		this._cameraTileRenderer.visible = true;

		const worldField = world.worldField!;

		try {
			this._cameraTileRenderer.update({
				camera,
				delta,
				tileSize: zoneBudget.chunkWorld,
				windowTiles: zoneBudget.windowTiles,
				centerTiles: zoneBudget.nearTiles,
				midTiles: zoneBudget.midTiles,
				experimentalEnabled: zoneBudget.experimental,
				organicRootsEnabled: this.config.tree.camera_tiles.organic_roots_enabled,
				densityMap: this.config.tree.camera_tiles.density_map,
				groundMaskMode: this.config.tree.camera_tiles.ground_mask.mode,
				worldField,
				densityPeriod: worldField.getWorldPeriod(),
				fieldCenterX: this._meshFieldCenter.x,
				fieldCenterZ: this._meshFieldCenter.y,
				streamFade: {
					mode: this.config.tree.camera_tiles.stream_fade.mode,
					time: this.config.tree.camera_tiles.stream_fade.time,
					depthCh: this.config.tree.camera_tiles.stream_fade.depth_ch,
					curve: this.config.tree.camera_tiles.stream_fade.curve,
				},
				frustumCullingEnabled: zoneBudget.cameraTiles,
				// Planned zones are drawn once by ChunkLayerTraceView. The old
				// camera-visible filled tiles would duplicate and obscure that grid.
				debugEnabled: false,
				nearInstances: zoneBudget.nearInstances,
				midInstances: zoneBudget.midInstances,
				farInstances: zoneBudget.farInstances,
				maxInstances: GRASS_TOTAL_INSTANCE_MAX,
				lodTransitionBlendWorld: zoneBudget.experimental
					? this.config.tree.camera_tiles.transition_blend_ch * zoneBudget.chunkWorld
					: 0,
				amplitude: worldField.amplitude,
				bladeW: this.config.tree.w,
				bladeH: this.config.tree.h,
			});
		} catch (error) {
			this._disableAfterAllocationFailure(error);
			return;
		}

		Object.assign(this._cameraTileMonitor, this._cameraTileRenderer.monitors);
		Object.assign(this._cameraTileMonitor, {
			mode: zoneBudget.mode,
			layout_mode: zoneBudget.layoutMode,
			renderer_mode: zoneBudget.rendererMode,
			chunk_world: zoneBudget.chunkWorld,
			near_chunks: zoneBudget.nearChunks,
			mid_chunks: zoneBudget.midChunks,
			far_chunks: zoneBudget.farChunks,
			requested_instances: zoneBudget.requestedInstances,
			budget_cap: GRASS_TOTAL_INSTANCE_MAX,
			budget_limited: zoneBudget.budgetLimited ? "yes" : "no",
		});
	}

	dispose() {
		if (this._islandSurfaceApplyTimer !== null) {
			clearTimeout(this._islandSurfaceApplyTimer);
			this._islandSurfaceApplyTimer = null;
		}
		this._disposeQuickControlTargets.splice(0).forEach((dispose) => dispose());
		this._guiTargetRegistrar = null;
		this._islandSurfaceGuiHandle = null;
		this._energyTransferGuiHandle = null;
		this._interactionActorGuiFolder = null;
		this._interactionActorGuiAncestors = [];
		if (this._renderLayoutApplyTimer !== null) {
			clearTimeout(this._renderLayoutApplyTimer);
			this._renderLayoutApplyTimer = null;
		}
		this._interactionField.dispose();
		this._pulsePropagationField.dispose();
		this._lodTransitionCurveTexture.dispose();
		this._chunkTrace.dispose();
		this._disposeCurrentGrass();
		this.removeFromParent();
	}

}
