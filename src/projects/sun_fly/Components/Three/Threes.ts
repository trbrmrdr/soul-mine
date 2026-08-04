import { AnimationAction, AnimationMixer, Box3, Color, DoubleSide, Group, ImageUtils, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshPhongMaterial, MeshPhysicalMaterial, Object3D, RawShaderMaterial, Scene, ShaderLib, Sphere, TextureLoader, Vector2, Vector3, Vector4 } from "three";
import { EditsPlaneGeometry } from "../EditsPlaneGeometry";



//Variables for blade mesh
var joints = 10;



import { multiplyQuaternions } from "../../../../helper/GeometryMath";
import options from "../../options";
import { FolderApi } from "tweakpane";
import { dE, easeInOutExpo, easeInQuad, easeOutCirc, easeOutElastic, easeOutSine, ftHalf, normalizePercent } from "../../../../helper/Easing";
import { conf_many, normalizeChSize } from "../../config";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { apply_KHR_Material, hexToVec4Color } from "../../../../helper/ThreeHelper";
import { addTexture, textures } from "../../../../base/TextureLoader";
import AssetLoader_sf from "../../AssetLoader_sf";
import { fract, PI_HALF, PI_TWO, RandFT } from "../../../../helper/Math";
import { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { smootherstep, smoothstep } from "three/src/math/MathUtils";
import Three from "./Three";
import { WorldFieldHeightTextureUniforms, WorldFieldUniforms } from "../WorldField/WorldFieldTypes";
import { createWorldFieldAnalyticHeightUniforms } from "../WorldField/WorldFieldAnalyticHeightUniforms";
import { getChunkWindowWidth } from "../ChunkHelper";
import { addConfigEnableBinding } from "@soulmine/tp-menu/tweakpane/TweakpaneTools";




var _config_three = {
	tree: {
		enabled: true,
		ch_size: 1,
		fade_ch_size: 2,
		count: Object.keys(AssetLoader_sf.three_map).length * 2,
		// Legacy-параметр. Для CPU-привязки деревьев к полю больше не используется,
		// потому что любой множитель ломает синхрон с поверхностью.
		speed: 1.0,
		scale: 1,
		root_offset: 0,
		w: 0.005, h: 0.37,
		color_1: "#290271",
		color_2: "#290271",
	}
};
class Threes extends Group {

	_threes: Three[] = []
	name: string = "Threes"
	base_geometry: EditsPlaneGeometry
	instanced_geometry: InstancedBufferGeometry
	private _layoutKey = "";
	private _loadedModels: Array<{ name: string; object: GLTF }> = [];
	private readonly _modelLoadRequested = new Set<string>();

	saveConfig() { options.Set('three_config_three', _config_three); }

	constructor() {
		super()
		// this.saveConfig();
		_config_three = options.Read('three_config_three', _config_three);
		_config_three.tree.enabled = _config_three.tree.enabled !== false;
		_config_three.tree.ch_size = normalizeChSize(_config_three.tree.ch_size, 1);
		_config_three.tree.fade_ch_size = this._normalizeFadeChSize(_config_three.tree.fade_ch_size);
		_config_three.tree.count = this._normalizeCount(_config_three.tree.count, this._getDefaultCount());
	}



	_keys: string[] = [];
	hasShift = false;

	private _getDefaultCount() {
		return Math.max(1, Object.keys(AssetLoader_sf.three_map).length * 2);
	}

	private _normalizeCount(value: unknown, fallback = this._getDefaultCount()) {
		const n = Number(value);
		if (!Number.isFinite(n)) return fallback;
		return Math.max(1, Math.floor(n));
	}

	private _normalizeFadeChSize(value: unknown) {
		const n = Number(value);
		if (!Number.isFinite(n)) return 2;
		return Math.max(0, Math.min(31, Math.floor(n)));
	}

	private _isEnabled() {
		return _config_three.tree.enabled !== false;
	}

	private _getWindowWidth(morphMesh: MorphMesh) {
		const chunkSize = Math.max(1, Number(morphMesh.worldField.chunkConfig.chunkSize) || 1);
		const innerChSize = normalizeChSize(_config_three.tree.ch_size, 1);
		const fadeChSize = this._normalizeFadeChSize(_config_three.tree.fade_ch_size);
		return chunkSize * Math.max(1, innerChSize + fadeChSize);
	}

	private _getFullScaleWindowWidth(morphMesh: MorphMesh) {
		return getChunkWindowWidth(morphMesh.worldField, _config_three.tree.ch_size, 1);
	}

	private _collectLoadedModels() {
		const names = Object.keys(AssetLoader_sf.three_map);
		const expectedCount = Math.min(names.length, this._normalizeCount(_config_three.tree.count, this._getDefaultCount()));
		if (this._loadedModels.length >= expectedCount) return this._loadedModels;
		const loaded: Array<{ name: string; object: GLTF }> = [];
		names.slice(0, expectedCount).forEach(name => {
			const object = AssetLoader_sf.assets[name] as GLTF;
			if (!object) {
				this._requestTreeModel(name);
				return;
			}
			object.scene.traverse((obj_trav) => {
				Three.CheckObject(name, obj_trav)
			})
			loaded.push({ name, object });
		})
		if (loaded.length >= expectedCount && expectedCount > 0) {
			this._loadedModels = loaded;
		}
		return loaded;
	}

	private _requestTreeModel(name: string) {
		if (this._modelLoadRequested.has(name)) return;
		this._modelLoadRequested.add(name);
		AssetLoader_sf.loadTreeModel(name)
			.then(() => {
				this._loadedModels = [];
				this._layoutKey = "";
			})
			.catch((err) => {
				this._modelLoadRequested.delete(name);
				console.warn(`[Threes] tree asset failed: ${name}`, err);
			});
	}

	private _clearForest() {
		this._threes.forEach(three => {
			three.mixer?.stopAllAction();
			three.removeFromParent();
		});
		this._threes.length = 0;
	}

	private _rebuildForest(morphMesh: MorphMesh) {
		const loadedModels = this._collectLoadedModels();
		if (!loadedModels.length) return;
		const nextCount = this._normalizeCount(_config_three.tree.count, this._getDefaultCount());
		const nextWidth = this._getWindowWidth(morphMesh);
		const nextFullScaleWidth = this._getFullScaleWindowWidth(morphMesh);
		const nextTrees: Three[] = [];

		for (let i = 0; i < nextCount; i++) {
			const model = loadedModels[i % loadedModels.length];
			const localX = (Math.random() - 0.5) * nextWidth;
			const localZ = (Math.random() - 0.5) * nextWidth;
			const three = new Three(model.object, model.name, i)
				.setSpawnWindow(nextWidth)
				.setFullScaleWindow(nextFullScaleWidth)
				.setLocalPosition(localX, localZ);
			nextTrees.push(three);
		}

		this._clearForest();
		nextTrees.forEach(three => this.add(three));
		this._threes = nextTrees;
		this._layoutKey = `${nextCount}|${nextWidth.toFixed(6)}|${nextFullScaleWidth.toFixed(6)}`;
	}

	loadModel(morphMesh?: MorphMesh) {
		this._collectLoadedModels();
		this.visible = this._isEnabled();
		if (morphMesh && this._isEnabled()) {
			this._rebuildForest(morphMesh);
		}
		return this;
	}


	public changeSizeWeed(w = _config_three.tree.w, h = _config_three.tree.h) {
		// console.log("changeSizeWeed");
		this.base_geometry.setAttributes(w, h);
		// this.base_geometry.translateY(h / 2);


		this.instanced_geometry.index = this.base_geometry.index;
		this.instanced_geometry.attributes.position = this.base_geometry.attributes.position;
		this.instanced_geometry.attributes.uv = this.base_geometry.attributes.uv;
	}

	static guiFolder: FolderApi | null = null

	initGUI() {
		var gui = Threes.guiFolder = options.gui.addFolder({
			title: "Threes",
			expanded: false
		});
		const onEnableChange = () => {
			_config_three.tree.enabled = _config_three.tree.enabled !== false;
			this.visible = _config_three.tree.enabled;
			if (!_config_three.tree.enabled) {
				this.releaseHeavyResources();
			}
			this.saveConfig();
			if (_config_three.tree.enabled) {
				this._layoutKey = "";
			}
		};
			const enabledBinding = gui.addInput(_config_three.tree, "enabled").on('change', onEnableChange);
			addConfigEnableBinding({
				folder: gui,
				model: _config_three.tree,
				key: "enabled",
				onChange: onEnableChange,
				tooltip: "Создаёт или освобождает legacy-слой деревьев",
				sourceBinding: enabledBinding,
			});
		gui.addInput(_config_three.tree, "ch_size", { min: 1, max: 31, step: 2 }).on('change', () => {
			_config_three.tree.ch_size = normalizeChSize(_config_three.tree.ch_size, 1);
			this.saveConfig();
			this._layoutKey = "";
		})
		gui.addInput(_config_three.tree, "fade_ch_size", { label: "fade_ch", min: 0, max: 31, step: 1 }).on('change', () => {
			_config_three.tree.fade_ch_size = this._normalizeFadeChSize(_config_three.tree.fade_ch_size);
			this.saveConfig();
			this._layoutKey = "";
		})
		gui.addInput(_config_three.tree, "count", { min: 1, max: 1000, step: 1 }).on('change', () => {
			_config_three.tree.count = this._normalizeCount(_config_three.tree.count, this._getDefaultCount());
			this.saveConfig()
			this._layoutKey = "";
		})
		gui.addInput(_config_three.tree, "scale", { min: 0, max: 5.0, step: 0.0001 }).on('change', (ev) => {
			this.saveConfig()
		})
		gui.addInput(_config_three.tree, "root_offset", { label: "root_y", min: -2, max: 2, step: 0.001 }).on('change', () => {
			this.saveConfig()
		})
	}

	material: RawShaderMaterial = new RawShaderMaterial({
		// wireframe:true,
		// lights: true,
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
				uTexture_ring_offset: { value: new Vector2() },
				uTexture_window_chunks: { value: 1 },
				uTexture_chunk_resolution: { value: 1 },
				uMeshFieldOffset: { value: new Vector2() },
			} as WorldFieldHeightTextureUniforms),
			...createWorldFieldAnalyticHeightUniforms(),

			// ...ShaderLib.physical.uniforms,

			map: { value: addTexture("./assets/grass/weed.png") },
			alphaMap: { value: addTexture("./assets/grass/weed_alpha.png") },
			_h: { value: _config_three.tree.h },
			uFlowOffset: { value: new Vector2() },
			uGrassWindowSize: { value: 1.0 },

			uColor_1: { value: hexToVec4Color(_config_three.tree.color_1) },
			uColor_2: { value: hexToVec4Color(_config_three.tree.color_2) },
			uTest_1: { value: 0.5 },
			uTest_2: { value: 1.2 },
			uTest_3: { value: 0.44 },

		},
		vertexShader: `

${require('./../shaders/MorphMesh//noise.glsl')}
${require('./../shaders/partials/perlin3d.glsl')}
${require('./../shaders/partials/perlin4d.glsl')}
${require('./../shaders/WorldField/field_core.glsl')}

${require('./../shaders/MorphMesh/displace.glsl')}
${require('./../shaders/WorldField/analytic_height.glsl')}
${require('./../shaders/MorphMesh/displace_text.glsl')}

		${require("./../shaders/threes/vertex.glsl")}
		`,
		fragmentShader: require("./../shaders/threes/fragment.glsl"),
		// side: DoubleSide
	});


	initWeed(width = 100, particles = conf_many.CNT_PARTICLES_GRASS): Group {
		//Define base geometry that will be instanced. We use a plane for an individual blade of grass
		var base_geometry = new EditsPlaneGeometry(_config_three.tree.w, _config_three.tree.h, 1, joints);
		this.base_geometry = base_geometry;
		// this.base_geometry.translateY(options.tree.h / 2);
		var base_material = new MeshPhongMaterial({ color: 0xff0000, side: DoubleSide });
		var base_blade = new Mesh(base_geometry, base_material);

		//From:
		//https://github.com/mrdoob/js/blob/master/examples/webgl_buffergeometry_instancing_dynamic.html
		var instanced_geometry = new InstancedBufferGeometry();

		//----------ATTRIBUTES----------//
		this.instanced_geometry = instanced_geometry;
		instanced_geometry.index = base_geometry.index;
		instanced_geometry.attributes.position = base_geometry.attributes.position;
		instanced_geometry.attributes.uv = base_geometry.attributes.uv;

		// Each instance has its own data for position, rotation and scale
		var offsets = [];
		var orientations = [];
		var stretches = [];
		var halfRootAngleSin = [];
		var halfRootAngleCos = [];

		//Temp variables
		var quaternion_0 = new Vector4();
		var quaternion_1 = new Vector4();
		var x, y, z, w;

		//The min and max angle for the growth direction (in radians)
		var min = -0.35;
		var max = 0.35;

		//For each instance of the grass blade
		for (var i = 0; i < particles; i++) {
			//Offset of the roots
			x = Math.random() * width - width / 2;
			z = Math.random() * width - width / 2;
			// y = this.getYPosition(x, z);
			offsets.push(x, y, z);

			//Define random growth directions
			//Rotate around Y
			var angle = Math.PI - Math.random() * (2 * Math.PI);
			halfRootAngleSin.push(Math.sin(0.5 * angle));
			halfRootAngleCos.push(Math.cos(0.5 * angle));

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

			orientations.push(quaternion_0.x, quaternion_0.y, quaternion_0.z, quaternion_0.w);

			//Define variety in height
			// if (i < particles / 3) {
			// stretches.push(1. );
			// } else {
			stretches.push(Math.random());
			// }
		}

		var offsetAttribute = new InstancedBufferAttribute(new Float32Array(offsets), 3);
		var stretchAttribute = new InstancedBufferAttribute(new Float32Array(stretches), 1);
		var halfRootAngleSinAttribute = new InstancedBufferAttribute(new Float32Array(halfRootAngleSin), 1);
		var halfRootAngleCosAttribute = new InstancedBufferAttribute(new Float32Array(halfRootAngleCos), 1);
		var orientationAttribute = new InstancedBufferAttribute(new Float32Array(orientations), 4);

		instanced_geometry.setAttribute('offset', offsetAttribute);
		instanced_geometry.setAttribute('orientation', orientationAttribute);
		instanced_geometry.setAttribute('stretch', stretchAttribute);
		instanced_geometry.setAttribute('halfRootAngleSin', halfRootAngleSinAttribute);
		instanced_geometry.setAttribute('halfRootAngleCos', halfRootAngleCosAttribute);


		var mesh = new Mesh(instanced_geometry, this.material);
		this.add(mesh);

		//Show base geometry
		this.add(base_blade);

		let half_w3 = new Vector3(width * 0.5, width * 0.5, width * 0.5)
		mesh.geometry.boundingBox = new Box3(half_w3.clone().multiplyScalar(-1), half_w3.clone());
		mesh.geometry.boundingSphere = new Sphere(new Vector3(), half_w3.x * 2)
		return this;
	}

	time = 0;



	startAnim = 0;
	startAnim2 = -2.5;
	anim2_type1 = 0
	anim2_type2 = 0;

	private updateWeed() {
		return;
		const durationW = 4.0
		const durationH = 6.

		const pc1 = Math.min(1, (this.time - this.startAnim) / durationW)
		if (pc1 >= 1) {
			this.startAnim = this.time;
		}

		const newValW = ftHalf(0.08, 0.11, pc1, easeInOutExpo, easeInOutExpo);
		//____________

		const pc2 = Math.min(1, (this.time - this.startAnim2) / durationH)
		if (pc2 >= 1) {
			this.startAnim2 = this.time;
			this.anim2_type1 = Math.floor(Math.random() * 3);
			this.anim2_type2 = Math.floor(Math.random() * 3);
		}

		/* 	const newValH = Easing.ftHalf(1, 20, pc2,
				[Easing.easeInQuint,
				Easing.easeInCubic,
				Easing.easeInBack]
				[this.anim2_type1],
				[Easing.easeOutCirc,
				Easing.easeOutQuart,
				Easing.easeInOutExpo]
				[this.anim2_type2]
			); */

		const newValH = ftHalf(1, 20, pc2,
			easeOutCirc, easeOutCirc
		);

		return;
		if (newValW != _config_three.tree.w || newValH != _config_three.tree.h) {
			_config_three.tree.h = newValH;
			_config_three.tree.w = newValW;
			this.changeSizeWeed()
			// Graas.guiFolder.refresh()
		}
	}


	update(delta: number, elapsed: number, morphMesh: MorphMesh) {
		const enabled = this._isEnabled();
		this.visible = enabled;
		if (!enabled) {
			this.releaseHeavyResources();
			return;
		}

		const nextWidth = this._getWindowWidth(morphMesh);
		const nextFullScaleWidth = this._getFullScaleWindowWidth(morphMesh);
		const nextCount = this._normalizeCount(_config_three.tree.count, this._getDefaultCount());
		const nextLayoutKey = `${nextCount}|${nextWidth.toFixed(6)}|${nextFullScaleWidth.toFixed(6)}`;
		if (!this._threes.length || this._layoutKey !== nextLayoutKey) {
			try {
				this._rebuildForest(morphMesh);
			} catch (ex) {
				console.error("Tree rebuild failed", ex);
				this._layoutKey = nextLayoutKey;
				return;
			}
		}

		this._threes.forEach(three => {
			three.setSpawnWindow(nextWidth).setFullScaleWindow(nextFullScaleWidth);
			three.update(delta, morphMesh, _config_three.tree.scale, _config_three.tree.root_offset);
		});

		morphMesh.worldField.bindMaterialUniforms(this.material);

		// this.green_mat.uniforms.uColor_1.value = hexToVec4Color(this.config.tree.color_1);
		// this.green_mat.uniforms.uColor_2.value = hexToVec4Color(this.config.tree.color_2);


		// this.position.copy(morphMesh.position);
		// // this.time += 1 / 100;
		// // this.green_mat.uniforms.time.value = this.time;

		// this.updateWeed();

	}

	dispose() {
		this.releaseHeavyResources();
		this.removeFromParent();
	}

	public releaseHeavyResources() {
		this._clearForest();
		this._layoutKey = "";
		this.visible = false;
	}

}


export { Three, Threes }
