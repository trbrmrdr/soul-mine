import * as THREE from 'three';

THREE.Cache.enabled = true;
export const textureLoader = new THREE.TextureLoader();


export var textures = {
	// leafTexture: textureLoader.load("assets/wall-segment/leaf.jpg"),

	// mouse: textureLoader.load("assets/mouse_icon_2.png")
	// mouse: textureLoader.load("assets/mouse_icon_2.png")
}


export function addTexture(key, path = null): THREE.Texture {
	if (Object.keys(textures).includes(key)) return textures[key];
	if (!path) return null;
	textures[key] = textureLoader.load(path, (data: THREE.Texture) => {
		data.flipY = false;
	});
	return textures[key];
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
