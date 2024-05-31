float displace(vec3 point)
{
    vec2 dPosMap = vec2(
        time * speed2 + elapsedS.x,
        time * speed + elapsedS.z);
    float noise_ret = noise(
                          vec3(
                              point.x * frequency + dPosMap.x,
                              point.y * frequency,
                              dPosMap.y)) *
                      amplitude;

    // noise_ret = -amplitude * sin(time + length(point.xy));

    // vec2 fakeUV = (point.xy + vec2(30.)) / 30.;
    // noise_ret = 1. / length(fakeUV) * amplitude;
    // point.z = 0.;
    
    // noise_ret =
    //     length(fract(time + point )) * amplitude;
    return noise_ret;

    vec2 dPos = point.xy - cameraPos.xy;

    float length = length(dPos);
    float factor = smoothstep(0. + cameraRad, 1., length) -
                   smoothstep(0., 1. - cameraRad, length);

    float depth = cameraDensDepth;
    float hS = noise_ret * cameraDensSize;
    float hE = point.z * -cameraDensSize;
    factor *= smoothstep(hS + depth, hE, cameraPos.z) -
              smoothstep(hS, hE - depth, cameraPos.z);

    return mix(noise_ret, cameraDens, factor);
}

// http://lolengine.net/blog/2013/09/21/picking-orthogonal-vector-combing-coconuts
vec3 orthogonal(vec3 v)
{
    return normalize(abs(v.x) > abs(v.z) ? vec3(-v.y, v.x, 0.0) : vec3(0.0, -v.z, v.y));
}
