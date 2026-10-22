import * as THREE from 'three';

import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass'
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader'

import { options } from './options';

import { AmbientLight, CanvasTexture, CircleGeometry, Clock, Color, DirectionalLight, DoubleSide, Group, Light, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SpotLight, TextureLoader, Vector2, Vector3, Vector4 } from 'three';
import { Hero } from './Components/Hero/Hero';
import type { SunFlyQuickCameraMode } from './Components/QuickControls/SunFlyFeatureRegistry';
import type { HeroInputMode } from './Components/Hero/BaseHero';
import type { MotionMode } from './Components/Hero/HeroMotionTypes';
import { createHeroByCharacter } from './Components/Characters/CharacterRegistry';
import { FolderApi, TabApi } from 'tweakpane';
import { Pass } from 'three/examples/jsm/postprocessing/Pass';

import { MorphMesh } from './Components/MorphMesh/MorphMesh';
import { createMorphMeshHeroWorldContext } from './Components/MorphMesh/MorphMeshHeroWorldAdapter';
import { createMorphMeshParticleWorldContext } from './Components/MorphMesh/MorphMeshParticleWorldAdapter';
import { createMorphMeshGrassWorldContext } from './Components/MorphMesh/MorphMeshGrassWorldAdapter';
import { createMorphMeshGrassSurfaceWindSource } from './Components/MorphMesh/MorphMeshGrassWindAdapter';
import { createMorphMeshTreesWorldContext } from './Components/MorphMesh/MorphMeshTreesWorldAdapter';
import { createWorldWindGrassContext } from './Components/WorldWind/WorldWindGrassAdapter';
import { createWorldWindTreesContext } from './Components/WorldWind/WorldWindTreesAdapter';
import type { GrassWorldContext } from './Components/Grass/GrassWorldContext';
import type { GrassWindContext } from './Components/Grass/GrassWindContext';
import type { TreesWindContext } from './Components/WorldVisualLab/TreesWindContext';
import type { HeroWorldMotionContext } from './Components/Hero/HeroWorldContext';
import { SkyBox } from './Components/SkyBox';
import { CloudField } from './Components/CloudField/CloudField';
import {
	resolveCloudFieldVerticalBounds,
	type CloudFieldVerticalBounds,
} from './Components/CloudField/CloudFieldConfig';
import {
	CloudScreenPass,
	type CloudScreenWindOverride,
} from './Components/CloudField/CloudScreenPass';

import { BaseApp } from '../../base/BaseApp';
import { applyLowMemoryWorldFallback, getChunkMainSize } from './config';
import { Lights } from '../../base/Lights';
import { Keyboard } from '../../base/Keyboard';
import Particle from './Components/Particle';
import AssetLoader_sf from './AssetLoader_sf';
import { addTexture, textures } from '../../base/TextureLoader';
import Grass from './Components/Grass/Grass';
import { GrassReferenceLayer } from './Components/Grass/GrassReferenceLayer';
import { addGrassReferenceGui, type GrassReferenceGuiControl } from './Components/Grass/GrassReferenceGui';
import {
	createGrassReferenceDefaults,
	GRASS_REFERENCE_CONFIG_STORAGE_KEY,
	type GrassReferenceGrassBudgets,
} from './Components/Grass/GrassReferenceConfig';
import { createCloudFieldGrassLightContext, createGrassLightContext } from './Components/Grass/GrassLightContext';
import { Roses } from './Components/Roses/Roses';
import { addRosesGui, type RosesGuiControl } from './Components/Roses/RosesGui';
import { createRosesConfigDefaults, ROSES_CONFIG_STORAGE_KEY } from './Components/Roses/RosesConfig';
import {
	createHeroRosesContactContext,
	createMorphMeshRosesWorldContext,
	createRosesLightContext,
	createWorldWindRosesContext,
} from './Components/Roses/RosesWorldAdapters';
import { createRosesGrassContactSpawner, type RosesGrassContactSpawner } from './Components/Roses/RosesGrassSpawnAdapter';
import { FalseEarthSky } from './Components/FalseEarthSky/FalseEarthSky';
import { addFalseEarthSkyGui } from './Components/FalseEarthSky/FalseEarthSkyGui';
import { createFalseEarthSkyDefaults, FALSE_EARTH_SKY_STORAGE_KEY } from './Components/FalseEarthSky/FalseEarthSkyConfig';
import { Water } from './Components/Water/Water';
import { addWaterGui, type WaterGuiControl } from './Components/Water/WaterGui';
import { createWaterConfigDefaults, WATER_CONFIG_STORAGE_KEY } from './Components/Water/WaterConfig';
import {
	createCloudFieldWaterLightContext,
	createHeroWaterContactContext,
	createMorphMeshWaterWorldContext,
	createWaterLightContext,
	createWorldWindWaterContext,
} from './Components/Water/WaterWorldAdapters';
import { WorldField } from './Components/WorldField/WorldField';
import { WorldFieldDebugView } from './Components/WorldField/WorldFieldDebugView';
import { WorldLayerSnapshotRegistry } from './Components/WorldField/WorldLayerSnapshotRegistry';
import type { WorldLayerSnapshotProvider } from './Components/WorldField/WorldLayerSnapshot';
import { initChunkControlPanel } from './Components/WorldField/ChunkGuiCoordinator';
import { WorldMapRuntime } from './Components/WorldMap/WorldMapRuntime';
import { WorldMapCameraFlight } from './Components/WorldMap/WorldMapCameraFlight';
import {
	HeroPlacementEditor,
	type HeroPlacementEditorEvent,
} from './Components/WorldMap/HeroPlacementEditor';
import { WorldRecipeHeroStartEditor } from './Components/WorldMap/WorldRecipeHeroStartEditor';
import {
	createSunFlyWorldMapSchematicLayers,
	setSunFlyWorldMapSchematicHostAvailability,
	type SunFlyWorldMapOwnerSources,
} from './Components/WorldMap/SunFlyWorldMapSources';
import { SUN_FLY_WORLD_LANDMARKS } from './Components/WorldMap/WorldLandmark';
import {
	createWorldMapConfig,
	WORLD_MAP_REPRESENTATION_LAYER_KEYS,
	WORLD_MAP_CONFIG_STORAGE_KEY,
} from './Components/WorldMap/WorldMapConfig';
import {
	addWorldMapGuiFolder,
	addWorldRecipeFolder,
} from './Components/WorldMap/WorldMapGui';
import {
	applyWorldRecipe,
	captureWorldRecipe,
	createWorldRecipeConfig,
	normalizeWorldRecipeConfigInPlace,
	WORLD_RECIPE_STORAGE_KEY,
	type WorldRecipeConfig,
	type WorldRecipeWorldPorts,
} from './Components/WorldMap/WorldRecipe';
import { overlayDefinedProjectSaveConfig } from './RuntimeConfig/SunFlyProjectSaveOverlay';
import { IslandField, ISLAND_FIELD_CONFIG_KEY } from './Components/IslandField/IslandField';
import { createIslandFieldConfig } from './Components/IslandField/IslandFieldConfig';
import { ProductionFocus } from './Components/WorldField/ProductionFocus';
import { WorldVisualLab } from './Components/WorldVisualLab/WorldVisualLab';
import { HeroSpirit } from './Components/HeroSpirit/HeroSpirit';
import { HeroSpiritPostPass } from './Components/HeroSpirit/HeroSpiritPostPass';
import {
	EnergyFlow,
	EnergyFlowDebugGizmoAdapter,
	EnergyFlowHeroEnergyActionAdapter,
	EnergyFlowParticleProjection,
	ENERGY_FLOW_STORAGE_KEY,
	addEnergyFlowGui,
	createEnergyFlowConfigDefaults,
	createGrassEnergyFlowPorts,
	type EnergyFlowGuiControl,
} from './Components/EnergyFlow';
import { FieldDebugSystem } from './Physics/FieldDebugSystem';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { fullScreen } from '../../helper/WebFunc';
import { SunFlyXRBridge, SunFlyXRFrameInput } from './XR/SunFlyXRBridge';
import {
	DebugGizmoHost,
	type DebugGizmoOwnerProvider,
} from '../../base/debug/DebugGizmoHost';
import { PostEffectsController } from '../../base/Effects/PostEffectsController';
import {
	addTweakpaneFolderLink,
	addTweakpaneFolderNavigationButton,
	linkTweakpaneFolders,
	placeTweakpaneFoldersInOrder,
} from '@soulmine/tp-menu/tweakpane/TweakpaneTools';
import { DebugMapDock } from './Components/DebugMap/DebugMapDock';
import { SunFlyFeatureRegistry } from './Components/QuickControls/SunFlyFeatureRegistry';
import { SunFlyQuickControls } from './Components/QuickControls/SunFlyQuickControls';
import {
	registerSunFlyQuickControlTarget,
	SUNFLY_QUICK_CONTROL_TARGETS,
	type SunFlyQuickControlTargetId,
} from './Components/QuickControls/SunFlyQuickControlNavigation';
import WorldWind, { type WorldWindResolvedState } from './Components/WorldWind/WorldWind';
import GameHudRoot from '../../base/input/GameHudRoot';
import { CameraCoordinator } from '../../base/camera/CameraCoordinator';
import {
	createCameraCoordinatorActorInputControl,
	type CameraActorInputSnapshot,
} from '../../base/camera/CameraActorInputControl';
import { registerSunFlyPresetAdapters } from './RuntimeConfig/SunFlyPresetAdapters';
import {
	startSunFlyUnrealBridgeRuntime,
	type SunFlyUnrealBridgeRuntime,
} from './RuntimeConfig/SunFlyUnrealBridgeRuntime';

type MoveHeroInWorldEvent = HeroPlacementEditorEvent | {
	phase: "teleport";
	mapMode: false;
	editorDelta: number;
};

export default class SunFlyApp extends BaseApp {
	private readonly _cloudScreenFieldShift = new Vector3();
	private readonly _cloudSunDirection = new Vector3();
	private readonly _debugMapTravelDelta = new Vector3();
	private readonly _debugMapFlushDelta = new Vector2();
	private _lastWorldMotionMode: MotionMode | null = null;
	private _xrBridge: SunFlyXRBridge | null = null;
	private _xrPreviousOrthographicCamera: boolean | null = null;
	private _cloudScreenPass: CloudScreenPass | null = null;
	private _spiritPostPass: HeroSpiritPostPass | null = null;
	private _cloudComposerScale: number | null = null;
	private _postEffects: PostEffectsController | null = null;
	private readonly debugMapDock: DebugMapDock;
	private _featureRegistry: SunFlyFeatureRegistry | null = null;
	private _quickControls: SunFlyQuickControls | null = null;
	private _gameHudRoot: GameHudRoot | null = null;
	private _releaseHudTweakpaneObstacle: (() => void) | null = null;
	private _releaseHudDebugMapObstacle: (() => void) | null = null;
	private readonly _quickControlTargetDisposers: Array<() => void> = [];
	private _disposeChunkControlPanel: (() => void) | null = null;
	private readonly _islandNavigationDisposers: Array<() => void> = [];
	private _worldMap: WorldMapRuntime | null = null;
	/** Targeted custom-row/header refresh; never performs pane-wide refresh per frame. */
	private _refreshWorldMapGuiLive: (() => void) | null = null;
	/** Shared authored catalog: scene composition and Map receive this exact reference. */
	private readonly _worldLandmarks = SUN_FLY_WORLD_LANDMARKS;
	private readonly _worldMapCameraFlight = new WorldMapCameraFlight();
	private _worldMapContextActive = false;
	private _worldMapContextViewCamera: "development" | "hero" | null = null;
	private _worldMapReturnToDevelopment = false;
	private _worldMapRestorePoseImmediately = false;
	private readonly _worldMapHeroReturnDestination = {
		position: new Vector3(),
		target: new Vector3(),
		up: new Vector3(0, 1, 0),
		zoom: 1,
	};
	private _worldRecipe: WorldRecipeConfig | null = null;
	private readonly _worldRecipeStatus = { last_action: "—", generation: "ready" };
	/**
	 * Единая машина владения камерой (CAMERA_RUNTIME_RULES.ru.md).
	 * Внешним observer-ракурсом и его input владеет только BaseApp;
	 * координатор переключает Game / Observer / Off и временные контексты.
	 */
	private readonly _cameraCoordinator = new CameraCoordinator({
		getDevelopmentConfig: () => this.getDevelopmentCameraConfig(),
		persistDevelopmentConfig: () => this.options.saveBase(),
		resetDevelopmentCameraToActor: () => this.resetDevelopmentCameraToActor(),
	});
	private readonly _defaultCameraActorInputControl = createCameraCoordinatorActorInputControl(
		this._cameraCoordinator,
	);
	private _worldMapPauseStartedAt: number | null = null;
	private _worldMapPauseOffset = 0;
	private _worldMapFrozenElapsed = 0;
	private readonly _worldMapSimulationFrame = { elapsed: 0, delta: 0 };
	private readonly _worldMapHiddenProduction = new Map<Object3D, boolean>();
	private _islandGuiAncestors: FolderApi[] = [];
	private _disposePresetAdapters: (() => void) | null = null;
	private _unrealConfigBridge: SunFlyUnrealBridgeRuntime | null = null;
	private _disposeIslandConfigPersistence: (() => void) | null = null;
	private _windDebugMapDispose: (() => void) | null = null;
	private readonly _windDebugSourceDisposers: Array<() => void> = [];
	private readonly _cloudWorldWindState: WorldWindResolvedState = {
		velocity: new Vector3(),
		directionToDeg: 0,
		horizontalSpeed: 0,
		verticalSpeed: 0,
	};
	private readonly _cloudWindOffset = new Vector2();
	private readonly _cloudWindSamplePosition = new Vector3();
	private readonly _cloudVerticalBounds: CloudFieldVerticalBounds = {
		bottom: 0,
		top: 0,
		center: 0,
		halfHeight: 0,
	};
	private readonly _cloudWindOverride: CloudScreenWindOverride = {
		speed: 0,
		directionToDeg: 0,
		offset: this._cloudWindOffset,
	};
	private _cloudWindOffsetInitialized = false;

	_make_object = () => {
		this.worldField = new WorldField();
		const islandConfig = options.Read(
			ISLAND_FIELD_CONFIG_KEY,
			createIslandFieldConfig(),
			true,
		);
		this.islandField = new IslandField({ worldField: this.worldField, config: islandConfig });
		this._disposeIslandConfigPersistence?.();
		this._disposeIslandConfigPersistence = this.islandField.subscribeConfig((config, change) => {
			if (change.commit) options.Set(ISLAND_FIELD_CONFIG_KEY, config);
		});
		this.morph_mesh = new MorphMesh(this.worldField);
		this._heroWorldContext = createMorphMeshHeroWorldContext(this.morph_mesh);
		this._grassWorldContext = createMorphMeshGrassWorldContext(this.morph_mesh);
		const legacyEnvironment = this.morph_mesh.config.environment;
		const legacyWind = {
			...legacyEnvironment.wind,
			enabled: legacyEnvironment.enabled && legacyEnvironment.wind.enabled,
		};
		this.worldWind = new WorldWind(
			this.worldField,
			legacyWind,
		);
		this.morph_mesh.setWorldWind(this.worldWind);
		this._grassWindContext = createWorldWindGrassContext(
			this.worldWind,
			createMorphMeshGrassSurfaceWindSource(this.morph_mesh),
		);
		this._treesWindContext = createWorldWindTreesContext(this.worldWind);
		return [
			this.islandField,
			this.morph_mesh,
			this.worldWind,
			this.worldFieldDebug = new WorldFieldDebugView(this.worldField),
			this.hero = createHeroByCharacter(),
			this.heroSpirit = new HeroSpirit(),
			this.fieldDebug = new FieldDebugSystem(
				this.worldField,
				() => this.hero?.getFieldProfile() ?? null,
				() => this.hero?.posHero ?? null,
				() => this.hero?.getFieldDebugFocusState() ?? null,
			),
			this.particle = new Particle(),
			this.particle2 = new Particle("2", true),
				this.skyBox = new SkyBox(),
				this.cloudField = new CloudField(this.worldField),
					this.grass = new Grass(this._grassWorldContext),
			this.worldVisualLab = new WorldVisualLab(createMorphMeshTreesWorldContext(this.morph_mesh)),
		]
	}
	morph_mesh: MorphMesh | null;
	private _heroWorldContext: HeroWorldMotionContext | null;
	private _grassWorldContext: GrassWorldContext | null;
	private _grassWindContext: GrassWindContext | null;
	private _treesWindContext: TreesWindContext | null;
	islandField: IslandField | null;
	/**
	 * Единый canonical Production Focus кадра: Hero-адрес внутри фиксированной карты.
	 * Строится один раз за кадр и отдаётся владельцам как read-only residency focus;
	 * камера остаётся отдельной зависимостью frustum/visibility.
	 */
	private readonly _productionFocus = new ProductionFocus();
	private readonly _productionFocusVelocity = new Vector3();
	worldField: WorldField | null;
	worldFieldDebug: WorldFieldDebugView | null;
	fieldDebug: FieldDebugSystem | null;
	particle: Particle | null;
	particle2: Particle | null;
	hero: Hero | null;
	heroSpirit: HeroSpirit | null;
	energyFlow: EnergyFlow | null = null;
	skyBox: SkyBox | null;
	cloudField: CloudField | null;
	grass: Grass | null;
	/** Эталонная трава r3f-procedural-grass отдельным слоем (независимый owner, Off по умолчанию). */
	grassReference: GrassReferenceLayer | null = null;
	/** Розы среди травы (независимый owner, Off по умолчанию); рост от касания через Grass energy port. */
	roses: Roses | null = null;
	private _rosesSpawner: RosesGrassContactSpawner | null = null;
	water: Water | null = null;
	private _waterGui: WaterGuiControl | null = null;
	private _grassReferenceGui: GrassReferenceGuiControl | null = null;
	private _rosesGui: RosesGuiControl | null = null;
	/** Небо оригинала False Earth (тестовый слой, Off по умолчанию). */
	falseEarthSky: FalseEarthSky | null = null;
	private _falseEarthSkyGui: { dispose(): void } | null = null;
	worldVisualLab: WorldVisualLab | null;
	worldWind: WorldWind | null;
	/** Единственный scene host Debug Gizmo Contract; owner adapters только регистрируют provider. */
	debugGizmoHost: DebugGizmoHost | null = null;
	private _energyFlowDebugGizmo: EnergyFlowDebugGizmoAdapter | null = null;
	private _energyFlowParticles: EnergyFlowParticleProjection | null = null;
	private _energyFlowGui: EnergyFlowGuiControl | null = null;
	/** Единый read-only каталог production world layers для Chunks/DebugMap/WorldMap. */
	readonly worldLayerSnapshots = new WorldLayerSnapshotRegistry();
	private readonly _worldLayerProviderDisposers: Array<() => void> = [];
	private readonly _debugGizmoProviderDisposers: Array<() => void> = [];
	private _debugGizmoFrameCamera: THREE.Camera | null = null;



