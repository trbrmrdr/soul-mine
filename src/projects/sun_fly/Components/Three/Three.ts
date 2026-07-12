import { AnimationAction, AnimationMixer, Box3, Color, DoubleSide, Group, ImageUtils, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshPhongMaterial, MeshPhysicalMaterial, Object3D, RawShaderMaterial, Scene, ShaderLib, Sphere, TextureLoader, Vector3, Vector4 } from "three";



//Variables for blade mesh
var joints = 10;



import { multiplyQuaternions } from "../../../../helper/GeometryMath";
import options from "../../options";
import { FolderApi } from "tweakpane";
import { dE, easeInCubic, easeInOutExpo, easeInOutQuad, easeInQuad, easeInSine, easeOutBack, easeOutCirc, easeOutElastic, easeOutSine, ftHalf, normalizePercent } from "../../../../helper/Easing";
import { MorphMesh } from "../MorphMesh/MorphMesh";
import { hexToVec4Color } from "../../../../helper/ThreeHelper";
import { addTexture, textures } from "../../../../base/TextureLoader";
import AssetLoader_sf from "../../AssetLoader_sf.js";
import { fract, PI_HALF, PI_TWO } from "../../../../helper/Math";
import { GLTF } from "three/examples/jsm/loaders/GLTFLoader";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils";
import { smootherstep, smoothstep } from "three/src/math/MathUtils";



export default class Three extends Group {
	static readonly DEFAULT_FIELD_SIZE = 100;
	activeAction: AnimationAction = null
	animationActions: Map<string, AnimationAction> = new Map();
	lastAction: AnimationAction = null

	dPos = new Vector3()
	private _windowSize = Three.DEFAULT_FIELD_SIZE;
	private _fullScaleWindowSize = Three.DEFAULT_FIELD_SIZE;

	base_scale = 0.4
	// sizeArray[i] = Math.random()

	id_in_arr

	mixer: AnimationMixer
	object: GLTF //Object3D
	scene: Group
	oxy_three: Vector3 = new Vector3()
	readonly speciesId: string

