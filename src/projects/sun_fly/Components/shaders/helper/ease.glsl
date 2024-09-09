float easeOutSine(float x) {
    return sin((x * 3.14) / 2.);
}
float easeOutCubic(float x) {
    return 1. - pow(1. - x, 3.);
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
