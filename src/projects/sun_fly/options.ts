import { Camera, Euler, Light, OrthographicCamera, PointLight, Vector2, Vector3 } from 'three';
import Cookies from 'js-cookie'
import { text } from 'stream/consumers';
import { Pane, TpPluginBundle } from 'tweakpane';

import BaseOptions from '../../base/BaseOptions';
import SS from '../../helper/SS_localStorage';
import { PI_HALF } from '../../helper/Math';
import { conf_many } from './config';
import { plugins } from '../../../libs-extend/plugin-essentials-main/src';



export default class options extends BaseOptions {
	static name_versiones = 'sl 3.4'
	static display_name_versiones = 'SL 3.3'
	static mainKey = "Sun-Flay";
	static projectDefaultsLoader = () => {
		const loaded = require('./saves/last.json');
		const defaults = { ...(loaded?.default ?? loaded) };
		// HeroSpirit хранит канонические defaults в HeroSpiritConfig. LastJSON
		// остаётся проектным snapshot, но больше не подменяет свежий/reset seed
		// этой системы значениями конкретной пользовательской сессии.
		delete defaults.hero_spirit_config_v5;
		return defaults;
	};
	static projectSettingsFilePath = "src/projects/sun_fly/saves/last.json";


	static base = {
		hasOrthographicCamera: false,
		secondViewScale: 0.25,

		cameraOrto: {
			zoom: 5.15,
			position: new Vector3(0, 0, 5),
			rotation: new Vector3(0, 0, 0),
		},
		cameraPersp: {
			position: new Vector3(0.04840752777764544, -0.05296260215094092, 0.04718297082264211),
			rotation: new Vector3(0, 0, 0),
			target: new Vector3(0, 0, 0),
			targetOrbit: new Vector3(0, 0, 0),
		},

		speed: 10,

		debugDraw: {
			line_w: 1,
			vec_scale: 1,
			circle_s: 1,
			show_axes: false,
			axes_size: 400,
		},

		objectColor: '#93deea',
		backColor: '#928282',

		dPos: new Vector3(0, 0, 0),
		dRot: new Vector3(PI_HALF, 0, 0),

		opacity: 0.,
		helperBox: true,



		scaleResolution: 1,

		iterFbn: 4,
		iterFbn_2: 1,
		speedNoise_2: 1.0,
		speedNoise: 0.4,

		theme: {
			dark: {
				bc: "#000000",
				col: ["#ffffff", "#f84444", "##665ee6"]
			},
			light: {
				bc: "#fff8e5",
				col: ["#ffffff", "#f84444", "##665ee6"]
			}
		}
	}
	//###################
	// Project vars

	static dirLight = {
		pos: new Vector3(),
		angle: 0.347,
		color: '#ffffff',
		intensity: 0.4
	}

	static dirLight2 = {
		pos: new Vector3(),
		angle: 0.347,
		color: '#ffffff',
		intensity: 0.4
	}

	static dirLight3 = {
		pos: new Vector3(),
		angle: 0.347,
		color: '#ffffff',
		intensity: 0.4
	}

	static dirLight4 = {
		pos: new Vector3(),
		angle: 0.347,
		color: '#ffffff',
		intensity: 0.4
	}

	static dirLight5 = {
		pos: new Vector3(),
		angle: 0.347,
		color: '#ffffff',
		intensity: 0.4
	}

	static shaderMat = {
		dTime: -1,
		wirframe: false,
		diffuse: '#1978d1',
		roughness: 0.5,
		amplitude: 0.4,
		frequency: 0.5,
		speed: new Vector2(0, .5),

		cameraDens: 1.52,
		cameraDensDepth: 0.75,
		cameraDensSize: 1,
		cameraRad: 3.03,



		uDistortionFrequency: 1.5,
		uDistortionStrength: 0.65,
		uDisplacementFrequency: 2.120,
		uDisplacementStrength: 0.152,
	};


	static _inited = false
	static init(): options {
		if (this._inited) return this;
		this._inited = true;
		// debugger
		var force_clear = false;
		// force_clear = true;
		let characterId = this.getCharacterConfigId("bird");
		this.characterConfigId = characterId;

		super.init(force_clear, () => {
			// SS.writeLocalStorage(require('./../Base/base_setup_og.json'));
			characterId = "bird";
			this.characterConfigId = characterId;
			this.clearCache(true);
			// SS.writeLocalStorage(require('./../Base/base_setup_test.json'));
			// this.writeLocalStorage(require('./saves/light.json'));
			// this.writeLocalStorage(require('./saves/dark.json'));
			this.seedBundledProjectDefaults();
		})

		this.useCharacterConfig(characterId);

		// Чистка мёртвых глобальных ключей: hero/camera конфиги читаются только
		// через character-scoped mainKey, а sahderMat — старая опечатка shaderMat.
		// SS напрямую, чтобы не задеть живые scoped-ключи через getStorageMainKey.
        ["confHero", "confCamera", "hero_confModel", "hero_light_param", "sahderMat", "-visual_chunk_runtime"]
            .forEach((key) => SS.Set(key, null, this.mainKey));

		options.dirLight = this.Read("dirLight", options.dirLight, true);
		options.dirLight2 = this.Read("dirLight2", options.dirLight2, true);
		options.dirLight3 = this.Read("dirLight3", options.dirLight3, true);
		options.dirLight4 = this.Read("dirLight4", options.dirLight4, true);
		options.dirLight5 = this.Read("dirLight5", options.dirLight5, true);

		// options.shaderMat = this.Set("shaderMat", options.shaderMat);
		options.shaderMat = this.Read("shaderMat", options.shaderMat, true);
		// console.log('i',options.sahderMat)
		options.gui.registerPlugin({ plugins: plugins });
		// this.setTheme(false)
		return this;
	}

	static saveBase(guiRefresh = false) {
		super.saveBase(guiRefresh)

		this.Set("dirLight", options.dirLight);
		this.Set("dirLight2", options.dirLight2);
		this.Set("dirLight3", options.dirLight3);
		this.Set("dirLight4", options.dirLight4);
		this.Set("dirLight5", options.dirLight5);
		this.Set("shaderMat", options.shaderMat);
		// console.log('-sa', options.sahderMat)
	}

	static setTheme = (dark = false) => {
		var theme = options.base.theme.light;
		if (dark) theme = options.base.theme.dark;
		options.base.backColor = theme.bc;
		options.dirLight.color = theme.col[0];
		options.dirLight2.color = theme.col[1];
		options.dirLight3.color = theme.col[2];

	}
}

export { options }