	groupLines: Group | null;
	randerPass: RenderPass

	layerBloom = new THREE.Layers()
	constructor(div_root_proj, canvas, loaderCb = null) {
		super({
			canvas: canvas,
			div_click: div_root_proj,
			options: options.init(),
			processLoader: loaderCb || (() => { }),
		});
		this.registerCameraActorInputControl({
			getSnapshot: () => this._getCameraActorInputSnapshot(),
			setActive: (active) => this._setCameraActorInputActive(active),
			subscribe: (listener) => this._cameraCoordinator.subscribe(listener),
		});
		this._gameHudRoot = new GameHudRoot({
			className: "sunfly-game-hud",
			ariaLabel: "SunFly controls (Управление SunFly)",
		});
		const tweakpaneRoot = (options.gui?.element as HTMLElement | undefined)
			?.closest?.(".tp-dfwv") as HTMLElement | null;
		if (tweakpaneRoot) {
			this._releaseHudTweakpaneObstacle = this._gameHudRoot.trackRightObstacle(tweakpaneRoot, {
				minViewportWidth: 900,
				maxViewportWidth: 1100,
				bottomBandHeight: 260,
				gap: 12,
			});
		}
		this.keyboard.initPos()
		this.debugMapDock = new DebugMapDock();
		this.debugMapDock.attach(canvas?.parentElement ?? div_root_proj);
		if (this._gameHudRoot && this.debugMapDock.element) {
			this._releaseHudDebugMapObstacle = this._gameHudRoot.trackTouchObstacle(
				this.debugMapDock.element,
				{ gap: 10, blocksInput: true },
			);
		}
		// debugger
		this.lights = new Lights(this.mainGroup, this.options);
		// Функция, которая будет вызываться для включения полноэкранного режима


		// Вызываем функцию для включения полноэкранного режима по какому-то событию, например, клику
		// div_root_proj.addEventListener('click', () => {
		// 	// enterFullscreen(this.canvas)
		// });

		this.layerBloom.set(1)
		// this.renderer.sortObjects= false;
		this.composer = new EffectComposer(this.webGLRenderer);
		this.randerPass = new RenderPass(this.scene, this.targetCamera);
			this.composer.addPass(this.randerPass);
			this.ensureOutputPass();
			this._postEffects = new PostEffectsController(
				this.scene,
				() => this.targetCamera,
				this.options,
			);
			this._xrBridge = new SunFlyXRBridge({
			renderer: this.webGLRenderer,
			scene: this.scene,
			camera: this.perspectCamera,
			buttonParent: this.div_click,
		});
		const mainChunkSize = Math.max(1, Number(this.worldField?.chunkConfig?.chunkSize ?? getChunkMainSize()) || 1);
		try {
			this._make_object();
			const energyFlowPorts = this.grass
				? createGrassEnergyFlowPorts({
					surface: this.grass.energySurfacePort,
					targets: this.grass.energyTargetPort,
					readOwnerPosition: (out) => {
						if (!this.hero) return false;
						out.copy(this.hero.posHero);
						return true;
					},
				})
				: null;
			this.energyFlow = new EnergyFlow({
					config: options.Read(
						ENERGY_FLOW_STORAGE_KEY,
						createEnergyFlowConfigDefaults(),
						true,
					),
					contact: energyFlowPorts?.contact,
					grassTargets: energyFlowPorts?.grassTargets,
				});
			this._energyFlowDebugGizmo = new EnergyFlowDebugGizmoAdapter(this.energyFlow);
			const particleHero = this.hero;
			const particleMorph = this.morph_mesh;
			this._energyFlowParticles = new EnergyFlowParticleProjection(this.energyFlow, {
				kind: "energy_flow_particle_pose_port",
				available: particleHero != null,
				unavailableReason: particleHero ? null : "Hero collector is unavailable",
				readPose: (position, forward) => {
					if (!particleHero) return false;
					position.copy(particleHero.posHero);
					forward.copy(particleHero.getGrassInteractionState(particleMorph?.worldField).forward);
					return true;
				},
			});
			if (this.hero) {
				this.hero.setEnergyActionPort(new EnergyFlowHeroEnergyActionAdapter({
					flow: this.energyFlow,
					getBoostCost: () => this.energyFlow?.config.charge.boost_cost ?? 0,
				}));
			}
			this.hero?.setClosedSolidFieldSource(this.islandField);

			// Reference Grass и Roses — независимые слои рядом с Grass: свои ⏻,
			// storage keys и update; Grass ⏻ их не трогает. Оба Off по умолчанию.
			const sceneSunLight = this._createSceneSunLightSource();
			// Light-port production-травы (Velvet Light `light_source: world`):
			// солнце и день/ночь палитра неба CloudField, иначе первый Scene Light.
			this.grass?.setLightInput(this.cloudField
				? createCloudFieldGrassLightContext(this.cloudField)
				: createGrassLightContext(sceneSunLight));
			this.grassReference = new GrassReferenceLayer({
				config: options.Read(GRASS_REFERENCE_CONFIG_STORAGE_KEY, createGrassReferenceDefaults(), true),
				world: this._grassWorldContext,
				light: createGrassLightContext(sceneSunLight),
				contact: this.hero
					? { getGrassInteractionState: () => this.hero!.getGrassInteractionState(this.morph_mesh?.worldField) }
					: null,
				getGrassWindDirectionRad: () => this.grass?.getSmoothedWindDirectionRad() ?? null,
				getGrassBudgets: () => this._readGrassBudgetsForReference(),
			});
			this.roses = new Roses({
				config: options.Read(ROSES_CONFIG_STORAGE_KEY, createRosesConfigDefaults(), true),
				world: this.morph_mesh
					? createMorphMeshRosesWorldContext(this.morph_mesh, { grass: this.grass })
					: null,
				wind: this.worldWind ? createWorldWindRosesContext(this.worldWind) : null,
				contact: this.hero
					? createHeroRosesContactContext({
						getGrassInteractionState: () => this.hero!.getGrassInteractionState(this.morph_mesh?.worldField),
					})
					: null,
				light: createRosesLightContext(sceneSunLight),
			});
			this._rosesSpawner = createRosesGrassContactSpawner(
				this.roses,
				this.grass?.energySurfacePort ?? null,
				this.grass?.pulseFrontPort ?? null,
			);
			this.falseEarthSky = new FalseEarthSky(
				options.Read(FALSE_EARTH_SKY_STORAGE_KEY, createFalseEarthSkyDefaults(), true),
			);
			// Water — отдельный слой воды рядом с землёй: свой ⏻ (Off по умолчанию),
			// storage key, update и culling; порты — те же соседи через адаптеры.
			// Контракт: Components/Water/WATER_RULES.ru.md.
			this.water = new Water({
				config: options.Read(WATER_CONFIG_STORAGE_KEY, createWaterConfigDefaults(), true),
				world: this.morph_mesh ? createMorphMeshWaterWorldContext(this.morph_mesh) : null,
				wind: this.worldWind ? createWorldWindWaterContext(this.worldWind) : null,
				contact: this.hero
					? createHeroWaterContactContext({
						getGrassInteractionState: () => this.hero!.getGrassInteractionState(this.morph_mesh?.worldField),
					})
					: null,
				light: this.cloudField
					? createCloudFieldWaterLightContext(this.cloudField)
					: createWaterLightContext(sceneSunLight),
			});

			this.morph_mesh && this.mainGroup.add(this.morph_mesh);
			this.islandField && this.mainGroup.add(this.islandField);
			this.worldWind && this.mainGroup.add(this.worldWind);
			this.worldFieldDebug && this.mainGroup.add(this.worldFieldDebug);
			this.fieldDebug && this.mainGroup.add(this.fieldDebug);
			// Host живёт на scene (единичный transform): все датумы контракта — world-space.
			this.debugGizmoHost = new DebugGizmoHost(this.scene, {
				getDebugDrawStyle: () => this.options.base.debugDraw,
			});
			this.hero && (this.hero as any).setRenderer?.(this.webGLRenderer);
			this.hero && this.mainGroup.add(this.hero.init(
				this.mainGroup,
				this.canvas,
				this.perspectCamera,
				this.inputRouter,
				this.keyboard,
				this._gameHudRoot,
				this.touchControlsSettings,
				"interactive",
				this.editableTransformHost,
				));
			this.heroSpirit && this.mainGroup.add(this.heroSpirit);
			this._energyFlowParticles && this.mainGroup.add(this._energyFlowParticles);
			this.skyBox && this.mainGroup.add(this.skyBox);
			this.cloudField && this.mainGroup.add(this.cloudField);
			this.grass && this.mainGroup.add(this.grass.initWeed(mainChunkSize));
			this.grassReference && this.mainGroup.add(this.grassReference);
			this.roses && this.mainGroup.add(this.roses);
			this.falseEarthSky && this.mainGroup.add(this.falseEarthSky);
			this.water && this.mainGroup.add(this.water);
			this.worldVisualLab && this.mainGroup.add(this.worldVisualLab);

		} catch (ex) {
			this.hero?.setEnergyActionPort(null);
			this._energyFlowParticles?.dispose();
			this._energyFlowParticles = null;
			this.energyFlow?.dispose();
			this.energyFlow = null;
			this._energyFlowDebugGizmo = null;
				this.hero?.dispose?.();
				this._releaseHudTweakpaneObstacle?.();
				this._releaseHudTweakpaneObstacle = null;
				this._releaseHudDebugMapObstacle?.();
				this._releaseHudDebugMapObstacle = null;
				this._gameHudRoot?.dispose();
			this._gameHudRoot = null;
			console.log(ex);
			const errorText = String(ex);
			if (/out of memory|allocation|gl_out_of_memory/i.test(errorText)) {
				const fallback = applyLowMemoryWorldFallback();
				throw new Error(`${errorText} \n low memory fallback: ${fallback.reason}`);
			}
				throw ex;
			}
			// Каналы чанка (матрица слоёв, CHUNK_SYSTEM §«Каналы чанка»): рецепты
			// grass/tree density подключаются к WorldField здесь, в composition root,
			// как read-only closures над owner config — как readGrassDensitySeed в
			// World Recipe. WorldField не импортирует Grass/Trees, владельцы не
			// получают второй config. Ground mask уже публикует MorphMesh.
			this.worldField?.setChunkChannelRecipeSource("grass_density", () => {
				const densityMap = this.grass?.config.tree.camera_tiles.density_map;
				return densityMap
					? {
						enabled: densityMap.enabled === true,
						seed: densityMap.seed,
						scale_ch: densityMap.scale_ch,
						samples_per_chunk: densityMap.samples_per_chunk,
					}
					: null;
			});
			this.worldField?.setChunkChannelRecipeSource("tree_density", () => {
				const trees = this.worldVisualLab?.config.trees;
				return trees
					? {
						enabled: trees.density_enabled === true,
						seed: trees.density_seed,
						scale_ch: trees.density_scale_ch,
					}
					: null;
			});
			// Единственная integration-точка production owners. Runtime владельцев
			// остаётся автономным; registry/host получают только read-only providers.
			this._registerWorldLayerProviders(this.morph_mesh?.worldLayerSnapshotProviders);
			this._registerWorldLayerProviders(this.grass?.worldLayerSnapshotProviders);
			this._registerWorldLayerProviders(this.worldVisualLab?.worldLayerSnapshotProviders);
			this._registerWorldLayerProviders(this.islandField?.worldLayerSnapshotProviders);
			this._registerWorldLayerProviders(this.cloudField?.worldLayerSnapshotProviders);
			const worldMapOwnerSources = this._getWorldMapOwnerSources();
			const worldMapSchematicLayers = createSunFlyWorldMapSchematicLayers(
				worldMapOwnerSources,
			);
			// Scene-side metadata hook deliberately keeps the shared descriptor
			// reference only. Archetype rendering/physics/placement stay out of scope.
			this.mainGroup.userData.worldLandmarkDescriptors = this._worldLandmarks;
			this._worldMap = new WorldMapRuntime({
				morphSurface: this.morph_mesh?.mapProjectionProvider ?? null,
				hero: this.hero,
				schematicLayers: worldMapSchematicLayers,
				landmarks: this._worldLandmarks,
			}, options.Read(
				WORLD_MAP_CONFIG_STORAGE_KEY,
				createWorldMapConfig(),
				true,
			));
			// The projection is a view of the live owners above, not a second world.
			// editor.enabled is the host gate, so existing SunFly starts unchanged.
			this._worldMap.visible = false;
			this.mainGroup.add(this._worldMap);
			// One Map-owned pooled renderer consumes the owner-declared sources.
			// Cloud remains fullscreen_field and publishes an exact unavailable reason.
			setSunFlyWorldMapSchematicHostAvailability(worldMapOwnerSources, true);
			// W2.4: документ-рецепт мира; сохраняется и входит в Project Save.
			const worldRecipe = normalizeWorldRecipeConfigInPlace(options.Read(
				WORLD_RECIPE_STORAGE_KEY,
				createWorldRecipeConfig(),
				true,
			));
			this._worldRecipe = worldRecipe;
			this._syncWorldRecipeHeroMarker();
			// Hero Placement: единственный adapter поверх общего
			// BaseApp.editableTransformHost (исключение WORLD_MAP_RULES);
			// прежний локальный _recipeGizmo мигрирован сюда.
			this._heroPlacementEditor = new HeroPlacementEditor({
				owner: this.mainGroup,
				host: this.editableTransformHost,
				getHeroRenderPosition: (out) => {
					if (!this.hero) return false;
					out.copy(this.hero.posHero);
					return true;
				},
				localRenderToCanonicalWorldPosition: (local, out) => (
					this.worldField?.navigationDiagnostics
						.localRenderToCanonicalWorldPosition(local, out)
					?? out.copy(local)
				),
				isMapMode: () => this._isWorldMapHostActive(),
				moveHeroInWorld: (canonical, event) => {
					this.moveHeroInWorld(canonical, event);
				},
			});
			this._worldRecipeHeroStartEditor = new WorldRecipeHeroStartEditor({
				owner: this.mainGroup,
				host: this.editableTransformHost,
				getCanonicalPosition: (out) => {
					const start = this._worldRecipe?.hero_start;
					if (!start) return false;
					out.set(start.x, start.y, start.z);
					return true;
				},
				onInput: (canonical) => {
					this._setWorldRecipeHeroStart(canonical, false);
				},
				onCommit: (canonical) => {
					this._setWorldRecipeHeroStart(canonical, true);
					this._worldRecipeStatus.last_action = `start → ${canonical.x.toFixed(1)}, ${canonical.y.toFixed(1)}, ${canonical.z.toFixed(1)}`;
				},
				localRenderToCanonicalWorldPosition: (local, out) => (
					this.worldField?.navigationDiagnostics
						.localRenderToCanonicalWorldPosition(local, out)
					?? out.copy(local)
				),
				canonicalWorldToLocalRenderPosition: (canonical, out) => (
					this.worldField?.navigationDiagnostics
						.canonicalWorldToLocalRenderPosition(canonical, out)
					?? out.copy(canonical)
				),
			});
			this.debugMapDock.setHeroPlacementControl({
				isActive: () => this._heroPlacementEditor?.requested === true,
				setActive: (active) => this._heroPlacementEditor?.setRequested(active),
				isAvailable: () => this.hero != null,
				subscribe: (sync) => this._heroPlacementEditor?.subscribeState(sync) ?? (() => {}),
			});
			const startupEditor = this._worldMap.config.editor;
			// Hero capability регистрируется после _make_object(). Поэтому startup
			// pose восстанавливается при первом реальном push map-контекста: так
			// перед заменой камеры успевает сохраниться исходный dev-ракурс.
			this._worldMapRestorePoseImmediately = startupEditor.enabled;
			this.registerRuntimeConfigAdapter({
				id: "sunfly.world-recipe",
				storageKey: WORLD_RECIPE_STORAGE_KEY,
				target: worldRecipe as unknown as Record<string, any>,
				priority: 55,
				capabilities: {},
				defaultCapability: "discrete",
				normalize: (value) => overlayDefinedProjectSaveConfig(
					worldRecipe as unknown as Record<string, any>,
					value,
				),
				apply: () => {
					normalizeWorldRecipeConfigInPlace(worldRecipe);
					this._applyWorldRecipe("preset");
				},
				rollback: () => {
					normalizeWorldRecipeConfigInPlace(worldRecipe);
				},
				refreshGui: () => (options.gui as any)?.refresh?.(),
			});
			this._registerDebugGizmoProvider(
				this.hero?.getMotionDebugGizmoProvider(),
				(attached) => this.hero?.setMotionDebugGizmoHostAttached(attached),
			);
			this._registerDebugGizmoProvider(
				this.heroSpirit?.getDebugGizmoProvider(),
				(attached) => this.heroSpirit?.setDebugGizmoHostAttached(attached),
			);
			this._registerDebugGizmoProvider(
				this.grass?.debugGizmoProvider,
				(attached) => this.grass?.setDebugGizmoHostAttached(attached),
			);
			this._registerDebugGizmoProvider(this._energyFlowDebugGizmo?.provider);
			// Композиция double-click теперь общая: Keyboard double-click-hold
			// pan (base). Старые observer-listeners не биндим — мёртвый код
			// второго контроллера удаляется в чистке фазы 4.
			if (this.worldWind) {
			this._windDebugMapDispose = this.debugMapDock.registerWorldOverlayProvider(
				this.worldWind.debugMapProvider,
			);
			const worldWind = this.worldWind;
			this._windDebugSourceDisposers.push(
				worldWind.registerDirectionalDebugSource("surface", {
					title: "Surface",
					getLocal: () => {
						const environment = this.morph_mesh!.config.environment;
						return {
							enabled: environment.enabled && environment.wind.enabled,
							directionToDeg: environment.wind.direction,
							speed: environment.wind.speed,
						};
					},
					getSampleWorldY: (fieldX, fieldZ) => this.worldField!.origin.y
						+ this.worldField!.sampleHeightField(fieldX, fieldZ)
						+ 0.15,
					availability: () => {
						const morph = this.morph_mesh;
						if (morph?.config.enable !== true) return { available: false, reason: "MorphMesh выключен" };
						if (morph.config.environment.enabled !== true) return { available: false, reason: "Morph Environment выключен" };
						return morph.config.environment.scatter.enabled === true
							? { available: true }
							: { available: false, reason: "Surface Objects выключены" };
					},
				}),
				worldWind.registerDirectionalDebugSource("grass", {
					title: "Grass",
					getLocal: () => {
						const grassWind = this.grass!.config.tree.wind;
						const environment = this.morph_mesh!.config.environment;
						const useSurface = environment.enabled
							&& environment.wind.enabled
							&& environment.wind.sync_grass;
						return {
							enabled: grassWind.enabled,
							directionToDeg: useSurface ? environment.wind.direction : grassWind.local_direction_deg,
							speed: useSurface ? environment.wind.speed : grassWind.local_speed,
						};
					},
					getSampleWorldY: (fieldX, fieldZ) => this.worldField!.origin.y
						+ this.worldField!.sampleHeightField(fieldX, fieldZ)
						+ 0.15,
					availability: () => {
						const grass = this.grass;
						if (!grass) return { available: false, reason: "Grass не создан" };
						if (grass.config.tree.enabled === false) return { available: false, reason: "Grass выключен" };
						return grass.config.tree.wind.enabled === true
							? { available: true }
							: { available: false, reason: "Grass Wind выключен" };
					},
				}),
				worldWind.registerDirectionalDebugSource("cloud", {
					title: "Cloud",
					getLocal: () => ({
						enabled: this.cloudField?.config.enabled === true,
						directionToDeg: this.cloudField?.config.screen_wind_dir ?? 0,
						speed: this.cloudField?.config.screen_wind ?? 0,
					}),
						getSampleWorldY: () => this._resolveCloudVerticalBounds().center,
					availability: () => this.cloudField?.config.enabled === true
						? { available: true }
						: { available: false, reason: "CloudField выключен" },
				}),
			);
		}
		this._featureRegistry = new SunFlyFeatureRegistry({
			hero: () => this.hero,
			cameraMode: {
				get: () => {
					if (this._cameraCoordinator.state.viewCamera === "hero") return "game";
					return this.getDevelopmentCameraConfig().followActor ? "observe" : "off";
				},
				set: (mode) => this._applyQuickCameraRuntimeMode(mode),
				heroControlActive: () => this._cameraCoordinator.state.inputOwner === "hero"
					&& this._cameraCoordinator.state.viewCamera === "development",
			},
			cameraActorInput: {
				getSnapshot: () => this.getCameraActorInputSnapshot(),
				setActive: (active) => this.setCameraActorInputActive(active),
				subscribe: (listener) => this.subscribeCameraActorInput(listener),
			},
			lights: () => this.lights ?? null,
			spirit: () => this.heroSpirit,
			skyBox: () => this.skyBox,
			cloudField: () => this.cloudField,
			debugMapDock: () => this.debugMapDock,
			morphMesh: () => this.morph_mesh,
			grass: () => this.grass,
			islandField: () => this.islandField,
			worldVisualLab: () => this.worldVisualLab,
			worldWind: () => this.worldWind,
			effects: () => this._postEffects,
			mapEditor: {
				isEnabled: () => this._worldMap?.config.editor.enabled === true,
				setEnabled: (enabled) => this._setWorldMapModeAnimated(enabled),
				isOverlayEnabled: () => this._worldMap?.config.show_dock_overlay === true,
				setOverlayEnabled: (enabled) => {
					const map = this._worldMap;
					if (!map) return;
					map.config.show_dock_overlay = enabled === true;
					this._commitWorldMapConfig();
				},
				subscribeConfig: (listener) => (
					this._worldMap?.subscribeConfig(listener) ?? (() => undefined)
				),
			},
			heroPlacement: {
				isActive: () => this._heroPlacementEditor?.requested === true,
				setActive: (active) => this._heroPlacementEditor?.setRequested(active),
				isAvailable: () => this.hero != null,
				subscribe: (listener) => (
					this._heroPlacementEditor?.subscribeState(listener) ?? (() => undefined)
				),
			},
		});
		this._quickControls = new SunFlyQuickControls(this._featureRegistry, this._gameHudRoot);
		if (this.grass && this.cloudField && this.hero && this.heroSpirit && this._postEffects) {
			this._disposePresetAdapters = registerSunFlyPresetAdapters({
				grass: this.grass,
				cloudField: this.cloudField,
				hero: this.hero,
				heroSpirit: this.heroSpirit,
				postEffects: this._postEffects,
				debugMapDock: this.debugMapDock,
				fieldDebug: this.fieldDebug,
				islandField: this.islandField,
				morphMesh: this.morph_mesh,
				worldVisualLab: this.worldVisualLab,
				worldWind: this.worldWind,
				worldMap: this._worldMap,
				energyFlow: this.energyFlow,
				grassReference: this.grassReference,
				roses: this.roses,
				falseEarthSky: this.falseEarthSky,
				register: (adapter) => this.registerRuntimeConfigAdapter(adapter),
				defer: (storageKey) => this.deferRuntimeConfigStorageKey(storageKey),
				deferPrefix: (storageKeyPrefix) => (
					this.deferRuntimeConfigStorageKeyPrefix(storageKeyPrefix)
				),
			});
		}
		if (this.cloudField) {
			this._unrealConfigBridge = startSunFlyUnrealBridgeRuntime({
				cloudField: this.cloudField,
				refreshGui: () => (options.gui as any)?.refresh?.(),
			});
		}
		this.startDraw();

		// this.initEditor();


		const particleWorld = this.morph_mesh
			? createMorphMeshParticleWorldContext(this.morph_mesh)
			: null;
		this.particle && this.mainGroup.add(this.particle.init(particleWorld));
		this.particle2 && this.mainGroup.add(this.particle2.init(particleWorld));



		this.param.processLoader();
		AssetLoader_sf.load(() => {
			const assetName = this.hero?.getCharacterAssetName() ?? "bird";
			const characterAsset = AssetLoader_sf.assets[assetName] ?? AssetLoader_sf.assets["bird"];
			if (characterAsset) {
				this.hero?.loadModel(characterAsset);
			} else {
				console.warn(`[SunFlyApp] character asset is not loaded: ${assetName}`);
			}

			// this.scene.traverse((obj) => {
			// 	//@ts-ignore
			// 	if (obj.isMesh) {
			// 		if (obj.userData.bloom == false) {
			// 			obj.layers.disable(1);
			// 		} else {
			// 			obj.layers.enable(1);
			// 		}
			// 	}
			// });


			this.param.processLoader(true);
			AssetLoader_sf.preloadBackground();
		})


	}

