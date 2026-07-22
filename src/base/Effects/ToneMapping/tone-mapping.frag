varying vec2 vUv;

uniform sampler2D tDiffuse;
uniform int uMode;

// three.js канонические tone-mapping функции (ACES/AgX/Neutral/Cineon/Reinhard) и
// объявление uniform float toneMappingExposure. Резолвится препроцессором three при
// компиляции ShaderMaterial, поэтому операторы всегда совпадают с движком.
#include <tonemapping_pars_fragment>

void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    vec3 color = texel.rgb;

    // Вход — линейный HDR (после bloom/streak). Выход тоже линейный:
    // sRGB-кодирование делает финальный OutputPass, поэтому здесь его нет.
    vec3 mapped;
    if (uMode == 1) {
        mapped = AgXToneMapping(color);
    } else if (uMode == 2) {
        mapped = ACESFilmicToneMapping(color);
    } else if (uMode == 3) {
        mapped = CineonToneMapping(color);
    } else if (uMode == 4) {
        mapped = ReinhardToneMapping(color);
    } else {
        mapped = NeutralToneMapping(color);
    }

    gl_FragColor = vec4(mapped, texel.a);
}
