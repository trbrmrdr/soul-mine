
import Cookies from 'js-cookie';
import * as THREE from 'three';
import S from './S_Cookies';

class SS {

	private static key(key, mainKey = null) {
		if (mainKey) return mainKey + "-" + key;
		return key;
	}

	static Read(key: string, defObj: Object, resave = false, mainKey = null): Object | any {
		const defParam = {};
		Object.assign(defParam, defObj);

		defObj = this.Get(key, defObj, mainKey);
		defObj = Object.assign({}, defParam, defObj);

		if (resave) {
			defObj = this.Set(key, defObj);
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
			//@ts-ignore
			ret = {};
			for (let i = 0; i < localStorage.length; ++i) {
				let key = localStorage.key(i);
				if (key.indexOf(mainKey) == 0) {
					let old_key = key.substring(mainKey.length + 1, key.length);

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
			for (let i = 0; i < localStorage.length; ++i) {
				let key = localStorage.key(i);
				if (key.indexOf(mainKey) == 0) {
					localStorage.removeItem(key);
				}
			}
			return;
		}
		localStorage.clear();
	}

	static writeLocalStorage(data, mainKey = null) {
		Object.keys(data).forEach((key) => { this.Set(key, data[key], mainKey) })
	}

}


export default SS;
