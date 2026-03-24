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
import { TabApi } from 'tweakpane';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls'
import { PencilLinesPass } from './Effects/PencilLines/PencilLinesPass';
import { Pass } from 'three/examples/jsm/postprocessing/Pass';
import { EffectPass } from './Effects/AquaEffect/EffectPass';

import { MainEffectPass } from './Effects/MainEffect/MainEffectPass';
import { MorphMesh } from './Components/MorphMesh/MorphMesh';
import { SkyBox } from './Components/SkyBox';
import { MountainsGUI } from '../mountains/Mountain/MountainsGUI';
import { MountainLine } from '../mountains/Mountain/MountainLine';

import { BaseApp } from '../../base/BaseApp';
import { conf_many, setSizeMany } from './config';
import { Lights } from '../../base/Lights';
import { objV3Get } from '../../helper/ThreeHelper';
import { Keyboard } from '../../base/Keyboard';
import Particle from './Components/Particle';
import AssetLoader_sf from './AssetLoader_sf';
import { addTexture, textures } from '../../base/TextureLoader';
import Grass from './Components/Grass';
import { Threes } from './Components/Three/Threes';
import { WorldField } from './Components/WorldField/WorldField';
import { WorldFieldDebugView } from './Components/WorldField/WorldFieldDebugView';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { fullScreen } from '../../helper/WebFunc';
import { throws } from 'assert';
import { visibleLoader } from '../..';




export default class SunFlyApp extends BaseApp {

	_make_object = () => {
		this.worldField = new WorldField();
		return [
			this.morph_mesh = new MorphMesh(this.worldField),
			this.particle = new Particle(),
			this.particle2 = new Particle("2", true),
			this.hero = new Hero(),
			this.skyBox = new SkyBox(),
			this.grass = new Grass(),
			this.threes = new Threes(),
		]
	}
	morph_mesh: MorphMesh | null;
	worldField: WorldField | null;
	worldFieldDebug: WorldFieldDebugView | null;
	particle: Particle | null;
	particle2: Particle | null;
	hero: Hero | null;
	skyBox: SkyBox | null;
	grass: Grass | null;
	threes: Threes | null;
	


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
		// this.composer.addPass(new PencilLinesPass(this.scene, this.width, this.height))
		// this.composer.addPass(new EffectPass())

