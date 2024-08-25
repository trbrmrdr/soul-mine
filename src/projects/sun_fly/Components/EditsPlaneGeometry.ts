// import { OrbitControls } from './three.js/examples/jsm/controls/OrbitControls'
// import { BufferGeometry } from './three.js/src/core/BufferGeometry.js';
// import { Float32BufferAttribute } from './three.js/src//core/BufferAttribute.js';

import { BufferGeometry, Float32BufferAttribute, Matrix4 } from "three";

class EditsPlaneGeometry extends BufferGeometry {

	// parameters = {}
	widthSegments
	heightSegments
	width
	height
	constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {

		super();

		//@ts-ignore
		this.type = 'EditsPlaneGeometry';

		// //@ts-ignore
		// this.parameters = {
		// 	width: width,
		// 	height: height,
		// 	widthSegments: widthSegments,
		// 	heightSegments: heightSegments
		// };
		this.widthSegments = widthSegments
		this.heightSegments = heightSegments

		this.setAttributes(width, height);
	}

	public setAttributes(width, height) {
		if (this.width == width && this.height == height) return;
		this.width = width;
		this.height = height;

		const width_half = this.width / 2;
		const height_half = this.height / 2;

		const gridX = Math.floor(this.widthSegments);
		const gridY = Math.floor(this.heightSegments);

		const gridX1 = gridX + 1;
		const gridY1 = gridY + 1;

		const segment_width = width / gridX;
		const segment_height = height / gridY;

		//

		const indices = [];
		const vertices = [];
		const normals = [];
		const uvs = [];

		for (let iy = 0; iy < gridY1; iy++) {

			const y = iy * segment_height;// - height_half;

			for (let ix = 0; ix < gridX1; ix++) {

				const x = ix * segment_width - width_half;

				vertices.push(x,  y, 0);

				normals.push(0, 0, 1);

				uvs.push(ix / gridX);
				uvs.push(1 - (iy / gridY));

			}

		}

		for (let iy = 0; iy < gridY; iy++) {

			for (let ix = 0; ix < gridX; ix++) {

				const a = ix + gridX1 * iy;
				const b = ix + gridX1 * (iy + 1);
				const c = (ix + 1) + gridX1 * (iy + 1);
				const d = (ix + 1) + gridX1 * iy;

				indices.push(a, b, d);
				indices.push(b, c, d);

			}

		}

		this.setIndex(indices);
		this.setAttribute('position', new Float32BufferAttribute(vertices, 3));
		this.setAttribute('normal', new Float32BufferAttribute(normals, 3));
		this.setAttribute('uv', new Float32BufferAttribute(uvs, 2));

	}

	public translateY(y) {
		const _m1 = new Matrix4();
		_m1.makeTranslation(0, y, 0);
		this.applyMatrix4(_m1);
	}

	static fromJSON(data) {

		return new EditsPlaneGeometry(data.width, data.height, data.widthSegments, data.heightSegments);

	}

}

export { EditsPlaneGeometry };
