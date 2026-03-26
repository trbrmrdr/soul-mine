uniform float uHeight;
uniform float uTimeStart_prc_dur;
uniform float uTimeStart_prc;
uniform float uTimeStart_prc_h;

uniform float uSize;
uniform float uProgressSpeed;
uniform float uPerlinFrequency;
uniform float uPerlinMultiplier;
uniform bool uTypeBottom;
uniform vec2 uFlowOffset;
uniform float uParticleWindowSize;

uniform float uScaleHeight;

// attribute vec3 position; redifinition
attribute float aProgress;
attribute float aSize;
attribute float aAlpha;
attribute uint aId;

varying float vAlpha;
varying vec3 vColor;

uniform vec3 uDpos_hero;

 // Хеш-функция для генерации псевдослучайных чисел
float hash(float n) {
    return fract(sin(n) * 43758.5453123);
}

// Функция для генерации случайного числа на основе вектора и идентификатора
float rand(vec3 co, float id) {
    return hash(dot(co, vec3(12.9898, 78.233, 45.164)) + id);
}

// Функция для генерации случайного вектора vec3 в диапазоне от 'from' до 'to'
vec3 getRandPos(vec3 from, vec3 to, float id) {
    return mix(from, to, vec3(rand(from, id), rand(from + vec3(1.0), id), rand(from + vec3(2.0), id)));
}

vec3 hsb2rgb(vec3 c) {
    vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return c.z * mix(vec3(1.0), rgb, c.y);
}

void main() {
    vec3 tpos = position;
    float particleWindowSize = max(1.0, uParticleWindowSize);
    vec2 tmp = sm_path(tpos.xz + uFlowOffset, vec2(particleWindowSize * 0.5));
    tpos.x = tmp.x;
    tpos.z = tmp.y;

    vec4 modelPosition = modelMatrix * vec4(tpos, 1.0);
    float pos_in_mesh = getPosInMesh(tpos.xz);

    float top_pos = amplitude * 0.9;
    float top_pos_to = amplitude * 0.9;

    float d_pos_z = amplitude * 0.15;
    float pos_particle = fract(modelPosition.y) * amplitude * 2.5 - d_pos_z;
    modelPosition.y = pos_particle;

    float prc_msh = abs(amplitude - pos_in_mesh) / (amplitude * 2.);

    float height_prt = top_pos_to + d_pos_z;
    float prc_prt = abs(top_pos_to - pos_particle) / height_prt;

    if(pos_particle < top_pos_to) {

        // modelPosition.y =  top_pos;

        prc_prt = 1. - easeOutSine(prc_prt);
        // prc_msh =  easeOutSine(prc_msh);
        // prc_prt = 1. - prc_prt;

        // modelPosition.y =  top_pos_to - abs(amplitude+ top_pos_to - top_pos) * prc_prt;

        modelPosition.y = top_pos_to - height_prt * prc_msh * prc_prt;
        // modelPosition.y =  top_pos_to - height_prt * prc_msh;

        // modelPosition.y =  top_pos_to - abs(top_pos) * prc_msh;
            // modelPosition.y =  2. * prc;
            // modelPosition.y =  top_pos;
    // modelPosition.y =  .0;
    }

    // modelPosition.y = fract(modelPosition.y)*amplitude*3.;
    // modelPosition.y = top_pos + (top_af_pos - top_pos)*prc;

    float progress = mod(aProgress + time * uProgressSpeed * 100., 1.0);
    float ret_height = 1.0;
    if(uTypeBottom) {
        ret_height = 1. - easeOutCubic(1. - progress) * uHeight;
    } else {
        ret_height = easeOutSine(progress) * uHeight;
    }
    modelPosition.y += ret_height;
    // modelPosition.x += perlin3d((modelPosition.xyz + vec3(0.0, - time * 0.01, 0.0)) * uPerlinFrequency) * uPerlinMultiplier;

    vec4 viewPosition = viewMatrix * modelPosition;
    gl_Position = projectionMatrix * viewPosition;

    vAlpha = smoothstep(0., 0.1, progress) * aAlpha;
    vAlpha = (1. - smoothstep(0.7, 1., progress)) * vAlpha;

    vec2 dPosMap_time = dPosMap_time();

    vec3 pos_star = getRandPos(-vec3(particleWindowSize * 0.5, amplitude, particleWindowSize * 0.5), vec3(particleWindowSize * 0.5, amplitude, particleWindowSize * 0.5), uTimeStart_prc) + vec3(dPosMap_time.x, 0, dPosMap_time.y);

    pos_star = uDpos_hero;

    float dist = distance(modelPosition.xyz, pos_star);

    float percent_cst = (time - uTimeStart_prc) / uTimeStart_prc_dur;
    float cur_pos = percent_cst * particleWindowSize * 2.;
    float d_line = uTimeStart_prc_h;
    float fill = smoothstep(cur_pos - d_line, cur_pos, dist) - smoothstep(cur_pos, cur_pos + d_line, dist);
    // fill = percent_cst;
    vColor = mix(vec3(0.25, 0.17, 1.0), vec3(1.15, 0.57, .4), fill * 2.);

    gl_PointSize = (uSize + uSize * fill) * aSize * 20.;
    gl_PointSize *= (1.0 / -viewPosition.z);

    float scale2 = easeOutQuint(smoothstep(0., uScaleHeight, progress));
    // gl_PointSize *= (1. - min(1., scale2));
    gl_PointSize *= scale2;
    // vColor = hsb2rgb(vec3(normalize(viewPosition.z), sin(percent_cst) + 1., 1.));
}
