
varying vec2 vUv;

#if 1
#define PI 3.14159265359

// alternate the direction of rotation along a checker pattern
#define CHECKERED

mat2 rot(float angle)
{
    return mat2(cos(angle), -sin(angle),
                sin(angle), cos(angle));
}

float checkersign(vec2 uv)
{
#ifdef CHECKERED
    uv = floor(uv);
    return sign(mod(uv.x + uv.y, 2.) - .5);
#else
    return 1.;
#endif
}

vec3 mod289(vec3 x)
{
    return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec4 mod289(vec4 x)
{
    return x - floor(x * (1.0 / 289.0)) * 289.0;
}

vec4 permute(vec4 x)
{
    return mod289(((x * 34.0) + 1.0) * x);
}

vec4 taylorInvSqrt(vec4 r)
{
    return 1.79284291400159 - 0.85373472095314 * r;
}

// https://github.com/ashima/webgl-noise/blob/master/src/noise3Dgrad.glsl
// modified to allow for rotation
float snoise(vec3 v, out vec3 gradient, float time)
{
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    // First corner
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    // Other corners
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    //   x0 = x0 - 0.0 + 0.0 * C.xxx;
    //   x1 = x0 - i1  + 1.0 * C.xxx;
    //   x2 = x0 - i2  + 2.0 * C.xxx;
    //   x3 = x0 - 1.0 + 3.0 * C.xxx;
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy; // 2.0*C.x = 1/3 = C.y
    vec3 x3 = x0 - D.yyy;      // -1.0+3.0*C.x = -0.5 = -D.y

    // Permutations
    i = mod289(i);
    vec4 p = permute(permute(permute(
                                 i.z + vec4(0.0, i1.z, i2.z, 1.0)) +
                             i.y + vec4(0.0, i1.y, i2.y, 1.0)) +
                     i.x + vec4(0.0, i1.x, i2.x, 1.0));

    // Gradients: 7x7 points over a square, mapped onto an octahedron.
    // The ring size 17*17 = 289 is close to a multiple of 49 (49*6 = 294)
    float n_ = 0.142857142857; // 1.0/7.0
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z); //  mod(p,7*7)

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_); // mod(j,N)

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    // vec4 s0 = vec4(lessThan(b0,0.0))*2.0 - 1.0;
    // vec4 s1 = vec4(lessThan(b1,0.0))*2.0 - 1.0;
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    // Normalise gradients
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    // add rotation
    x0.xy *= rot(time * checkersign(a0.xy));
    x1.xy *= rot(time * checkersign(a0.zw));
    x2.xy *= rot(time * checkersign(a1.xy));
    x3.xy *= rot(time * checkersign(a1.zw));

    // Mix final noise value
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    vec4 m2 = m * m;
    vec4 m4 = m2 * m2;
    vec4 pdotx = vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3));

    // Determine noise gradient
    vec4 temp = m2 * m * pdotx;
    gradient = -8.0 * (temp.x * x0 + temp.y * x1 + temp.z * x2 + temp.w * x3);
    gradient += m4.x * p0 + m4.y * p1 + m4.z * p2 + m4.w * p3;
    gradient *= 42.0;

    return 42.0 * dot(m4, pdotx);
}
#endif
// ##################

