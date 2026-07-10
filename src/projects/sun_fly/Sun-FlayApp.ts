import * as THREE from 'three';

import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass'
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader'

import { options } from './options';

import { AmbientLight, CircleGeometry, Clock, Color, DirectionalLight, DoubleSide, Group, Light, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderMaterial, SpotLight, TextureLoader, Vector2, Vector3, Vector4 } from 'three';
import { Hero } from './Components/Hero/Hero';
import { createHeroByCharacter } from './Components/Characters/CharacterRegistry';
import { TabApi } from 'tweakpane';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls'
import { Pass } from 'three/examples/jsm/postprocessing/Pass';

import { MainEffectPass } from './Effects/MainEffect/MainEffectPass';
import { MorphMesh } from './Components/MorphMesh/MorphMesh';
import { SkyBox } from './Components/SkyBox';
import { CloudSkyBox } from './Components/CloudSkyBox';
import { CloudField } from './Components/CloudField/CloudField';
import { CloudScreenPass } from './Components/CloudField/CloudScreenPass';

import { BaseApp } from '../../base/BaseApp';
import { applyLowMemoryWorldFallback, getChunkMainSize } from './config';
import { Lights } from '../../base/Lights';
import { Keyboard } from '../../base/Keyboard';
import Particle from './Components/Particle';
import AssetLoader_sf from './AssetLoader_sf';
import { addTexture, textures } from '../../base/TextureLoader';
import Grass from './Components/Grass/Grass';
import { WorldField } from './Components/WorldField/WorldField';
import { WorldFieldDebugView } from './Components/WorldField/WorldFieldDebugView';
import { VisualChunkRuntime } from './Components/WorldField/VisualChunkRuntime';
import { VisualChunkRuntimeDebugView } from './Components/WorldField/VisualChunkRuntimeDebugView';
import { perfMonitor } from './Components/PerfMonitor';
import { WorldVisualLab } from './Components/WorldVisualLab/WorldVisualLab';
import { FieldDebugSystem } from './Physics/FieldDebugSystem';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { fullScreen } from '../../helper/WebFunc';
import { SunFlyXRBridge, SunFlyXRFrameInput } from './XR/SunFlyXRBridge';


export default class SunFlyApp extends BaseApp {
	private readonly _tmpDebugOrbitFocus = new Vector3();
	private readonly _cloudScreenFieldShift = new Vector3();
	private _xrBridge: SunFlyXRBridge | null = null;
	private _xrPrevHeroCameraEnable: boolean | null = null;
	private _cloudScreenPass: CloudScreenPass | null = null;
	private _cloudComposerScale: number | null = null;
	private _cloudComposerDepthState = "";

	_make_object = () => {
		this.worldField = new WorldField();
		// Phase 1: read-only visibility/LOD runtime поверх WorldField.
		// Потребители (MorphMesh/Grass/CloudField) на него пока НЕ переключены.
		this.visualChunkRuntime = new VisualChunkRuntime(this.worldField);
		this.visualChunkRuntimeDebug = new VisualChunkRuntimeDebugView(this.worldField, this.visualChunkRuntime);
		return [
			this.morph_mesh = new MorphMesh(this.worldField),
			this.worldFieldDebug = new WorldFieldDebugView(this.worldField),
			this.hero = createHeroByCharacter(),
			this.fieldDebug = new FieldDebugSystem(
				this.worldField,
				() => this.hero?.getFieldProfile() ?? null,
				() => this.hero?.posHero ?? null,
				() => this.hero?.getFieldDebugFocusState() ?? null,
			),
			this.particle = new Particle(),
			this.particle2 = new Particle("2", true),
			this.skyBox = new SkyBox(),
			this.cloudSkyBox = new CloudSkyBox(),
			this.cloudField = new CloudField(this.worldField),
			this.grass = new Grass(),
			this.worldVisualLab = new WorldVisualLab(this.worldField),
		]
	}
	morph_mesh: MorphMesh | null;
	worldField: WorldField | null;
	visualChunkRuntime: VisualChunkRuntime | null;
	visualChunkRuntimeDebug: VisualChunkRuntimeDebugView | null;
	worldFieldDebug: WorldFieldDebugView | null;
	fieldDebug: FieldDebugSystem | null;
	particle: Particle | null;
	particle2: Particle | null;
	hero: Hero | null;
	skyBox: SkyBox | null;
	cloudSkyBox: CloudSkyBox | null;
	cloudField: CloudField | null;
	grass: Grass | null;
	worldVisualLab: WorldVisualLab | null;