	static CheckObject(name, object: Object3D) {
		switch (name) {
			case "":
			case "dreamweaver_tree-yellow":
				if (["Object_21", "Object_17"].includes(object.name)) {
					object.clear();
				}
				break;
			case "ghostleaf_tree-white":
				if (["Object_42"].includes(object.name)) {
					object.clear();
				}

			case "scarlet_maple_tree-red":
				break;
			case "violet_elm_tree-blue-p":
				if (["Object_4"].includes(object.name)) {
					object.clear();
				}
				break;
			case "riverwood_tree-red":
				if (["Object_14", "Object_11"].includes(object.name)) {
					object.clear();
				}
				break;
			case "whispering_elm_tree-blue-p":
				break;
			case "pale_radiance_tree-white":
				if (["Object_4"].includes(object.name)) {
					object.clear();
				}
				break;
			case "nimbus_willow_2_tree-green":
				break;
			case "nimbus_willow_tree-green2":
				if (["Object_7"].includes(object.name)) {
					object.clear();
				}
				break;
			case "moonlight_ash_tree-pink":
				if (["Object_11"].includes(object.name)) {
					object.clear();
				}
				break;
		}
		return object;
	}
	constructor(object: GLTF, name: string, id: number) {
		super()
		this.speciesId = name;
		this.object = object;
		this.scene = cloneSkeleton(object.scene) as Group;
		this.id_in_arr = id

		// this.dPos = new Vector3(0, 0, 0);


		this.name = name;
		var scale = 1;
		switch (name) {
			//"#b9dc08"
			case "dreamweaver_tree-yellow":
				scale = 0.5
				this.oxy_three = new Vector3(0, 0.05, 0)
				this.scene.rotation.y = PI_HALF;
				break;
			//"#c4d1cf"
			case "pale_radiance_tree-white":
				scale = 0.8
				this.oxy_three = new Vector3(0, 0.15, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;

			case "ghostleaf_tree-white":
				scale = 0.5
				this.oxy_three = new Vector3(0, 0.145, 0)
				this.scene.rotation.y = PI_HALF;
				break;
			//"#e100ff"
			case "scarlet_maple_tree-pink":
				scale = 0.5
				this.oxy_three = new Vector3(0, 0.145, 0)
				this.scene.rotation.y = PI_HALF;
				break;



			// //"#34b051"
			case "nimbus_willow_2_tree-green":
				scale = 0.8
				this.oxy_three = new Vector3(0, 0.07, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;
			// //"#00ff3c"
			case "nimbus_willow_tree-green2":
				scale = 0.8
				this.oxy_three = new Vector3(0, 0.07, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;
			case "moonlight_ash_tree-pink":
				scale = 0.8
				this.oxy_three = new Vector3(0, 0.07, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;

			// //"#ff0000"

			case "riverwood_tree-red":
				scale = 0.8
				this.oxy_three = new Vector3(0, 0.09, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;
			case "scarlet_maple_tree-red":
				scale = 0.5
				this.oxy_three = new Vector3(0, 0.145, 0)
				this.scene.rotation.y = PI_HALF;
				break;


			// //"#9000ff"
			case "violet_elm_tree-blue-p":
				scale = 0.8
				this.oxy_three = new Vector3(0, 0.01, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;

			case "whispering_elm_tree-blue-p":
				scale = 1.5
				this.oxy_three = new Vector3(0, 0.01, 0)
				this.scene.rotation.y = Math.random() * PI_TWO;
				break;
				break;
		}

		scale *= 0.25;

		this.base_scale = scale;
		// @ts-ignore
		this.scene.scale.set(scale, scale, scale)

		//@ts-ignore
		// object.scene.position.y = 0.9;

		this.add(this.scene);


		//@ts-ignore
		this.mixer = new AnimationMixer(this.scene);
		this.object.animations.forEach(anim => {
			this.animationActions[anim.name] = this.mixer.clipAction(anim, this.scene);
		})
		this.setAction();
	}

	setAction(name = "Idle") {
		// console.log(this.object.animations)
		// const toAction = this.animationActions[name];
		const toAction = Object.values(this.animationActions)[0] as AnimationAction;
		// var action = this.mixer.clipAction(this.object.animations[1], this.helperBox.from);
		//         action.play();

		// console.log(toAction)
		if (toAction != this.activeAction) {
			this.lastAction = this.activeAction
			this.activeAction = toAction
			//lastAction.stop()
			this.lastAction?.fadeOut(1)
			this.activeAction?.reset()
			this.activeAction?.fadeIn(1)
			this.activeAction?.play()
		}
	}

	setSpawnWindow(size: number) {
		this._windowSize = Math.max(1, Number(size) || 1);
		return this;
	}

	setFullScaleWindow(size: number) {
		this._fullScaleWindowSize = Math.max(1, Number(size) || 1);
		return this;
	}

	setLocalPosition(x: number, z: number) {
		this.dPos.set(x, 0, z);
		return this;
	}

	update(delta, morphMesh: MorphMesh, scale, rootOffset = 0) {
		this.mixer?.update(delta);
		const fieldSize = Math.max(1, Number(this._windowSize) || Number(morphMesh.worldField.chunkConfig.chunkSize) || 1);
		const fullScaleSize = Math.max(1, Math.min(Number(this._fullScaleWindowSize) || fieldSize, fieldSize));
		const halfField = fieldSize * 0.5;
		const halfFullScale = fullScaleSize * 0.5;

		// Дерево должно быть жёстко привязано к полю поверхности.
		// Любой множитель параллакса на CPU-позиции даёт рассинхрон с MorphMesh.
		let pos = this.dPos.clone().add(morphMesh.getFieldShiftWorld())

		pos.x = fract((pos.x + halfField) / fieldSize) * fieldSize - halfField
		pos.z = fract((pos.z + halfField) / fieldSize) * fieldSize - halfField

		// pos.x = halfField - 0.1;
		if (this.name == "dreamweaver_tree-yellow") {
			// console.log(prc_plane)
		}
		var pos_1 = pos.clone();

		pos.add(new Vector3(morphMesh.position.x, 0, morphMesh.position.z))

		pos = morphMesh.getPosInMesh(pos);
		// console.log(pos_1, pos, morphMesh.position, this.oxy_three)

		pos = pos.sub(this.oxy_three)
		pos.y += rootOffset;

		const edgeDistance = Math.max(Math.abs(pos.x - morphMesh.position.x), Math.abs(pos.z - morphMesh.position.z));
		const fadeSpan = Math.max(0.0001, halfField - halfFullScale);
		const edgeFade = smoothstep((halfField - edgeDistance) / fadeSpan, 0, 1);
		const scaleEase = easeInCubic(edgeFade);

		this.base_scale = scale;
		// @ts-ignore
		this.scene.scale.set(scale * scaleEase, scale * scaleEase, scale * scaleEase)
		// this.scene.scale.set(scale_y,scale_y,scale_y)

		// if (prc_plane >= 0.999) {
		// 	this.dPos.x = (Math.random() - 0.5) * fieldSize;
		// }

		this.position.copy(pos);

	}
}