	protected override onLiveProjectSaveCommitted(snapshot: Readonly<Record<string, string>>) {
		const characterId = String(snapshot[options.characterConfigStorageKey] || "bird");
		this.hero?.applyProjectSaveCharacter(characterId);
	}

	onWindowResize(): void {
		super.onWindowResize();
		this._syncCloudComposerSizePolicy(true);
	}

	private _syncCloudComposerSizePolicy(force = false) {
		if (!this.composer) return;
		if (!this._cloudScreenPass) {
			this._cloudComposerScale = null;
			this._ensureCloudComposerDepthTargets();
			return;
		}

		const scale = Math.max(0.15, Number(this.options.base.scaleResolution) || 1);
		if (!force && this._cloudComposerScale === scale) {
			return;
		}

		this.composer.setSize(this.width * scale, this.height * scale);
		this._cloudComposerScale = scale;
		this._ensureCloudComposerDepthTargets();
		this.syncEffectPassScales();
	}

	private _wantsCloudScreenPass(disabled = false) {
		if (disabled) return false;
		const config = this.cloudField?.config;
		return config?.enabled === true && config.screen_enabled === true;
	}

	private _ensureCloudScreenPass() {
		if (!this.composer) return null;
		if (!this._cloudScreenPass) {
			this._cloudScreenPass = new CloudScreenPass();
			this._placeCloudScreenPassAfterRender();
			this._cloudComposerScale = null;
			return this._cloudScreenPass;
		}

		if (!this.composer.passes.includes(this._cloudScreenPass)) {
			this._placeCloudScreenPassAfterRender();
			this._cloudComposerScale = null;
		} else {
			this._placeCloudScreenPassAfterRender();
		}
		return this._cloudScreenPass;
	}

	// CloudField обязан читать color+depth непосредственно из RenderPass.
	private _placeCloudScreenPassAfterRender() {
		if (!this.composer || !this._cloudScreenPass) return;
		const passes = this.composer.passes;
		const renderIndex = passes.indexOf(this.randerPass);
		if (renderIndex < 0) {
			if (!passes.includes(this._cloudScreenPass)) this.addPostProcessingPass(this._cloudScreenPass);
			return;
		}
		const cloudIndex = passes.indexOf(this._cloudScreenPass);
		if (cloudIndex === renderIndex + 1) return;
		if (cloudIndex >= 0) passes.splice(cloudIndex, 1);
		const nextRenderIndex = passes.indexOf(this.randerPass);
		passes.splice(nextRenderIndex + 1, 0, this._cloudScreenPass);
	}

	private _removeCloudScreenPass(dispose = true, unavailableReason = "Cloud выключен") {
		this.heroSpirit?.setCloudInteractionAvailable(false, unavailableReason);
		this.heroSpirit?.setCloudCompositeActive(false);
		if (!this._cloudScreenPass) {
			this._ensureCloudComposerDepthTargets();
			return;
		}

		this._cloudScreenPass.setCloudCompositeLayerProvider(null);
		this.composer?.removePass?.(this._cloudScreenPass);
		if (dispose) {
			this._cloudScreenPass.dispose();
			this._cloudScreenPass = null;
		} else {
			this._cloudScreenPass.enabled = false;
		}
		this._cloudComposerScale = null;
		this._ensureCloudComposerDepthTargets();
	}

	private _wantsComposerSceneDepth() {
		return !!this._cloudScreenPass || (
			!!this._spiritPostPass
			&& this.heroSpirit?.config.postprocessing.motionBlur === true
		) || this._postEffects?.config.pencil.enabled === true;
	}

	private _ensureSpiritPostPass() {
		if (!this.composer || !this.heroSpirit) return null;
		if (!this._spiritPostPass) {
			this._spiritPostPass = new HeroSpiritPostPass(this.heroSpirit);
		}
		this._placeSpiritPostPass();
		this._ensureCloudComposerDepthTargets();
		return this._spiritPostPass;
	}

	private _placeSpiritPostPass() {
		if (!this.composer || !this._spiritPostPass) return;
		const passes = this.composer.passes;
		const currentIndex = passes.indexOf(this._spiritPostPass);
		const cloudIndex = this._cloudScreenPass ? passes.indexOf(this._cloudScreenPass) : -1;
		const renderIndex = passes.indexOf(this.randerPass);
		const insertAfter = cloudIndex >= 0 ? cloudIndex : renderIndex;
		if (insertAfter < 0) {
			if (currentIndex < 0) this.addPostProcessingPass(this._spiritPostPass);
			return;
		}

		const desiredIndex = insertAfter + 1;
		if (currentIndex === desiredIndex) return;
		if (currentIndex >= 0) passes.splice(currentIndex, 1);

		const nextCloudIndex = this._cloudScreenPass ? passes.indexOf(this._cloudScreenPass) : -1;
		const nextRenderIndex = passes.indexOf(this.randerPass);
		const nextInsertAfter = nextCloudIndex >= 0 ? nextCloudIndex : nextRenderIndex;
		this.composer.insertPass(this._spiritPostPass, nextInsertAfter + 1);
	}

	private _removeSpiritPostPass() {
		if (!this._spiritPostPass) return;
		this.composer?.removePass?.(this._spiritPostPass);
		this._spiritPostPass.dispose();
		this._spiritPostPass = null;
		this._ensureCloudComposerDepthTargets();
	}

	private _syncSpiritPostPass(camera: THREE.Camera, disabled = false) {
		if (disabled || !this.heroSpirit?.wantsPostProcessing()) {
			this._removeSpiritPostPass();
			return;
		}
		const pass = this._ensureSpiritPostPass();
		if (!pass) return;
		pass.enabled = true;
		pass.syncCamera(camera);
	}

	private _disposeCloudComposerDepthTargets() {
		if (!this.composer) return;
		if (!this.composer.renderTarget1?.depthTexture && !this.composer.renderTarget2?.depthTexture) return;
		// Recreate the render targets so Three rebuilds their framebuffer
		// attachments; assigning depthTexture=null on an initialized target does
		// not detach the old attachment reliably.
		const next = this.composer.renderTarget1.clone();
		next.depthTexture?.dispose?.();
		next.depthTexture = null;
		next.depthBuffer = true;
		next.stencilBuffer = false;
		this.composer.reset(next);
	}

	private _ensureCloudComposerDepthTargets() {
		if (!this.composer) return;
		if (!this._wantsComposerSceneDepth()) {
			this._disposeCloudComposerDepthTargets();
			return;
		}
		const target1 = this.composer.renderTarget1;
		const target2 = this.composer.renderTarget2;
		const targetOk = (target: THREE.WebGLRenderTarget | null | undefined) => !!target?.depthTexture
			&& target.depthTexture.image.width === target.width
			&& target.depthTexture.image.height === target.height
			&& target.depthTexture.type === THREE.UnsignedIntType;
		const sharesDepthSource = !!target1.depthTexture
			&& !!target2.depthTexture
			&& target1.depthTexture.source === target2.depthTexture.source;
		if (!targetOk(target1) || !targetOk(target2) || sharesDepthSource) {
			// EffectComposer.reset() owns and disposes the previous pair, then
			// clones this fully configured target for the second ping-pong buffer.
			const next = target1.clone();
			next.depthTexture?.dispose?.();
			next.depthBuffer = true;
			next.stencilBuffer = false;
			next.depthTexture = new THREE.DepthTexture(
				next.width,
				next.height,
				THREE.UnsignedIntType,
			);
			this.composer.reset(next);
			// WebGLRenderTarget.clone() clones Texture but shares its Source.
			// Give the second FBO a genuinely independent depth allocation so a
			// pass can sample one depth texture while writing the other target.
			const second = this.composer.renderTarget2;
			second.depthTexture?.dispose?.();
			second.depthTexture = new THREE.DepthTexture(
				second.width,
				second.height,
				THREE.UnsignedIntType,
			);
		}
	}

	private _syncCloudWorldWindRuntime(elapsed: number) {
		const worldWind = this.worldWind;
		const cloudField = this.cloudField;
		if (!worldWind || !cloudField) return null;
		const anchor = this.hero?.posHero ?? this.worldField?.origin ?? this._cloudSunDirection;
		const position = this._cloudWindSamplePosition.copy(anchor);
		position.y = this._resolveCloudVerticalBounds().center;
		const resolved = worldWind.resolveDirectionalConsumer(
			"cloud",
			cloudField.config.screen_wind_dir,
			cloudField.config.screen_wind,
			position,
			this._cloudWorldWindState,
		);
		if (!this._cloudWindOffsetInitialized) {
			this._cloudWindOffset.set(
				resolved.velocity.x * Math.max(0, elapsed),
				resolved.velocity.z * Math.max(0, elapsed),
			);
			this._cloudWindOffsetInitialized = true;
		} else {
			const delta = Math.max(0, Math.min(0.25, this.delta));
			this._cloudWindOffset.x += resolved.velocity.x * delta;
			this._cloudWindOffset.y += resolved.velocity.z * delta;
		}
		this._cloudWindOverride.speed = resolved.horizontalSpeed;
		this._cloudWindOverride.directionToDeg = resolved.directionToDeg;
		return this._cloudWindOverride;
	}

	private _resolveCloudVerticalBounds() {
		const worldField = this.worldField;
		const cloudField = this.cloudField;
		if (!worldField || !cloudField) {
			this._cloudVerticalBounds.bottom = 0;
			this._cloudVerticalBounds.top = 0;
			this._cloudVerticalBounds.center = 0;
			this._cloudVerticalBounds.halfHeight = 0;
			return this._cloudVerticalBounds;
		}
		return resolveCloudFieldVerticalBounds(
			cloudField.config,
			worldField.origin.y,
			worldField.amplitude,
			this._cloudVerticalBounds,
		);
	}

