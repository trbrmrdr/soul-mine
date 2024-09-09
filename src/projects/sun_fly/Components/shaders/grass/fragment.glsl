precision mediump float;
uniform sampler2D map;
uniform sampler2D alphaMap;
varying vec2 vUv;
varying float frc;

uniform vec4 uColor_1;
uniform vec4 uColor_2;

void main() {
    // Get transparency information from alpha map
    float alpha = texture2D(alphaMap, vUv).r;
    if(alpha < 0.15) {
        discard;
    }
    //---------
    
    vec4 col = vec4(texture2D(map, vUv));
    // Add more green towards root
    // col = mix(vec4(0.0, 0.6, 0.0, 1.0), col, frc);
    col = mix(uColor_1, col, frc);
    // Add a shadow towards root
    // col = mix(vec4(0.0, 0.1, 0.0, 1.0), col, frc);
    // col = mix(uColor_2, col, frc);
    col = mix(uColor_2, col, frc);
    
    // col = 
    
    gl_FragColor = col*0.45;
}