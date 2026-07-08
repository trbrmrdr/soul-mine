import { Color, DoubleSide, Mesh, MeshBasicMaterial, MeshBasicMaterialParameters, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, Object3D, RepeatWrapping, SRGBColorSpace, Texture, Vector2, Vector3, Vector4 } from "three";
import * as THREE from 'three';
import { lerp } from "three/src/math/MathUtils";

export function hexWithAlphaToColor(hexWithAlpha) {
  // Извлекаем каналы цвета и альфа из hex строки
  const hex = hexWithAlpha.substring(0, 7);
  const alpha = parseInt(hexWithAlpha.substring(7, 9), 16) / 255.0;

  // Создаем объект Three.js Color с помощью извлеченных значений
  return new Color(hex).lerp(new Color(0xffffff), alpha);
}

const tmpRetColor = new Vector4();
export function hexToVec4Color(hexWithAlpha, _alpha = null): Vector4 {
  const hex = hexWithAlpha.substring(0, 7);
  let aplha_int_str = parseInt(hexWithAlpha.substring(7, 9), 16);
  if (!aplha_int_str) aplha_int_str = 255;
  const alpha = _alpha ? _alpha : aplha_int_str / 255.0;

  const color = new Color(hex);
  return tmpRetColor.set(color.r, color.g, color.b, alpha).clone();
}

export function setUniformV4Array(uniform, strsColor: string[]) {
  // var colors: Vector4[] = [];
  for (let i = 0; i < strsColor.length; ++i) {
    const color = hexToVec4Color(strsColor[i]).clone();
    // colors.push(color);
    uniform.value[i] = color;
  }
}

export function setUniformFloatArray(uniform, vals: number[], def = 100.) {
  vals.forEach((val, i) => {
    uniform.value[i] = val;
  })
  for (let i = vals.length - 1; i < uniform.value.lenght; ++i) {
    uniform.value[i] = def;
  }
}

export function setUniformV4(uniform, strColor: string) {
  var color = hexToVec4Color(strColor);
  uniform.value.set(color.x, color.y, color.z, color.w);
}

export function setUniformBool(uniform, value: boolean) {
  uniform.value = value;
}

export function setUniformV2(uniform, value: Vector2) {
  uniform.value.set(value.x, value.y);
}


export function vec2ToVec3(point: Vector2) {
  return new Vector3(point.x, point.y, 0);
}

export function VEC3(x = 0, y = 0, z = 0) { return new Vector3(x, y, z); }
export function VEC2(x = 0, y = 0) { return new Vector2(x, y); }
export function vec3ToVec2(point: Vector3) {
  return new Vector2(point.x, point.y);
}

export function objV3Get(pos: Object, def = new Vector3()) {
  if (!pos) return def;
  //@ts-ignore
  return new Vector3(pos.x, pos.y, pos.z);
}

export function objV3Set(pos: Object, point: Vector3) {
  //@ts-ignore
  pos.x = point.x;
  //@ts-ignore
  pos.y = point.y;
  //@ts-ignore
  pos.z = point.z;
}

export function Vector2Lerp(a: Vector2, b: Vector2, t: number) {
  return new Vector2(
    lerp(a.x, b.x, t),
    lerp(a.y, b.y, t));

}

//		https://thebookofshaders.com/09/
//		https://thebookofshaders.com/07/

export function PosInScreen(event, camera, distance) {
  var vec = new Vector3(); // create once and reuse
  var pos = new Vector3(); // create once and reuse

  vec.set(
    (event.clientX / window.innerWidth) * 2 - 1,
    - (event.clientY / window.innerHeight) * 2 + 1,
    0.5);



  vec.unproject(camera);

  vec.sub(camera.position).normalize();

  distance = distance || - camera.position.z / vec.z;

  pos.copy(camera.position).add(vec.multiplyScalar(distance));

  return pos;
}


const KHR_MATERIALS_PBR_SPEC_GLOSS = "KHR_materials_pbrSpecularGlossiness";

export type KHRMaterialProfileName = "default" | "kingfisher" | "whale" | "sparrow" | "platypus" | "cheetah";

type KHRMaterialRuleOverrides = {
  color?: Color | string | number | [number, number, number];
  specularColor?: Color | string | number | [number, number, number];
  roughness?: number;
  metalness?: number;
  side?: number;
  opacity?: number;
  transparent?: boolean;
  alphaTest?: number;
  depthWrite?: boolean;
  specularIntensity?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
};

type KHRMaterialRule = {
  test: RegExp;
  overrides: KHRMaterialRuleOverrides;
};

