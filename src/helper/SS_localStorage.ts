
import Cookies from 'js-cookie';
import * as THREE from 'three';
import S from './S_Cookies';

class SS {

	private static key(key, mainKey = null) {
		if (mainKey) return mainKey + "-" + key;
		return key;
	}

	private static isPlainObject(value: any): boolean {
		if (value == null || typeof value !== 'object' || Array.isArray(value)) return false;
		const proto = Object.getPrototypeOf(value);
		return proto === Object.prototype || proto === null;
	}

	private static cloneDefault(value: any): any {
		if (value?.isVector2 === true) {
			return new THREE.Vector2(value.x, value.y);
		}
		if (value?.isVector3 === true) {
			return new THREE.Vector3(value.x, value.y, value.z);
		}
		if (Array.isArray(value)) {
			return value.map((item) => this.cloneDefault(item));
		}
		if (this.isPlainObject(value)) {
			const cloned = {};
			Object.keys(value).forEach((key) => {
				cloned[key] = this.cloneDefault(value[key]);
			});
			return cloned;
		}
		return value;
	}

	private static mergeWithDefaults(defaultValue: any, savedValue: any): any {
		if (savedValue === undefined) {
			return this.cloneDefault(defaultValue);
		}

		if (defaultValue?.isVector2 === true) {
			if (savedValue?.isVector2 === true) return savedValue;
			if (savedValue && typeof savedValue.x === 'number' && typeof savedValue.y === 'number') {
				return new THREE.Vector2(savedValue.x, savedValue.y);
			}
			return this.cloneDefault(defaultValue);
		}

		if (defaultValue?.isVector3 === true) {
			if (savedValue?.isVector3 === true) return savedValue;
			if (
				savedValue &&
				typeof savedValue.x === 'number' &&
				typeof savedValue.y === 'number' &&
				typeof savedValue.z === 'number'
			) {
				return new THREE.Vector3(savedValue.x, savedValue.y, savedValue.z);
			}
			return this.cloneDefault(defaultValue);
		}

		if (Array.isArray(defaultValue)) {
			return Array.isArray(savedValue) ? savedValue : this.cloneDefault(defaultValue);
		}

		if (this.isPlainObject(defaultValue)) {
			const out = {};
			const source = this.isPlainObject(savedValue) ? savedValue : {};

			Object.keys(defaultValue).forEach((key) => {
				out[key] = this.mergeWithDefaults(defaultValue[key], source[key]);
			});

			if (savedValue && typeof savedValue === 'object') {
				Object.keys(savedValue).forEach((key) => {
					if (out[key] === undefined && source[key] !== undefined) {
						out[key] = source[key];
					}
				});
			}
			return out;
		}

		return savedValue;
	}

	static Read(key: string, defObj: Object, resave = false, mainKey = null): Object | any {
		const defParam = this.cloneDefault(defObj);
		const saveObj = this.Get(key, defObj, mainKey);
		defObj = this.mergeWithDefaults(defParam, saveObj);

		if (resave) {
			defObj = this.Set(key, defObj, mainKey);
		}

		return defObj;
	}

	static Get(key: string, defVal: any = null, mainKey = null) {
		key = this.key(key, mainKey);
		let t = localStorage.getItem(key)

		if (defVal?.isVector2 == true) {
			try {
				t = JSON.parse(t);
				//@ts-ignore
				return new THREE.Vector2(t.x, t.y)
			} catch (ex) {
				return defVal
			}
		}

		if (defVal?.isVector3 == true) {
			try {
				t = JSON.parse(t)
				//@ts-ignore
				return new THREE.Vector3(t.x, t.y, t.z)
			} catch (ex) {
				return defVal
			}
		}

		let type = typeof defVal
		if (type == 'boolean') {
			if (t == "true") return true
			if (t == "false") return false
			//@ts-ignore
			if (t) return t == 1 ? true : false
			return defVal
		} else if (type == 'string') {
			if (t) return t
			return defVal
		} else if (type == 'object') {
			try {
				return JSON.parse(t) || defVal
			} catch (ex) {
				return defVal
			}
		}
		if (t) return Number(t)
		return defVal
	}


	static Set(key: any, val: any, mainKey = null) {
		key = this.key(key, mainKey);
		if (val === null) {
			localStorage.removeItem(key);
			return null;
		}
		let type = typeof val
		if (type == 'object') {
			localStorage.setItem(key, JSON.stringify(val))
			return val
		} else if (type == 'string') {
			localStorage.setItem(key, val.toString())
			return val
		}
		localStorage.setItem(key, val.toString())
		return Number(val)
	}


	static getLocalStorage(mainKey = null) {
		let ret = localStorage;
		if (mainKey) {
			const prefix = mainKey + "-";
			//@ts-ignore
			ret = {};
			for (let i = 0; i < localStorage.length; ++i) {
				let key = localStorage.key(i);
				if (key && key.indexOf(prefix) == 0) {
					let old_key = key.substring(prefix.length, key.length);

					// if (old_key.indexOf(mainKey) == -1) continue;

					ret[old_key] = localStorage.getItem(key);
					// ret[key] = localStorage.getItem(key);
					// console.log(key, old_key)
				}
			}
			return JSON.stringify(ret);
		}

		return JSON.stringify(ret)
	}

	static clearLocalStorage(mainKey = null) {
		if (mainKey) {
			const prefix = mainKey + "-";
			const keysToRemove = [];
			for (let i = 0; i < localStorage.length; ++i) {
				let key = localStorage.key(i);
				if (key && key.indexOf(prefix) == 0) {
					keysToRemove.push(key);
				}
			}
			keysToRemove.forEach((key) => localStorage.removeItem(key));
			return;
		}
		localStorage.clear();
	}

	static writeLocalStorage(data, mainKey = null) {
		Object.keys(data).forEach((key) => { this.Set(key, data[key], mainKey) })
	}

}


export default SS;
