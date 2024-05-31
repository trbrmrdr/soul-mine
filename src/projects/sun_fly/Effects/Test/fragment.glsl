varying vec2 vUv;

vec3 hsb2rgb(in vec3 c)
{
    vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    rgb = rgb * rgb * (3.0 - 2.0 * rgb);
    return c.z * mix(vec3(1.0), rgb, c.y);
}

uniform int typeColor;
uniform vec2 gradientStart;

uniform vec4 startColor;
uniform vec2 gradientEnd;
uniform vec4 endColor;

uniform bool linear;

uniform vec3 color;

vec3 lightColor = vec3(1.0, 1.0, 1.0);
uniform vec3 lightDirection;

varying vec3 vNormal;

void main()
{
    float factor = 0.0;
#if 1
    // vec2 gradientEnd = vec2(0.5, 0.0);
    // vec2 gradientStart = vec2(0.5,1.0);

    float interpolationFactor = 0.0;

    if (typeColor == 0)
    {
        gl_FragColor = startColor;
        return;
    }

    if (typeColor == 1)
    {
        vec2 gradientDirection = gradientEnd - gradientStart;
        interpolationFactor = dot(vUv - gradientStart, gradientDirection) / dot(gradientDirection, gradientDirection);
    }
    else
    {
        vec2 toCenter = vUv - gradientStart;
        float dist = length(toCenter);
        interpolationFactor = dist / length(gradientEnd - gradientStart);
    }

    gl_FragColor = mix(startColor, endColor, interpolationFactor);

    // gl_FragColor = vec4(color.rgb, 1. - vUv.y);
    // gl_FragColor = color;

    // gl_FragColor = vec4(
    //     hsb2rgb(vec3(vUv.x,0.996,1.216)),
    //     color.a);
    return;
#endif

    vec3 norm = normalize(vNormal);

    float nDotL = clamp(dot(lightDirection, norm), 0.0, 1.0);

    // gl_FragColor = vec4(lightDirection, 1.);
    // return;
    vec3 diffuseColor = lightColor * nDotL * startColor.rgb;

    gl_FragColor = vec4(diffuseColor, 1.);
}
