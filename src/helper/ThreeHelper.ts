import { Color, DoubleSide, Mesh, MeshBasicMaterial, MeshBasicMaterialParameters, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Texture, Vector2, Vector3, Vector4 } from "three";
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


export function apply_KHR_Material(object: Object3D, key_texture: {}, textures: {}, parameters?: MeshBasicMaterialParameters, exclude_same = false) {

  const getTxt = (check_index) => { if (check_index) { return textures[key_texture[check_index.index].uri] as Texture; } return null; }

  //@ts-ignore
  const material = object.material as MeshStandardMaterial
  if (!material) return;
  //@ts-ignore
  const mesh = object.isMesh ? object as Mesh : null
  var ext_KHR_materials_pbrSpecularGlossiness = material?.userData?.gltfExtensions?.KHR_materials_pbrSpecularGlossiness

  if (ext_KHR_materials_pbrSpecularGlossiness) {
    // console.log(mesh, ext_KHR_materials_pbrSpecularGlossiness, material)
    //@ts-ignore
    /* if (object.geometry?.attributes.uv1 || object.geometry?.attributes.uv2 || ext_KHR_materials_pbrSpecularGlossiness) {
      console.log({
        name: object.name,
        //@ts-ignore
        uv1: object.geometry?.attributes.uv1,
        //@ts-ignore
        uv2: object.geometry?.attributes.uv2,
        ext: ext_KHR_materials_pbrSpecularGlossiness,
        normal: material.normalMap,
        alpha: material.alphaMap,
        map: material.map
   
      })
    } */

    const def_dif = getTxt({ index: 0 });
    const def_alpha = getTxt({ index: 1 });

    var map_difuse = material?.map || getTxt(ext_KHR_materials_pbrSpecularGlossiness?.diffuseTexture)
    var map_alpha = material?.alphaMap
    var spec_glos_text = getTxt(ext_KHR_materials_pbrSpecularGlossiness?.specularGlossinessTexture)
    var hasAlphaUv2 = false
    //@ts-ignore
    if (object.geometry?.attributes.uv2) {
      hasAlphaUv2 = true;
      map_difuse = map_difuse || def_dif
      map_alpha = map_alpha || def_alpha

      // console.log({
      //   name: object.name,
      //   //@ts-ignore
      //   uv1: object.geometry?.attributes.uv1,
      //   //@ts-ignore
      //   uv2: object.geometry?.attributes.uv2,
      //   ext: ext_KHR_materials_pbrSpecularGlossiness,
      //   normal: material.normalMap,

      //   alpha: map_alpha,
      //   map: map_difuse,
      // })
    }

    if (exclude_same && def_alpha === map_difuse) {
      // mesh.geometry.setAttribute('uv', mesh.geometry.attributes.uv1);
      map_difuse = def_dif;
      console.log('same alpha and difuse', mesh)
    }

    // try {
    //   if (object.name == "Object_591") {
    //     object.visible = false;
    //   }
    // } catch (ex) {
    //   console.log(ex)
    // }

    var transparent = (map_alpha || material?.transparent) ? true : false
    // console.log(object.name, ext_KHR_materials_pbrSpecularGlossiness, material.side, material.blending)
    // console.log(object.name, material.alphaTest, material.depthWrite, `-same ${transparent ? false : true}`, material.depthFunc,)

    var new_param: THREE.MeshPhysicalMaterialParameters = {
      blending: material.blending,

      color: new Color().fromArray(ext_KHR_materials_pbrSpecularGlossiness.diffuseFactor || [1, 1, 1]),
      map: map_difuse,

      emissive: new Color().fromArray(ext_KHR_materials_pbrSpecularGlossiness.emissiveFactor || [0, 0, 0]),
      emissiveMap: material.emissiveMap,

      roughness: 1.0 - (ext_KHR_materials_pbrSpecularGlossiness.glossinessFactor || 1.0),
      metalness: 0.01,

      normalMap: material.normalMap,
      transparent: transparent,

      alphaTest: material.alphaTest,
      //@ts-ignore
      transmission: parameters.transmission,
      //@ts-ignore
      sheen: parameters.sheen,
      //@ts-ignore
      sheenRoughness: parameters.sheenRoughness,
      // alphaMap: map_alpha,

      depthTest: true,
      depthWrite: transparent ? false : true,
      side: material.side,
    };

    mesh.renderOrder = transparent ? 0 : 1;
    // if (false) {

    if (ext_KHR_materials_pbrSpecularGlossiness.specularGlossinessTexture) {
      if (hasAlphaUv2) {
        mesh.geometry.setAttribute('uvAlpha', mesh.geometry.attributes.uv1.clone());
      }

      new_param['onBeforeCompile'] = (shader) => {

        shader.uniforms.specularFactor = { value: new Color().fromArray(ext_KHR_materials_pbrSpecularGlossiness.specularFactor || [1, 1, 1]) };
        shader.uniforms.specularGlossinessMap = { value: spec_glos_text };
        shader.uniforms.alphaMap = { value: map_alpha }

        shader.vertexShader = `
        attribute vec2 uvAlpha;

        varying vec2 vUv;
        varying vec2 vUvAlpha;

        ${shader.vertexShader}
        `.replace(
          `#include <uv_vertex>`,
          `
            vUv = uv; 
            vUvAlpha = uvAlpha;
            #include <uv_vertex>
            `
        );

        shader.fragmentShader = `
        uniform vec3 specularFactor;
        uniform sampler2D specularGlossinessMap;
        uniform sampler2D alphaMap;
        varying vec2 vUv;
        varying vec2 vUvAlpha;

        ${shader.fragmentShader}
    `.replace(
          `#include <lights_physical_fragment>`,
          `
        vec4 specularGlossinessColor = texture(specularGlossinessMap, vUv);
        float glossiness = specularGlossinessColor.a;
        vec3 specularColor = specularGlossinessColor.rgb * specularFactor;

        roughnessFactor = 1.0 - glossiness;
        diffuseColor.rgb = mix(diffuseColor.rgb, specularColor, glossiness);

        diffuseColor.a = texture(alphaMap, vUvAlpha).a;

        #include <lights_physical_fragment>
        `
        )
      }
    }
    const new_material = new MeshPhysicalMaterial(Object.assign(new_param, parameters));

    //@ts-ignore
    object.material = new_material;

    // mesh.geometry.computeVertexNormals()
    // mesh.geometry.computeBoundingBox()
    // mesh.geometry.computeBoundingSphere()
  } else {

    console.log(object.name, mesh, material)

    // material.depthTest = true;
    // material.depthWrite = transparent ? false : true;
    // mesh.renderOrder = transparent ? 1 : 0;

    Object.keys(parameters).forEach(key => {
      try {
        material[key] = parameters[key]
      } catch (ex) {

      }
    })
    material.needsUpdate = true;
  }


}