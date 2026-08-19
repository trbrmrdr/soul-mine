precision highp float;

attribute vec3 position;
varying vec2 vCoordinates;

void main() {
    vCoordinates = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}
