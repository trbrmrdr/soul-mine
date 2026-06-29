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
import {
	SUN_FLY_XR_CONFIG_KEY,
	SunFlyXRConfig,
	createSunFlyXRConfigDefaults,
	normalizeSunFlyXRConfig,
} from './XR/SunFlyXRConfig';
import { SUN_FLY_XR_CAMERA_INFO, SUN_FLY_XR_CAMERA_MONITORS } from './XR/SunFlyXRGuiMeta';
import { addConfigDescriptionList } from '../../base/tweakpane/TweakpaneTools';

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
	private _xrBridge: SunFlyXRBridge | null = null;
	private _xrPrevHeroCameraEnable: boolean | null = null;
	private _xrConfig: SunFlyXRConfig = normalizeSunFlyXRConfig(options.Read(
		SUN_FLY_XR_CONFIG_KEY,
		createSunFlyXRConfigDefaults(),
		true,
	));
	private readonly _xrCameraDebug: Record<string, number | string | boolean> = {
		active: 0,
		calibrated: 0,
		local_x: 0,
		local_y: 0,
		local_z: 0,
		origin_x: 0,
		origin_y: 0,
		origin_z: 0,
		start_x: 0,
		start_y: 0,
		start_z: 0,
		yaw_offset: 0,
	};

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
		this._xrBridge = new SunFlyXRBridge({
			renderer: this.webGLRenderer,
			scene: this.scene,
			camera: this.perspectCamera,
			buttonParent: this.div_click,
		});
		this._applyXrConfigToBridge();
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
			this.hero && this.mainGroup.add(this.hero.init(this.mainGroup, this.canvas, this.perspectCamera));
			this.skyBox && this.mainGroup.add(this.skyBox);
			this.cloudSkyBox && this.mainGroup.add(this.cloudSkyBox);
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
		if (!this.morph_mesh)
			MountainsGUI.redraw();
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
		this.worldVisualLab?.dispose?.();
		this.worldField?.dispose?.();
		this._simTimeline?.disposeUI();

		Hero.guiFolder = null;
		SkyBox.guiFolder = null;
		CloudSkyBox.guiFolder = null;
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

		// MountainsGUI.initGUI()
		// this.secondView = new SecondView(this.scene, this.orthographicCamera, this.canvas.parentElement)
		// this.baseGroup.addInput(options.base, 'secondViewScale', { min: 0, max: 1 }).on('change', (ev) => {
		// 	this.secondView?.onWindowResize();
		// });
		this.hero?.initGUI()
		this._initXrGUI();
		this.skyBox?.initGUI()
		this.cloudSkyBox?.initGUI()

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

			if (this.hero.confCamera.enable || this.hero.confCamera.debug_orbit) {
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
		if (!this.hero || this.hero.confCamera.enable || !this.hero.confCamera.debug_orbit) return;
		if (!this.keyboard?.controlEnabled) return;
		this.keyboard.setCamera(this.camera);
		const controls = this.keyboard.controls;
		if (!controls) return;

		this._tmpDebugOrbitFocus.copy(this.hero.posHero).add(this.hero.confCamera.focus_offset);
		controls.target.copy(this._tmpDebugOrbitFocus);
		controls.rememberOrbitState(this.camera);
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
		if (xrActive) {
			this._xrBridge?.renderObserver(this.scene, frameCamera);
		}
		this._syncXrCameraDebug();

	}

	private _initXrGUI() {
		const cameraConfig = this._xrConfig.camera;
		const folder = options.gui.addFolder({
			title: "Quest / XR",
			expanded: false,
		});
		const onChange = () => {
			this._saveXrConfig();
		};

		folder.addInput(cameraConfig, "enabled", { label: "enable" }).on("change", onChange);
		folder.addInput(cameraConfig, "recenter_on_session_start", { label: "recenter_start" }).on("change", onChange);
		folder.addButton({ title: "recenter now" }).on("click", () => {
			this._xrBridge?.requestHeadRecenter();
			this._syncXrCameraDebug();
		});
		addConfigDescriptionList({
			folder,
			expanded: false,
			items: SUN_FLY_XR_CAMERA_INFO,
			model: this._xrCameraDebug,
			monitors: SUN_FLY_XR_CAMERA_MONITORS,
		});

		const originFolder = folder.addFolder({
			title: "Head origin",
			expanded: false,
		});
		originFolder.addInput(cameraConfig, "recenter_position", { label: "position" }).on("change", onChange);
		originFolder.addInput(cameraConfig, "recenter_yaw", { label: "yaw" }).on("change", onChange);
		originFolder.addInput(cameraConfig, "position_offset", {
			label: "offset",
			step: 0.01,
		}).on("change", onChange);
		originFolder.addInput(cameraConfig, "yaw_offset", {
			label: "yaw_offset",
			min: -Math.PI,
			max: Math.PI,
			step: 0.001,
		}).on("change", onChange);

		const inputFolder = folder.addFolder({
			title: "Controllers",
			expanded: false,
		});
		inputFolder.addInput(cameraConfig, "stick_look_speed", {
			label: "look_speed",
			min: 0,
			max: 8,
			step: 0.01,
		}).on("change", onChange);
		inputFolder.addInput(cameraConfig, "stick_deadzone", {
			label: "deadzone",
			min: 0,
			max: 0.95,
			step: 0.01,
		}).on("change", onChange);
	}

	private _normalizeXrConfigInPlace() {
		const next = normalizeSunFlyXRConfig(this._xrConfig);
		const camera = this._xrConfig.camera;
		camera.enabled = next.camera.enabled;
		camera.recenter_on_session_start = next.camera.recenter_on_session_start;
		camera.recenter_position = next.camera.recenter_position;
		camera.recenter_yaw = next.camera.recenter_yaw;
		camera.position_offset.copy(next.camera.position_offset);
		camera.yaw_offset = next.camera.yaw_offset;
		camera.stick_look_speed = next.camera.stick_look_speed;
		camera.stick_deadzone = next.camera.stick_deadzone;
	}

	private _applyXrConfigToBridge() {
		this._normalizeXrConfigInPlace();
		this._xrBridge?.setCameraRigConfig(this._xrConfig.camera);
	}

	private _saveXrConfig() {
		this._applyXrConfigToBridge();
		options.Set(SUN_FLY_XR_CONFIG_KEY, this._xrConfig);
		this._syncXrCameraDebug();
	}

	private _syncXrCameraDebug() {
		this._xrBridge?.copyCameraRigDebugState(this._xrCameraDebug);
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
