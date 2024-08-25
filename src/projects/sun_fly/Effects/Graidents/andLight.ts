import { DoubleSide, LineBasicMaterial, MeshBasicMaterial, MeshPhongMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import * as THREE from 'three';

const short_code = `
// #define ENVMAP_MODE_REFLECTION
// #define ENVMAP_MODE_REFRACTION

// #define ENVMAP_BLENDING_MULTIPLY
// #define ENVMAP_BLENDING_MIX

// #define USE_TRANSMISSION

// #define USE_ENVMAP

// #define ENVMAP_TYPE_CUBE
// #define ENVMAP_TYPE_CUBE_UV

// #define CUBEUV_TEXEL_WIDTH 1024.0
// #define CUBEUV_TEXEL_HEIGHT 1024.0
// #define CUBEUV_MAX_MIP 3.0

#define USE_MATCAP
#define USE_UV
// #define USE_LIGHTMAP
`;
export const meshphysical_vert = /* glsl */`
${short_code}
#define STANDARD

varying vec3 vViewPosition;

#ifdef USE_TRANSMISSION

	varying vec3 vWorldPosition;

#endif

#include <common>
#include <uv_pars_vertex>
#include <uv2_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
// varying vec2 vUv;
void main() {

	#include <uv_vertex>
	#include <uv2_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>

	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>

	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>

	vViewPosition = - mvPosition.xyz;

	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>

#ifdef USE_TRANSMISSION

	vWorldPosition = worldPosition.xyz;

#endif
// vUv = uv;
}
`;

export const meshphysical_frag = /* glsl */`

//############################
// varying vec2 vUv;

vec3 hsb2rgb(in vec3 c)
{
    vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    rgb = rgb * rgb * (3.0 - 2.0 * rgb);
    return c.z * mix(vec3(1.0), rgb, c.y);
}

uniform int typeColor;
uniform vec2 gradientStart;
uniform vec2 gradientEnd;

#define SIZE_COLORS 6
uniform vec4 colors[SIZE_COLORS];
uniform float colorsP[SIZE_COLORS];
uniform int colorsTS;

uniform bool linear;
uniform bool transparent;

float makeFactor(vec2 pos,vec2 start,vec2 end,bool line){
    vec2 direction = start - end ;
	  float factor= dot(pos - end, direction) / dot(direction, direction);
    if(line) return factor;

    float dist = distance(pos,start);
    factor = dist / length(end - start);
    return factor;
}


vec4 getGradientColor(float positionX) {
  // return vec4(1.-positionX,.0,.0,1.0);
  if (positionX < colorsP[0]) {
    return colors[0];
  } else if (positionX >= colorsP[colorsTS-1]) {
    return colors[colorsTS-1];
  } 
    // Находим ближайшие две точки градиента для текущей позиции вершины
    float currPos = colorsP[0];
    float nextPos= colorsP[1];
      
    vec4 currCol = colors[0];
    vec4 nextCol= colors[1];
      
    for (int j = 1; j < colorsTS; j++) {
      if (positionX >= colorsP[j]) {
      // if( j > colorsTS) break;
      //   currPos = 10000.;
      //   nextPos = 10000.;
      //   continue;
      // }

          int nextJ = j == colorsTS - 1 ? j : j + 1;

          currPos = colorsP[j];
          nextPos = colorsP[nextJ];
          
          currCol = colors[j];
          nextCol = colors[nextJ];
    }
    }
	  float t = (positionX - currPos) / (nextPos - currPos);

    // Интерполируем между двумя найденными точками градиента на основе текущей позиции вершины
    return mix(currCol, nextCol, t);
}


//############################
${short_code}
#define STANDARD

#ifdef PHYSICAL
	#define IOR
	#define SPECULAR
#endif

uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;

#ifdef IOR
	uniform float ior;
#endif

#ifdef SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;

	#ifdef USE_SPECULARINTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif

	#ifdef USE_SPECULARCOLORMAP
		uniform sampler2D specularColorMap;
	#endif
#endif

#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif

#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif

#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;

	#ifdef USE_SHEENCOLORMAP
		uniform sampler2D sheenColorMap;
	#endif

	#ifdef USE_SHEENROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif

varying vec3 vViewPosition;

#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <uv2_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <bsdfs>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>

vec4 applyGradient(){
    float factor = 0.0;
    float interpolationFactor = 0.0;

    if (typeColor == 1)
    {
        interpolationFactor = makeFactor(vUv, gradientStart, gradientEnd, true);
    }
    else if (typeColor == 2)
    {
        interpolationFactor = makeFactor(vUv, gradientStart, gradientEnd, false);
    }

    if(colorsTS <= 2){
        vec4 startColor = colors[0];
        vec4 endColor = colors[1];
        gl_FragColor = mix(startColor, endColor, interpolationFactor);
    }else{
        gl_FragColor = getGradientColor(interpolationFactor);
    }

    if(transparent) {
        gl_FragColor = vec4(gl_FragColor.rgb,0.1);
    }
    return gl_FragColor;
}

void main() {

	#include <clipping_planes_fragment>

	// vec4 diffuseColor = vec4( diffuse, opacity );

    vec4 diffuseColor = applyGradient();

	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;

	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>

	// accumulation
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>

	// modulation
	#include <aomap_fragment>

	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;

	#include <transmission_fragment>

	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;

	#ifdef USE_SHEEN

		// Sheen energy compensation approximation calculation can be found at the end of
		// https://drive.google.com/file/d/1T0D1VSyR4AllqIJTQAraEIzjlb5h4FKH/view?usp=sharing
		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );

		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecular;

	#endif

	#ifdef USE_CLEARCOAT

		float dotNVcc = saturate( dot( geometry.clearcoatNormal, geometry.viewDir ) );

		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );

		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + clearcoatSpecular * material.clearcoat;

	#endif

	#include <output_fragment>
	#include <tonemapping_fragment>
	#include <encodings_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>

}
`;


export function makeGradientAndLight() {

    return new ShaderMaterial({
        extensions: {
            // derivatives: true,
        },
        lights: true,

        defines: {
            STANDARD: '',
            PHYSICAL: '',
        },


        linewidth: 100,
        uniforms: {
            ...THREE.ShaderLib.physical.uniforms,

            colorsTS: { value: 0 },
            colors: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
            colorsP: { value: [0, 0, 0, 0, 0, 0] },

            gradientStart: { value: new Vector2() },
            gradientEnd: { value: new Vector2() },
            typeColor: { value: 0 },
            transparent: { value: false },

        },
        // vertexShader: require('./../Effects/LinearGraident/vertex.glsl'),
        // vertexShader: THREE.ShaderChunk.meshphysical_vert,
        vertexShader: meshphysical_vert,
        // fragmentShader: require('./../Effects/LinearGraident/fragment.glsl'),
        fragmentShader: meshphysical_frag,
        side: DoubleSide,

        transparent: true,
        // wireframe: true
    });
}