type KHRMaterialProfileConfig = {
  excludeSame: boolean;
  rules: KHRMaterialRule[];
};

export type KHRMaterialPatchOptions = {
  profile?: KHRMaterialProfileName;
  excludeSame?: boolean;
};

const KHR_MATERIAL_PROFILE_CONFIG: Record<KHRMaterialProfileName, KHRMaterialProfileConfig> = {
  default: {
    excludeSame: false,
    rules: [],
  },
  kingfisher: {
    excludeSame: true,
    rules: [
      {
        test: /^kingf.*_eyes$/i,
        overrides: {
          color: [0.09, 0.085, 0.07],
          roughness: 0.16,
          specularColor: [1, 1, 1],
          specularIntensity: 0.95,
          clearcoat: 0.55,
          clearcoatRoughness: 0.06,
        },
      },
      {
        test: /kingf.*eyelens/i,
        overrides: {
          color: [1, 1, 1],
          opacity: 0.22,
          transparent: true,
          alphaTest: 0.0,
          depthWrite: false,
          roughness: 0.02,
          metalness: 0.0,
          specularColor: [1, 1, 1],
          specularIntensity: 1.0,
          transmission: 0.0,
          ior: 1.45,
          clearcoat: 1.0,
          clearcoatRoughness: 0.02,
        },
      },
      {
        test: /kingf.*feather/i,
        overrides: {
          roughness: 0.56,
          metalness: 0.0,
          alphaTest: 0.4,
          specularIntensity: 0.5,
        },
      },
    ],
  },
  whale: {
    excludeSame: false,
    rules: [
      {
        test: /^whale_/i,
        overrides: {
          // У исходника alphaMode=BLEND почти на всех материалах, из-за чего
          // для плотной геометрии возникают артефакты сортировки (выглядит как "изнанка").
          // Переводим в cutout-режим: это универсальнее и стабильнее для таких atlas-текстур.
          transparent: false,
          alphaTest: 0.5,
          depthWrite: true,
          side: DoubleSide,
        },
      },
      {
        test: /^whale_eyeballs$/i,
        overrides: {
          // Глаза делаем плотнее и читаемее, без серого полупрозрачного слоя.
          alphaTest: 0.0,
          transparent: false,
          depthWrite: true,
          roughness: 0.25,
          metalness: 0.0,
          side: DoubleSide,
        },
      },
    ],
  },
  sparrow: {
    excludeSame: false,
    rules: [],
  },
  platypus: {
    excludeSame: false,
    rules: [],
  },
  cheetah: {
    excludeSame: false,
    rules: [],
  },
};

function toRuleColor(val: any): Color | null {
  if (val instanceof Color) return val.clone();
  if (Array.isArray(val) && val.length >= 3) {
    return new Color(val[0], val[1], val[2]);
  }
  if (typeof val === "string" || typeof val === "number") {
    return new Color(val as any);
  }
  return null;
}

function applyRuleOverrides(target: any, overrides: KHRMaterialRuleOverrides, safeAssign = false) {
  const color = toRuleColor(overrides.color);
  if (color) {
    if (!safeAssign || "color" in target) target.color = color;
  }

  const specularColor = toRuleColor(overrides.specularColor);
  if (specularColor) {
    if (!safeAssign || "specularColor" in target) target.specularColor = specularColor;
  }

  Object.keys(overrides).forEach((key) => {
    if (key === "color" || key === "specularColor") return;
    const value = (overrides as any)[key];
    if (typeof value === "undefined") return;
    if (safeAssign && !(key in target)) return;
    target[key] = value;
  });
}

function applyProfileRules(target: any, materialName: string, profileName: KHRMaterialProfileName, safeAssign = false): number {
  const profile = KHR_MATERIAL_PROFILE_CONFIG[profileName] || KHR_MATERIAL_PROFILE_CONFIG.default;
  if (!materialName) return 0;
  let applied = 0;
  profile.rules.forEach((rule) => {
    if (!rule.test.test(materialName)) return;
    applyRuleOverrides(target, rule.overrides, safeAssign);
    applied++;
  });
  return applied;
}