	groupLines: Group | null;
	groupHelpers = new Group();
	randerPass: RenderPass

	layerBloom = new THREE.Layers()
	constructor(div_root_proj, canvas, loaderCb = null) {
		super({
			canvas: canvas,
			div_click: div_root_proj,
			options: options.init(),
			processLoader: loaderCb || (() => { }),
		});
		this.keyboard.initPos()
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
		this._xrBridge = new SunFlyXRBridge({
			renderer: this.webGLRenderer,
			scene: this.scene,
			camera: this.perspectCamera,
			buttonParent: this.div_click,
		});
		this.groupHelpers.add(new THREE.AxesHelper(400));
		this.groupHelpers.add(new THREE.GridHelper(400));
		this.groupHelpers.visible = false;
		this.scene.add(this.groupHelpers);

		const mainChunkSize = Math.max(1, Number(this.worldField?.chunkConfig?.chunkSize ?? getChunkMainSize()) || 1);
		try {
			this._make_object();

			this.morph_mesh && this.mainGroup.add(this.morph_mesh);
			this.worldFieldDebug && this.mainGroup.add(this.worldFieldDebug);
			this.visualChunkRuntimeDebug && this.mainGroup.add(this.visualChunkRuntimeDebug);
			this.fieldDebug && this.mainGroup.add(this.fieldDebug);
			this.hero && (this.hero as any).setRenderer?.(this.webGLRenderer);
			this.hero && this.mainGroup.add(this.hero.init(this.mainGroup, this.canvas, this.perspectCamera));
			this.skyBox && this.mainGroup.add(this.skyBox);
			this.cloudSkyBox && this.mainGroup.add(this.cloudSkyBox);
			this.cloudField && this.mainGroup.add(this.cloudField);
			this.grass && this.mainGroup.add(this.grass.initWeed(mainChunkSize));
			this.worldVisualLab && this.mainGroup.add(this.worldVisualLab);

		} catch (ex) {
			console.log(ex);
			const errorText = String(ex);
			if (/out of memory|allocation|gl_out_of_memory/i.test(errorText)) {
				const fallback = applyLowMemoryWorldFallback();
				throw new Error(`${errorText} \n low memory fallback: ${fallback.reason}`);
			}
			throw ex;
		}



		this.makeTransformKontrol()
		this.startDraw();

		// this.initEditor();


		this.particle && this.mainGroup.add(this.particle.init(this.morph_mesh));
		this.particle?.initGUI();
		this.particle2 && this.mainGroup.add(this.particle2.init(this.morph_mesh));
		this.particle2?.initGUI("Particle bot");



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

	onWindowResize(): void {
		super.onWindowResize();
		this._syncCloudComposerSizePolicy(true);
	}

	private _syncCloudComposerSizePolicy(force = false) {
		if (!this.composer) return;
		if (!this._cloudScreenPass) {
			this._disposeCloudComposerDepthTargets();
			this._cloudComposerScale = null;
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
			this.addPostProcessingPass(this._cloudScreenPass);
			this._cloudComposerScale = null;
			this._cloudComposerDepthState = "";
			return this._cloudScreenPass;
		}

		if (!this.composer.passes.includes(this._cloudScreenPass)) {
			this.addPostProcessingPass(this._cloudScreenPass);
			this._cloudComposerScale = null;
			this._cloudComposerDepthState = "";
		}
		return this._cloudScreenPass;
	}

	private _removeCloudScreenPass(dispose = true) {
		if (!this._cloudScreenPass) {
			this._disposeCloudComposerDepthTargets();
			return;
		}

		this.composer?.removePass?.(this._cloudScreenPass);
		if (dispose) {
			this._cloudScreenPass.dispose();
			this._cloudScreenPass = null;
		} else {
			this._cloudScreenPass.enabled = false;
		}
		this._cloudComposerScale = null;
		this._disposeCloudComposerDepthTargets();
	}

	private _disposeCloudComposerDepthTargets() {
		if (!this.composer) return;
		const clearTarget = (target: THREE.WebGLRenderTarget | null | undefined) => {
			if (!target?.depthTexture) return;
			target.depthTexture.dispose?.();
			target.depthTexture = null;
		};
		clearTarget(this.composer.renderTarget1);
		clearTarget(this.composer.renderTarget2);
		this._cloudComposerDepthState = "";
	}

	private _ensureCloudComposerDepthTargets() {
		if (!this.composer) return;
		if (!this._cloudScreenPass) {
			this._disposeCloudComposerDepthTargets();
			return;
		}
		const state = [
			this.composer.renderTarget1?.width ?? 0,
			this.composer.renderTarget1?.height ?? 0,
			this.composer.renderTarget1?.depthTexture?.image?.width ?? 0,
			this.composer.renderTarget1?.depthTexture?.image?.height ?? 0,
			this.composer.renderTarget2?.width ?? 0,
			this.composer.renderTarget2?.height ?? 0,
			this.composer.renderTarget2?.depthTexture?.image?.width ?? 0,
			this.composer.renderTarget2?.depthTexture?.image?.height ?? 0,
		].join("|");
		if (this._cloudComposerDepthState === state) return;

		const ensureTarget = (target: THREE.WebGLRenderTarget | null | undefined) => {
			if (!target) return;
			const depthTexture = target.depthTexture;
			const needsDepthTexture = !depthTexture
				|| depthTexture.image.width !== target.width
				|| depthTexture.image.height !== target.height;
			if (!needsDepthTexture) return;

			depthTexture?.dispose?.();
			target.depthBuffer = true;
			target.stencilBuffer = false;
			target.depthTexture = new THREE.DepthTexture(
				target.width,
				target.height,
				THREE.UnsignedShortType,
			);
		};

		ensureTarget(this.composer.renderTarget1);
		ensureTarget(this.composer.renderTarget2);
		this._cloudComposerDepthState = [
			this.composer.renderTarget1?.width ?? 0,
			this.composer.renderTarget1?.height ?? 0,
			this.composer.renderTarget1?.depthTexture?.image?.width ?? 0,
			this.composer.renderTarget1?.depthTexture?.image?.height ?? 0,
			this.composer.renderTarget2?.width ?? 0,
			this.composer.renderTarget2?.height ?? 0,
			this.composer.renderTarget2?.depthTexture?.image?.width ?? 0,
			this.composer.renderTarget2?.depthTexture?.image?.height ?? 0,
		].join("|");
	}

	private _syncCloudScreenPass(camera: THREE.Camera, elapsed: number, disabled = false) {
		const cloudField = this.cloudField;
		const worldField = this.worldField;
		if (!cloudField || !worldField) return;

		if (!this._wantsCloudScreenPass(disabled)) {
			this._removeCloudScreenPass(true);
			this._syncCloudScreenRuntime();
			return;
		}

		const pass = this._ensureCloudScreenPass();
		if (!pass) return;
		this._syncCloudComposerSizePolicy();
		pass.syncCamera(camera);
		pass.syncFromField(
			cloudField.config,
			worldField,
			elapsed,
			String(options.base?.backColor ?? "#8fb0d8"),
			worldField.getFieldShiftWorld(1, this._cloudScreenFieldShift),
			cloudField.getWakeState(),
		);
		this._syncCloudScreenRuntime();
	}

	private _syncCloudScreenRuntime() {
		const pass = this._cloudScreenPass;
		if (!this.cloudField) return;

		if (!pass) {
			const config = this.cloudField.config;
			this.cloudField.syncScreenRuntime({
				enabled: false,
				mode: config?.screen_mode ?? "fast_field",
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
		});
	}

	makeTransformKontrol() {
		if (!this._checkMakeTransform()) return

		this.transformControls = new TransformControls(this.camera, this.div_click)
		this.transformControls.setSize(0.5);
		this.transformControls.setMode('translate');
		this.transformControls.setSpace('world');
		this.mainGroup.add(this.transformControls.getHelper())
	}

	override dispose() {
		this._syncXrHeroCameraMode(false);
		if (this._cloudScreenPass) {
			this.composer?.removePass?.(this._cloudScreenPass);
			this._cloudScreenPass.dispose();
			this._cloudScreenPass = null;
		}
		this.hero?.setExternalInput(null);
		this._xrBridge?.dispose();
		this._xrBridge = null;
		this.hero?.dispose?.();
		this.morph_mesh?.dispose?.();
		this.visualChunkRuntimeDebug?.dispose?.();
		this.visualChunkRuntime?.dispose?.();
		this.worldFieldDebug?.dispose?.();
		this.fieldDebug?.dispose?.();
		this.particle?.dispose?.();
		this.particle2?.dispose?.();
		this.grass?.dispose?.();
		this.skyBox?.dispose?.();
		this.cloudSkyBox?.dispose?.();
		this.cloudField?.dispose?.();
		this.worldVisualLab?.dispose?.();
		this.worldField?.dispose?.();

		Hero.guiFolder = null;
		SkyBox.guiFolder = null;
		CloudSkyBox.guiFolder = null;
		CloudField.guiFolder = null;
		Grass.guiFolder = null;
		WorldVisualLab.guiFolder = null;
		WorldField.guiFolder = null;
		VisualChunkRuntime.guiFolder = null;
		options._inited = false;

		super.dispose();
	}

	// scaleWindowGui: dat.GUI
	// skyGui: dat.GUI
	// folderWeed: dat.GUI


	override initGUI() {
		super.initGUI();

		this._initLabsGUI();

		// this.secondView = new SecondView(this.scene, this.orthographicCamera, this.canvas.parentElement)
		// this.baseGroup.addInput(options.base, 'secondViewScale', { min: 0, max: 1 }).on('change', (ev) => {
		// 	this.secondView?.onWindowResize();
		// });
		this.hero?.initGUI()
		this.skyBox?.initGUI()
		this.cloudSkyBox?.initGUI()
		this.cloudField?.initGUI()

		//###########################


		this.morph_mesh.initGUI()
		const chunksFolder = this.options.gui.addFolder({
			title: "Chunks",
			expanded: false,
		});
		this.worldField?.initGUI(chunksFolder);
		this.visualChunkRuntime?.initGUI(chunksFolder);
		perfMonitor.initGUI(this.options.gui, {
			sections: ["field_sync", "hero", "vcr", "sky", "cloud_field", "morph_draw", "debug_views", "visual_lab", "grass", "particles", "render"],
			counters: ["surface_tex_rebuild", "morph_rebuild", "grass_rebuild"],
			gauges: ["surface_tex_ms", "surface_tex_kb", "grass_atlas_ms", "grass_atlas_kb", "grass_instances", "grass_chunks", "grass_chunk_instances", "cloud_pass_ms", "cloud_pass_scale", "vcr_cpu_ms"],
		});
		this.fieldDebug?.initGUI();
		this.grass?.initGUI(this.visualChunkRuntime);


		this.worldVisualLab?.initGUI();
		//###########################

		//@ts-ignore
		const effectGroup = this.addEffect(this.options.base);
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

		this.initGUIEnd()
	}

	private _initLabsGUI() {
		const folder = this.options.gui.addFolder({
			title: "Labs",
			expanded: false,
		});
		const openLab = (path: string) => {
			window.location.href = path;
		};

		folder.addButton({ title: "SkyBox" }).on("click", () => openLab("/skybox-lab.html"));
		folder.addButton({ title: "Intro" }).on("click", () => openLab("/intro-lab.html"));
		folder.addButton({ title: "Cloud Field Sky" }).on("click", () => openLab("/labs/sky-layers/"));
	}

	selectedObject: Object3D | null;

	select(object: Object3D | null,
		param: {
			avail?: boolean,// avail - только для помеченных объектов
			force?: boolean//если объект заблокирован - то только через force
		} | null = null
	) {
		this.selectedObject = object;

		if (object) {
			this.transformControls?.attach(object)
		} else {
			this.transformControls?.detach();
		}
	}

	mouseCIrcle: Mesh | null;

	_helperDragEnabled() { return this.transformControls?.dragging; }
	_helperDragSelected() { return this.selectedObject != null; }

	override checkIntersect(): boolean {
		if (!options.hasDebug) return;

		if (!this.transformControls) return false;

		const raycaster = this.transformControls.getRaycaster();
		raycaster.setFromCamera(this.mousePoint, this.camera);


		const intersects = raycaster.intersectObjects(this.mainGroup.children, true);

		if (intersects.length > 0) {

			var intersectedObj: Object3D = null;
			var interAvail = false;


			intersects.reverse().forEach(it => {

				if (intersectedObj) return;

				//@ts-ignore
				if (it.object.avail && it.object.visible) {

					interAvail = true;
					intersectedObj = it.object;
				}
			})

			if (intersectedObj && this.selectedObject != intersectedObj) {
				this.select(intersectedObj, { avail: interAvail, force: false });
				return true;
			}

			if (!intersectedObj) {
				if (!this.transformControls?.dragging) {
					this.select(null);
				}
				return false;
			}
		} else {
			this.select(null);
		}
		return false;
	}

	_prevEnable = false
	override saveCamera() {
		if (this._xrBridge?.isActive) {
			return;
		}

		if (this.hero) {
			if (this._prevEnable != this.hero.confCamera.enable) {
				this._prevEnable = this.hero.confCamera.enable;
			}

			if (this.hero.confCamera.enable || this._isHeroCameraDebugOrbitActive()) {
				return;
			}
		}

		super.saveCamera()
	}

	private _syncXrHeroCameraMode(active: boolean) {
		if (!this.hero) return;

		if (active) {
			if (this._xrPrevHeroCameraEnable === null) {
				this._xrPrevHeroCameraEnable = this.hero.confCamera.enable;
			}
			this.hero.confCamera.enable = true;
			if (this.targetCamera !== this.perspectCamera) {
				this.options.base.hasOrthographicCamera = false;
				this.initCamera(false);
				this.onWindowResize();
			}
			return;
		}

		if (this._xrPrevHeroCameraEnable !== null) {
			this.hero.confCamera.enable = this._xrPrevHeroCameraEnable;
			this._xrPrevHeroCameraEnable = null;
		}
	}

	private _applyXrInput(input: SunFlyXRFrameInput | null) {
		if (!this.hero) return;

		if (!input?.active) {
			this.hero.setExternalInput(null);
			return;
		}

		this.hero.setExternalInput({
			moveX: input.moveX,
			moveZ: input.moveZ,
			downHeld: input.downHeld,
			jumpPressed: input.jumpPressed,
		});
		this.hero.applyCameraLookDelta(input.lookYawDelta, input.lookPitchDelta);
	}

	private _syncDebugOrbitControlTarget() {
		if (!this._isHeroCameraDebugOrbitActive()) return;
		if (!this.hero) return;
		if (!this.keyboard?.controlEnabled) return;
		this.keyboard.setCamera(this.camera);
		const controls = this.keyboard.controls;
		if (!controls) return;

		this._tmpDebugOrbitFocus.copy(this.hero.posHero).add(this.hero.confCamera.focus_offset);
		controls.target.copy(this._tmpDebugOrbitFocus);
		controls.rememberOrbitState(this.camera);
	}

	private _isHeroCameraDebugOrbitActive() {
		if (!this.hero || this.hero.confCamera.enable) return false;
		const debug = this.hero.confCamera.debug;
		if (debug.camera || debug.follow || debug.focus) return true;
		if (!debug.collision) return false;
		return this.hero.confCamera.collision.debug_draw_mode !== "PANEL_ONLY";
	}

	override draw(elapsed, skipAnimation) {

		const frameElapsed = elapsed;
		const frameDelta = this.delta;

		perfMonitor.frameBegin(this.webGLRenderer);

		const xrInput = this._xrBridge?.update(frameDelta) ?? null;
		const xrActive = xrInput?.active === true;
		this._syncXrHeroCameraMode(xrActive);
		this._xrBridge?.syncAnchorProjection(this.perspectCamera);
		this._applyXrInput(xrInput);
		const frameCamera = xrActive
			? this._xrBridge?.getGameCamera(this.perspectCamera) ?? this.perspectCamera
			: this.camera;
		const frameRenderTarget = xrActive ? this.webGLRenderer.getRenderTarget() : null;

		let allowBaseCameraControl = false;
		if (!this.hasEditor) {
			this.makeTransformKontrol()
			allowBaseCameraControl = !this._helperDragEnabled();
		}

		if (this.randerPass) this.randerPass.camera = this.targetCamera;

		this.groupHelpers.visible = options.gui.expanded;

		if (this.secondView && this.secondView.renderer) {
			this.secondView.renderer.domElement.style.visibility = options.gui.expanded ? "visible" : "hidden";
		}

		if (this.morph_mesh) {
			// Сначала синхронизируем runtime-поле на текущий кадр для CPU-клиентов.
			// После отвязки phase от camera target это безопасно: Hero читает тот же мир,
			// который потом будет нарисован в MorphMesh.draw().
			// prepareFieldState не биндит материалы — это сделает prepareFrameState
			// перед рендером (Phase 2a: раньше бинд-цикл выполнялся дважды за кадр).
			perfMonitor.begin("field_sync");
			this.morph_mesh.prepareFieldState(frameElapsed);
			perfMonitor.end("field_sync");
		}

		perfMonitor.begin("hero");
		if (this.hero && this.morph_mesh) {
			this.hero.prepareFrame(this.morph_mesh, frameCamera, frameDelta);
			if (xrActive || this.hero.confCamera.enable || this.hero.hasShift || this.hero.hasExternalInput) {
				allowBaseCameraControl = false;
			}
		}

		this.keyboard.controlEnabled = allowBaseCameraControl;

		if (this.hero && this.morph_mesh) {
			this.hero.finishFrame(this.morph_mesh, frameCamera, frameDelta);
			if (!xrActive) this._syncDebugOrbitControlTarget();
		}
		perfMonitor.end("hero");

		// VisualChunkRuntime считает visible set после финального положения
		// камеры за этот кадр; камера попадает в визуальные слои только здесь.
		perfMonitor.begin("vcr");
		this.visualChunkRuntime?.beginFrame(frameCamera, this.hero?.posHero ?? null, frameDelta);
		this.visualChunkRuntimeDebug?.update();
		perfMonitor.end("vcr");

		perfMonitor.begin("sky");
		this.skyBox?.update(frameDelta, this.hero, frameCamera, this.morph_mesh);
		this.cloudSkyBox?.update(frameDelta, frameCamera);
		perfMonitor.end("sky");

		perfMonitor.begin("cloud_field");
		// frameElapsed нужен wake-полю для ветрового дрейфа — он должен совпадать
		// со временем, передаваемым в CloudScreenPass.syncFromField ниже.
		this.cloudField?.update(frameDelta, this.hero?.posHero ?? null, this.hero?.getCloudInteractionRadius?.() ?? null, frameElapsed);
		perfMonitor.end("cloud_field");

		perfMonitor.begin("morph_draw");
		this.morph_mesh?.draw(this.webGLRenderer, frameElapsed, this.hero, frameCamera)
		perfMonitor.end("morph_draw");

		perfMonitor.begin("debug_views");
		this.worldFieldDebug?.update();
		this.fieldDebug?.update();
		perfMonitor.end("debug_views");

		perfMonitor.begin("visual_lab");
		this.worldVisualLab?.update(
			frameDelta,
			frameElapsed,
			this.morph_mesh,
			this.hero?.posHero ?? null,
			this.hero?.getSkyMotionVelocity?.() ?? null,
		);
		perfMonitor.end("visual_lab");

		// Для травы передаём стабильные world-данные героя:
		// позицию контакта и forward самого персонажа, без зависимости от орбиты камеры.
		// visualChunkRuntime — источник visible chunks/seed/LOD для per-chunk прототипа.
		perfMonitor.begin("grass");
		this.grass?.update(this.webGLRenderer, frameDelta, frameElapsed, this.morph_mesh, this.hero?.getGrassInteractionState() ?? null, this.visualChunkRuntime);
		perfMonitor.end("grass");

		perfMonitor.begin("particles");
		this.particle?.update(this.webGLRenderer, frameElapsed, this.morph_mesh, this.hero);
		this.particle2?.update(this.webGLRenderer, frameElapsed, this.morph_mesh, this.hero);
		perfMonitor.end("particles");

		perfMonitor.begin("cloud_field");
		this._syncCloudScreenPass(frameCamera, frameElapsed, xrActive);
		perfMonitor.end("cloud_field");


		this.webGLRenderer.setRenderTarget(frameRenderTarget);
		this.webGLRenderer.clear();

		this._xrBridge?.syncRigFromAnchor();
		const prevComposer = this.composer;
		if (xrActive) {
			this.composer = null;
		}
		perfMonitor.begin("render");
		super.draw(elapsed, skipAnimation);
		perfMonitor.end("render");
		this.composer = prevComposer;
		this._syncCloudScreenRuntime();

		if (!xrActive) {
			this._renderHeroCameraPreview();
		}

		perfMonitor.frameEnd(this.webGLRenderer);
	}

	// Мини-окно в правом нижнем углу с видом игровой камеры: рисуется только
	// когда включён Camera > debug_preview, hero camera выключена и world
	// debug виден. Без флага — ни одного лишнего вызова рендера.
	private readonly _previewSize = new THREE.Vector2();
	private _renderHeroCameraPreview() {
		const previewCamera = this.hero?.getCameraDebugPreviewCamera();
		if (!previewCamera) return;

		const renderer = this.webGLRenderer;
		renderer.getSize(this._previewSize);
		const fullW = this._previewSize.x;
		const fullH = this._previewSize.y;
		const w = Math.max(64, Math.floor(fullW * 0.25));
		const h = Math.max(48, Math.floor(fullH * 0.2));
		const pad = 10;
		const x = pad;
		const y = pad;

		if (Math.abs(previewCamera.aspect - w / h) > 0.001) {
			previewCamera.aspect = w / h;
			previewCamera.updateProjectionMatrix();
		}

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
	}
}
