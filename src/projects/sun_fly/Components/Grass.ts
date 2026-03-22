import { Box3, DoubleSide, Group, ImageUtils, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshPhongMaterial, RawShaderMaterial, ShaderLib, Sphere, TextureLoader, Vector2, Vector3, Vector4 } from "three";
import { EditsPlaneGeometry } from "./EditsPlaneGeometry";



//Variables for blade mesh
var joints = 10;


import * as noise from '../../_grass/helper/perlin.js';
import { multiplyQuaternions } from "../../../helper/GeometryMath";
import options from "../options";
import { FolderApi } from "tweakpane";
import { easeInOutExpo, easeOutCirc, ftHalf } from "../../../helper/Easing";
import { conf_many } from "../config";
import { MorphMesh } from "./MorphMesh/MorphMesh";
import { Box } from "../../../../Resources/ExamplePencilLines/src/pencil-lines/Box";
import { hexToVec4Color } from "../../../helper/ThreeHelper";
import { addTexture } from "../../../base/TextureLoader";

export default class Grass extends Group {

	base_geometry: EditsPlaneGeometry
	instanced_geometry: InstancedBufferGeometry
	green_mat: RawShaderMaterial

	getYPosition(x, z) {
		var y = 2 * noise.simplex2(x / 50, z / 50);
		y += 4 * noise.simplex2(x / 100, z / 100);
		y += 0.2 * noise.simplex2(x / 10, z / 10);
		return y;
	};

	config = {
		tree: {
			w: 0.005, h: 0.37,
			color_1: "#290271",
			color_2: "#290271",
			flowMul: 1.0,
			uTest_1: 0.5,
			uTest_2: 1.2,
			uTest_3: 0.44,
		}
	};

	saveConfig() { options.Set('gras_config', this.config); }

	constructor() {
		super()
		// this.saveConfig();
		this.config = options.Read('gras_config', this.config);
	}

	public changeSizeWeed(w = this.config.tree.w, h = this.config.tree.h) {
		// console.log("changeSizeWeed");
		this.base_geometry.setAttributes(w, h);

		this.instanced_geometry.setIndex(this.base_geometry.index);
		this.instanced_geometry.attributes.position = this.base_geometry.attributes.position;
		this.instanced_geometry.attributes.uv = this.base_geometry.attributes.uv;
	}

	static guiFolder: FolderApi | null = null

	initGUI() {
		var gui = Grass.guiFolder = options.gui.addFolder({
			title: "Grass",
			expanded: false
		});
		gui.addInput(this.config.tree, "w", { min: 0, max: 0.05, step: 0.0001 }).on('change', (ev) => {
			this.saveConfig()
			this.changeSizeWeed();
		})


		gui.addInput(this.config.tree, "h", { min: 0, max: 2, step: 0.01 }).on('change', (ev) => {
			this.saveConfig();
			this.changeSizeWeed();
		})

		gui.addInput(this.config.tree, 'color_1').on('change', (ev) => { this.saveConfig(); });
		gui.addInput(this.config.tree, 'color_2').on('change', (ev) => { this.saveConfig(); });
		gui.addInput(this.config.tree, 'flowMul', { label: "flow", min: 0, max: 5, step: 0.001 }).on('change', (ev) => { this.saveConfig(); });

		gui.addInput(this.config.tree, 'uTest_1').on('change', (ev) => { this.saveConfig(); });
		gui.addInput(this.config.tree, 'uTest_2').on('change', (ev) => { this.saveConfig(); });
		gui.addInput(this.config.tree, 'uTest_3').on('change', (ev) => { this.saveConfig(); });

	}