function configureAnimalTexture(texture: Texture | null, color = false): Texture | null {
  if (!texture) return null;
  texture.flipY = false;
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

type AnimalDetailOverlayOptions = {
  strength?: number;
  alphaStrength?: number;
  alphaFloor?: number;
  alphaCeil?: number;
  darken?: number;
  brighten?: number;
  invert?: boolean;
  repeat?: [number, number];
  cutout?: boolean;
  cutoutThreshold?: number;
  alphaMapFromTextureAlpha?: boolean;
};

function applyAnimalDetailOverlay(
  material: any,
  overlayMap: Texture | null,
  key: string,
  options: AnimalDetailOverlayOptions = {},
) {
  if (!material || !overlayMap) return;

  const strength = options.strength ?? 0.45;
  const alphaStrength = options.alphaStrength ?? 0.0;
  const alphaFloor = options.alphaFloor ?? 0.05;
  const alphaCeil = options.alphaCeil ?? 0.85;
  const darken = options.darken ?? 0.22;
  const brighten = options.brighten ?? 0.48;
  const invert = options.invert === true ? 1.0 : 0.0;
  const repeat = options.repeat || [1, 1];
  const cutout = options.cutout === true ? 1.0 : 0.0;
  const cutoutThreshold = options.cutoutThreshold ?? 0.18;
  const alphaMapFromTextureAlpha = options.alphaMapFromTextureAlpha === true;
  const patchKey = `${key}:${strength}:${alphaStrength}:${alphaFloor}:${alphaCeil}:${darken}:${brighten}:${invert}:${repeat[0]}:${repeat[1]}:${cutout}:${cutoutThreshold}:${alphaMapFromTextureAlpha}`;

  material.userData = material.userData || {};
  if (material.userData.animalDetailOverlayKey === patchKey) {
    return;
  }
  if (material.userData.animalDetailOverlayApplied) {
    material.needsUpdate = true;
    return;
  }

  const previousOnBeforeCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey;

  overlayMap.wrapS = RepeatWrapping;
  overlayMap.wrapT = RepeatWrapping;
  overlayMap.needsUpdate = true;

  material.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.animalDetailMap = { value: overlayMap };
    shader.uniforms.animalDetailStrength = { value: strength };
    shader.uniforms.animalDetailAlphaStrength = { value: alphaStrength };
    shader.uniforms.animalDetailAlphaFloor = { value: alphaFloor };
    shader.uniforms.animalDetailAlphaCeil = { value: alphaCeil };
    shader.uniforms.animalDetailDarken = { value: darken };
    shader.uniforms.animalDetailBrighten = { value: brighten };
    shader.uniforms.animalDetailInvert = { value: invert };
    shader.uniforms.animalDetailRepeat = { value: new Vector2(repeat[0], repeat[1]) };
    shader.uniforms.animalDetailCutout = { value: cutout };
    shader.uniforms.animalDetailCutoutThreshold = { value: cutoutThreshold };

    shader.fragmentShader = shader.fragmentShader.replace(
      `#include <map_pars_fragment>`,
      `
      #include <map_pars_fragment>
      uniform sampler2D animalDetailMap;
      uniform float animalDetailStrength;
      uniform float animalDetailAlphaStrength;
      uniform float animalDetailAlphaFloor;
      uniform float animalDetailAlphaCeil;
      uniform float animalDetailDarken;
      uniform float animalDetailBrighten;
      uniform float animalDetailInvert;
      uniform vec2 animalDetailRepeat;
      uniform float animalDetailCutout;
      uniform float animalDetailCutoutThreshold;
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      `#include <map_fragment>`,
      `
      #include <map_fragment>
      #ifdef USE_MAP
        vec4 animalDetailTexel = texture2D( animalDetailMap, fract(vMapUv * animalDetailRepeat) );
        float animalDetailLuma = dot(animalDetailTexel.rgb, vec3(0.299, 0.587, 0.114));
        float animalDetailSource = mix(max(animalDetailLuma, animalDetailTexel.a), 1.0 - animalDetailLuma, animalDetailInvert);
        float animalDetailMask = max(animalDetailSource, animalDetailTexel.a * (1.0 - animalDetailInvert));
        float animalDetailLine = smoothstep(animalDetailAlphaFloor, animalDetailAlphaCeil, animalDetailMask);
        if (animalDetailCutout > 0.5 && animalDetailLine < animalDetailCutoutThreshold) discard;
        float animalDetailShade = mix(1.0 - animalDetailDarken, 1.0 + animalDetailBrighten, animalDetailLine);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * animalDetailShade, animalDetailStrength);
        diffuseColor.a *= mix(1.0, animalDetailLine, animalDetailAlphaStrength);
      #endif
      `
    );

    if (alphaMapFromTextureAlpha) {
      shader.fragmentShader = shader.fragmentShader.replace(
        `#include <alphamap_fragment>`,
        `
        #ifdef USE_ALPHAMAP
          diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).a;
        #endif
        `
      );
    }

    if (typeof previousOnBeforeCompile === "function") {
      previousOnBeforeCompile(shader, renderer);
    }
  };

  material.customProgramCacheKey = () => {
    const base = typeof previousCacheKey === "function" ? previousCacheKey.call(material) : "";
    return `${base}|animal-detail:${patchKey}`;
  };
  material.userData.animalDetailOverlayApplied = true;
  material.userData.animalDetailOverlayKey = patchKey;
  material.needsUpdate = true;
}