	private _syncCloudScreenPass(camera: THREE.Camera, elapsed: number, disabled = false) {
		const cloudField = this.cloudField;
		const worldField = this.worldField;
		if (!cloudField || !worldField) {
			this.heroSpirit?.setCloudInteractionAvailable(false, "CloudField недоступен");
			this.heroSpirit?.setCloudCompositeActive(false);
			this._cloudScreenPass?.setCloudCompositeLayerProvider(null);
			return;
		}
		if (!this._wantsCloudScreenPass(disabled)) {
			const reason = disabled
				? "Cloud недоступен в текущем render mode"
				: !cloudField.config.enabled ? "Cloud выключен" : "Cloud screen выключен";
			this._removeCloudScreenPass(true, reason);
			this._syncCloudScreenRuntime();
			return;
		}

		const pass = this._ensureCloudScreenPass();
		if (!pass) {
			this.heroSpirit?.setCloudInteractionAvailable(false, "Cloud composer недоступен");
			this.heroSpirit?.setCloudCompositeActive(false);
			return;
		}
		const windOverride = this._syncCloudWorldWindRuntime(elapsed);
		pass.setSkyBoxEmissionComposition(this.skyBox?.usesEmissionBackgroundComposition === true);
		pass.setIslandDepthCapSafe(this.morph_mesh?.isCloudIslandDepthCapSafe() === true);
		pass.setDebugMapRect(this.debugMapDock.getCloudMapRect(this.webGLRenderer.domElement));
		this._syncCloudComposerSizePolicy();
		pass.syncCamera(camera);
		pass.syncFromField(
			cloudField.config,
			worldField,
			elapsed,
			String(options.base?.backColor ?? "#8fb0d8"),
			worldField.getFieldShiftWorld(1, this._cloudScreenFieldShift),
			this.hero?.posHero ?? null,
			windOverride,
			this.islandField,
		);
		const spiritCloudInteractionAvailable = disabled !== true
			&& cloudField.config.enabled === true
			&& cloudField.config.screen_enabled === true
			&& cloudField.config.screen_clouds_enabled === true
			&& cloudField.config.screen_mode === "source_world";
		const cloudInteractionUnavailableReason = disabled === true
			? "Cloud недоступен в текущем render mode"
			: cloudField.config.enabled !== true
				? "Cloud выключен"
				: cloudField.config.screen_enabled !== true
					? "Cloud screen выключен"
					: cloudField.config.screen_clouds_enabled !== true
						? "CLD работает только как Sky"
						: cloudField.config.screen_mode !== "source_world"
							? "Reference clouds не поддерживают depth"
							: "Cloud недоступен";
		this.heroSpirit?.setCloudInteractionAvailable(
			spiritCloudInteractionAvailable,
			cloudInteractionUnavailableReason,
		);
		const spiritCloudCompositeActive = spiritCloudInteractionAvailable
			&& this.webGLRenderer.capabilities.isWebGL2
			&& this.heroSpirit?.config.cloud_interaction.mode === "depth_composite";
		this.heroSpirit?.setCloudCompositeActive(spiritCloudCompositeActive);
		pass.setCloudCompositeLayerProvider(spiritCloudCompositeActive ? this.heroSpirit : null);
		this._syncCloudScreenRuntime();
	}

	private _syncCloudScreenRuntime() {
		const pass = this._cloudScreenPass;
		if (!this.cloudField) return;

		if (!pass) {
			const config = this.cloudField.config;
			this.cloudField.syncScreenRuntime({
				enabled: false,
				mode: config?.screen_mode ?? "source_world",
				scale: config?.screen_scale ?? 0,
				steps: config?.screen_steps ?? 0,
				renderWidth: 0,
				renderHeight: 0,
				depthOk: false,
				cloudMs: 0,
			});
			return;
		}

		this.cloudField.syncScreenRuntime({
			enabled: pass.enabled,
			mode: pass.activeMode,
			scale: pass.activeScale,
			steps: pass.activeSteps,
			renderWidth: pass.renderWidth,
			renderHeight: pass.renderHeight,
			depthOk: pass.depthOk,
			cloudMs: pass.cloudMs,
			stateEnabled: pass.stateEnabled,
			stateResolution: pass.stateResolution,
			stateWorldSize: pass.stateWorldSize,
			stateUpdates: pass.stateUpdates,
			stateUpdateMs: pass.stateUpdateMs,
			stateMemoryKiB: pass.stateMemoryKiB,
			stateObstacleCount: pass.stateObstacleCount,
			islandRequested: pass.islandRequested,
			islandMaskAvailable: pass.islandMaskAvailable,
			islandDepthCapSafe: pass.islandDepthCapSafe,
				islandAvailable: pass.islandAvailable,
				islandActive: pass.islandActive,
				upperCameraVisible: pass.upperCameraVisible,
				islandCameraVisible: pass.islandCameraVisible,
				cloudMarchCulled: pass.cloudMarchCulled,
			});
	}

	/**
	 * Направление и цвет «солнца» для light-портов Reference Grass и Roses:
	 * первый включённый Scene Light (SpotLight position → target).
	 */
	private _createSceneSunLightSource() {
		const direction = new Vector3();
		const pickLight = () => {
			const controls = this.lights?.lights ?? [];
			for (let i = 0; i < controls.length; i++) {
				const control = controls[i];
				if (!control?.light || control.param?.enabled === false) continue;
				return control.light;
			}
			return null;
		};
		return {
			getSunDirectionWorld: (out: Vector3) => {
				const light = pickLight();
				if (!light) return false;
				direction.copy(light.position).sub(light.target.position);
				if (direction.lengthSq() < 1e-8) return false;
				out.copy(direction.normalize());
				return true;
			},
			getSunColor: (out: Color) => {
				const light = pickLight();
				if (!light) return false;
				out.copy(light.color);
				return true;
			},
		};
	}

	/** Бюджеты production-травы для кнопки «Sync rings from Grass» эталона. */
	private _readGrassBudgetsForReference(): GrassReferenceGrassBudgets | null {
		const grass = this.grass;
		if (!grass) return null;
		const tree = grass.config.tree;
		const chunkWorld = Math.max(1, Number(this.worldField?.chunkConfig?.chunkSize ?? getChunkMainSize()) || 1);
		return {
			chunkWorld,
			nearChunks: tree.ch_size_c,
			midChunks: tree.camera_tiles.mid_ch_size,
			farChunks: tree.ch_size,
			nearPerChunk: tree.camera_tiles.near_per_chunk,
			midPerChunk: tree.camera_tiles.mid_per_chunk,
			farPerChunk: tree.camera_tiles.far_per_chunk,
		};
	}

	private _registerWorldLayerProviders(providers: readonly WorldLayerSnapshotProvider[] | null | undefined) {
		if (!providers) return;
		for (let i = 0; i < providers.length; i++) {
			this._worldLayerProviderDisposers.push(this.worldLayerSnapshots.register(providers[i]));
		}
	}

	private _getWorldMapOwnerSources(): SunFlyWorldMapOwnerSources {
		return {
			worldField: this.worldField,
			morph: this.morph_mesh,
			grass: this.grass,
			trees: this.worldVisualLab,
			wind: this.worldWind,
			islands: this.islandField,
			cloud: this.cloudField,
		};
	}

	private _registerDebugGizmoProvider(
		provider: DebugGizmoOwnerProvider | null | undefined,
		setAttached?: (attached: boolean) => void,
	) {
		const host = this.debugGizmoHost;
		if (!host || !provider) return;
		const ownerId = provider.setMeta.ownerId;
		host.registerProvider(provider);
		setAttached?.(true);
		let active = true;
		this._debugGizmoProviderDisposers.push(() => {
			if (!active) return;
			active = false;
			setAttached?.(false);
			this.debugGizmoHost?.unregisterProvider(ownerId);
		});
	}

	private _getCameraActorInputSnapshot(): CameraActorInputSnapshot {
		const map = this._worldMap;
		if (!map || !this._cameraCoordinator.hasContext("map_editor")) {
			return this._defaultCameraActorInputControl.getSnapshot();
		}
		const editor = map.config.editor;
		if (editor.simulation !== "live") {
			return {
				...this._defaultCameraActorInputControl.getSnapshot(),
				available: false,
				active: false,
				locked: false,
				reason: "Map simulation is paused",
			};
		}
		if (editor.view_camera === "hero") {
			const snapshot = this._defaultCameraActorInputControl.getSnapshot();
			return {
				...snapshot,
				locked: true,
				reason: snapshot.available
					? "Hero camera view always routes input to the character"
					: snapshot.reason,
			};
		}
		return this._defaultCameraActorInputControl.getSnapshot();
	}

	private _setCameraActorInputActive(active: boolean) {
		const map = this._worldMap;
		if (!map || !this._cameraCoordinator.hasContext("map_editor")) {
			return this._defaultCameraActorInputControl.setActive(active);
		}
		const editor = map.config.editor;
		if (editor.simulation !== "live" || editor.view_camera === "hero") return false;
		editor.input_owner = active ? "hero" : "inspect";
		this._commitWorldMapConfig();
		return this._cameraCoordinator.state.inputOwner === (active ? "hero" : "inspect");
	}

	/** Ленивая регистрация production Hero в координаторе с runtime-снапшотом. */
	private _ensureCameraCoordinatorActor() {
		const hero = this.hero;
		const capability = hero?.cameraOwnershipCapability ?? null;
		if (!capability) return;
		if (this._cameraCoordinator.capability === capability) return;
		const runtimeGame = hero.getCameraRuntimeMode() === "game";
		this._cameraCoordinator.state.requestedViewCamera = runtimeGame ? "hero" : "development";
		this._cameraCoordinator.state.requestedInputOwner = "hero";
		this._cameraCoordinator.registerActor(capability, {
			viewActive: runtimeGame,
			inputActive: hero.getInputMode() === "interactive",
		});
	}

	private _reconcileCameraCoordinatorActorView() {
		const hero = this.hero;
		if (!hero || this._cameraCoordinator.capability === null) return;
		this._cameraCoordinator.reconcileExternalActorView(hero.getCameraRuntimeMode() === "game");
	}

	/**
	 * Quick CAM: Game — риг героя; Observer — стабильная Development Camera
	 * следует за героем, а Shift временно отдаёт orbit/zoom внутреннему ригу;
	 * Off — полностью свободная камера. Debug display настраивается отдельно.
	 * View/input режим не персистится в сейв персонажа.
	 */
	private _applyQuickCameraRuntimeMode(mode: SunFlyQuickCameraMode) {
		const hero = this.hero;
		if (!hero) return;
		this._ensureCameraCoordinatorActor();
		if (mode === "observe") {
			// Observer: Base Development Camera остаётся единственным внешним
			// owner-ом и следует за логическим posHero; debug не включается.
			this._cameraCoordinator.setMode("observe", { persist: false });
			// Орбита сразу вокруг героя, дальше follow держит связку.
			this.focusDevelopmentCameraActor();
			return;
		}
		if (mode === "game") {
			this._cameraCoordinator.setMode("hero", { persist: false });
		} else {
			this._cameraCoordinator.setMode("free", { persist: false });
		}
	}

	/**
	 * Map editor владеет камерой через контекст координатора: push при входе
	 * (Hero отпускает scene-camera и input runtime-only), а pop после завершения
	 * обратного flight восстанавливает прежний режим. Заменяет старую мини-машину
	 * _syncWorldMapEditorOwnership; ничего не персистится.
	 */
	private _isWorldMapHostActive() {
		return this._worldMap?.config.editor.enabled === true
			&& this._worldMapContextActive
			&& !this._cameraCoordinator.hasContext("xr");
	}

	private _readHeroCanonicalPosition(out: Vector3) {
		const hero = this.hero;
		if (!hero) return false;
		this.worldField?.navigationDiagnostics
			.localRenderToCanonicalWorldPosition(hero.posHero, out)
			?? out.copy(hero.posHero);
		return true;
	}

	private _syncWorldMapEditorContext() {
		const map = this._worldMap;
		const editor = map?.config.editor;
		const active = editor?.enabled === true && this._cameraCoordinator.capability !== null;
		const controls = this.keyboard.controls;
		const orbitTarget = controls?.target ?? null;
		if (!active) {
			if (!this._worldMapContextActive) {
				if (editor?.enabled !== true) {
					this._worldMapCameraFlight.cancel();
					this._worldMapCameraFlight.discardReturnPose();
					this._worldMapRestorePoseImmediately = false;
				}
				return;
			}
			if (!map || !editor) {
				this._releaseWorldMapEditorContext();
				return;
			}
			if (this._worldMapCameraFlight.phase !== "exiting") {
				if (this._worldMapContextViewCamera === "development") {
					this._storeMapCameraPose();
				}
				// Обратный flight обязан остаться единственным writer-ом общей
				// scene-camera. Даже Map Hero сначала transient-но отдаёт view
				// Development owner-у, но сам map_editor context ещё не снимается.
				this._cameraCoordinator.pushContext("map_editor", {
					viewCamera: "development",
					inputOwner: editor.simulation === "live" && editor.input_owner === "hero"
						? "hero"
						: "inspect",
					followActor: false,
				});
				this._worldMapContextViewCamera = "development";
				this._worldMapCameraFlight.requestExit();
			}
			this._worldMapRestorePoseImmediately = false;
			return;
		}

		const nextView = editor.view_camera === "hero" ? "hero" : "development";
		const entering = !this._worldMapContextActive;
		// MAP, включённый внутри XR, ждёт выхода XR: иначе его snapshot был бы
		// снят с временного XR owner-а и не смог бы вернуть исходный режим.
		if (entering && this._cameraCoordinator.hasContext("xr")) return;
		const previousView = this._worldMapContextViewCamera;
		if (entering) {
			this._worldMapReturnToDevelopment = this._cameraCoordinator.state.viewCamera === "development";
			// Hero тоже получает fallback snapshot на случай исчезновения
			// capability; его обычный exit-target всё равно обновляется живым rig.
			this._worldMapCameraFlight.captureReturnPose(this.camera, orbitTarget);
		} else if (previousView === "development" && nextView === "hero") {
			this._storeMapCameraPose();
		}

		this._cameraCoordinator.pushContext("map_editor", {
			viewCamera: nextView,
			inputOwner: editor.simulation === "live" && editor.input_owner === "hero"
				? "hero"
				: "inspect",
			followActor: false,
		});
		this._worldMapContextActive = true;
		this._worldMapContextViewCamera = nextView;

		if (entering || previousView !== nextView) {
			if (nextView === "hero") {
				this._worldMapCameraFlight.cancel();
			} else if (
				entering
				&& this._worldMapRestorePoseImmediately
				&& editor.map_camera
			) {
				this._worldMapCameraFlight.restoreMapPose(
					editor.map_camera,
					map,
					this.camera,
					orbitTarget,
				);
				controls?.update();
				controls?.rememberOrbitState(this.camera);
			} else {
				this._worldMapCameraFlight.requestEnter();
			}
			this._worldMapRestorePoseImmediately = false;
		} else if (
			nextView === "development"
			&& this._worldMapCameraFlight.phase === "exiting"
		) {
			// Быстрое Off→On: новый отрезок берётся от текущей
			// интерполированной pose, исходный return snapshot не перезаписывается.
			this._worldMapCameraFlight.requestEnter();
		}
	}

	private _getWorldMapHeroReturnDestination() {
		const hero = this.hero;
		if (!hero) return null;
		const destination = this._worldMapHeroReturnDestination;
		destination.position.copy(hero.posCamera);
		hero.getCameraDevelopmentObserverAnchor(destination.target);
		destination.up.set(0, 1, 0);
		destination.zoom = 1;
		return destination;
	}

	private _finishWorldMapExit() {
		if (!this._worldMapContextActive) return;
		// Toggle успел вернуться в On на последнем кадре exit: не отдаём
		// ownership старому snapshot, а retarget-им ту же scene-camera обратно.
		if (this._worldMap?.config.editor.enabled === true) {
			this._worldMapCameraFlight.requestEnter();
			return;
		}

		const controls = this.keyboard.controls;
		const returnToDevelopment = this._worldMapReturnToDevelopment;
		this._cameraCoordinator.popContext("map_editor");
		this._worldMapContextActive = false;
		this._worldMapContextViewCamera = null;
		this._worldMapReturnToDevelopment = false;
		this._worldMapCameraFlight.discardReturnPose();

		// Flight уже установил финальные camera + target. После pop только
		// синхронизируем единственный Orbit cache; Map pose в Base config не пишем.
		if (
			returnToDevelopment
			&& this._cameraCoordinator.state.viewCamera === "development"
		) {
			controls?.update();
		}
		controls?.rememberOrbitState(this.camera);
	}

	private _releaseWorldMapEditorContext() {
		this._worldMapCameraFlight.cancel();
		this._worldMapCameraFlight.discardReturnPose();
		this._cameraCoordinator.popContext("map_editor");
		this._worldMapContextActive = false;
		this._worldMapContextViewCamera = null;
		this._worldMapReturnToDevelopment = false;
		this._worldMapRestorePoseImmediately = false;
	}

	/**
	 * Переключение карта⇄игра (Quick Panel). Фактический camera handoff
	 * централизован в _syncWorldMapEditorContext, поэтому тот же путь работает
	 * для Tweakpane и программного apply config.
	 */
	private _setWorldMapModeAnimated(enabled: boolean) {
		const map = this._worldMap;
		if (!map) return;
		if (map.config.editor.enabled === enabled) return;
		map.config.editor.enabled = enabled;
		this._commitWorldMapConfig();
	}

	/** Текущий ракурс камеры + настоящий Orbit target → editor.map_camera. */
	private _storeMapCameraPose() {
		const map = this._worldMap;
		if (
			!map
			|| !this._worldMapCameraFlight.hasEstablishedMapPose
			|| this._cameraCoordinator.state.viewCamera !== "development"
			|| this._cameraCoordinator.hasContext("xr")
		) return;
		map.config.editor.map_camera = this._worldMapCameraFlight.captureMapPose(
			map,
			this.camera,
			this.keyboard.controls?.target ?? null,
		);
	}

	/** Overlay Stack: живая текстура активной dock-карты для 3D-карты. */
	private _dockOverlayTexture: CanvasTexture | null = null;
	private _dockOverlayCanvas: HTMLCanvasElement | null = null;
	private _dockOverlayNextSyncAt = 0;
	private readonly _dockOverlayCenterWorld = new Vector3();

