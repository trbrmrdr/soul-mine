uniform float uHeight;
uniform float uTimeStart_prc_dur;
uniform float uTimeStart_prc;
uniform float uTimeStart_prc_h;

uniform float uSize;
uniform float uProgressSpeed;
uniform float uPerlinFrequency;
uniform float uPerlinMultiplier;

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

void main() {
    vec3 tpos = position;

    vec4 modelPosition = modelMatrix * vec4(tpos, 1.0);

    vec2 dpos_mesh = dPosMap_time() * vec2(-1., 1.);
    vec2 tmp = sm_path(modelPosition.xz + dpos_mesh, vec2(uTexture_size * 0.5 - uDpos));
    modelPosition.x = tmp.x;
    modelPosition.z = tmp.y;
    float pos_in_mesh = getPosInMesh(modelPosition.xz);

    float top_pos = amplitude * 0.7;
    float top_pos_to = amplitude * 0.7;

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
    modelPosition.y += progress * uHeight;
    // modelPosition.x += perlin3d((modelPosition.xyz + vec3(0.0, - time * 0.01, 0.0)) * uPerlinFrequency) * uPerlinMultiplier;

    vec4 viewPosition = viewMatrix * modelPosition;
    gl_Position = projectionMatrix * viewPosition;

    vAlpha = smoothstep(0., 0.1, progress) * aAlpha;
    vAlpha = (1. - smoothstep(0.7, 1., progress)) * vAlpha;

    vec2 dPosMap_time = dPosMap_time();

    vec3 pos_star = getRandPos(-vec3(uTexture_size * 0.5, amplitude, uTexture_size * 0.5), vec3(uTexture_size * 0.5, amplitude, uTexture_size * 0.5), uTimeStart_prc) + vec3(dPosMap_time.x, 0, dPosMap_time.y);

    pos_star = uDpos_hero;

    float dist = distance(modelPosition.xyz, pos_star);

    float percent_cst = (time - uTimeStart_prc) / uTimeStart_prc_dur;
    float cur_pos = percent_cst * uTexture_size * 2.;
    float d_line = uTimeStart_prc_h;
    float fill = smoothstep(cur_pos - d_line, cur_pos, dist) - smoothstep(cur_pos, cur_pos + d_line, dist);
    // fill = percent_cst;
    vColor = mix(vec3(0.25, 0.17, 1.0), vec3(1.15, 0.57, .4), fill * 2.);

    gl_PointSize = (uSize + uSize * 2. * fill) * aSize;
    gl_PointSize *= (1.0 / -viewPosition.z);
}