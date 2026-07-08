import * as THREE from 'three';
// import * as THREE from './../../libs/three.js/src/Three.js';
// import { Line } from './../../libs/three.js/src/cameras/rayca';

// import { OrthographicCamera } from './../../libs/three.js/examples/jsm/controls/OrbitControls'
// import { RenderPass } from './../../libs/three.js/examples/jsm/postprocessing/RenderPass'
// import { OBJLoader } from './three.js/examples/jsm/loaders/OBJLoader'

import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass'
// import { AsciiEffect } from 'three/examples/jsm/effects/AsciiEffect'
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader'

import { options } from './options';

import { AmbientLight, CircleGeometry, Clock, Color, DirectionalLight, DoubleSide, Group, Light, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderMaterial, SpotLight, TextureLoader, Vector2, Vector3, Vector4 } from 'three';
import { Hero } from './Components/Hero/Hero';
import { createHeroByCharacter } from './Components/Characters/CharacterRegistry';
import { TabApi } from 'tweakpane';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls'
import { PencilLinesPass } from './Effects/PencilLines/PencilLinesPass';
import { Pass } from 'three/examples/jsm/postprocessing/Pass';
import { EffectPass } from './Effects/AquaEffect/EffectPass';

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
import { WorldVisualLab } from './Components/WorldVisualLab/WorldVisualLab';
import { FieldDebugSystem } from './Physics/FieldDebugSystem';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { fullScreen } from '../../helper/WebFunc';
import { throws } from 'assert';
import { SimTimeline, SimTimelineConfig } from './Debug/SimTimeline';
import { SunFlyXRBridge, SunFlyXRFrameInput } from './XR/SunFlyXRBridge';

