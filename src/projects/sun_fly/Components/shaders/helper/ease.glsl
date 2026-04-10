float saturate01(float x) {
    return clamp(x, 0.0, 1.0);
}

float easeOutSine(float x) {
    return sin((x * 3.14) / 2.);
}
float easeOutCubic(float x) {
    return 1. - pow(1. - x, 3.);
}

float easeOutCubic01(float x) {
    return easeOutCubic(saturate01(x));
}

float inverseEaseOutCubic01(float x) {
    x = saturate01(x);
    return 1.0 - pow(1.0 - x, 1.0 / 3.0);
}

float easeInOutSoft01(float x) {
    return smoothstep(0.0, 1.0, saturate01(x));
}

float easeInOutSine01(float x) {
    x = saturate01(x);
    return -(cos(3.14159265358979323846 * x) - 1.0) * 0.5;
}

float easeInSine(float x) {
    return 1. - cos((x * 3.14) / 2.);
}

vec4 easeOutSine(vec4 p) {
    return vec4(easeOutSine(p.x), easeOutSine(p.y), easeOutSine(p.z), easeOutSine(p.a));
}



float easeInOutQuad(float x) {
	return x < 0.5 ? 2. * x * x : 1. - pow(-2. * x + 2., 2.) / 2.;
}
float easeInQuad(float x) {
	return x * x;
}

float easeOutQuint(float x) {
	return 1. - pow(1. - x, 5.);
}
