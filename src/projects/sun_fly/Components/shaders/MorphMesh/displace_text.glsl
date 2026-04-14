uniform sampler2D uTexture_height;
uniform float uTexture_size;
uniform float uTexture_px;
uniform vec2 uTexture_offset;
uniform vec2 uMeshFieldOffset;

uniform vec3 uDpos;

bool _flipY = false;

float get_one_pos(vec2 pos) {
    vec2 fieldPos = pos + uMeshFieldOffset + uTexture_offset + vec2(uTexture_size * 0.5);
    float resolution = max(1.0, floor(1.0 / max(uTexture_px, 0.000001) + 0.5));
    float textureWidth = resolution + 1.0;
    vec2 gridPos = clamp(fieldPos / max(uTexture_size, 0.000001), vec2(0.0), vec2(1.0)) * resolution;
    vec2 cord_in_texture = (gridPos + vec2(0.5)) / textureWidth;

    // vec2 cord_in_texture = (pos + uMeshFieldOffset + uTexture_offset
    // + vec2(uTexture_size / 2., uTexture_size / 2.)) / (uTexture_size);
    if(_flipY) {
        cord_in_texture.y = 1. - cord_in_texture.y;
    }
    cord_in_texture = clamp(cord_in_texture, vec2(0.), vec2(1.));
    return texture2D(uTexture_height, cord_in_texture).r * 2. * amplitude - amplitude;
}

float getPosInMesh(vec2 b_pos) {
    return get_one_pos(b_pos);
}

float sm_path(float pos, float d_pos /* = uTexture_size*0.5 */) {
    float path_size = max(0.0001, abs(d_pos) * 2.0);
    return fract((pos + d_pos) / path_size) * path_size - d_pos;
    // return fract(pos / uTexture_size )*uTexture_size;
}

vec2 sm_path(vec2 pos, vec2 d_pos/* = vec2(uTexture_size*0.5) */) {
    return vec2(sm_path(pos.x, d_pos.x), sm_path(pos.y, d_pos.y));
}