	offsets_start = [];
	initWeed(width = conf_many.width_plane, particles = conf_many.CNT_PARTICLES_GRASS): Group {
		//Define base geometry that will be instanced. We use a plane for an individual blade of grass
		var base_geometry = new EditsPlaneGeometry(this.config.tree.w, this.config.tree.h, 1, joints);
		this.base_geometry = base_geometry;
		// this.base_geometry.translateY(options.tree.h / 2);
		// var base_material = new MeshPhongMaterial({ color: "#ff0000", side: DoubleSide });
		// var base_blade = new Mesh(base_geometry, base_material);

		//From:
		//https://github.com/mrdoob/js/blob/master/examples/webgl_buffergeometry_instancing_dynamic.html
		var instanced_geometry = new InstancedBufferGeometry();

		//----------ATTRIBUTES----------//
		this.instanced_geometry = instanced_geometry;
		instanced_geometry.setIndex(base_geometry.index);
		instanced_geometry.attributes.position = base_geometry.attributes.position;
		instanced_geometry.attributes.uv = base_geometry.attributes.uv;

		// Each instance has its own data for position, rotation and scale

		this.offsets_start = [];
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
			this.offsets_start.push(x, y, z);

			//@ts-checkDefine random growth directions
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

		var offsetAttribute = new InstancedBufferAttribute(new Float32Array(this.offsets_start), 3);
		var stretchAttribute = new InstancedBufferAttribute(new Float32Array(stretches), 1);
		var halfRootAngleSinAttribute = new InstancedBufferAttribute(new Float32Array(halfRootAngleSin), 1);
		var halfRootAngleCosAttribute = new InstancedBufferAttribute(new Float32Array(halfRootAngleCos), 1);
		var orientationAttribute = new InstancedBufferAttribute(new Float32Array(orientations), 4);

		instanced_geometry.setAttribute('offset', offsetAttribute);
		instanced_geometry.setAttribute('orientation', orientationAttribute);
		instanced_geometry.setAttribute('stretch', stretchAttribute);
		instanced_geometry.setAttribute('halfRootAngleSin', halfRootAngleSinAttribute);
		instanced_geometry.setAttribute('halfRootAngleCos', halfRootAngleCosAttribute);

		//Define the material, specifying attributes, uniforms, shaders etc.
		this.green_mat = new RawShaderMaterial({
			// wireframe:true,
			// lights: true,

			// depthTest: true,
			// depthWrite: true,

			side: DoubleSide,
			uniforms: {
				// ...ShaderLib.physical.uniforms,

				map: { value: addTexture("grass/weed", "./assets/grass/weed.png") },
				alphaMap: { value: addTexture("grass/weed_alpha", "./assets/grass/weed_alpha.png") },
				time: { value: 0.0 },
				_h: { value: this.config.tree.h },

				uFlowOffset: { value: new Vector2() },


				uDPosMap_time: { value: null },
				uFieldOffset: { value: new Vector2() },
				uTexture_height: { value: null },
				uTexture_size: { value: 0 },
				uTexture_px: { value: 0 },



				confCamera_target: { value: new Vector3() },

				amplitude: { value: 0 },
				speed: { value: new Vector2() },
				frequency: { value: 0 },

				uDpos: { value: new Vector3(-5, -0.02, 0) },

				uColor_1: { value: hexToVec4Color(this.config.tree.color_1) },
				uColor_2: { value: hexToVec4Color(this.config.tree.color_2) },

				uTest_1: { value: this.config.tree.uTest_1 },
				uTest_2: { value: this.config.tree.uTest_2 },
				uTest_3: { value: this.config.tree.uTest_3 },

			},
			vertexShader: `

${require('./shaders/MorphMesh/noise.glsl')}
${require('./shaders/helper/ease.glsl')}
${require('./shaders/partials/perlin3d.glsl')}
${require('./shaders/partials/perlin4d.glsl')}

${require('./shaders/MorphMesh/displace.glsl')}
${require('./shaders/MorphMesh/displace_text.glsl')}

			${require("./shaders/grass/vertex.glsl")}
			`,
			fragmentShader: require("./shaders/grass/fragment.glsl"),
			// side: DoubleSide
		});


		var mesh = new Mesh(instanced_geometry, this.green_mat);
		this.add(mesh);

		//Show base geometry
		// this.add(base_blade);

		let half_w3 = new Vector3(conf_many.width_plane * 0.5, conf_many.width_plane * 0.5, conf_many.width_plane * 0.5)
		mesh.geometry.boundingBox = new Box3(half_w3.clone().multiplyScalar(-1), half_w3.clone());
		mesh.geometry.boundingSphere = new Sphere(new Vector3(), half_w3.x * 2)
		return this;
	}

	_flowOffset = new Vector2()

	update(morphMesh: MorphMesh) {
		this.green_mat.uniforms.confCamera_target.value = morphMesh.mesh.material.uniforms.confCamera_target.value;
		this.green_mat.uniforms.time.value = morphMesh.mesh.material.uniforms.time.value;
		this.green_mat.uniforms.amplitude.value = morphMesh.mesh.material.uniforms.amplitude.value;
		this.green_mat.uniforms.speed.value = morphMesh.mesh.material.uniforms.speed.value;
		this.green_mat.uniforms.frequency.value = morphMesh.mesh.material.uniforms.frequency.value;

		this.green_mat.uniforms.uDpos.value = morphMesh.position.clone();

		this.green_mat.uniforms.uDPosMap_time.value = morphMesh.dPosMap_time.clone();
		this.green_mat.uniforms.uFieldOffset.value = morphMesh.fieldOffset;
		this.green_mat.uniforms.uTexture_height.value = morphMesh.rtTexture.texture;
		this.green_mat.uniforms.uTexture_size.value = conf_many.width_plane;
		this.green_mat.uniforms.uTexture_px.value = conf_many.px;

		this.green_mat.uniforms.uColor_1.value = hexToVec4Color(this.config.tree.color_1);
		this.green_mat.uniforms.uColor_2.value = hexToVec4Color(this.config.tree.color_2);

		this.green_mat.uniforms.uTest_1.value = this.config.tree.uTest_1;
		this.green_mat.uniforms.uTest_2.value = this.config.tree.uTest_2;
		this.green_mat.uniforms.uTest_3.value = this.config.tree.uTest_3;

		this.green_mat.uniforms._h.value = this.config.tree.h;
		const flow = morphMesh.getFieldShiftWorld(this.config.tree.flowMul);
		this._flowOffset.set(flow.x, flow.z);
		this.green_mat.uniforms.uFlowOffset.value = this._flowOffset;


		this.position.copy(morphMesh.position);
		// this.time += 1 / 100;
		// this.green_mat.uniforms.time.value = this.time;

		// this.updateWeed(morphMesh);

	}

}