function applyCheetahProceduralFur(material: any) {
  if (!material) return;

  material.userData = material.userData || {};
  if (material.userData.cheetahProceduralFurApplied) return;

  const previousOnBeforeCompile = material.onBeforeCompile;
  const previousCacheKey = material.customProgramCacheKey;

  material.onBeforeCompile = (shader, renderer) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      `#include <map_fragment>`,
      `
      #include <map_fragment>
      #ifdef USE_MAP
        vec2 cheetahFurUv = vMapUv;
        float cheetahFurWobble = sin(cheetahFurUv.y * 92.0 + sin(cheetahFurUv.x * 31.0) * 2.2) * 0.018;
        float cheetahFurColumn = fract((cheetahFurUv.x + cheetahFurWobble) * 76.0);
        float cheetahFurLine = 1.0 - smoothstep(0.035, 0.18, abs(cheetahFurColumn - 0.5));
        float cheetahFurBreak = fract(sin(dot(floor(cheetahFurUv * vec2(120.0, 180.0)), vec2(12.9898, 78.233))) * 43758.5453);
        float cheetahFurLength = smoothstep(0.12, 0.86, cheetahFurBreak);
        float cheetahFurVeil = smoothstep(0.36, 0.78, sin(cheetahFurUv.y * 420.0 + cheetahFurUv.x * 18.0) * 0.5 + 0.5);
        float cheetahFurMask = max(cheetahFurLine * cheetahFurLength, cheetahFurVeil * 0.18);

        diffuseColor.rgb *= mix(1.18, 0.48, cheetahFurLine);
        diffuseColor.a *= clamp(cheetahFurMask * 0.72, 0.035, 0.62);
        if (diffuseColor.a < 0.045) discard;
      #endif
      `
    );

    if (typeof previousOnBeforeCompile === "function") {
      previousOnBeforeCompile(shader, renderer);
    }
  };

  material.customProgramCacheKey = () => {
    const base = typeof previousCacheKey === "function" ? previousCacheKey.call(material) : "";
    return `${base}|cheetah-procedural-fur-v1`;
  };
  material.userData.cheetahProceduralFurApplied = true;
  material.needsUpdate = true;
}