	private _syncWorldMapDockOverlay(elapsed: number) {
		const map = this._worldMap;
		if (!map) return;
		const active = this._isWorldMapHostActive()
			&& map.config.show_dock_overlay
			&& this.debugMapDock != null
			&& this.worldField != null;
		if (!active) {
			map.setDockOverlay(null);
			return;
		}
		// Канвас dock перерисовывается с update_hz; текстуре хватает ~4 Гц.
		if (elapsed < this._dockOverlayNextSyncAt) return;
		this._dockOverlayNextSyncAt = elapsed + 0.25;
		const snapshot = this.debugMapDock!.getActiveMapOverlaySnapshot();
		if (!snapshot) {
			map.setDockOverlay(null);
			return;
		}
		if (this._dockOverlayCanvas !== snapshot.canvas || !this._dockOverlayTexture) {
			this._dockOverlayTexture?.dispose();
			this._dockOverlayTexture = new CanvasTexture(snapshot.canvas);
			// Dock canvas: +fieldZ идёт вверх (N). Горизонтальная PlaneGeometry
			// повёрнута X=-90°, где её local bottom смотрит в +worldZ, поэтому
			// стандартный CanvasTexture flipY здесь отключён.
			this._dockOverlayTexture.flipY = false;
			this._dockOverlayCanvas = snapshot.canvas;
		}
		this._dockOverlayTexture.needsUpdate = true;
		this.worldField!.layoutFieldToWorldPosition(
			snapshot.centerFieldX,
			snapshot.centerFieldZ,
			0,
			this._dockOverlayCenterWorld,
		);
		map.setDockOverlay({
			texture: this._dockOverlayTexture,
			centerX: this._dockOverlayCenterWorld.x,
			centerZ: this._dockOverlayCenterWorld.z,
			size: snapshot.worldSize,
			opacity: 0.8,
		});
	}

	private _worldRecipePorts(): WorldRecipeWorldPorts {
		return {
			readTerrainSeed: this.morph_mesh
				? () => this.morph_mesh!.config.environment.terrain.seed
				: undefined,
			applyTerrainSeed: this.morph_mesh
				? (seed) => this.morph_mesh?.applyTerrainSeedPatch(seed)
				: undefined,
			readGrassDensitySeed: this.grass
				? () => this.grass!.config.tree.camera_tiles.density_map.seed
				: undefined,
			readTreeDensitySeed: this.worldVisualLab
				? () => this.worldVisualLab!.config.trees.density_seed
				: undefined,
			readIsland: this.islandField
				? () => ({
					seed: this.islandField!.config.generation.seed,
					density: this.islandField!.config.generation.density,
					spacing_cells: this.islandField!.config.generation.spacing_cells,
					island_type: this.islandField!.config.generation.island_type,
				})
				: undefined,
			applyIsland: this.islandField
				? (patch) => this.islandField!.applyQuickPatch({
					seed: patch.seed,
					density: patch.density,
					spacingCells: patch.spacingCells,
					islandType: patch.islandType,
				})
				: undefined,
			readHeroStart: this.hero
				? () => {
					// hero_start — canonical-world XYZ. C = L + R одинаково
					// работает в HERO_MOVE и WORLD_SCROLL.
					if (this.worldField) {
						this.worldField.navigationDiagnostics
							.localRenderToCanonicalWorldPosition(
								this.hero!.posHero,
								this._canonicalHeroReadback,
							);
					} else {
						this._canonicalHeroReadback.copy(this.hero!.posHero);
					}
					return {
						x: this._canonicalHeroReadback.x,
						y: this._canonicalHeroReadback.y,
						z: this._canonicalHeroReadback.z,
						// Курс героя порт пока не знает: capture сохраняет прежний yaw.
						yaw_deg: Number.NaN,
					};
				}
				: undefined,
		};
	}

	/** Hero Placement adapter (⌖) поверх единственного editableTransformHost. */
	private _heroPlacementEditor: HeroPlacementEditor | null = null;
	/** Authored hero_start editor; делит тот же host с Current Hero. */
	private _worldRecipeHeroStartEditor: WorldRecipeHeroStartEditor | null = null;
	/** Один owner-transition tick после input/release, даже если simulation paused. */
	private _placementOwnerTickPending = false;
	private readonly _recipeTeleportTarget = new Vector3();
	private readonly _canonicalTeleportRenderPosition = new Vector3();
	private readonly _canonicalHeroReadback = new Vector3();

	/**
	 * Move Hero in World — единственная canonical placement/navigation команда.
	 * Она не меняет Travel Mode/R, не вызывает WORLD_SCROLL и не использует
	 * HeroDebugTravelQueue, speed limiter или старый remainder.
	 */
	moveHeroInWorld(
		target: { readonly x: number; readonly y: number; readonly z: number },
		event: MoveHeroInWorldEvent,
	) {
		if (!this.hero || !this.worldField) return false;
		this.cancelDebugTravelPending();
		const navigation = this.worldField.navigationDiagnostics;
		if (event.phase === "release") {
			// Capture the final proxy target even when release arrives through
			// blur/cancel rather than the ordinary TransformControls pointerup.
			navigation.canonicalWorldToLocalRenderPosition(
				target,
				this._canonicalTeleportRenderPosition,
			);
			this.hero.applyWorldPlacementTarget(
				this._canonicalTeleportRenderPosition,
				0,
				false,
			);
			this.hero.finishWorldPlacement();
			this._placementOwnerTickPending = true;
			return true;
		}

		navigation.canonicalWorldToLocalRenderPosition(
			target,
			this._canonicalTeleportRenderPosition,
		);
		this.hero.applyWorldPlacementTarget(
			this._canonicalTeleportRenderPosition,
			event.editorDelta,
			event.phase === "input",
		);
		this._placementOwnerTickPending = true;
		switch (event.phase) {
			case "input":
				// Continuous TransformControls input is not a teleport. Production
				// focus follows Hero normally and the in-flight generation/atlas
				// request keeps its completed work until the terminal commit.
				break;
			case "commit":
				// Current Hero placement и authored start — разные identity.
				// Recipe меняется только ⌖ START / explicit copy action.
				this._notifyPlacementDiscontinuity();
				this.worldField.markTeleported();
				break;
			case "teleport":
				this._notifyPlacementDiscontinuity();
				this.worldField.markTeleported();
				this.hero.finishWorldPlacement();
				break;
		}
		return true;
	}

	/** Compatibility alias for callers that already use the absolute API. */
	setCanonicalHeroPosition(target: { readonly x: number; readonly y: number; readonly z: number }) {
		return this.moveHeroInWorld(target, {
			phase: "teleport",
			mapMode: false,
			editorDelta: 0,
		});
	}

	private _notifyPlacementDiscontinuity() {
		this.grass?.markHeroPlacementDiscontinuity();
		this._rosesSpawner?.reset();
		this.water?.markHeroPlacementDiscontinuity();
		this.morph_mesh?.markHeroPlacementDiscontinuity();
		this.worldVisualLab?.markHeroPlacementDiscontinuity();
	}

	/**
	 * Cancels both stages of Debug Map travel: the not-yet-consumed dock delta
	 * and Hero's speed-limited remainder. No movement is applied.
	 */
	cancelDebugTravelPending() {
		this.debugMapDock.cancelPendingTravel();
		this.hero?.cancelDebugTravelPending();
	}

	/**
	 * Atomically returns every not-yet-applied Debug Map delta, including the
	 * dock input stage and Hero queue, then clears both owners.
	 */
	flushDebugTravelPending(out: Vector3) {
		let hadHeroPending = false;
		if (this.hero) {
			hadHeroPending = this.hero.flushDebugTravelPending(out);
		} else {
			out.set(0, 0, 0);
		}
		const hadDockPending = this.debugMapDock.flushPendingTravel(this._debugMapFlushDelta);
		out.x += this._debugMapFlushDelta.x;
		out.z += this._debugMapFlushDelta.y;
		return hadHeroPending || hadDockPending;
	}

	/** Разовый direct placement Hero к canonical hero_start. */
	private _moveHeroToRecipeStart() {
		if (!this.hero || !this.worldField || !this._worldRecipe) return;
		const start = this._worldRecipe.hero_start;
		this._recipeTeleportTarget.set(start.x, start.y, start.z);
		this.moveHeroInWorld(this._recipeTeleportTarget, {
			phase: "teleport",
			mapMode: false,
			editorDelta: 0,
		});
		this._worldRecipeStatus.last_action = `hero → ${start.x.toFixed(1)}, ${start.y.toFixed(1)}, ${start.z.toFixed(1)}`;
	}

	private _setWorldRecipeHeroStart(
		target: { readonly x: number; readonly y: number; readonly z: number },
		commit: boolean,
	) {
		const start = this._worldRecipe?.hero_start;
		if (!start) return false;
		start.x = target.x;
		start.y = target.y;
		start.z = target.z;
		if (commit) this._commitWorldRecipe();
		else this._syncWorldRecipeHeroMarker();
		return true;
	}

	/** Явная копия runtime Hero → authored start; один recipe save. */
	private _setRecipeStartFromCurrentHero() {
		if (!this._readHeroCanonicalPosition(this._canonicalHeroReadback)) return;
		this._setWorldRecipeHeroStart(this._canonicalHeroReadback, true);
		this._worldRecipeStatus.last_action = `start ← hero ${this._canonicalHeroReadback.x.toFixed(1)}, ${this._canonicalHeroReadback.y.toFixed(1)}, ${this._canonicalHeroReadback.z.toFixed(1)}`;
	}

	private _syncWorldRecipeHeroMarker() {
		if (!this._worldMap || !this._worldRecipe) return;
		this._worldMap.setHeroStartMarker(
			this._worldRecipe.hero_start.x,
			this._worldRecipe.hero_start.y,
			this._worldRecipe.hero_start.z,
			this._isWorldMapHostActive(),
		);
	}

	private _commitWorldRecipe() {
		if (!this._worldRecipe) return;
		normalizeWorldRecipeConfigInPlace(this._worldRecipe);
		options.Set(WORLD_RECIPE_STORAGE_KEY, this._worldRecipe);
		this._syncWorldRecipeHeroMarker();
	}

	private _captureWorldRecipe() {
		if (!this._worldRecipe) return;
		const report = captureWorldRecipe(this._worldRecipe, this._worldRecipePorts());
		this._worldRecipeStatus.last_action = `capture: ${report.applied.join(", ") || "—"}`;
		this._commitWorldRecipe();
	}

	private _applyWorldRecipe(sourceLabel = "manual") {
		if (!this._worldRecipe) return;
		const report = applyWorldRecipe(this._worldRecipe, this._worldRecipePorts());
		this._worldRecipeStatus.last_action = `${sourceLabel} apply: ${report.applied.join(", ") || "—"} · skip ${report.skipped.length}`;
		this._commitWorldRecipe();
	}

	private _commitWorldMapConfig() {
		const map = this._worldMap;
		if (!map) return;
		map.applyConfig(map.config);
		// Exit capture должен попасть в тот же persist, поэтому ownership sync
		// выполняется до записи нормализованного конфига.
		this._syncWorldMapEditorContext();
		options.Set(WORLD_MAP_CONFIG_STORAGE_KEY, map.config);
		(options.gui as any)?.refresh?.();
		this._syncWorldRecipeHeroMarker();
	}

	/**
	 * Стартовая точка мира = hero start рецепта. Кнопка панели документа
	 * сдвигает first cell так, чтобы старт оказался в центре документа, и
	 * выбирает страницу старта; топология (pages/page_cells) не меняется.
	 */
	private _centerWorldMapDocumentOnStart() {
		const map = this._worldMap;
		const recipe = this._worldRecipe;
		const layout = map?.getDocumentLayout();
		if (!map || !recipe || !layout) return;
		const reference = layout.reference;
		const cell = reference.baseCellSize;
		if (!(cell > 0)) return;
		const document = map.config.document;
		const totalCellsX = document.pages_x * document.page_cells;
		const totalCellsY = document.pages_y * document.page_cells_y;
		const totalCellsZ = document.pages_z * document.page_cells;
		const startCellX = Math.round((recipe.hero_start.x - reference.originWorld.x) / cell);
		const startCellY = Math.round((recipe.hero_start.y - reference.originWorld.y) / cell);
		const startCellZ = Math.round((recipe.hero_start.z - reference.originWorld.z) / cell);
		document.min_cell_x = startCellX - Math.floor(totalCellsX / 2);
		document.min_cell_y = startCellY - Math.floor(totalCellsY / 2);
		document.min_cell_z = startCellZ - Math.floor(totalCellsZ / 2);
		document.selected_page_x = Math.min(
			document.pages_x - 1,
			Math.floor(Math.floor(totalCellsX / 2) / document.page_cells),
		);
		document.selected_page_y = Math.min(
			document.pages_y - 1,
			Math.floor(Math.floor(totalCellsY / 2) / document.page_cells_y),
		);
		document.selected_page_z = Math.min(
			document.pages_z - 1,
			Math.floor(Math.floor(totalCellsZ / 2) / document.page_cells),
		);
		this._commitWorldMapConfig();
	}

	private _resolveWorldMapSimulationFrame(elapsed: number, delta: number) {
		const paused = this._isWorldMapHostActive()
			&& this._worldMap.config.editor.simulation === "paused";
		if (paused) {
			if (this._worldMapPauseStartedAt === null) {
				this._worldMapPauseStartedAt = elapsed;
				this._worldMapFrozenElapsed = elapsed - this._worldMapPauseOffset;
			}
			this._worldMapSimulationFrame.elapsed = this._worldMapFrozenElapsed;
			this._worldMapSimulationFrame.delta = 0;
			return this._worldMapSimulationFrame;
		}
		if (this._worldMapPauseStartedAt !== null) {
			this._worldMapPauseOffset += Math.max(0, elapsed - this._worldMapPauseStartedAt);
			this._worldMapPauseStartedAt = null;
		}
		this._worldMapSimulationFrame.elapsed = elapsed - this._worldMapPauseOffset;
		this._worldMapSimulationFrame.delta = delta;
		return this._worldMapSimulationFrame;
	}

	private _restoreWorldMapProductionVisibility() {
		this.morph_mesh?.setSchematicPresentationActive(false);
		this._worldMapHiddenProduction.forEach((visible, object) => {
			object.visible = visible;
		});
		this._worldMapHiddenProduction.clear();
	}

	private _syncWorldMapPresentation() {
		const map = this._worldMap;
		if (!map) return false;
		const editor = map.config.editor;
		const showEditorProjection = this._isWorldMapHostActive()
			&& editor.view !== "production"
			&& map.config.enabled;
		const showMorphSchematic = map.hasExternalRepresentationRequest("morph_mesh");
		map.visible = showEditorProjection || showMorphSchematic;
		const schematic = showEditorProjection && editor.view === "schematic";
		if (!schematic) {
			if (showMorphSchematic && this.morph_mesh) {
				this.morph_mesh.setSchematicPresentationActive(true);
				return true;
			}
			return false;
		}

		[
			this.morph_mesh,
			this.islandField,
			this.grass,
			this.grassReference,
			this.roses,
			this.falseEarthSky,
			this.worldVisualLab,
			this.worldWind,
			this.hero,
			this.heroSpirit,
			this.particle,
			this.particle2,
			this._energyFlowParticles,
		].forEach((object) => {
			if (!object) return;
			this._worldMapHiddenProduction.set(object, object.visible);
			object.visible = false;
		});
		return true;
	}

	override dispose() {
		this._worldRecipeHeroStartEditor?.dispose();
		this._worldRecipeHeroStartEditor = null;
		this._heroPlacementEditor?.dispose();
		this._heroPlacementEditor = null;
		this._restoreWorldMapProductionVisibility();
		if (this._worldMapContextViewCamera === "development") {
			this._storeMapCameraPose();
		}
		if (this._worldMap) this._worldMap.config.editor.enabled = false;
		this._releaseWorldMapEditorContext();
		this._dockOverlayTexture?.dispose();
		this._dockOverlayTexture = null;
		this._dockOverlayCanvas = null;
		this._unrealConfigBridge?.dispose();
		this._unrealConfigBridge = null;
		this._energyFlowGui?.dispose();
		this._energyFlowGui = null;
		this._grassReferenceGui?.dispose();
		this._grassReferenceGui = null;
		this._rosesGui?.dispose();
		this._rosesGui = null;
		this._falseEarthSkyGui?.dispose();
		this._falseEarthSkyGui = null;
		this._waterGui?.dispose();
		this._waterGui = null;
		this._disposePresetAdapters?.();
		this._disposePresetAdapters = null;
		this._disposeIslandConfigPersistence?.();
		this._disposeIslandConfigPersistence = null;
		this._syncXrHeroCameraMode(false);
		this._quickControls?.dispose();
		this._quickControls = null;
		this._featureRegistry?.dispose();
		this._featureRegistry = null;
		this._removeSpiritPostPass();
		this._postEffects?.dispose();
		this._postEffects = null;
		this.heroSpirit?.setCloudInteractionAvailable(false, "Приложение освобождает ресурсы");
		this.heroSpirit?.setCloudCompositeActive(false);
		if (this._cloudScreenPass) {
			this._cloudScreenPass.setCloudCompositeLayerProvider(null);
			this.composer?.removePass?.(this._cloudScreenPass);
			this._cloudScreenPass.dispose();
			this._cloudScreenPass = null;
		}
		this.hero?.setExternalInput(null, "xr");
		this._windDebugMapDispose?.();
		this._windDebugMapDispose = null;
		this._windDebugSourceDisposers.splice(0).forEach(dispose => dispose());
		this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
		this._islandNavigationDisposers.splice(0).forEach((dispose) => dispose());
		this._disposeChunkControlPanel?.();
		this._disposeChunkControlPanel = null;
		this._refreshWorldMapGuiLive = null;
		setSunFlyWorldMapSchematicHostAvailability(
			this._getWorldMapOwnerSources(),
			false,
			"World Map host disposed",
		);
		delete this.mainGroup.userData.worldLandmarkDescriptors;
		this._worldMap?.dispose();
		this._worldMap = null;
		this._debugGizmoProviderDisposers.splice(0).forEach((dispose) => dispose());
		this._worldLayerProviderDisposers.splice(0).forEach((dispose) => dispose());
		this.worldLayerSnapshots.clear();
		this.hero?.setEnergyActionPort(null);
		this._energyFlowParticles?.dispose();
		this._energyFlowParticles = null;
		this.energyFlow?.dispose();
		this.energyFlow = null;
		this._energyFlowDebugGizmo = null;
		this._xrBridge?.dispose();
		this._xrBridge = null;
		this.hero?.dispose?.();
			this._releaseHudTweakpaneObstacle?.();
			this._releaseHudTweakpaneObstacle = null;
				this._releaseHudDebugMapObstacle?.();
				this._releaseHudDebugMapObstacle = null;
			this.heroSpirit?.dispose?.();
			this.morph_mesh?.dispose?.();
		this._heroWorldContext = null;
		this._grassWorldContext = null;
		this._grassWindContext = null;
		this._treesWindContext = null;
			this.worldFieldDebug?.dispose?.();
		this.fieldDebug?.dispose?.();
		this.debugGizmoHost?.dispose();
		this.debugGizmoHost = null;
			this.particle?.dispose?.();
			this.particle2?.dispose?.();
			this.grass?.dispose?.();
			this.grassReference?.dispose();
			this.grassReference = null;
			this.roses?.dispose();
			this.roses = null;
			this._rosesSpawner = null;
			this.falseEarthSky?.dispose();
			this.falseEarthSky = null;
			this.water?.dispose();
			this.water = null;
			this._gameHudRoot?.dispose();
			this._gameHudRoot = null;
			this.skyBox?.dispose?.();
		this.cloudField?.dispose?.();
		this.worldVisualLab?.dispose?.();
		this.islandField?.dispose?.();
		this.worldWind?.dispose?.();
		this.debugMapDock.dispose();
		this.worldField?.dispose?.();

		Hero.guiFolder = null;
		SkyBox.guiFolder = null;
		CloudField.guiFolder = null;
		Grass.guiFolder = null;
		WorldVisualLab.guiFolder = null;
		IslandField.guiFolder = null;
		HeroSpirit.guiFolder = null;
		WorldField.guiFolder = null;
		options._inited = false;

		super.dispose();
	}

