uniform sampler2D uTexture_height;
uniform float uTexture_size;
uniform float uTexture_px;

uniform vec3 uDpos;

bool _flipY = true;
float get_one_pos(vec2 pos) {
    vec2 cord_in_texture = (pos
                // - vec2(uDpos.x, uDpos.z)
    + vec2(uTexture_size / 2., uTexture_size / 2.)) / (uTexture_size);

    if(_flipY) {
        cord_in_texture.y = 1. - cord_in_texture.y;
    }
    cord_in_texture = clamp(cord_in_texture, vec2(0.), vec2(1.));
    return texture2D(uTexture_height, cord_in_texture).b * 2. * amplitude - amplitude;
}

float getPosInMesh(vec2 b_pos) {
    // vec2 pos = b_pos;
    // return get_one_pos(pos);
    vec2 pos = (b_pos + vec2(uTexture_size / 2., uTexture_size / 2.)) / uTexture_size;

    if(_flipY){
        pos.y = 1. - pos.y;
    }
    pos = pos * uTexture_size - vec2(uTexture_size / 2., uTexture_size / 2.);

    return displace(vec3(pos.x, pos.y, 0.));

    float tl = get_one_pos(pos - vec2(uTexture_px*uTexture_size, .0));
    float tr = get_one_pos(pos + vec2(uTexture_px*uTexture_size, .0));

    float tt = get_one_pos(pos - vec2(.0, uTexture_px*uTexture_size));
    float tb = get_one_pos(pos + vec2(.0, uTexture_px*uTexture_size));

    float th = tl - (tr - tl) / 2.;
    // return th;
    float tv = tt - (tb - tt) / 2.;
    return th - (tv - th) / 2.;
}

float sm_path(float pos, float d_pos /* = uTexture_size*0.5 */) {
    return fract((pos + d_pos) / uTexture_size) * uTexture_size - d_pos;
    // return fract(pos / uTexture_size )*uTexture_size;
}

vec2 sm_path(vec2 pos, vec2 d_pos/* = vec2(uTexture_size*0.5) */) {
    return vec2(sm_path(pos.x, d_pos.x), sm_path(pos.y, d_pos.y));
}