function applyAnimalMaterialProfiles(
  scene: Object3D,
  profileName: KHRMaterialProfileName,
  basePath: string,
  addTexture?: (key: string, path?: string) => Texture | null,
) {
  if (!addTexture) return 0;
  if (profileName !== "sparrow" && profileName !== "platypus" && profileName !== "cheetah") return 0;

  const tex = (uri: string, color = false) => {
    return configureAnimalTexture(addTexture(uri, `${basePath}${uri}`), color);
  };

  let patched = 0;
  const assign = (object: any, material: MeshPhysicalMaterial) => {
    if (!object?.isMesh) return;
    object.material = material;
    object.castShadow = true;
    object.receiveShadow = true;
    patched++;
  };
  const tuneExisting = (object: any, tune: (material: any) => void) => {
    if (!object?.isMesh || !object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => {
      tune(material);
      material.side = DoubleSide;
      material.needsUpdate = true;
    });
    object.castShadow = true;
    object.receiveShadow = true;
    patched++;
  };

  if (profileName === "sparrow") {
    const featherAlpha = tex("89b17bf3d6db4409890e7d6c7b06bb55_A_UV2_TreeSparrow_subsur.png");
    const featherNormal = tex("5b8932fb560a4674bb04d9f34b58b167_N_UV2_TreeSparrow_normal.png");

    scene.traverse((object: any) => {
      const name = `${object?.name || ""}`.toLowerCase();
      if (!object?.isMesh) return;
      if (/cylinder|plane/.test(name)) {
        object.visible = false;
        return;
      }
      if (/eyelens/.test(name)) {
        return tuneExisting(object, (material) => {
          material.transparent = true;
          material.opacity = 0.22;
          material.depthWrite = false;
          material.roughness = 0.02;
          material.metalness = 0;
        });
      }
      if (/feather|fur|wings/.test(name)) {
        return tuneExisting(object, (material) => {
          // У Sparrow цвет перьев уже лежит в baseColor atlas.
          // A_UV2_subsur используем только как cutout/micro-feather mask, не как цвет.
          material.alphaMap = featherAlpha || material.alphaMap || null;
          material.normalMap = featherNormal || material.normalMap || null;
          material.transparent = false;
          material.alphaTest = 0.08;
          material.depthWrite = true;
          material.roughness = 0.88;
          material.metalness = 0;
          if ("specularIntensity" in material) material.specularIntensity = 0.2;
          applyAnimalDetailOverlay(material, featherAlpha || featherNormal, "sparrow-feather", {
            strength: 0.32,
            alphaStrength: 0.18,
            alphaFloor: 0.12,
            alphaCeil: 0.82,
            darken: 0.16,
            brighten: 0.28,
          });
        });
      }
      tuneExisting(object, (material) => {
        material.transparent = false;
        material.alphaTest = 0;
        material.depthWrite = true;
        material.roughness = /eyes/.test(name) ? 0.24 : 0.72;
        material.metalness = 0;
      });
    });
  }

  if (profileName === "platypus") {
    const diff = tex("188cb3be773748c7beb837682a9616e5_RGB_UV1_Platypus_diff.png", true);
    const bump = tex("0cb45b3cc8ea422a860b6cc9327a7853_R_UV1_Platypus_bump.png");
    const spec = tex("3dfe60deade74d9ea938ffe677e94903_RGB_UV1_Platypus_spec.png");
    const sheen = tex("59fca56951e3485a8e041cecff0423d2_RGB_Uv2_Platypus_sheen.png", true);
    const furMask = tex("70e7793585174ed0a9d85654934da483_A_Uv2_Platypus_bump.png");

    const body = new MeshPhysicalMaterial({
      name: "runtime_platypus_body",
      side: DoubleSide,
      map: diff,
      normalMap: bump,
      roughnessMap: bump,
      specularColorMap: spec,
      roughness: 0.68,
      metalness: 0,
      specularIntensity: 0.34,
    });
    const fur = new MeshPhysicalMaterial({
      name: "runtime_platypus_fur",
      side: DoubleSide,
      map: diff,
      normalMap: bump,
      roughnessMap: sheen || bump,
      alphaMap: furMask,
      specularColorMap: spec,
      sheenColorMap: sheen,
      transparent: false,
      alphaTest: 0.28,
      depthWrite: true,
      roughness: 0.92,
      metalness: 0,
      specularIntensity: 0.18,
      sheen: 1.0,
      sheenRoughness: 0.72,
    } as any);
    applyAnimalDetailOverlay(fur, furMask || sheen, "platypus-fur", {
      strength: 0.72,
      alphaStrength: 0.62,
      alphaFloor: 0.04,
      alphaCeil: 0.72,
      darken: 0.34,
      brighten: 0.72,
    });
    const eye = new MeshPhysicalMaterial({
      name: "runtime_platypus_eye",
      side: DoubleSide,
      map: diff,
      roughness: 0.22,
      metalness: 0,
      specularIntensity: 0.75,
      clearcoat: 0.55,
      clearcoatRoughness: 0.1,
    } as any);

    scene.traverse((object: any) => {
      const name = `${object?.name || ""}`.toLowerCase();
      if (!object?.isMesh) return;
      if (/fur/.test(name)) return assign(object, fur);
      if (/eyeballs|eyes/.test(name)) return assign(object, eye);
      assign(object, body);
    });
  }

  if (profileName === "cheetah") {
    const diff = tex("24584539b30a4af3bddcc4823ffa3de3_RGB_uv1_Cheetah_diff.png", true);
    const bodyBump = tex("b1ca565ba1964b64886bbbcb0ce2e205_R_uv1_Cheetah_bump.png");
    const furBump = tex("4620b94082854d33bcfa4884cd1b6af4_R_uv2_Cheetah_bump.png");
    const spec = tex("e8b847ddc0e6444aba02116e13089ee9_RGB_uv1_Cheetah_spec.png");

    const body = new MeshPhysicalMaterial({
      name: "runtime_cheetah_body",
      side: DoubleSide,
      map: diff,
      normalMap: bodyBump,
      roughnessMap: bodyBump,
      specularColorMap: spec,
      roughness: 0.82,
      metalness: 0,
      specularIntensity: 0.28,
    });
    const fur = new MeshPhysicalMaterial({
      name: "runtime_cheetah_fur",
      side: DoubleSide,
      map: diff,
      normalMap: furBump || bodyBump,
      roughnessMap: furBump || bodyBump,
      specularColorMap: spec,
      roughness: 0.94,
      metalness: 0,
      specularIntensity: 0.16,
      sheen: 0.65,
      sheenRoughness: 0.8,
      transparent: true,
      opacity: 0.82,
      alphaTest: 0.04,
      depthWrite: false,
    } as any);
    applyCheetahProceduralFur(fur);
    const eye = new MeshPhysicalMaterial({
      name: "runtime_cheetah_eye",
      side: DoubleSide,
      map: diff,
      normalMap: furBump || bodyBump,
      roughness: 0.2,
      metalness: 0,
      specularIntensity: 0.8,
      clearcoat: 0.75,
      clearcoatRoughness: 0.08,
    } as any);
    const lens = new MeshPhysicalMaterial({
      name: "runtime_cheetah_lens",
      color: new Color(1, 1, 1),
      side: DoubleSide,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      roughness: 0.02,
      metalness: 0,
      transmission: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
    } as any);

    scene.traverse((object: any) => {
      const name = `${object?.name || ""}`.toLowerCase();
      if (!object?.isMesh) return;
      if (/eyelens/.test(name)) return assign(object, lens);
      if (/eyes/.test(name)) return assign(object, eye);
      if (/fur/.test(name)) return assign(object, fur);
      assign(object, body);
    });
  }

  return patched;
}