	// scaleWindowGui: dat.GUI
	// skyGui: dat.GUI
	// folderWeed: dat.GUI


	override initGUI() {
		const spaceFieldFolder = this.options.gui.addFolder({
			title: "Space Field",
			expanded: false,
		});
		const travelModeFolder = this.options.gui.addFolder({
			title: "Travel Mode",
			expanded: false,
		});
		const chunksFolder = this.options.gui.addFolder({
			title: "Chunks",
			expanded: false,
		});

		// this.secondView = new SecondView(this.scene, this.orthographicCamera, this.canvas.parentElement)
		// this.baseGroup.addInput(options.base, 'secondViewScale', { min: 0, max: 1 }).on('change', (ev) => {
		// 	this.secondView?.onWindowResize();
		// });
		const heroGui = this.hero?.initGUI({
			spaceFieldFolder,
			travelModeFolder,
			onResetTravel: () => this.debugMapDock.requestTravelReset(),
		})
		if (heroGui) {
			this.fieldDebug?.initGUI({
				rootFolder: spaceFieldFolder,
				coreFolder: heroGui.fieldFolder,
				worldPhysicsFolder: heroGui.gravityFolder,
				nearFolder: heroGui.nearFieldFolder,
				colliderFolder: heroGui.colliderFolder,
				captureFolder: heroGui.arcadeCaptureFolder,
				layerFolder: heroGui.arcadeLayerFolder,
				followFolder: heroGui.arcadeSurfaceFolder,
			});
		}
		try {
			this.heroSpirit?.initGUI(
				Hero.guiFolder ?? this.options.gui as unknown as FolderApi,
				Hero.guiFolder ? [Hero.guiFolder] : [],
			)
		} catch (error) {
			const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
			throw new Error(`[HeroSpirit GUI] ${detail}`);
		}
		const visualWorldFolder = this.options.gui.addFolder({
			title: "~ World ~",
			expanded: false,
		});
		const worldScaleFolder = visualWorldFolder.addFolder({
			title: "World Scale",
			expanded: false,
		});
		let worldMapGui: ReturnType<typeof addWorldMapGuiFolder> | null = null;
		let worldMapGuiFolder: FolderApi | null = null;
		if (this._worldMap) {
			worldMapGui = addWorldMapGuiFolder({
				parentFolder: visualWorldFolder,
				title: "🗺 Map",
				expanded: false,
				config: this._worldMap.config,
				monitors: this._worldMap.monitors,
				onChange: () => this._commitWorldMapConfig(),
				representationLayers: this._worldMap.getRepresentationLayerGuiEntries(),
				onCenterOnStart: () => this._centerWorldMapDocumentOnStart(),
			});
			worldMapGuiFolder = worldMapGui.folder;
			this._refreshWorldMapGuiLive = worldMapGui.refreshLive;
		}
		this.skyBox?.initGUI(visualWorldFolder, [visualWorldFolder])
		this.cloudField?.initGUI(visualWorldFolder, [visualWorldFolder])
		const skyBoxFolder = this.skyBox?.guiFolder ?? null;
		const cloudFolder = this.cloudField?.guiFolder ?? null;
		const cloudSkyFolder = this.cloudField?.skyGuiFolder ?? null;
		const cloudNightFolder = this.cloudField?.nightSkyGuiFolder ?? null;
		if (skyBoxFolder && cloudFolder && cloudSkyFolder && cloudNightFolder) {
			linkTweakpaneFolders({
				canonical: skyBoxFolder,
				canonicalAncestors: [visualWorldFolder],
				mirror: cloudNightFolder,
				mirrorAncestors: [visualWorldFolder, cloudFolder, cloudSkyFolder],
				accent: "#6ee7ff",
				canonicalTooltip: "Open CloudField night sky and alternative stars",
				mirrorTooltip: "Open SkyBox star renderer",
			});
		}

		//###########################


		const worldSurfaceFolder = visualWorldFolder.addFolder({
			title: "Layer",
			expanded: false,
		});
		const surfaceContentFolder = visualWorldFolder.addFolder({
			title: "Content",
			expanded: false,
		});
		const morphFolder = this.morph_mesh?.initGUI({
			title: "0.1 MorphMesh",
			parentFolder: worldSurfaceFolder,
			ancestors: [visualWorldFolder, worldSurfaceFolder],
			surfaceContentFolder,
			surfaceContentAncestors: [visualWorldFolder, surfaceContentFolder],
			surfaceObjectTitle: "Object",
			worldSystemsFolder: visualWorldFolder,
			worldSystemsAncestors: [visualWorldFolder],
			worldScaleFolder,
		}) ?? null
		const morphEnvironmentFolder = this.morph_mesh?.environmentGuiFolder ?? null;
		const morphEnvironmentWindFolder = this.morph_mesh?.environmentWindGuiFolder ?? null;
		const morphSunFolder = this.morph_mesh?.environmentSunGuiFolder ?? null;
		const surfaceObjectsFolder = this.morph_mesh?.surfaceObjectsGuiFolder ?? null;
		const worldWindFolder = this.worldWind?.initGUI(
			worldSurfaceFolder,
			[visualWorldFolder, worldSurfaceFolder],
			options.gui as unknown as FolderApi,
			(id, registration) => registerSunFlyQuickControlTarget(
				id as SunFlyQuickControlTargetId,
				registration,
			),
		)
		const islandFolder = this.islandField
			? worldSurfaceFolder.addFolder({ title: "0.3 Island", expanded: false })
			: null;
		this._islandGuiAncestors = islandFolder
			? [visualWorldFolder, worldSurfaceFolder, islandFolder]
			: [];
		if (islandFolder) this.islandField?.addGui(islandFolder);
		const legacyFolder = visualWorldFolder.addFolder({
			title: "Legacy",
			expanded: false,
		});
		const legacyVisualFolder = this.worldVisualLab?.initGUI(
			legacyFolder,
			[visualWorldFolder, legacyFolder],
			surfaceContentFolder,
			[visualWorldFolder, surfaceContentFolder],
			{ treeTitle: "Tree", lodRecordsMapConnected: this.debugMapDock.element != null },
		) ?? null;
		const treesFolder = this.worldVisualLab?.treeGuiFolder ?? null;
		const grassFolder = this.grass?.initGUI(
			surfaceContentFolder,
			[visualWorldFolder, surfaceContentFolder],
			(id, registration) => registerSunFlyQuickControlTarget(id, {
				root: options.gui as unknown as FolderApi,
				...registration,
			}),
		) ?? null;
		// Reference Grass и Roses — папки-соседи Grass в Content со своими ⏻.
		this._grassReferenceGui?.dispose();
		this._grassReferenceGui = this.grassReference
			? addGrassReferenceGui({
				parent: surfaceContentFolder,
				runtime: this.grassReference,
				ancestors: [visualWorldFolder, surfaceContentFolder],
				onCommit: () => options.Set(GRASS_REFERENCE_CONFIG_STORAGE_KEY, this.grassReference!.config),
			})
			: null;
		this._rosesGui?.dispose();
		this._rosesGui = this.roses
			? addRosesGui({
				parent: surfaceContentFolder,
				runtime: this.roses,
				onCommit: () => options.Set(ROSES_CONFIG_STORAGE_KEY, this.roses!.config),
			})
			: null;
		this._falseEarthSkyGui?.dispose();
		this._falseEarthSkyGui = this.falseEarthSky
			? addFalseEarthSkyGui({
				parent: visualWorldFolder,
				runtime: this.falseEarthSky,
				onCommit: () => options.Set(FALSE_EARTH_SKY_STORAGE_KEY, this.falseEarthSky!.config),
			})
			: null;
		// Water — соседняя папка Content со своим ⏻; вода Off по умолчанию.
		this._waterGui?.dispose();
		this._waterGui = this.water
			? addWaterGui({
				parent: surfaceContentFolder,
				runtime: this.water,
				onCommit: () => options.Set(WATER_CONFIG_STORAGE_KEY, this.water!.config),
			})
			: null;
		const heroSurfaceContactGui = this.hero?.getSurfaceContactGuiHandle() ?? null;
		const grassActorContactGui = this.grass?.getInteractionActorGuiHandle() ?? null;
		if (this.energyFlow) {
			this._energyFlowGui?.dispose();
			this._energyFlowGui = addEnergyFlowGui({
				parent: Hero.guiFolder ?? this.options.gui as unknown as FolderApi,
				runtime: this.energyFlow,
				particleProjection: this._energyFlowParticles,
				onCommit: () => options.Set(ENERGY_FLOW_STORAGE_KEY, this.energyFlow!.config),
				grassSurface: this.grass?.energySurfacePort ?? null,
				grassContactGui: grassActorContactGui,
				grassTransferGui: this.grass?.energyTransferGuiHandle ?? null,
			});
		}
		if (heroSurfaceContactGui && grassActorContactGui) {
			addTweakpaneFolderLink({
				folder: grassActorContactGui.folder,
				target: heroSurfaceContactGui.folder,
				targetAncestors: heroSurfaceContactGui.ancestors,
				tooltip: "Open Hero / Bounds & Contact / Surface contact source",
			});
			addTweakpaneFolderLink({
				folder: heroSurfaceContactGui.folder,
				target: grassActorContactGui.folder,
				targetAncestors: grassActorContactGui.ancestors,
				tooltip: "Open Grass / Interaction / Actor Auto consumer",
			});
		}
		const grassWindFolder = this.grass?.getWindGuiFolder() ?? null;
		const worldWindGui = this.worldWind?.guiHandle ?? null;
		const worldWindGrassFolder = worldWindGui?.consumerFolders.grass ?? null;
		if (grassFolder && grassWindFolder && worldWindGui && worldWindGrassFolder) {
			addTweakpaneFolderLink({
				folder: grassWindFolder,
				target: worldWindGrassFolder,
				targetAncestors: [visualWorldFolder, worldSurfaceFolder, worldWindGui.folder, worldWindGui.consumersFolder],
				beforeReveal: () => { worldWindGui.pages.ground.selected = true; },
				tooltip: "Open World Wind / Ground / Grass consumer",
			});
			addTweakpaneFolderLink({
				folder: worldWindGrassFolder,
				target: grassWindFolder,
				targetAncestors: [visualWorldFolder, surfaceContentFolder, grassFolder],
				tooltip: "Open Grass wind adapter",
			});
		}
		const worldWindCloudFolder = worldWindGui?.consumerFolders.cloud ?? null;
		if (cloudFolder && worldWindGui && worldWindCloudFolder) {
			addTweakpaneFolderLink({
				folder: cloudFolder,
				target: worldWindCloudFolder,
				targetAncestors: [visualWorldFolder, worldSurfaceFolder, worldWindGui.folder, worldWindGui.consumersFolder],
				beforeReveal: () => { worldWindGui.pages.sky.selected = true; },
				tooltip: "Open World Wind / Sky / Cloud consumer",
			});
			addTweakpaneFolderLink({
				folder: worldWindCloudFolder,
				target: cloudFolder,
				targetAncestors: [visualWorldFolder],
				tooltip: "Open CloudField local settings",
			});
		}
		const spiritFolder = HeroSpirit.guiFolder;
		const worldWindSpiritFolder = worldWindGui?.consumerFolders.spirit ?? null;
		if (spiritFolder && worldWindGui && worldWindSpiritFolder) {
			addTweakpaneFolderLink({
				folder: spiritFolder,
				target: worldWindSpiritFolder,
				targetAncestors: [visualWorldFolder, worldSurfaceFolder, worldWindGui.folder, worldWindGui.consumersFolder],
				beforeReveal: () => { worldWindGui.pages.character.selected = true; },
				tooltip: "Open World Wind / Character / Spirit consumer",
			});
			addTweakpaneFolderLink({
				folder: worldWindSpiritFolder,
				target: spiritFolder,
				targetAncestors: Hero.guiFolder ? [Hero.guiFolder] : [],
				tooltip: "Open Hero Spirit flow settings",
			});
		}
		const worldWindSurfaceFolder = worldWindGui?.consumerFolders.surface ?? null;
		if (morphFolder && morphEnvironmentFolder && morphEnvironmentWindFolder && worldWindGui && worldWindSurfaceFolder) {
			addTweakpaneFolderLink({
				folder: morphEnvironmentWindFolder,
				target: worldWindSurfaceFolder,
				targetAncestors: [visualWorldFolder, worldSurfaceFolder, worldWindGui.folder, worldWindGui.consumersFolder],
				beforeReveal: () => { worldWindGui.pages.ground.selected = true; },
				tooltip: "Open World Wind / Ground / Surface consumer",
			});
			addTweakpaneFolderLink({
				folder: worldWindSurfaceFolder,
				target: morphEnvironmentWindFolder,
				targetAncestors: [visualWorldFolder, worldSurfaceFolder, morphFolder, morphEnvironmentFolder],
				tooltip: "Open Surface Legacy Wind",
			});
		}
		const cloudSkyTimeFolder = this.cloudField?.skyTimeGuiFolder ?? null;
			if (morphFolder && morphEnvironmentFolder && morphSunFolder && cloudSkyTimeFolder && cloudFolder) {
			linkTweakpaneFolders({
				canonical: cloudSkyTimeFolder,
				canonicalAncestors: [visualWorldFolder, cloudFolder],
				mirror: morphSunFolder,
				mirrorAncestors: [visualWorldFolder],
				accent: "#f4b860",
				canonicalTooltip: "Open World Shadows",
				mirrorTooltip: "Open CloudField SkyTime (sun owner)",
				});
			}
			worldMapGui?.setOwnerNavigationTargets([
				...(morphFolder ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.morph,
					target: morphFolder,
					ancestors: [visualWorldFolder, worldSurfaceFolder],
					tooltip: "Open canonical Morph owner",
				}] : []),
				...(surfaceObjectsFolder ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.objects,
					target: surfaceObjectsFolder,
					ancestors: [visualWorldFolder, surfaceContentFolder],
					tooltip: "Open canonical Objects owner",
				}] : []),
				...(grassFolder ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.grass,
					target: grassFolder,
					ancestors: [visualWorldFolder, surfaceContentFolder],
					tooltip: "Open canonical Grass owner",
				}] : []),
				...(treesFolder ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.trees,
					target: treesFolder,
					ancestors: [visualWorldFolder, surfaceContentFolder],
					tooltip: "Open canonical Trees owner",
				}] : []),
				...(worldWindGui ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.wind,
					target: worldWindGui.folder,
					ancestors: [visualWorldFolder, worldSurfaceFolder],
					tooltip: "Open canonical Wind owner",
				}] : []),
				...(islandFolder ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.islands,
					target: islandFolder,
					ancestors: [visualWorldFolder, worldSurfaceFolder],
					tooltip: "Open canonical Islands owner",
				}] : []),
				...(cloudFolder ? [{
					key: WORLD_MAP_REPRESENTATION_LAYER_KEYS.cloud,
					target: cloudFolder,
					ancestors: [visualWorldFolder],
					tooltip: "Open canonical Cloud owner",
				}] : []),
			]);
		this.worldField?.initGUI(chunksFolder);
		// World Recipe is a root command immediately after Travel Mode. It is
		// populated late only so `↗` links can target canonical owner folders.
		let worldRecipeFolder: FolderApi | null = null;
		if (this._worldRecipe && this._worldMap) {
			worldRecipeFolder = addWorldRecipeFolder({
				parentFolder: this.options.gui as unknown as FolderApi,
				title: "World Recipe",
				index: 3,
				recipe: this._worldRecipe,
				status: this._worldRecipeStatus,
				onCommit: () => this._commitWorldRecipe(),
				onCapture: () => this._captureWorldRecipe(),
				onApply: () => this._applyWorldRecipe(),
				onMoveHero: () => this._moveHeroToRecipeStart(),
				onSetStartFromHero: () => this._setRecipeStartFromCurrentHero(),
				placementGizmo: this._heroPlacementEditor ? {
					metadata: this._heroPlacementEditor.guiMetadata,
					isActive: () => this._heroPlacementEditor?.requested === true,
					setActive: (active) => this._heroPlacementEditor?.setRequested(active),
					isAvailable: () => this.hero != null,
					subscribe: (sync) => this._heroPlacementEditor?.subscribeState(sync) ?? (() => {}),
				} : undefined,
				startGizmo: this._worldRecipeHeroStartEditor ? {
					metadata: this._worldRecipeHeroStartEditor.guiMetadata,
					isActive: () => this._worldRecipeHeroStartEditor?.requested === true,
					setActive: (active) => this._worldRecipeHeroStartEditor?.setRequested(active),
					isAvailable: () => this._worldRecipe != null,
					subscribe: (sync) => this._worldRecipeHeroStartEditor?.subscribeState(sync) ?? (() => {}),
				} : undefined,
				ownerLinks: {
					morph: morphFolder
						? { target: morphFolder, ancestors: [visualWorldFolder, worldSurfaceFolder], label: "MorphMesh" }
						: undefined,
					islands: islandFolder
						? { target: islandFolder, ancestors: [visualWorldFolder, worldSurfaceFolder], label: "IslandField" }
						: undefined,
					grass: grassFolder
						? { target: grassFolder, ancestors: [visualWorldFolder, surfaceContentFolder], label: "Grass" }
						: undefined,
					trees: treesFolder
						? { target: treesFolder, ancestors: [visualWorldFolder, surfaceContentFolder], label: "Trees" }
						: undefined,
				},
			});
		}
		const morphChunkFolder = this.morph_mesh?.localSurfaceLayoutGuiFolder ?? null;
		const surfaceObjectsChunkFolder = this.morph_mesh?.localSurfaceObjectLayoutGuiFolder ?? null;
		const grassChunkFolder = this.grass?.localChunkLayoutGuiFolder ?? null;
		const islandChunkFolder = this.islandField?.localIslandLayoutGuiFolder ?? null;
		const treesChunkFolder = this.worldVisualLab?.treeChunkGuiFolder ?? null;
		// Ссылочные проекции острова строит App по публичным точным handles.
		this._islandNavigationDisposers.splice(0).forEach((dispose) => dispose());
		const grassIslandGui = this.grass?.islandSurfaceGuiHandle ?? null;
		if (islandFolder && grassIslandGui) {
			const button = addTweakpaneFolderNavigationButton({
				folder: islandFolder,
				target: grassIslandGui.folder,
				targetAncestors: [
					visualWorldFolder,
					surfaceContentFolder,
					...grassIslandGui.ancestors,
				],
				beforeReveal: grassIslandGui.beforeReveal,
				title: "↗ Grass · трава на островах",
				compact: true,
			});
			if (button) this._islandNavigationDisposers.push(() => button.dispose());
		}
		const treeIslandGui = this.worldVisualLab?.treeGuiTargets?.islandSurface ?? null;
		if (islandFolder && treeIslandGui) {
			const button = addTweakpaneFolderNavigationButton({
				folder: islandFolder,
				target: treeIslandGui.target,
				targetAncestors: [...treeIslandGui.ancestors],
				title: "↗ Trees · деревья на островах",
				compact: true,
			});
			if (button) this._islandNavigationDisposers.push(() => button.dispose());
		}

		this._disposeChunkControlPanel?.();
		this._disposeChunkControlPanel = initChunkControlPanel({
			folder: chunksFolder,
			morphMesh: this.morph_mesh,
			morphFolder,
			morphChunkFolder,
			morphAncestors: [visualWorldFolder, worldSurfaceFolder],
			grass: this.grass,
			grassFolder,
			grassChunkFolder,
			grassAncestors: [visualWorldFolder, surfaceContentFolder],
			surfaceObjectsFolder,
			surfaceObjectsChunkFolder,
			surfaceObjectsAncestors: [visualWorldFolder, surfaceContentFolder],
			worldVisualLab: this.worldVisualLab,
			treesFolder,
			treesChunkFolder,
			treesAncestors: [visualWorldFolder, surfaceContentFolder],
			worldWind: this.worldWind,
			islandField: this.islandField,
			islandFolder,
			islandChunkFolder,
			islandAncestors: [visualWorldFolder, worldSurfaceFolder],
			windParticlesFolder: worldWindGui?.particlesFolder ?? null,
			windChunkFolder: this.worldWind?.particleChunkGuiFolder ?? null,
			windParticlesAncestors: worldWindGui
				? [visualWorldFolder, worldSurfaceFolder, worldWindGui.folder]
				: [],
			fieldDebug: this.fieldDebug,
			fieldFolder: spaceFieldFolder,
			fieldChunkFolder: this.fieldDebug?.localChunkLayoutGuiFolder ?? null,
			fieldAncestors: [spaceFieldFolder],
		});

		this.debugMapDock.initGUI(this.cloudField, this.options.gui as any, []);

		const legacyEffectsFolder = this.worldVisualLab?.getLegacyEffectsGuiFolder(legacyFolder, true);
		if (legacyEffectsFolder) {
			this.particle?.initGUI("Particles (Частицы, Legacy)", legacyEffectsFolder);
			this.particle2?.initGUI("Lower Particles (Нижние частицы, Legacy)", legacyEffectsFolder);
		}
		void legacyVisualFolder;
		//###########################

			if (this.composer && this.outputPass && this._postEffects) {
				this._postEffects.attach(this.composer, this.randerPass, this.outputPass);
				this._postEffects.initGUI();
			}
		this._registerQuickControlTargets();
		placeTweakpaneFoldersInOrder(
			worldSurfaceFolder,
			[morphFolder, worldWindFolder, islandFolder],
		);
		// Перемещаем весь canonical prefix вместе с anchor World Scale. Частичная
		// перестановка только Map/последующих siblings рассинхронизирует rack и DOM.
		placeTweakpaneFoldersInOrder(
			visualWorldFolder,
			[
				worldScaleFolder,
				worldMapGuiFolder,
				skyBoxFolder,
				cloudFolder,
				worldSurfaceFolder,
				surfaceContentFolder,
			],
		);
		// Base stays the root anchor at index 0; the project-owned sequence
		// begins after it, with World Recipe immediately after Travel Mode.
		placeTweakpaneFoldersInOrder(
			this.options.gui as unknown as FolderApi,
			[
				spaceFieldFolder,
				travelModeFolder,
				worldRecipeFolder,
				chunksFolder,
				Hero.guiFolder,
				visualWorldFolder,
			],
			1,
		);
		// effectGroup.addInput(options.base, 'iterFbn', { min: 0, max: 12, step: 1 }).on('change', (ev) => {
		// 	this.options.saveBase();
		// })
		// effectGroup.addInput(options.base, 'speedNoise', { min: 0, max: 4, step: 0.01 }).on('change', (ev) => {
		// 	this.options.saveBase();
		// })

		// effectGroup.addInput(options.base, 'iterFbn_2', { min: 1, max: 7, step: 1 }).on('change', (ev) => {
		// 	this.options.saveBase();
		// })

		// effectGroup.addInput(options.base, 'speedNoise_2', { min: 0, max: 4, step: 0.1 }).on('change', (ev) => {
		// 	this.options.saveBase();
		// })

	}

	private _registerQuickControlTargets() {
		this._quickControlTargetDisposers.splice(0).forEach((dispose) => dispose());
		const root = options.gui as unknown as FolderApi;
		const register = (
			id: SunFlyQuickControlTargetId,
			ancestors: FolderApi[],
			target: { element: HTMLElement } | null | undefined,
		) => {
			if (!target) return;
			this._quickControlTargetDisposers.push(registerSunFlyQuickControlTarget(id, { root, ancestors, target }));
		};

		register(SUNFLY_QUICK_CONTROL_TARGETS.sceneLights, [this.lights.dirLightFolder], this.lights.dirLightFolder);
		register(SUNFLY_QUICK_CONTROL_TARGETS.ambientLight, [this.lights.ambLightFolder], this.lights.ambLightFolder);
		const islandFolder = this.islandField?.guiFolder ?? null;
		if (islandFolder) {
			const islandAncestors = this._islandGuiAncestors;
			const islandControl = this.islandField?.getChunkLayerControl();
			// Quick-цели используют bindings обычной локальной `Chunks · Islands`
			// Folder; сама Folder входит в цепочку раскрытия.
			const islandPanel = this.islandField?.localIslandLayoutGuiFolder ?? null;
			const registerIslandField = (
				id: SunFlyQuickControlTargetId,
				fieldId: string,
			) => {
				const mounted = islandPanel
					? islandControl?.getMountedFieldTarget(fieldId, islandPanel)
					: null;
				if (!mounted || !islandPanel) return;
				register(id, [...islandAncestors, islandPanel, ...mounted.ancestors], mounted.binding);
			};
			const registerIslandWindow = (
				id: SunFlyQuickControlTargetId,
				band: string,
			) => {
				const mounted = islandPanel
					? islandControl?.getMountedWindowTarget(band, islandPanel)
					: null;
				if (!mounted || !islandPanel) return;
				register(id, [...islandAncestors, islandPanel, ...mounted.ancestors], mounted.binding);
			};
			register(SUNFLY_QUICK_CONTROL_TARGETS.islandRoot, islandAncestors, islandFolder);
			register(SUNFLY_QUICK_CONTROL_TARGETS.islandEnabled, islandAncestors, islandFolder);
			register(SUNFLY_QUICK_CONTROL_TARGETS.islandDebug, islandAncestors, islandFolder);
			registerIslandField(SUNFLY_QUICK_CONTROL_TARGETS.islandType, "island_type");
			registerIslandField(SUNFLY_QUICK_CONTROL_TARGETS.islandDensity, "density");
			registerIslandField(SUNFLY_QUICK_CONTROL_TARGETS.islandSpacing, "spacing_cells");
			registerIslandField(SUNFLY_QUICK_CONTROL_TARGETS.islandRecordBudget, "max_records");
			registerIslandField(SUNFLY_QUICK_CONTROL_TARGETS.islandSmoothStreaming, "transition_enabled");
			registerIslandField(SUNFLY_QUICK_CONTROL_TARGETS.islandSolid, "physics_enabled");
			registerIslandWindow(SUNFLY_QUICK_CONTROL_TARGETS.islandNearWindow, "near");
			registerIslandWindow(SUNFLY_QUICK_CONTROL_TARGETS.islandMidWindow, "mid");
			registerIslandWindow(SUNFLY_QUICK_CONTROL_TARGETS.islandFarWindow, "far");
		}

		const treeTargets = this.worldVisualLab?.treeGuiTargets;
		if (treeTargets) {
			const registerTree = (
				id: SunFlyQuickControlTargetId,
				target: typeof treeTargets.enabled,
			) => register(id, [...target.ancestors], target.target);
			registerTree(SUNFLY_QUICK_CONTROL_TARGETS.treesEnabled, treeTargets.enabled);
			registerTree(SUNFLY_QUICK_CONTROL_TARGETS.treesCount, treeTargets.count);
			registerTree(SUNFLY_QUICK_CONTROL_TARGETS.treesScale, treeTargets.scale);
			registerTree(SUNFLY_QUICK_CONTROL_TARGETS.debugTreeDensity, treeTargets.density);
			if (treeTargets.lod) {
				registerTree(SUNFLY_QUICK_CONTROL_TARGETS.debugTreeLod, treeTargets.lod);
			}
			registerTree(SUNFLY_QUICK_CONTROL_TARGETS.treesGroundMask, treeTargets.groundMask);
			registerTree(
				SUNFLY_QUICK_CONTROL_TARGETS.treesIslandSurfaceEnabled,
				treeTargets.islandSurface,
			);
		}

		const effects = this._postEffects;
		const effectsRoot = effects?.guiFolder ?? null;
		if (!effects || !effectsRoot) return;
		register(SUNFLY_QUICK_CONTROL_TARGETS.effectsRoot, [effectsRoot], effectsRoot);
		const registerEffect = (
			name: "bloom" | "aqua" | "streak" | "recolor" | "glitch" | "toneMapping" | "smaa",
			ids: SunFlyQuickControlTargetId[],
		) => {
			const folder = effects.effectGuiFolders.get(name);
			if (!folder) return;
			ids.forEach((id) => register(id, [effectsRoot, folder], folder));
		};
		registerEffect("bloom", [SUNFLY_QUICK_CONTROL_TARGETS.effectBloom, SUNFLY_QUICK_CONTROL_TARGETS.effectBloomStrength]);
		registerEffect("aqua", [SUNFLY_QUICK_CONTROL_TARGETS.effectAqua]);
		registerEffect("streak", [SUNFLY_QUICK_CONTROL_TARGETS.effectStreak, SUNFLY_QUICK_CONTROL_TARGETS.effectStreakIntensity]);
		registerEffect("recolor", [SUNFLY_QUICK_CONTROL_TARGETS.effectRecolor, SUNFLY_QUICK_CONTROL_TARGETS.effectRecolorOpacity]);
		registerEffect("glitch", [SUNFLY_QUICK_CONTROL_TARGETS.effectGlitch]);
		registerEffect("toneMapping", [SUNFLY_QUICK_CONTROL_TARGETS.effectToneMapping]);
		registerEffect("smaa", [SUNFLY_QUICK_CONTROL_TARGETS.effectSmaa]);
	}

	private _getHeroCameraDevelopmentAnchor(out: Vector3) {
		if (!this.hero) return false;
		this.hero.getCameraDevelopmentObserverAnchor(out);
		return true;
	}

	_prevEnable = false
	override saveCamera() {
		if (this._xrBridge?.isActive) {
			return;
		}
		// У карты собственная editor.map_camera. Её ракурс не должен вытеснять
		// последний пользовательский Development Camera snapshot. Transient
		// exit всё ещё держит map_editor context после editor.enabled=false.
		if (
			this._worldMap?.config.editor.enabled === true
			|| this._worldMapContextActive
		) {
			return;
		}

		if (this.hero) {
			if (this._prevEnable != this.hero.confCamera.enable) {
				// Preserve the last observed free-camera pose before Hero Camera takes
				// ownership of the render camera and stops the base persistence path.
				if (this.hero.confCamera.enable) {
					this.flushPendingCameraSave();
				}
				this._prevEnable = this.hero.confCamera.enable;
			}

			if (this.hero.confCamera.enable) {
				return;
			}
		}

		super.saveCamera()
	}

	// Паритет-хуки для фазы 3c: пока external-флаг включён, base-путь их не
	// зовёт (кроме скрытых GUI-actions), после флипа base Development Camera
	// получает якорь героя и handoff через координатор без второго контроллера.
	protected override getDevelopmentCameraAnchor(out: Vector3) {
		if (this.hero?.isCameraSocketEditorInteracting()) return false;
		return this._getHeroCameraDevelopmentAnchor(out);
	}

	protected override handoffDevelopmentCameraToGameplay(
		camera: THREE.Camera,
		orbitTarget: Vector3 | null,
	) {
		return this._cameraCoordinator.handoffToActor(camera, orbitTarget);
	}

	protected override suppressDevelopmentCameraInput() {
		if (this.hero?.isCameraSocketEditorInteracting()) return true;
		return this.hero?.hasExternalInput === true;
	}

	protected override suppressDevelopmentCameraDoubleClick(event: PointerEvent) {
		// Placement-гизмо живёт в общем editableTransformHost: его drag/hover
		// уже блокируют reset базовым host-гейтом BaseApp.
		return super.suppressDevelopmentCameraDoubleClick(event)
			|| this.hero?.isCameraSocketEditorInteracting() === true;
	}

	protected override resetDevelopmentCameraFromDoubleClick() {
		return this._cameraCoordinator.resetDevelopmentCameraToActor();
	}

	// Base Development Camera — единственный внешний camera/input owner.
	// SunFly передаёт ему только actor capability и стабильный posHero anchor.
	protected override usesExternalDevelopmentCameraControl() { return false; }

	protected override getEditableTransformFrameCamera(camera: THREE.Camera) {
		return this._debugGizmoFrameCamera ?? camera;
	}

	protected override beforeMainSceneRender(camera: THREE.Camera) {
		const map = this._worldMap;
		const controls = this.keyboard.controls;
		if (
			!this.hero?.isCameraSocketEditorInteracting()
			&& map
			&& !this._xrBridge?.isActive
			&& this._worldMapContextActive
			&& this._cameraCoordinator.state.viewCamera === "development"
		) {
			const flightFrame = this._worldMapCameraFlight.prepareFrame(
				map,
				camera,
				controls?.target ?? null,
				this.delta,
				this._worldMapCameraFlight.phase === "exiting"
					&& !this._worldMapReturnToDevelopment
					? this._getWorldMapHeroReturnDestination()
					: null,
			);
			if (flightFrame.completed === "exiting") {
				this._finishWorldMapExit();
			} else if (flightFrame.updated) {
				controls?.rememberOrbitState(camera);
			}
		}
		const renderCamera = this._debugGizmoFrameCamera ?? camera;
		// Последний writer перед render: editor socket удерживает тот же camera
		// pose даже если внешний development-owner успел обновиться в этом кадре.
		this.hero?.holdCameraSocketEditorCamera(renderCamera);
		renderCamera.updateMatrixWorld(true);
		this.debugGizmoHost?.prepareRender(renderCamera);
	}

	private _syncXrHeroCameraMode(active: boolean) {
		if (!this.hero) return;

		if (active) {
			const enteringXr = !this._cameraCoordinator.hasContext("xr");
			if (enteringXr) {
				this._xrPreviousOrthographicCamera = this.options.base.hasOrthographicCamera === true;
			}
			if (
				enteringXr
				&& this._worldMapContextActive
				&& this._worldMapContextViewCamera === "development"
				&& this._cameraCoordinator.state.viewCamera === "development"
			) {
				this._storeMapCameraPose();
				this._worldMapCameraFlight.cancel();
			}
			// XR владеет ракурсом через контекст координатора: риг героя пишет
			// scene-camera, ввод остаётся у героя; pop восстановит прежний режим.
			this._cameraCoordinator.pushContext("xr", { viewCamera: "hero", inputOwner: "hero" });
			if (enteringXr) {
				this._syncWorldRecipeHeroMarker();
			}
			if (this.targetCamera !== this.perspectCamera) {
				this.options.base.hasOrthographicCamera = false;
				this.initCamera(false);
				this.onWindowResize();
			}
			return;
		}

		const exitingXr = this._cameraCoordinator.hasContext("xr");
		this._cameraCoordinator.popContext("xr");
		if (!exitingXr) return;
		const previousOrthographic = this._xrPreviousOrthographicCamera;
		this._xrPreviousOrthographicCamera = null;
		if (
			previousOrthographic !== null
			&& this.options.base.hasOrthographicCamera !== previousOrthographic
		) {
			this.options.base.hasOrthographicCamera = previousOrthographic;
			this.initCamera(previousOrthographic);
			this.onWindowResize();
		}

		// MAP мог остаться активным или быть включён во время XR. Применяем
		// его актуальный request после pop. Остановленный вход начинает flight
		// от XR handoff; остановленный выход уже retarget-ит sync выше.
		this._syncWorldMapEditorContext();
		this._syncWorldRecipeHeroMarker();
		if (
			this._worldMap?.config.editor.enabled === true
			&& this._worldMapContextActive
			&& this._worldMapContextViewCamera === "development"
			&& this._cameraCoordinator.state.viewCamera === "development"
			&& this._worldMapCameraFlight.phase === "idle"
		) {
			this._worldMapCameraFlight.requestEnter();
		}
	}

	private _applyXrInput(input: SunFlyXRFrameInput | null) {
		if (!this.hero) return;

		if (!input?.active) {
			this.hero.setExternalInput(null, "xr");
			return;
		}

		this.hero.setExternalInput({
			moveX: input.moveX,
			moveZ: input.moveZ,
			downHeld: input.downHeld,
			jumpPressed: input.jumpPressed,
		}, "xr");
		this.hero.applyCameraLookDelta(input.lookYawDelta, input.lookPitchDelta);
	}

	override draw(elapsed, skipAnimation) {
		// Schematic visibility is render-only. Restore owner visibility before
		// every simulation frame so snapshots stay authoritative.
		this._restoreWorldMapProductionVisibility();
		this._ensureCameraCoordinatorActor();
		this._reconcileCameraCoordinatorActorView();
		this._syncWorldMapEditorContext();
		const rawFrameDelta = this.delta;
		const xrInput = this._xrBridge?.update(rawFrameDelta) ?? null;
		const xrActive = xrInput?.active === true;
		this._syncXrHeroCameraMode(xrActive);
		// XR context должен быть известен до map-pause: MAP, включённый внутри
		// XR, откладывает все host-effects и не замораживает игровой кадр.
		const simulationFrame = this._resolveWorldMapSimulationFrame(elapsed, rawFrameDelta);
		const frameElapsed = simulationFrame.elapsed;
		const frameDelta = simulationFrame.delta;
		this._xrBridge?.syncAnchorProjection(this.perspectCamera);
		this._applyXrInput(xrInput);
		const frameCamera = xrActive
			? this._xrBridge?.getGameCamera(this.perspectCamera) ?? this.perspectCamera
			: this.camera;
		const frameRenderTarget = xrActive ? this.webGLRenderer.getRenderTarget() : null;
		const editorDelta = Math.max(0, Math.min(0.1, Number(rawFrameDelta) || 0));
		// Placement tick is independent of the paused simulation clock.
		this._heroPlacementEditor?.tick(editorDelta);
		const placementOwnerTick = this.hero?.worldPlacementActive === true
			|| this._placementOwnerTickPending;
		const ownerFrameDelta = placementOwnerTick ? editorDelta : frameDelta;

		if (this.randerPass) this.randerPass.camera = this.targetCamera;

		if (this.secondView && this.secondView.renderer) {
			this.secondView.renderer.domElement.style.visibility = options.gui.expanded ? "visible" : "hidden";
		}

		if (this.hero && this.morph_mesh) {
			const travelFrame = this.debugMapDock.consumeTravelFrame();
			if (travelFrame.modeRequested) {
				this.hero.setWorldMotionMode(travelFrame.modeRequested, true);
			}
			const currentWorldMotionMode = this.hero.getWorldMotionMode();
			if (this._lastWorldMotionMode == null) {
				this._lastWorldMotionMode = currentWorldMotionMode;
			} else if (this._lastWorldMotionMode !== currentWorldMotionMode) {
				// App-level frame transaction catches Dock, Tweakpane and preset
				// writes alike. Conversion preserves C/L/R and only folds active
				// scroll into the invisible rebase channel.
				this.cancelDebugTravelPending();
				this.worldField?.convertTravelMode(
					this._lastWorldMotionMode,
					currentWorldMotionMode,
				);
				this._lastWorldMotionMode = currentWorldMotionMode;
				travelFrame.delta.set(0, 0);
				travelFrame.active = false;
			}
			this.debugMapDock.syncTravelMode(currentWorldMotionMode);
			if (travelFrame.cancelRequested) {
				this.hero.cancelDebugTravelPending();
				travelFrame.delta.set(0, 0);
				travelFrame.active = false;
			}
			if (travelFrame.resetRequested) {
				this.hero.cancelDebugTravelPending();
				this.morph_mesh.resetTravelOffset();
				this.hero.resetToSpawn();
				travelFrame.delta.set(0, 0);
				travelFrame.active = false;
			}
			this._debugMapTravelDelta.set(travelFrame.delta.x, 0, travelFrame.delta.y);
			if (this.hero.worldPlacementActive) {
				// Direct placement and legacy travel are mutually exclusive.
				this.hero.cancelDebugTravelPending();
				this._debugMapTravelDelta.set(0, 0, 0);
				travelFrame.active = false;
			}
			this.hero.setDebugTravelFrame(
				this._debugMapTravelDelta,
				travelFrame.active && !this.hero.worldPlacementActive,
			);
		}

		if (this.morph_mesh) {
			// Сначала синхронизируем runtime-поле на текущий кадр для CPU-клиентов.
			// После отвязки phase от camera target это безопасно: Hero читает тот же мир,
			// который потом будет нарисован в MorphMesh.draw().
			// prepareFieldState не биндит материалы — это сделает prepareFrameState
			// перед рендером (Phase 2a: раньше бинд-цикл выполнялся дважды за кадр).
			this.morph_mesh.prepareFieldState(frameElapsed, frameDelta);
		}
		this.worldWind?.beginFrame(ownerFrameDelta, frameElapsed);

		if (this.hero) {
			this.hero.prepareFrame(this._heroWorldContext, frameCamera, frameDelta);
		}

		if (this.hero) {
			this.hero.finishFrame(this._heroWorldContext, frameCamera, frameDelta);
		}
		// Когда hero-camera выключена, её игровой ракурс всё равно может жить в
		// debug preview. Для camera-culling травы именно он является player view;
		// внешняя orbit-camera нужна только наблюдателю, чтобы видеть результат.
		const debugPreviewCamera = !xrActive
			? this.hero?.getCameraDebugPreviewCamera() ?? null
			: null;
		// Единственный простой контракт camera-culling: если Hero создал игровую
		// debug-preview camera, она является источником правды; иначе используем
		// фактическую frame camera (обычный gameplay/XR режим).
		const optimizationCamera = debugPreviewCamera ?? frameCamera;
		// Production Focus (Hero-адрес) — единый canonical residency-снапшот кадра
		// для всех production owners. Строится один раз из уже завершённой
		// Hero-симуляции (layout transform кадра финален после finishFrame);
		// optimizationCamera остаётся только frustum/visible/submitted и residency
		// не выбирает (§3.1 WORLD_LAYER_RUNTIME_RULES).
		const productionFocus = this.worldField
			? this._productionFocus.sample(this.worldField, {
				worldPosition: this.hero?.posHero ?? this.worldField.origin,
				velocity: this.hero?.getSkyMotionVelocity(this._productionFocusVelocity) ?? null,
				travelRevision: this.worldField.travelRevision,
			})
			: null;
		if (productionFocus && this.worldField) {
			// WorldField может поднять revision ровно здесь, если canonical focus
			// запросил новую data cell. Публикация ниже также может завершить
			// relocation, поэтому revision снапшота фиксируется после frame-owner.
			this.worldField.setProductionFocus(productionFocus);
		}
		// Stage 4.1: единственный frame-owner генерации и partial GPU uploads.
		// Consumers ниже только читают один уже опубликованный snapshot.
		this.worldField?.advanceBackgroundGeneration(this.webGLRenderer);
		if (productionFocus && this.worldField) {
			productionFocus.setTravelRevision(this.worldField.travelRevision);
		}
		this._worldRecipeStatus.generation = this.worldField?.chunkDebug.generationStatus ?? "ready";
		// Каждый кадр до draw/update владельцев: невалидный снапшот обязан
		// сбрасывать hero-якорь (fallback posHero), поэтому вызовы не разовые.
		// Scatter получает focus через Morph; WorldWind держит одно-кадровый латч.
		this.morph_mesh?.setProductionFocus(productionFocus);
		this.grass?.setProductionFocus(productionFocus);
		this.worldWind?.setProductionFocus(productionFocus);
		// Map — не production owner: focus нужен hero-маркеру и world cell grid
		// только как canonical-адрес (read-only ссылка, без второго lifecycle).
		this._worldMap?.setProductionFocus(productionFocus);
		// Placement proxy следует за завершённой Hero-симуляцией кадра; во время
		// drag гизмо владеет proxy, а constraint уже подан до prepareFrame.
		this._heroPlacementEditor?.update(frameCamera);
		this._worldRecipeHeroStartEditor?.update(frameCamera);
		this._syncWorldRecipeHeroMarker();
		this.cloudField?.applyMorphEnvironment(
			this.morph_mesh?.config.environment ?? null,
			false,
		);
		this.cloudField?.setExternalStarsActive(this.skyBox?.ownsStarField === true);
		this.cloudField?.update(frameDelta, this.hero?.posHero ?? null);
		this.skyBox?.setNightFactor(this.cloudField?.getSkyNightFactor() ?? 1);
		this.skyBox?.update(frameDelta, this.hero, frameCamera, this.morph_mesh);
		if (this.morph_mesh && this.cloudField) {
			const cloudSun = this.cloudField.getSunRuntime(this._cloudSunDirection);
			this.morph_mesh.setCloudSunRuntime(
				cloudSun.direction,
				cloudSun.dayFactor,
				cloudSun.color,
				cloudSun.intensity,
			);
		}

			this.morph_mesh?.draw(
				this.webGLRenderer,
				frameElapsed,
				this.hero,
				optimizationCamera,
				placementOwnerTick ? ownerFrameDelta : undefined,
			)
			// Visualization binds the height texture only after Morph has rebuilt and
			// rebound the current chunk window, avoiding a one-frame surface mismatch.
			const cloudVerticalBounds = this.worldField && this.cloudField
				? this._resolveCloudVerticalBounds()
				: null;
			this.worldWind?.update(
				this.hero?.posHero ?? this.worldField?.origin ?? null,
				optimizationCamera,
				ownerFrameDelta,
				cloudVerticalBounds?.center,
				cloudVerticalBounds?.halfHeight,
			);
			// Тот же canonical Production Focus кадра выбирает residency/records/seed
			// IslandField; optimizationCamera остаётся камерой frustum/visibility и не
			// участвует в выборе focus cell.
			if (productionFocus) {
				this.islandField?.update(productionFocus, optimizationCamera, ownerFrameDelta);
			}
		if (this.worldField && this.morph_mesh) {
			this.debugMapDock.update(
				ownerFrameDelta,
				this.worldField,
				this.morph_mesh,
				this.grass,
				this.worldVisualLab,
				this.hero?.posHero ?? null,
				this.hero?.getSkyMotionVelocity?.() ?? null,
				optimizationCamera,
				this.cloudField,
				this.hero?.confCamera.debug.preview === true,
				debugPreviewCamera != null,
				this.hero?.getDebugMapMinimumWorldSize() ?? 0,
			);
		}

		this.worldFieldDebug?.update();
		this.fieldDebug?.update();

		this.worldVisualLab?.update(
			ownerFrameDelta,
			frameElapsed,
			this.hero?.posHero ?? null,
			this.hero?.getSkyMotionVelocity?.() ?? null,
			optimizationCamera,
			this._treesWindContext,
			this.islandField,
			// Единый canonical Production Focus кадра: residency наземных деревьев
			// (внутренний fallback остаётся для лабораторий без snapshot).
			productionFocus,
		);

			this.heroSpirit?.update(
				this.webGLRenderer,
				frameDelta,
				frameElapsed,
				this.hero,
				this.morph_mesh,
				this.worldWind,
			);

		// Для травы передаём стабильные world-данные героя:
		// позицию контакта и forward самого персонажа, без зависимости от орбиты камеры.
		// Трава получает ту же фактическую камеру, которой рисуется кадр. Это
		// важно для hero/debug/XR режимов и не зависит от позиции героя. Если
		// открыт player preview, culling считается по нему, а не по orbit-observer.
		this.grass?.update(
			this.webGLRenderer,
			ownerFrameDelta,
			frameElapsed,
			this._grassWorldContext,
			this.hero?.getGrassInteractionState(this.morph_mesh?.worldField) ?? null,
			optimizationCamera,
			this._grassWindContext,
			this.islandField,
		);
		this.grassReference?.update(this.webGLRenderer, ownerFrameDelta, frameElapsed);
		this.roses?.update(ownerFrameDelta, frameElapsed, optimizationCamera);
		this._rosesSpawner?.update(ownerFrameDelta, frameElapsed);
		this.falseEarthSky?.update(this.webGLRenderer, ownerFrameDelta, frameElapsed, frameCamera);
		this.water?.update(ownerFrameDelta, frameElapsed, optimizationCamera);
		// One shared 256² dli/waves simulation, gated by Water's production-camera cull.
		this.water?.updateSpectral(this.webGLRenderer, ownerFrameDelta);
		this._placementOwnerTickPending = false;
		this.energyFlow?.update(frameDelta);
		if (this._energyFlowParticles) {
			this._energyFlowParticles.observeBurst(this.hero?.getBoostEventSnapshot());
			this._energyFlowParticles.update(this.webGLRenderer, frameDelta);
		}
		this.particle?.update(this.webGLRenderer, frameElapsed, this.hero);
		this.particle2?.update(this.webGLRenderer, frameElapsed, this.hero);

		// Map reads the already completed production snapshots. It never updates
		// Morph/Grass/Trees/Hero itself and remains hidden outside Editor mode.
		const morphRepresentation = this.morph_mesh
			?.getMorphMeshChunkRepresentationSnapshot() ?? null;
		const morphSchematicRequested = morphRepresentation?.effectiveMode === "map_schematic"
			&& morphRepresentation.effectiveAvailable === true;
		this._worldMap?.setExternalRepresentationRequest(
			morphSchematicRequested ? "morph_mesh" : null,
		);
		const mapProjectionActive = (this._isWorldMapHostActive()
			&& this._worldMap.config.editor.view !== "production"
			&& this._worldMap.config.enabled)
			|| this._worldMap?.hasExternalRepresentationRequest() === true;
		if (mapProjectionActive) this._worldMap?.update(elapsed);
		this._refreshWorldMapGuiLive?.();
		this._syncWorldMapDockOverlay(elapsed);
		const schematicMapView = this._syncWorldMapPresentation();

		this._syncCloudScreenPass(frameCamera, frameElapsed, xrActive || schematicMapView);
		this._syncSpiritPostPass(frameCamera, xrActive);

		// Все owners кадра уже обновлены: providers опрашиваются один раз.
		// Camera-specific подготовка выполняется в beforeMainSceneRender после
		// Base development/free-camera controls и непосредственно перед render.
		// Preview pass перепроецирует этот же снапшот в _renderHeroCameraPreview.
		this.debugGizmoHost?.beginFrame();
		this._debugGizmoFrameCamera = frameCamera;

		this.webGLRenderer.setRenderTarget(frameRenderTarget);
		this.webGLRenderer.clear();

		this._xrBridge?.syncRigFromAnchor();
		const prevComposer = this.composer;
		const prevComposerRender = !xrActive && prevComposer
			? prevComposer.render
			: null;
		if (prevComposer && prevComposerRender) {
			// BaseApp also renders second/editor views around EffectComposer. Wrap
			// only the main composer so those auxiliary cameras keep the Trail.
			prevComposer.render = (deltaTime?: number) => {
				this.heroSpirit?.beginCloudCompositeBasePass();
				try {
					prevComposerRender.call(prevComposer, deltaTime);
				} finally {
					this.heroSpirit?.endCloudCompositeBasePass();
				}
			};
		}
		if (xrActive) {
			this.composer = null;
		}
		try {
			super.draw(elapsed, skipAnimation);
		} finally {
			this._debugGizmoFrameCamera = null;
			if (prevComposer && prevComposerRender) {
				prevComposer.render = prevComposerRender;
			}
			this.heroSpirit?.endCloudCompositeBasePass();
			this.composer = prevComposer;
		}
		this._syncCloudScreenRuntime();

		if (!xrActive) {
			this._renderHeroCameraPreview(debugPreviewCamera);
		}

	}

	// Вид игровой камеры рендерится только в выданный DebugMapDock viewport:
	// Stack/Tabs управляет размещением и не допускает пересечения карт.
	private readonly _previewSize = new THREE.Vector2();
	private _renderHeroCameraPreview(previewCamera: THREE.PerspectiveCamera | null = null) {
		previewCamera ??= this.hero?.getCameraDebugPreviewCamera() ?? null;
		if (!previewCamera) return;

		const renderer = this.webGLRenderer;
		renderer.getSize(this._previewSize);
		const fullW = this._previewSize.x;
		const fullH = this._previewSize.y;
		const dockRect = this.debugMapDock.getHeroCameraRect(renderer.domElement);
		if (!dockRect) return;
		const w = Math.max(64, Math.floor(dockRect.width));
		const h = Math.max(48, Math.floor(dockRect.height));
		const x = Math.floor(dockRect.x);
		const y = Math.floor(dockRect.bottom);

		if (Math.abs(previewCamera.aspect - w / h) > 0.001) {
			previewCamera.aspect = w / h;
			previewCamera.updateProjectionMatrix();
		}

		// Тот же кадровый снапшот перепроецируется для preview-камеры;
		// провайдеры повторно не опрашиваются (beginFrame уже был в draw()).
		this.debugGizmoHost?.prepareRender(previewCamera);
		this.editableTransformHost.prepareRender(previewCamera);

		const prevAutoClear = renderer.autoClear;
		renderer.autoClear = true;
		renderer.setScissorTest(true);
		renderer.setViewport(x, y, w, h);
		renderer.setScissor(x, y, w, h);
		renderer.render(this.scene, previewCamera);
		renderer.setScissorTest(false);
		renderer.setViewport(0, 0, fullW, fullH);
		renderer.setScissor(0, 0, fullW, fullH);
		renderer.autoClear = prevAutoClear;
		// Pointer interaction после preview снова использует main frame-camera.
		this.editableTransformHost.prepareRender(this.camera);
	}
}
