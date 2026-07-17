import * as THREE from 'three';

THREE.Cache.enabled = true;
export const textureLoader = new THREE.TextureLoader();


export var textures = {
	// leafTexture: textureLoader.load("assets/wall-segment/leaf.jpg"),

	// mouse: textureLoader.load("assets/mouse_icon_2.png")
	// mouse: textureLoader.load("assets/mouse_icon_2.png")
}

const textureSourceByKey: Record<string, string> = {};
type TextureLoadState = {
	promise: Promise<THREE.Texture>;
	status: "pending" | "ready" | "error";
	path: string | null;
	error: unknown;
	resolve: (texture: THREE.Texture) => void;
	reject: (error: unknown) => void;
};

const textureLoadStateByTexture = new WeakMap<THREE.Texture, TextureLoadState>();
const textureLoadStateByImage = new WeakMap<object, TextureLoadState>();
const hasOwn = Object.prototype.hasOwnProperty;

function getTextureImage(texture: THREE.Texture | null | undefined): any {
	if (!texture) return null;
	return (texture as any).source?.data ?? (texture as any).image ?? null;
}

function isImageReady(image: any): boolean {
	if (!image) return false;
	if (image.data) return true;
	if (typeof image.complete === "boolean") {
		return image.complete && Boolean(image.naturalWidth || image.width || image.videoWidth);
	}
	if (typeof image.width === "number" || typeof image.videoWidth === "number") {
		return Boolean(image.width || image.videoWidth);
	}
	return false;
}

function registerTextureLoadState(texture: THREE.Texture, state: TextureLoadState) {
	textureLoadStateByTexture.set(texture, state);
	const image = getTextureImage(texture);
	if (image && typeof image === "object") {
		textureLoadStateByImage.set(image, state);
	}
}

function getTextureLoadState(texture: THREE.Texture | null | undefined): TextureLoadState | null {
	if (!texture) return null;
	const direct = textureLoadStateByTexture.get(texture);
	if (direct) return direct;
	const image = getTextureImage(texture);
	if (image && typeof image === "object") {
		const byImage = textureLoadStateByImage.get(image);
		if (byImage) {
			textureLoadStateByTexture.set(texture, byImage);
			return byImage;
		}
	}
	return null;
}

function markTextureReady(texture: THREE.Texture, state: TextureLoadState) {
	state.status = "ready";
	state.error = null;
	texture.flipY = false;
	texture.needsUpdate = true;
	registerTextureLoadState(texture, state);
	state.resolve(texture);
}

function markTextureError(texture: THREE.Texture, state: TextureLoadState, error: unknown) {
	state.status = "error";
	state.error = error;
	registerTextureLoadState(texture, state);
	state.reject(error);
}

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
	let resolveTexture: (texture: THREE.Texture) => void = () => {};
	let rejectTexture: (error: unknown) => void = () => {};
	const promise = new Promise<THREE.Texture>((resolve, reject) => {
		resolveTexture = resolve;
		rejectTexture = reject;
	});
	promise.catch(() => {});

	let state: TextureLoadState;
	const texture = textureLoader.load(
		path,
		(data: THREE.Texture) => {
			markTextureReady(data, state);
		},
		undefined,
		(error) => {
			markTextureError(texture, state, error);
		},
	);
	state = {
		promise,
		status: isTextureReady(texture) ? "ready" : "pending",
		path,
		error: null,
		resolve: resolveTexture,
		reject: rejectTexture,
	};
	registerTextureLoadState(texture, state);
	texture.flipY = false;
	// TextureLoader marks the texture after image data arrives. Marking an
	// empty source here makes WebGLRenderer retry the upload on startup frames
	// and emit "no image data" warnings for every pending asset.
	if (state.status === "ready") {
		texture.needsUpdate = true;
		state.resolve(texture);
	}
	textures[key] = texture;
	textureSourceByKey[key] = path;
	if (!hasOwn.call(textures, path)) {
		textures[path] = texture;
	}
	return texture;
}

export function isTextureReady(texture: THREE.Texture | null | undefined): boolean {
	if (!texture) return true;
	const state = getTextureLoadState(texture);
	if (state) return state.status === "ready";
	return isImageReady(getTextureImage(texture));
}

export function getTextureReadyPromise(texture: THREE.Texture | null | undefined): Promise<THREE.Texture | null | undefined> {
	if (!texture) return Promise.resolve(texture);
	const state = getTextureLoadState(texture);
	if (state) {
		return state.promise.then(() => texture);
	}
	if (isTextureReady(texture)) return Promise.resolve(texture);
	return Promise.resolve(texture);
}

export function getTextureSource(texture: THREE.Texture | null | undefined): string | null {
	if (!texture) return null;
	const state = getTextureLoadState(texture);
	if (state?.path) return state.path;
	const keys = Object.keys(textures);
	const foundKey = keys.find((key) => textures[key] === texture);
	return foundKey ? textureSourceByKey[foundKey] || foundKey : null;
}

export function waitForTexturesReady(items: Array<THREE.Texture | null | undefined>) {
	const unique: THREE.Texture[] = [];
	const seen = new Set<THREE.Texture>();
	items.forEach((texture) => {
		if (!texture || seen.has(texture)) return;
		seen.add(texture);
		unique.push(texture);
	});
	return Promise.all(unique.map((texture) => getTextureReadyPromise(texture))).then(() => unique);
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