export function apply_KHR_Material_GLTF(
  object_gltf: any,
  textures: {},
  addTexture?: (key: string, path?: string) => Texture | null,
  parameters?: MeshBasicMaterialParameters,
  options: KHRMaterialPatchOptions | boolean | "auto" = {}
) {
  const scene: Object3D | null = object_gltf?.scene || null;
  const json: any = object_gltf?.parser?.json;
  if (!scene || !json) return 0;

  const used: string[] = Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [];
  const required: string[] = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
  const hasSpecGloss = used.includes(KHR_MATERIALS_PBR_SPEC_GLOSS) || required.includes(KHR_MATERIALS_PBR_SPEC_GLOSS);

  const images: any[] = Array.isArray(json.images) ? json.images : [];
  const basePath = object_gltf?.parser?.options?.path || "";
  let profileName: KHRMaterialProfileName = "default";
  let overrideExcludeSame: boolean | null = null;

  // Legacy-режим: bool/"auto" и новый режим: объект с profile/override.
  if (typeof options === "boolean") {
    overrideExcludeSame = options;
  } else if (options && typeof options === "object" && options !== null) {
    if (options.profile) profileName = options.profile;
    if (typeof options.excludeSame === "boolean") {
      overrideExcludeSame = options.excludeSame;
    }
  }

  const profile = KHR_MATERIAL_PROFILE_CONFIG[profileName] || KHR_MATERIAL_PROFILE_CONFIG.default;
  const resolvedExcludeSame = typeof overrideExcludeSame === "boolean" ? overrideExcludeSame : profile.excludeSame;

  if (addTexture) {
    images.forEach((imageDef) => {
      const uri = imageDef?.uri;
      if (!uri || typeof uri !== "string") return;
      addTexture(uri, basePath + uri);
    });
  }

  const keyData = { ...json, __basePath: basePath };
  let patchedMaterials = 0;
  scene.traverse((object) => {
    //@ts-ignore
    const material = object?.material as MeshStandardMaterial;
    if (!material) return;

    const materialName = `${(material as any).name || ""}`;
    const ext = material?.userData?.gltfExtensions?.KHR_materials_pbrSpecularGlossiness;

    if (hasSpecGloss && ext) {
      apply_KHR_Material(object, keyData, textures, parameters, resolvedExcludeSame, profileName);
      patchedMaterials++;
      return;
    }

    const appliedRules = applyProfileRules(material as any, materialName, profileName, true);
    if (appliedRules > 0) {
      material.needsUpdate = true;
      patchedMaterials++;
    }
  });

  patchedMaterials += applyAnimalMaterialProfiles(scene, profileName, basePath, addTexture);

  return patchedMaterials;
}


