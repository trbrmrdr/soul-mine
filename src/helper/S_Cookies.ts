
import * as THREE from 'three';
import Cookies from 'js-cookie'

export default class S {

	static key(key: string, mainKey = null) {
		if (mainKey) return mainKey + "-" + key
		return key;
	}

	static Get(key: string, defVal: any = null, mainKey = null): any {
		key = this.key(key, mainKey);
		let type = typeof defVal

		// return defVal;

		let ret = Cookies.get(key)

		//@ts-ignore
		if (defVal?.isVector2 == true) {
			try {
				//@ts-ignore
				ret = JSON.parse(Cookies.get(key))
				//@ts-ignore
				return new THREE.Vector2(ret.x, ret.y)
			} catch (ex) {
				return defVal
			}
		}

		//@ts-ignore
		if (defVal?.isVector3 == true) {
			try {
				//@ts-ignore
				ret = JSON.parse(Cookies.get(key))
				//@ts-ignore
				return new THREE.Vector3(ret.x, ret.y, ret.z)
			} catch (ex) {
				return defVal
			}
		}


		if (type == 'boolean') {
			if (ret == "true") return true
			if (ret == "false") return false
			//@ts-ignore
			if (ret) return ret == 1 ? true : false
			return defVal
		} else if (type == 'string') {
			if (ret) return ret
			return defVal
		} else if (type == 'object') {
			try {
				return JSON.parse(ret) || defVal
			} catch (ex) {
				return defVal
			}
		}
		// if (type == 'undefined' ||
		// 	type == 'number'
		// )
		if (ret) return Number(ret)
		return defVal
	}


	static Set(key: any, val: any, mainKey = null) {
		key = this.key(key, mainKey);
		let type = typeof val
		if (type == 'boolean') {
			Cookies.set(key, JSON.stringify(val))
			return val
		} else if (type == 'object') {
			Cookies.set(key, JSON.stringify(val))
			return val
		} else if (type == 'string') {
			Cookies.set(key, val.toString())
			return val
		} else {
			Cookies.set(key, val.toString())
			return Number(val)
		}
	}


	static clear(mainKey = null) {
		const prefix = mainKey ? mainKey + "-" : null;
		for (var name in Cookies.get()) {
			if (prefix && name.indexOf(prefix) != 0) continue;
			Cookies.remove(name)
		}
	}
}

