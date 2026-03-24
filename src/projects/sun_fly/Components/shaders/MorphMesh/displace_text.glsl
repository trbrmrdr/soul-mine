uniform sampler2D uTexture_height;
uniform float uTexture_size;
uniform float uTexture_px;
uniform vec2 uTexture_offset;

uniform vec3 uDpos;

bool _flipY = false;

float get_one_pos(vec2 pos) {
    vec2 cord_in_texture = (pos + uTexture_offset
    + vec2(uTexture_size / 2., uTexture_size / 2.)) / (uTexture_size);

    if(_flipY) {
        cord_in_texture.y = 1. - cord_in_texture.y;
    }
    cord_in_texture = clamp(cord_in_texture, vec2(0.), vec2(1.));
    // В texture уже лежит нормализованная высота [0..1],
    // поэтому можем снова брать её одним texture fetch с linear filtering.
    return texture2D(uTexture_height, cord_in_texture).r * 2. * amplitude - amplitude;
}

float getPosInMesh(vec2 b_pos) {
    return get_one_pos(b_pos);
}

float sm_path(float pos, float d_pos /* = uTexture_size*0.5 */) {
    return fract((pos + d_pos) / uTexture_size) * uTexture_size - d_pos;
    // return fract(pos / uTexture_size )*uTexture_size;
}

vec2 sm_path(vec2 pos, vec2 d_pos/* = vec2(uTexture_size*0.5) */) {
    return vec2(sm_path(pos.x, d_pos.x), sm_path(pos.y, d_pos.y));
}