export function apply_KHR_Material(
  object: Object3D,
  key_texture: {},
  textures: {},
  parameters?: MeshBasicMaterialParameters,
  exclude_same = false,
  profileName: KHRMaterialProfileName = "default"
) {
  const extraParams = parameters || {};

  const keyData: any = key_texture || {};
  const gltfImages: any[] = Array.isArray(keyData) ? keyData : (Array.isArray(keyData.images) ? keyData.images : []);
  const gltfTextures: any[] | null = Array.isArray(keyData?.textures) ? keyData.textures : null;
  const gltfMaterials: any[] = Array.isArray(keyData?.materials) ? keyData.materials : [];
  const basePath: string = typeof keyData?.__basePath === "string" ? keyData.__basePath : "";

  const markTextureNeedsUpdate = (texture: Texture | null) => {
    if (!texture) return;
    const image: any = (texture as any).image;
    if (!image || image.data || image.width || image.videoWidth || image.complete) {
      texture.needsUpdate = true;
    }
  };

  const configureDataTexture = (texture: Texture | null) => {
    if (!texture) return texture;
    texture.colorSpace = NoColorSpace;
    return texture;
  };

  const applyTexCoord = (texture: Texture | null, texCoord: any): Texture | null => {
    if (!texture) return null;
    if (texture.flipY !== false) {
      texture.flipY = false;
      markTextureNeedsUpdate(texture);
    }
    if (typeof texCoord !== "number") return texture;

    const targetChannel = Math.max(0, Math.min(3, texCoord | 0));
    const currentChannel = typeof (texture as any).channel === "number" ? (texture as any).channel : 0;
    if (currentChannel === targetChannel) return texture;

    const clone = texture.clone();
    clone.flipY = false;
    (clone as any).channel = targetChannel;
    markTextureNeedsUpdate(clone);
    return clone;
  };

  const resolveImageIndex = (textureIndex: number) => {
    if (gltfTextures && gltfTextures[textureIndex] && typeof gltfTextures[textureIndex].source === "number") {
      return gltfTextures[textureIndex].source;
    }
    return textureIndex;
  };

  const resolveTexture = (textureRef: any, fallback: Texture | null = null): Texture | null => {
    let ret: Texture | null = null;

    if (textureRef && typeof textureRef.index === "number") {
      const imageIndex = resolveImageIndex(textureRef.index);
      const imageDef = gltfImages[imageIndex];
      const uri = imageDef?.uri;
      const fullPathKey = basePath && uri ? `${basePath}${uri}` : null;
      if (fullPathKey && (textures as any)[fullPathKey]) {
        ret = (textures as any)[fullPathKey] as Texture;
      } else if (uri && (textures as any)[uri]) {
        ret = (textures as any)[uri] as Texture;
      }
    }

    if (!ret) ret = fallback;
    return applyTexCoord(ret, textureRef?.texCoord);
  };

  const getFallbackTexture = (index: number, texCoord = 0): Texture | null => {
    return resolveTexture({ index, texCoord }, null);
  };

  //@ts-ignore
  const material = object?.material as MeshStandardMaterial;
  if (!material) return;

  //@ts-ignore
  const mesh = object.isMesh ? object as Mesh : null;
  const ext = material?.userData?.gltfExtensions?.KHR_materials_pbrSpecularGlossiness;

  if (ext) {
    const diffuseFactor = Array.isArray(ext.diffuseFactor) ? ext.diffuseFactor : [1, 1, 1, 1];
    const specularFactor = Array.isArray(ext.specularFactor) ? ext.specularFactor : [1, 1, 1];
    const glossinessFactor = typeof ext.glossinessFactor === "number" ? ext.glossinessFactor : 1.0;
    const materialName = `${(material as any).name || ""}`;
    const materialDef = gltfMaterials.find((item) => item?.name === materialName) || null;

    const diffuseMap = resolveTexture(ext.diffuseTexture, material.map as Texture);
    const specGlossMap = configureDataTexture(resolveTexture(ext.specularGlossinessTexture, null));
    const normalMap = configureDataTexture(resolveTexture(materialDef?.normalTexture, material.normalMap || null));
    const fallbackColorMap = getFallbackTexture(0, 0);
    const fallbackAlphaMap = getFallbackTexture(1, 0);

    let colorMap = diffuseMap;
    let alphaMap: Texture | null = null;

    // glTF alpha-режим задается alphaMode/alphaCutoff и уже отражён в material.transparent/alphaTest.
    const isMaskMode = typeof material.alphaTest === "number" && material.alphaTest > 0;
    const isBlendMode = material.transparent === true && !isMaskMode;
    const baseAlpha = typeof diffuseFactor[3] === "number" ? diffuseFactor[3] : 1.0;
    const opacity = (typeof material.opacity === "number" ? material.opacity : 1.0) * baseAlpha;

    // Режим совместимости со старыми моделями:
    // когда diffuse совпадает с "alpha-атласом", берём цвет из fallback-диффуза (index 0),
    // а альфу из fallback-alpha (index 1) по отдельному UV.
    if (exclude_same && colorMap && fallbackAlphaMap && colorMap === fallbackAlphaMap && fallbackColorMap) {
      colorMap = fallbackColorMap;

      const hasUv1 = !!(mesh as any)?.geometry?.attributes?.uv1;
      const hasUv2 = !!(mesh as any)?.geometry?.attributes?.uv2;
      const alphaTexCoord = (hasUv1 && hasUv2) ? 1 : 0;
      alphaMap = applyTexCoord(fallbackAlphaMap, alphaTexCoord);
    }

    if (!alphaMap && (isMaskMode || isBlendMode) && colorMap && colorMap !== diffuseMap && diffuseMap) {
      alphaMap = diffuseMap;
    }

    if (colorMap && colorMap.colorSpace !== SRGBColorSpace) {
      colorMap.colorSpace = SRGBColorSpace;
      markTextureNeedsUpdate(colorMap);
    }

    if (alphaMap) {
      alphaMap.colorSpace = NoColorSpace;
      if (alphaMap.flipY !== false) {
        alphaMap.flipY = false;
        markTextureNeedsUpdate(alphaMap);
      }
    }

    const newParam: THREE.MeshPhysicalMaterialParameters = {
      name: materialName,
      blending: material.blending,
      side: material.side,
      depthTest: material.depthTest,
      depthWrite: material.depthWrite,
      color: new Color().fromArray(diffuseFactor),
      map: colorMap,
      emissive: material.emissive?.clone?.() || new Color(0, 0, 0),
      emissiveMap: material.emissiveMap,
      emissiveIntensity: material.emissiveIntensity,
      normalMap: normalMap,
      normalScale: material.normalScale?.clone?.(),
      roughness: 1.0 - glossinessFactor,
      metalness: 0.0,
      specularColor: new Color().fromArray(specularFactor),
      opacity: opacity,
      alphaTest: 0.0,
      transparent: false,
      alphaMap: alphaMap,
      roughnessMap: specGlossMap || null,
      specularColorMap: specGlossMap || null,
    };

    applyProfileRules(newParam, materialName, profileName);

    Object.assign(newParam, extraParams);

    // Принудительно фиксируем корректное поведение прозрачности по glTF,
    // чтобы внешние overrides не ломали MASK/BLEND.
    if (isMaskMode) {
      newParam.transparent = false;
      newParam.alphaTest = material.alphaTest;
      newParam.depthWrite = true;
    } else if (isBlendMode) {
      newParam.transparent = true;
      newParam.alphaTest = 0;
      newParam.depthWrite = false;
    } else {
      newParam.transparent = false;
      newParam.alphaTest = 0;
      newParam.depthWrite = true;
    }

    const userOnBeforeCompile = (extraParams as any).onBeforeCompile;
    const needShaderPatch = !!specGlossMap || !!alphaMap;

    if (needShaderPatch) {
      (newParam as any).onBeforeCompile = (shader, renderer) => {
        shader.uniforms.glossinessFactor = { value: glossinessFactor };

        shader.fragmentShader = shader.fragmentShader.replace(
          `#include <roughnessmap_pars_fragment>`,
          `
          #include <roughnessmap_pars_fragment>
          uniform float glossinessFactor;
          `
        );

        if (alphaMap) {
          shader.fragmentShader = shader.fragmentShader.replace(
            `#include <alphamap_fragment>`,
            `
            #ifdef USE_ALPHAMAP
              diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).a;
            #endif
            `
          );
        }

        shader.fragmentShader = shader.fragmentShader.replace(
          `#include <roughnessmap_fragment>`,
          `
          float roughnessFactor = roughness;

          #ifdef USE_ROUGHNESSMAP
            vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
            roughnessFactor = 1.0 - ( texelRoughness.a * glossinessFactor );
          #else
            roughnessFactor = 1.0 - glossinessFactor;
          #endif
          `
        );

        if (typeof userOnBeforeCompile === "function") {
          userOnBeforeCompile(shader, renderer);
        }
      };
    }

    const newMaterial = new MeshPhysicalMaterial(newParam);
    //@ts-ignore
    object.material = newMaterial;
  } else {
    Object.keys(extraParams).forEach(key => {
      try {
        (material as any)[key] = (extraParams as any)[key];
      } catch (ex) {
      }
    });
    material.needsUpdate = true;
  }
}
