import * as THREE from 'three';

THREE.Cache.enabled = true;
export const textureLoader = new THREE.TextureLoader();


export var textures = {
	// leafTexture: textureLoader.load("assets/wall-segment/leaf.jpg"),

	// mouse: textureLoader.load("assets/mouse_icon_2.png")
	// mouse: textureLoader.load("assets/mouse_icon_2.png")
}

const textureSourceByKey: Record<string, string> = {};
const hasOwn = Object.prototype.hasOwnProperty;


export function addTexture(key, path = null): THREE.Texture {
	if (Object.keys(textures).includes(key)) return textures[key];
	// if (path && hasOwn.call(textures, path)) return textures[path];

	// if (hasOwn.call(textures, key)) {
	// 	const existing = textures[key] as THREE.Texture;
	// 	const sourcePath = textureSourceByKey[key];

	// 	if (!path || !sourcePath || sourcePath === path) {
	// 		if (path && !hasOwn.call(textures, path)) {
	// 			// Путь и ключ могут отличаться (uri vs абсолютный путь), поэтому создаем алиас.
	// 			textures[path] = existing;
	// 		}
	// 		return existing;
	// 	}
	// 	// Коллизия ключа uri у разных моделей: загружаем по полному пути как отдельную текстуру.
	// 	const scopedTexture = textureLoader.load(path, (data: THREE.Texture) => {
	// 		data.flipY = false;
	// 		data.needsUpdate = true;
	// 	});
	// 	scopedTexture.flipY = false;
	// 	scopedTexture.needsUpdate = true;
	// 	textures[path] = scopedTexture;
	// 	return scopedTexture;
	// }

	if (!path) return null;
	const texture = textureLoader.load(path, (data: THREE.Texture) => {
		data.flipY = false;
		data.needsUpdate = true;
	});
	texture.flipY = false;
	texture.needsUpdate = true;
	textures[key] = texture;
	textureSourceByKey[key] = path;
	if (!hasOwn.call(textures, path)) {
		textures[path] = texture;
	}
	return texture;
}


for (const key in textures) {
	if (key == "mouse") continue;

	const texture: THREE.Texture = textures[key]
	texture.wrapS = THREE.RepeatWrapping;
	texture.wrapT = THREE.RepeatWrapping;
	texture.repeat.set(8, 8)
}

// textures.woodWornTexture.repeat.set(3, 3);
// textures.woodWornNormal.repeat.set(3, 3);
// textures.woodWornRoughness.repeat.set(3, 3);


// textures.test_wall.wrapT = THREE.RepeatWrapping;
// textures.test_wall.wrapS = THREE.RepeatWrapping;
// textures.test_wall.repeat.set(options.repeat.x, options.repeat.y);
// textures.test_wall.offset.set(options.offset.x, options.offset.y);
// textures.test_wall.encoding = THREE.sRGBEncoding;
// textures.test_wall.flipY = false;
// textures.test_wall.format = THREE.RGBFormat;