		this.groupHelpers.add(new THREE.AxesHelper(400));
		this.groupHelpers.add(new THREE.GridHelper(400));
		this.groupHelpers.visible = false;
		this.scene.add(this.groupHelpers);
		try {
			this._make_object();

			this.morph_mesh && this.mainGroup.add(this.morph_mesh);
			this.worldFieldDebug && this.mainGroup.add(this.worldFieldDebug);
			this.hero && this.mainGroup.add(this.hero.init(this.mainGroup, this.canvas, this.perspectCamera));
			this.skyBox && this.mainGroup.add(this.skyBox);
			this.grass && this.mainGroup.add(this.grass.initWeed());
			
		} catch (ex) {
			console.log(ex);

			setSizeMany({
				RESOLUTION: conf_many.RESOLUTION - conf_many.DR
			})
			throw new Error(`${ex} \n set conf_many.RESOLUTION ${conf_many.RESOLUTION}`);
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


		this.particle && this.mainGroup.add(this.particle.init(this.morph_mesh, conf_many.CNT_PARTICLES_t));
		this.particle?.initGUI();
		this.particle2 && this.mainGroup.add(this.particle2.init(this.morph_mesh, conf_many.CNT_PARTICLES_t));
		this.particle2?.initGUI("Particle bot");



		this.param.processLoader();
		AssetLoader_sf.load(() => {
			let gltf_bird = AssetLoader_sf.assets["bird"];
			this.hero?.loadModel(gltf_bird)

			this.threes && this.mainGroup.add(this.threes.loadModel());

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
		this.grass?.initGUI();


		this.threes?.initGUI();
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

		const startRealod = (duration = 1500, msg) => {
			var del = 100;
			var timeout = setInterval(() => {
				duration -= del;
				if (duration <= 0) {
					clearInterval(timeout);
					location.reload()
					return
				}
				visibleLoader(false, `${msg}\nrefresh after ${duration}ms`)
			}, del)
		}
		const folderMesh = options.gui.addFolder({title:"MP",expanded:false});
		folderMesh.addInput(conf_many, "RESOLUTION", { min: 5, max: 1000, step: 1 }).on('change', (ev) => {
			visibleLoader(false, `Set RESOLUTION ${ev.value}`)
			setSizeMany();
			startRealod(1500, `Set RESOLUTION ${ev.value}`);
		})


		folderMesh.addInput(conf_many, "width_plane", { min: 5, max: 1000, step: 1 }).on('change', (ev) => {
			visibleLoader(false, `Set width_plane ${ev.value}`)
			setSizeMany();
			startRealod(1500, `Set width_plane ${ev.value}`);
		})
		folderMesh.addInput(conf_many, "CNT_PARTICLES_t", { label: "partic-t", min: 100, max: 1e+5, step: 1 }).on('change', (ev) => {
			visibleLoader(false, `Set CNT_PARTICLES_t ${ev.value}`)
			setSizeMany();
			startRealod(1500, `Set CNT_PARTICLES_t ${ev.value}`);
		})
		folderMesh.addInput(conf_many, "CNT_PARTICLES_b", { label: "partic_b", min: 100, max: 1e+5, step: 1 }).on('change', (ev) => {
			visibleLoader(false, `Set CNT_PARTICLES_b ${ev.value}`)
			setSizeMany();
			startRealod(1500, `Set CNT_PARTICLES_b ${ev.value}`);
		})
		folderMesh.addInput(conf_many, "CNT_PARTICLES_GRASS", { label: "prt_grass", min: 100, max: 1e+6, step: 1 }).on('change', (ev) => {
			visibleLoader(false, `Set CNT_PARTICLES_GRASS ${ev.value}`)
			setSizeMany();
			startRealod(1500, `Set CNT_PARTICLES_GRASS ${ev.value}`);
		})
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

		if (this.hero) {
			if (this._prevEnable != this.hero.confCamera.enable) {
				this.keyboard.initPos()
				this._prevEnable = this.hero.confCamera.enable;
				// if (this.hero.confCamera.enable == false) {
				// console.log("--init")
				this.initCamera()
				// }
			}

			if (this.hero.confCamera.enable) {
				return;
			}
		}

		super.saveCamera()
	}

	override draw(elapsed, skipAnimation) {

		this.updateGlobalSizeCamera();
		if (this.hasEditor) { this.keyboard.controlEnabled = false } else {
			this.makeTransformKontrol()
			this.keyboard.controlEnabled = !this._helperDragEnabled();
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

		this.skyBox?.update(this.delta);


		// Единый батч surface-query на кадр:
		// сначала клиенты ставят точки в очередь, потом WorldField решает их одним проходом.
		this.worldField?.beginFramePointQueries();

		if (this.hero && this.morph_mesh) {
			this.hero.prepareFrame(this.morph_mesh, this.camera, this.delta);
			if (this.hero.confCamera.enable ||
				this.hero.hasShift) {
				this.keyboard.controlEnabled = false;
			}
		}

		this.worldField?.resolveFramePointQueries(this.webGLRenderer);

		if (this.hero && this.morph_mesh) {
			this.hero.finishFrame(this.morph_mesh, this.camera, this.delta);
		}

		this.morph_mesh?.draw(this.webGLRenderer, elapsed, this.hero, this.camera)
		this.worldFieldDebug?.update();

		this.threes?.update(this.delta, elapsed, this.morph_mesh);
		this.grass?.update(this.morph_mesh);

		this.particle?.update(this.webGLRenderer, elapsed, this.morph_mesh, this.hero);
		this.particle2?.update(this.webGLRenderer, elapsed, this.morph_mesh, this.hero);
		


		this.webGLRenderer.setRenderTarget(null);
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

		super.draw(elapsed, skipAnimation);

	}
}

var exampleRect: Mesh;
function addTextureRect(textureName = "./assets/example.jpeg"): THREE.Object3D {
	exampleRect = new Mesh(

		new PlaneGeometry(conf_many.width_plane, (800 / 1280) * conf_many.width_plane),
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
