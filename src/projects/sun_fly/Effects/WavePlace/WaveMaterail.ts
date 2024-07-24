import * as THREE from 'three';
import { Color, Vector2, Vector3 } from 'three';
import { options } from '../../options';
import { monkeyPatch } from '../../../../helper/ShaderHelpers';



function makeShaderMat(offset) {

	return new THREE.ShaderMaterial({
		lights: true,
		side: THREE.DoubleSide,
		// wireframe: true,
		extensions: {
			derivatives: true,
		},

		defines: {
			STANDARD: '',
			PHYSICAL: '',
		},

		uniforms: {
			...THREE.ShaderLib.physical.uniforms,
			// ...controls.toUniforms,
			// ...controls.noise.toUniforms,
			diffuse: { value: new Color(options.shaderMat.diffuse) },
			roughness: { value: options.shaderMat.roughness },
			// roughness: { value: options.sahderMat.roughness },
			amplitude: { value: options.shaderMat.amplitude },
			frequency: { value: options.shaderMat.frequency },// { max: 2 }),
			speed: { value: options.shaderMat.speed },// { max: 2 }),
			speed2: { value: options.shaderMat.speed2 },// { max: 2 }),

			cameraDens: { value: options.shaderMat.cameraDens },
			cameraDensDepth: { value: options.shaderMat.cameraDensDepth },
			cameraDensSize: { value: options.shaderMat.cameraDensSize },
			cameraRad: { value: options.shaderMat.cameraRad },
			offset: { value: offset },
			cameraPos: { value: new Vector3() },
			time: { value: 0 },
		},


		vertexShader: monkeyPatch(THREE.ShaderChunk.meshphysical_vert, {
			header: `
		uniform float time;
		uniform float amplitude;
		uniform float speed;
		uniform float speed2;
		uniform float frequency;
		uniform float offset;

		uniform float cameraRad;
		uniform vec3 cameraPos;
		uniform float cameraDens;

		uniform float cameraDensDepth;
		uniform float cameraDensSize;
		
		${require('./noise.glsl')}
		
		// the function which defines the displacement
		float displace(vec3 point) {
			float speed2=time*speed2;
		  float noise_ret = noise(vec3(point.x * frequency+speed2, point.y * frequency, time * speed)) * amplitude;

		  vec2 dPos = point.xy - cameraPos.xy;
		  float length = length(dPos);
		  float factor = smoothstep(0. + cameraRad, 1., length) - 
		  					smoothstep(0. , 1. - cameraRad, length);

		 float depth =  cameraDensDepth;
		 float hS = noise_ret*cameraDensSize;
		 float hE = point.z*-cameraDensSize;
		 factor *= smoothstep(hS + depth, hE, cameraPos.z) - 
						smoothstep(hS, hE - depth, cameraPos.z);

		  return mix(noise_ret, cameraDens, factor ) ;
		
		//   return nois_ret;
		}
		
		// http://lolengine.net/blog/2013/09/21/picking-orthogonal-vector-combing-coconuts
		vec3 orthogonal(vec3 v) {
		  return normalize(abs(v.x) > abs(v.z) ? vec3(-v.y, v.x, 0.0)
		  : vec3(0.0, -v.z, v.y));
		}
	  `,
			// adapted from http://tonfilm.blogspot.com/2007/01/calculate-normals-in-shader.html
			main: `
		vec3 displacedPosition = position + normal * displace(position);
  
  
		float offset_old = ${offset};
		// uniform float offset;
		vec3 tangent = orthogonal(normal);
		vec3 bitangent = normalize(cross(normal, tangent));
		vec3 neighbour1 = position + tangent * offset;
		vec3 neighbour2 = position + bitangent * offset;
		vec3 displacedNeighbour1 = neighbour1 + normal * displace(neighbour1);
		vec3 displacedNeighbour2 = neighbour2 + normal * displace(neighbour2);
  
		// https://i.ya-webdesign.com/images/vector-normals-tangent-16.png
		vec3 displacedTangent = displacedNeighbour1 - displacedPosition;
		vec3 displacedBitangent = displacedNeighbour2 - displacedPosition;
  
		// https://upload.wikimedia.org/wikipedia/commons/d/d2/Right_hand_rule_cross_product.svg
		vec3 displacedNormal = normalize(cross(displacedTangent, displacedBitangent));
	  `,

			'#include <defaultnormal_vertex>': THREE.ShaderChunk.defaultnormal_vertex.replace(
				// transformedNormal will be used in the lighting calculations
				'vec3 transformedNormal = objectNormal;',
				`vec3 transformedNormal = displacedNormal;`
			),

			// transformed is the output position
			'#include <displacementmap_vertex>': `
		transformed = displacedPosition;
	  `,
		}),

		fragmentShader: THREE.ShaderChunk.meshphysical_frag,
	});
}


export { makeShaderMat }