vec3 hsb2rgb(in vec3 c)
{
    vec3 rgb = clamp(abs(mod(c.x * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    rgb = rgb * rgb * (3.0 - 2.0 * rgb);
    return c.z * mix(vec3(1.0), rgb, c.y);
}

uniform int typeColor;
uniform vec2 gradientStart;
uniform vec2 gradientEnd;

#define SIZE_COLORS 6
uniform vec4 colors[SIZE_COLORS];
uniform float colorsP[SIZE_COLORS];
uniform int colorsTS;

uniform bool linear;
uniform float transparent;

float makeFactor(vec2 pos, vec2 start, vec2 end, bool line)
{
    vec2 direction = start - end;
    float factor = dot(pos - end, direction) / dot(direction, direction);
    if (line)
        return factor;

    float dist = distance(pos, start);
    factor = dist / length(end - start);
    return factor;
}

vec4 getGradientColor(float positionX)
{
    // return vec4(1.-positionX,.0,.0,1.0);
    if (positionX < colorsP[0])
    {
        return colors[0];
    }
    else if (positionX >= colorsP[colorsTS - 1])
    {
        return colors[colorsTS - 1];
    }
    // Находим ближайшие две точки градиента для текущей позиции вершины
    float currPos = colorsP[0];
    float nextPos = colorsP[1];

    vec4 currCol = colors[0];
    vec4 nextCol = colors[1];

    for (int j = 1; j < colorsTS; j++)
    {
        if (positionX >= colorsP[j])
        {
            // if( j > colorsTS) break;
            //   currPos = 10000.;
            //   nextPos = 10000.;
            //   continue;
            // }

            int nextJ = j == colorsTS - 1 ? j : j + 1;

            currPos = colorsP[j];
            nextPos = colorsP[nextJ];

            currCol = colors[j];
            nextCol = colors[nextJ];
        }
    }
    float t = (positionX - currPos) / (nextPos - currPos);

    // Интерполируем между двумя найденными точками градиента на основе текущей позиции вершины
    return mix(currCol, nextCol, t);
}

// ########################

uniform bool typeFb2;
uniform int iterFbn_2;
uniform float speedNoise_2;

uniform float u_time;
uniform float speedNoise;
uniform int iterFbn;
float fbm(vec3 p, inout vec3 gradient)
{
    // Initial values
    float value = 0.;
    float amplitude = .2;
    float frequency = 1.;
    float rotation = .4;
    vec3 grad;
    // Loop of octaves
    for (int i = 0; i < iterFbn; i++)
    {
        value += amplitude * snoise(frequency * p - gradient * .4, grad, u_time * rotation);
        gradient += amplitude * grad;
        frequency *= 1.8;
        amplitude *= .7;
        rotation *= .7;
    }
    return value;
}

/// ##########

const mat2 mtx = mat2(0.80, 0.60, -0.60, 0.80);

float rand(vec2 n)
{
    return fract(sin(dot(n, vec2(12.9898, 4.1414))) * 43758.5453);
}

float noise(vec2 p)
{
    vec2 ip = floor(p);
    vec2 u = fract(p);
    u = u * u * (3.0 - 2.0 * u);

    float res = mix(
        mix(rand(ip), rand(ip + vec2(1.0, 0.0)), u.x),
        mix(rand(ip + vec2(0.0, 1.0)), rand(ip + vec2(1.0, 1.0)), u.x), u.y);
    return res * res;
}

float fbm(vec2 p)
{
    float f = 0.0;

    f += 0.500000 * noise(p + u_time*speedNoise_2);p = mtx * p * 2.02;
    if(iterFbn_2>=2)
    f += 0.031250 * noise(p);p = mtx * p * 2.01;
    if(iterFbn_2>=3)
    f += 0.250000 * noise(p);p = mtx * p * 2.03;
    if(iterFbn_2>=4)
    f += 0.125000 * noise(p);p = mtx * p * 2.01;
    if(iterFbn_2>=5)
    f += 0.062500 * noise(p);p = mtx * p * 2.098;
    if(iterFbn_2>=6)
    f += 0.084500 * noise(p);p = mtx * p * 2.08;
    if(iterFbn_2>=7)
    f += 0.013500 * noise(p);p = mtx * p * 1.09;
    f += 0.015625 * noise(p + sin(u_time*speedNoise_2));

    return f / 0.96875;
}

float pattern(in vec2 p)
{
    return fbm(p + fbm(p + fbm(p)));
}
/// ##########

vec4 mainGradient(vec2 uv)
{
    float factor = 0.0;

    // vec2 gradientEnd = vec2(0.5, 0.0);
    // vec2 gradientStart = vec2(0.5,1.0);
    vec4 retColor = vec4(0.);
    float interpolationFactor = 0.0;

    if (typeColor == 1)
    {
        interpolationFactor = makeFactor(uv, gradientStart, gradientEnd, true);
    }
    else if (typeColor == 2)
    {
        interpolationFactor = makeFactor(uv, gradientStart, gradientEnd, false);
    }

    if (colorsTS <= 2)
    {
        vec4 startColor = colors[0];
        vec4 endColor = colors[1];
        retColor = mix(startColor, endColor, interpolationFactor);
    }
    else
    {
        retColor = getGradientColor(interpolationFactor);
    }

    if (transparent >= 0.0)
    {
        retColor = vec4(retColor.rgb, transparent);
    }

    return retColor;
}

// ########################
#if 1
// #define PI 3.14159265358979

uniform sampler2D tDiffuse;
// uniform vec2 Res;
// uniform  vec2 Res0;
vec2 Res = vec2(1., 1.);
vec2 Res0 = vec2(1., 1.);

uniform vec2 noiseRes;
uniform sampler2D noiseMap;

uniform sampler2D backMap;

vec4 getCol(vec2 pos)
{
    vec2 uv = pos / Res0;
    // vec4 c1 = texture(tDiffuse, uv);
    vec4 c1 = mainGradient(uv);

    vec4 c2 = vec4(.4); // gray on greenscreen
    float d = clamp(dot(c1.xyz, vec3(-0.5, 1.0, -0.5)), 0.0, 1.0);
    return mix(c1, c2, 1.8 * d);
}

vec4 getCol2(vec2 pos)
{
    vec2 uv = pos / Res0;
    // vec4 c1 = texture(tDiffuse, uv);
    vec4 c1 = mainGradient(uv);
    vec4 c2 = vec4(1.5); // bright white on greenscreen
    float d = clamp(dot(c1.xyz, vec3(-0.5, 1.0, -0.5)), 0.0, 1.0);
    return mix(c1, c2, 1.8 * d);
}

vec2 getGrad(vec2 pos, float delta)
{
    vec2 d = vec2(delta, 0);
    return vec2(
               dot((getCol(pos + d.xy) - getCol(pos - d.xy)).xyz, vec3(.333)),
               dot((getCol(pos + d.yx) - getCol(pos - d.yx)).xyz, vec3(.333))) /
           delta;
}

vec2 getGrad2(vec2 pos, float delta)
{
    vec2 d = vec2(delta, 0);
    return vec2(
               dot((getCol2(pos + d.xy) - getCol2(pos - d.xy)).xyz, vec3(.333)),
               dot((getCol2(pos + d.yx) - getCol2(pos - d.yx)).xyz, vec3(.333))) /
           delta;
}

vec4 getRand(vec2 pos)
{
    // vec2 uv = pos / noiseRes;
    vec2 uv = pos / (vec2(1.0) / noiseRes);
    return texture(noiseMap, uv);
}

float htPattern(vec2 pos)
{
    float p;
    float r = getRand(pos * .4 / .7 * 1.).x;
    p = clamp((pow(r + .3, 2.) - .45), 0., 1.);
    return p;
}

float getVal(vec2 pos, float level)
{
    return length(getCol(pos).xyz) + 0.0001 * length(pos - 0.5 * Res0);
    return dot(getCol(pos).xyz, vec3(.333));
}

vec4 getBWDist(vec2 pos)
{
    return vec4(smoothstep(.9, 1.1, getVal(pos, 0.) * .9 + htPattern(pos * .7)));
}

// #define SampNum 24
#define SampNum 1
// uniform int SampNum;

#define N(a) (a.yx * vec2(1, -1))

// void mainImage(out vec4 fragColor, in vec2 fragCoord)
vec4 mainImage(vec2 pos)
{
    vec2 fragCoord = pos;
    // vec2 pos = ((fragCoord - Res.xy * .5) / Res.y * Res0.y) + Res0.xy * .5;
    vec2 pos2 = pos;
    vec2 pos3 = pos;
    vec2 pos4 = pos;
    vec2 pos0 = pos;
    vec3 col = vec3(0);
    vec3 col2 = vec3(0);
    float cnt = 0.0;
    float cnt2 = 0.;
    for (int i = 0; i < 1 * SampNum; i++)
    {
        // gradient for outlines (gray on green screen)
        vec2 gr = getGrad(pos, 2.0) + .0001 * (getRand(pos).xy - .5);
        vec2 gr2 = getGrad(pos2, 2.0) + .0001 * (getRand(pos2).xy - .5);

        // gradient for wash effect (white on green screen)
        vec2 gr3 = getGrad2(pos3, 2.0) + .0001 * (getRand(pos3).xy - .5);
        vec2 gr4 = getGrad2(pos4, 2.0) + .0001 * (getRand(pos4).xy - .5);

        float grl = clamp(10. * length(gr), 0., 1.);
        float gr2l = clamp(10. * length(gr2), 0., 1.);

        // outlines:
        // stroke perpendicular to gradient
        pos += .8 * normalize(N(gr));
        pos2 -= .8 * normalize(N(gr2));
        float fact = 1. - float(i) / float(SampNum);
        col += fact * mix(vec3(1.2), getBWDist(pos).xyz * 2., grl);
        col += fact * mix(vec3(1.2), getBWDist(pos2).xyz * 2., gr2l);

        // colors + wash effect on gradients:
        // color gets lost from dark areas
        pos3 += .25 * normalize(gr3) + .5 * (getRand(pos0 * .07).xy - .5);
        // to bright areas
        pos4 -= .5 * normalize(gr4) + .5 * (getRand(pos0 * .07).xy - .5);

        float f1 = 3. * fact;
        float f2 = 4. * (.7 - fact);
        col2 += f1 * (getCol2(pos3).xyz + .25 + .4 * getRand(pos3 * 1.).xyz);
        col2 += f2 * (getCol2(pos4).xyz + .25 + .4 * getRand(pos4 * 1.).xyz);

        cnt2 += f1 + f2;
        cnt += fact;
    }
    // normalize
    col /= cnt * 2.5;
    col2 /= cnt2 * 1.65;

    // outline + color
    col = clamp(clamp(col * .9 + .1, 0., 1.) * col2, 0., 1.);
    // paper color and grain
    col = col * vec3(.93, 0.93, 0.85) * mix(texture(backMap, fragCoord.xy / Res.xy).xyz, vec3(1.2), .7) + .15 * getRand(pos0 * 2.5).x;
    // vignetting
    float r = length((fragCoord - Res.xy * .5) / Res.x);
    float vign = 1. - r * r * r * r;

    // fragColor = vec4(col * vign, 1.0);
    return vec4(col * vign, 1.0);

    // fragColor = texture2D(tDiffuse, fragCoord.xy/Res.xy);
}
#endif
// ########################
void main()
{

    vec2 uv = vUv;

    if (typeFb2)
    {
        vec2 uv_2 = vec2(pattern(uv.xy), pattern(uv.yx));
        gl_FragColor = mainGradient(uv + vec2(pattern(uv.xy), 0.0));
        return;
    }

    vec3 p = vec3(uv, 0.);
    vec3 gradient = vec3(0.);
    float noise = fbm(p + vec3(0., 0., u_time * speedNoise), gradient);
    noise = noise * .5 + .5;
    gl_FragColor = mainGradient(uv + gradient.xy * 0.08);

    // gl_FragColor = mix(gl_FragColor, mainGradient(vUv), 0.9);
    // gl_FragColor = mainGradient(vUv);
    // gl_FragColor = mainGradient(vUv);

    return;
    gl_FragColor = mainGradient(vUv);

    // #######
    // gl_FragColor =  mainImage(vUv);
    // gl_FragColor =
    // #######

    // gl_FragColor = vec4(color.rgb, 1. - vUv.y);
    // gl_FragColor = color;

    // gl_FragColor = vec4(
    //     hsb2rgb(vec3(vUv.x,0.996,1.216)),
    //     color.a);
}