uniform sampler2D uTexture_height;
uniform float uTexture_amplitude;
uniform float uTexture_size;
uniform float uTexture_px;
uniform vec2 uTexture_offset;
uniform vec2 uTexture_ring_offset;
uniform float uTexture_window_chunks;
uniform float uTexture_chunk_resolution;
uniform vec2 uMeshFieldOffset;

uniform vec3 uDpos;

bool _flipY = false;

float get_analytic_pos(vec2 pos) {
    vec2 localXZ = pos + uMeshFieldOffset;
    return sampleWorldFieldAnalyticHeight(localXZ);
}

float get_one_pos(vec2 pos) {
    vec2 fieldPos = pos + uMeshFieldOffset + uTexture_offset + vec2(uTexture_size * 0.5);
    // Окно data-чанков публикуется раньше догоняющего height-atlas. Пока texture
    // отсутствует либо её прежнее окно не покрывает эту точку, нельзя clamp-ить
    // старый край или читать null sampler: это давало плоскость -amplitude.
    if(uTexture_size <= 0.0001
        || uTexture_px <= 0.0
        || any(lessThan(fieldPos, vec2(0.0)))
        || any(greaterThan(fieldPos, vec2(uTexture_size)))) {
        return get_analytic_pos(pos);
    }
    float windowChunks = max(1.0, floor(uTexture_window_chunks + 0.5));
    float physicalSlots = windowChunks + 1.0;
    float chunkResolution = max(1.0, floor(uTexture_chunk_resolution + 0.5));
    float logicalResolution = windowChunks * chunkResolution;
    float textureWidth = physicalSlots * (chunkResolution + 1.0);
    vec2 gridPos = clamp(fieldPos / max(uTexture_size, 0.000001), vec2(0.0), vec2(1.0)) * logicalResolution;
    vec2 logicalChunk = min(floor(gridPos / chunkResolution), vec2(windowChunks - 1.0));
    vec2 localGrid = gridPos - logicalChunk * chunkResolution;
    vec2 physicalChunk = mod(logicalChunk + uTexture_ring_offset, vec2(physicalSlots));
    vec2 physicalGrid = physicalChunk * (chunkResolution + 1.0) + localGrid;
    vec2 cord_in_texture = (physicalGrid + vec2(0.5)) / textureWidth;

    // vec2 cord_in_texture = (pos + uMeshFieldOffset + uTexture_offset
    // + vec2(uTexture_size / 2., uTexture_size / 2.)) / (uTexture_size);
    if(_flipY) {
        cord_in_texture.y = 1. - cord_in_texture.y;
    }
    cord_in_texture = clamp(cord_in_texture, vec2(0.), vec2(1.));
    return texture2D(uTexture_height, cord_in_texture).r * 2. * uTexture_amplitude
        - uTexture_amplitude;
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