type MountainLine = any;
const MountainsGUI = {
	redraw: () => { },
	draw: () => { },
	setSizeCameraBox: (_width: number, _height: number, _zOrder: number) => { },
	setCallback: (_onClear: () => void, _onSelect: (object: Object3D | null) => void) => { },
	select: (_object: Object3D | null) => { },
	addPoint: () => { },
};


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
	private _simTimelineConfig: SimTimelineConfig = options.Read("-sim_timeline", {
		enable: false,
		paused: false,
		time_scale: 1,
		seek_t: 0,
		warmup_steps: 8,
		warmup_dt: 1 / 120,
		auto_pause_seek: true,
		current_t: 0,
		ui_enable: true,
		ui_seek_min: 0,
		ui_seek_max: 120,
		ui_scrub_step: 1,
	}, true);
	private readonly _simTimeline: SimTimeline | null = null;
	// private readonly _simTimeline = new SimTimeline(this._simTimelineConfig);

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
		// this.composer.addPass(new PencilLinesPass(this.scene, this.width, this.height))
		// this.composer.addPass(new EffectPass())

		this.groupHelpers.add(new THREE.AxesHelper(400));
		this.groupHelpers.add(new THREE.GridHelper(400));
		this.groupHelpers.visible = false;
		this.scene.add(this.groupHelpers);

		const mainChunkSize = Math.max(1, Number(this.worldField?.chunkConfig?.chunkSize ?? getChunkMainSize()) || 1);
		try {
			this._make_object();

			this.morph_mesh && this.mainGroup.add(this.morph_mesh);
			this.worldFieldDebug && this.mainGroup.add(this.worldFieldDebug);
			this.fieldDebug && this.mainGroup.add(this.fieldDebug);
			this.hero && (this.hero as any).setRenderer?.(this.webGLRenderer);
			this.hero && this.mainGroup.add(this.hero.init(this.mainGroup, this.canvas, this.perspectCamera));
			this.skyBox && this.mainGroup.add(this.skyBox);
			this.cloudSkyBox && this.mainGroup.add(this.cloudSkyBox);
			this.cloudField && this.mainGroup.add(this.cloudField);
			this.cloudField?.attachPreview(this.canvas?.parentElement ?? null);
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



		//########################################
		/* 		this.plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ color: 0xe0e0e0, side: DoubleSide, }));
				this.plane.position.y = - 2;
				// this.plane.rotation.x = - PI_HALF;
				this.mainGroup.add(this.plane); */
		//########################################
		//########################################

		this.makeTransformKontrol()
		this.startDraw();

		// this.initEditor();
		this.updateGlobalSizeCamera();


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
		if (!this.morph_mesh)
			MountainsGUI.redraw();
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
		this._simTimeline?.disposeUI();

		Hero.guiFolder = null;
		SkyBox.guiFolder = null;
		CloudSkyBox.guiFolder = null;
		CloudField.guiFolder = null;
		Grass.guiFolder = null;
		WorldVisualLab.guiFolder = null;
		WorldField.guiFolder = null;
		options._inited = false;

		super.dispose();
	}

	// scaleWindowGui: dat.GUI
	// skyGui: dat.GUI
	// folderWeed: dat.GUI


	override initGUI() {
		super.initGUI();

		this._initLabsGUI();

		// MountainsGUI.initGUI()
		// this.secondView = new SecondView(this.scene, this.orthographicCamera, this.canvas.parentElement)
		// this.baseGroup.addInput(options.base, 'secondViewScale', { min: 0, max: 1 }).on('change', (ev) => {
		// 	this.secondView?.onWindowResize();
		// });
		this.hero?.initGUI()
		this.skyBox?.initGUI()
		this.cloudSkyBox?.initGUI()
		this.cloudField?.initGUI()

		/* 	this.baseGroup.addInput(options.base, 'opacity').on('change', (ev) => {
				options.saveBase();
				if (exampleRect) {
					//@ts-ignore
					exampleRect?.material.opacity = ev.value;
					exampleRect.visible = ev.value > 0.;
				}
			}); */
		//###########################


		// if (this.meshSun) {
		this.morph_mesh.initGUI()
		this.worldField?.initGUI();
		this.fieldDebug?.initGUI();
		this.grass?.initGUI();


		this.worldVisualLab?.initGUI();
		this._simTimeline?.initGUI({
			gui: this.options.gui,
			canvasParent: this.canvas?.parentElement ?? null,
			onSaveConfig: () => {
				options.Set("-sim_timeline", this._simTimelineConfig);
			},
			getGuiExpanded: () => this.options.gui?.expanded === true,
		});
		// } else {
		// 	MountainsGUI.initGUI()
		// }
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
		const avail = param?.avail == true;
		const force = param?.force == true;

		if (!avail) {

			var hasBlock = false;
			try {
				//только для точек - 
				if (object != null) {
					//@ts-ignore
					const point: Point = object.point;

					//@ts-ignore
					var mountain: MountainLine = point.debugCircle.line;
					hasBlock = mountain.params.block;
					if (hasBlock && !force) {
						this.select(null);
						return;
					}

					if (point.hasAccessAdd) {
						MountainsGUI.addPoint();
						return;
					}
				}
			} catch (ex) { }

			this.selectedObject = object;
			MountainsGUI.setCallback(
				() => this.select(null),
				(object: Object3D | null) => this.select(object));
			MountainsGUI.select(object);

			if (hasBlock) return;
		} else {
			this.selectedObject = object;
		}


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
		// if (!this.groupLines) return;

		// const checkMountains = MountainsGUI.debug;
		// const checkLight = this.lights.dirLightFolder.expanded;


		// if (
		// 	checkLight ||
		// 	checkMountains) { } else {
		// 	return
		// }

		const raycaster = this.transformControls.getRaycaster();
		raycaster.setFromCamera(this.mousePoint, this.camera);


		const intersects = raycaster.intersectObjects(this.mainGroup.children, true);

		// console.log(intersects)

		if (intersects.length > 0) {

			var intersectedObj: Object3D = null;
			var _mountain: MountainLine = null;
			var interAvail = false;


			intersects.reverse().forEach(it => {

				if (intersectedObj) return;



				// if (checkMountains) {
				// 	//@ts-ignore
				// 	if (it.object.point) {
				// 		//@ts-ignore
				// 		if (it.object.line.params.block == true) return;
				// 		if (it.object.visible == false) return;
				// 		intersectedObj = it.object;
				// 	}

				// 	if (!this._helperDragSelected()) {
				// 		//@ts-ignore
				// 		var tmpM: MountainLine = it.object.mountain;
				// 		if (tmpM) {
				// 			if (tmpM.params.block == true &&
				// 				_mountain?.params.block == false) return;
				// 			_mountain = tmpM;
				// 		}
				// 	}
				// }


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

			if (_mountain) {
				var point = _mountain.getNear(raycaster);
				if (point) {
					this.select(point.debugCircle, { avail: false, force: true });
					return true;
				}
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

	updateGlobalSizeCamera() {
		// MountainsGUI.setSizeCameraBox(this.orthographicCamera, this.width, this.height);
		const scaleW = this.width / this.orthographicCamera.zoom;
		const scaleH = this.height / this.orthographicCamera.zoom;
		const scaleZ = Math.abs(this.orthographicCamera.near)
			+ Math.abs(this.orthographicCamera.far)

		MountainsGUI.setSizeCameraBox(scaleW, scaleH, scaleZ);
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

		const simFrame = this._simTimeline?.beginFrame(elapsed, this.delta) ||
		{
			elapsed: elapsed,
			delta: this.delta,
			warmupSteps: 0,
			warmupDelta: 0,
		}
			;
		const frameElapsed = simFrame.elapsed;
		const frameDelta = simFrame.delta;
		this._simTimeline?.syncUI();

		const xrInput = this._xrBridge?.update(frameDelta) ?? null;
		const xrActive = xrInput?.active === true;
		this._syncXrHeroCameraMode(xrActive);
		this._xrBridge?.syncAnchorProjection(this.perspectCamera);
		this._applyXrInput(xrInput);
		const frameCamera = xrActive
			? this._xrBridge?.getGameCamera(this.perspectCamera) ?? this.perspectCamera
			: this.camera;
		const frameRenderTarget = xrActive ? this.webGLRenderer.getRenderTarget() : null;

		this.updateGlobalSizeCamera();
		let allowBaseCameraControl = false;
		if (!this.hasEditor) {
			this.makeTransformKontrol()
			allowBaseCameraControl = !this._helperDragEnabled();
		}

		if (this.randerPass) this.randerPass.camera = this.targetCamera;
		if (!this.morph_mesh) {
			if (this._helperDragEnabled()) {
				MountainsGUI.redraw();
			}
			MountainsGUI.draw();
		}

		this.groupHelpers.visible = options.gui.expanded;

		if (this.secondView && this.secondView.renderer) {
			this.secondView.renderer.domElement.style.visibility = options.gui.expanded ? "visible" : "hidden";
		}

		if (this.morph_mesh) {
			// Сначала синхронизируем runtime-поле на текущий кадр для CPU-клиентов.
			// После отвязки phase от camera target это безопасно: Hero читает тот же мир,
			// который потом будет нарисован в MorphMesh.draw().
			this.morph_mesh.syncFieldState(frameElapsed);
		}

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

		this.skyBox?.update(frameDelta, this.hero, frameCamera, this.morph_mesh);
		this.cloudSkyBox?.update(frameDelta, frameCamera);
		this.cloudField?.update(frameDelta, this.hero?.posHero ?? null, this.hero?.getCloudInteractionRadius?.() ?? null);

		this.morph_mesh?.draw(this.webGLRenderer, frameElapsed, this.hero, frameCamera)
		this.worldFieldDebug?.update();
		this.fieldDebug?.update();

		this.worldVisualLab?.update(
			frameDelta,
			frameElapsed,
			this.morph_mesh,
			this.hero?.posHero ?? null,
			this.hero?.getSkyMotionVelocity?.() ?? null,
		);
		if (simFrame.warmupSteps > 0 && this.hero && this.morph_mesh && this.grass) {
			const warmCount = Math.max(0, Math.floor(simFrame.warmupSteps));
			for (let i = 0; i < warmCount; i++) {
				const warmTime = Math.max(0, frameElapsed - (warmCount - i) * simFrame.warmupDelta);
				this.grass.update(
					this.webGLRenderer,
					simFrame.warmupDelta,
					warmTime,
					this.morph_mesh,
					this.hero.getGrassInteractionState(),
				);
			}
		}
		// Для травы передаём стабильные world-данные героя:
		// позицию контакта и forward самого персонажа, без зависимости от орбиты камеры.
		this.grass?.update(this.webGLRenderer, frameDelta, frameElapsed, this.morph_mesh, this.hero?.getGrassInteractionState() ?? null);

		this.particle?.update(this.webGLRenderer, frameElapsed, this.morph_mesh, this.hero);
		this.particle2?.update(this.webGLRenderer, frameElapsed, this.morph_mesh, this.hero);

		this._syncCloudScreenPass(frameCamera, frameElapsed, xrActive);


		this.webGLRenderer.setRenderTarget(frameRenderTarget);
		this.webGLRenderer.clear();

		// if (this.composer) {
		// 	// //_______bloom layer	 
		// 	this.scene.traverse((obj) => {
		// 		if (obj.userData.bloom == false) obj.visible = false;
		// 	});

		// 	this.renderer.autoClear = false;
		// 	this.renderer.clear();

		// 	this.targetCamera.layers.set(1);
		// 	this.composer.render();


		// 	this.scene.traverse((obj) => {
		// 		if (obj.userData.bloom == false) obj.visible = true;
		// 	});

		// 	this.targetCamera.layers.set(0);
		// 	//_______bloom layer
		// }

		this._xrBridge?.syncRigFromAnchor();
		const prevComposer = this.composer;
		if (xrActive) {
			this.composer = null;
		}
		super.draw(elapsed, skipAnimation);
		this.composer = prevComposer;
		this._syncCloudScreenRuntime();

	}
}

var exampleRect: Mesh;
function addTextureRect(textureName = "./assets/example.jpeg"): THREE.Object3D {
	const mainSize = getChunkMainSize();
	exampleRect = new Mesh(

		new PlaneGeometry(mainSize, (800 / 1280) * mainSize),
		new MeshBasicMaterial({
			// color: 0x004500,

			transparent: true,
			opacity: options.base.opacity,
			map: new TextureLoader().load(textureName),
			//@ts-ignore
			// map: new THREE.VideoTexture(document.getElementById('video'))
		})
	)
	if (options.base.opacity <= 0.) {
		exampleRect.visible = false;
	}
	exampleRect.position.setZ(-100.);

	return exampleRect;
}
