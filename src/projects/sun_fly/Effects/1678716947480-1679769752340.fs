// Author:
// Title:

#ifdef GL_ES
precision mediump float;
#endif

uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_time;



vec3 rgb2hsb( in vec3 c ){
    vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
    vec4 p = mix(vec4(c.bg, K.wz),
                 vec4(c.gb, K.xy),
                 step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r),
                 vec4(c.r, p.yzx),
                 step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    float e = 1.0e-10;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)),
                d / (q.x + e),
                q.x);
}

//  Function from Iñigo Quiles
//  https://www.shadertoy.com/view/MsS3Wc
vec3 hsb2rgb( in vec3 c ){
    vec3 rgb = clamp(abs(mod(c.x*6.0+vec3(0.0,4.0,2.0),
                             6.0)-3.0)-1.0,
                     0.0,
                     1.0 );
    rgb = rgb*rgb*(3.0-2.0*rgb);
    return c.z * mix(vec3(1.0), rgb, c.y);
}

float circle_(in vec2 _st, in float _radius){
    vec2 dist = _st-vec2(0.5);
	return 1.-smoothstep(_radius-(_radius*0.01),
                         _radius+(_radius*0.01),
                         dot(dist,dist)*4.0);
}

vec4 circle(in vec2 st, vec2 pos,vec4 col){
    float r = length(pos-st);
    return mix(col,vec4(0),r>0.017?1.:0.);
}
bool isBetween(vec2 start, vec2 end,vec2 vector) {
    vec2 a1 =  vector-start;
    vec2 a2 = vector-end;
	return  sign(a1) != sign(a2);
        // sign(length(vector-end));
    vec2 direction = end - start; 
    float dotProduct = dot(vector,direction); 
    float lSq = dot(direction,direction);
    return dotProduct > 0.0 && dotProduct < lSq; 
}
vec4 linearGrad(vec2 st,vec2 ls,vec2 le,vec4 cols,vec4 cole){
      // vec4 cols = vec4(0.805,0.496,0.418,1.000);
    // vec4 cole = vec4(0.234,0.343,0.825,1.000);
    
	vec2 gradientDirection =  ls - le;

	float itFactor = 
        dot(st - le, gradientDirection) 
        / dot(gradientDirection, gradientDirection);

	float dist = distance(st,ls);
  
	  // itFactor = dist / length(le - ls);
    
	  // gl_FragColor = mix(cols, cole, itFactor);
    return mix(cols, cole, itFactor);
}
vec4 drawLine(vec4 color,vec2 st,vec2 start,vec2 end,
              vec4 colS,vec4 colE){
    vec2 direction = end - start;
    float len = length(direction);
    vec2 normalizedDirection = direction / len;
    float thickness = 0.01;
    vec2 halfThickness = vec2(thickness / 2.0);
    float pointRadius = 0.025;
    // vec2 st = gl_FragCoord.xy;
    float projection = dot(st - start, normalizedDirection);
    // Координата точки на линии
    vec2 pointOnLine = start + normalizedDirection * projection;
    // Вектор от точки на линии до текущей точки
    vec2 distanceFromLine = st - pointOnLine;
    // Расстояние от текущей точки до линии
    float distanceToLine = length(distanceFromLine);
    
     float distanceToStart = distance(start, st);
    float distanceToEnd = distance(end, st);

    // Если расстояние меньше или равно половине толщины линии, то рисуем ее
    if (distanceToLine <= halfThickness.x && isBetween(start,end,st)) {
        // if (isBetween(start,end,st)) {
        // return vec4(1.0, 1.0, 1.0, 1.0); // Цвет линии
        // color =colS; 
        return linearGrad(st,start,end,colS,colE);
    }else if (distanceToStart <= pointRadius) {
    	// color =colS; 
        return circle(st,start,colE); // Цвет начала линии
    } else if (distanceToEnd <= pointRadius) {
        // color =colE; 
		return circle(st,end,colS); // Цвет конца линии
    } 
	  return color;  
    // return vec4(0);
}

float sinft(float f,float t,float s,float ds){
	return  f+ (1.+ sin(ds+u_time*s))*(t-f);
}

float cosft(float f,float t,float s,float ds){
	return  f+ (1.+ cos(ds+u_time*s))*(t-f);
}

float factor(vec2 pos,vec2 start,vec2 end){
    // float dist1 = distance(pos, start);
    // float dist2 = distance(pos, end);
    // // return  (dist1 + dist2) / distance(start, end);
    // return  clamp((dist1 + dist2) / distance(start, end), 0.0, 1.0);
    
    vec2 direction = start - end ;
	float factor= dot(pos - end, direction) / dot(direction, direction);
    
    float dist = distance(pos,start);
    factor = dist / length(end - start);
    return factor;

}

float fade(float value, float start, float end)
{
    return (clamp(value,start,end)-start)/(end-start);
}

float rand(float co) { return fract(sin(co*(91.3458)) * 47453.5453); }
float rand(vec2 co){ return fract(sin(dot(co.xy ,vec2(12.9898,78.233))) * 43758.5453); }
float rand(vec3 co){ return rand(co.xy+rand(co.z)); }


vec2 anim(vec2 pos){
    float from = -0.1;
    float to = 0.1;
        
    float r = rand(pos);
    float r2 = rand(pos*pos);
    
    float sp = (to-from)/r;
 	return pos+vec2(
        sinft(from,to,r,r),
        cosft(from,to,r/sp,r2));
}

void main() {
    vec2 st = gl_FragCoord.xy/u_resolution.xy;
    st.x *= u_resolution.x/u_resolution.y;

    vec3 color = hsb2rgb(vec3(st.x,0.996,1.216));
    // color = vec3(st.x,st.y,abs(sin(u_time)));

    gl_FragColor = vec4(color,1.0);
    
    vec2 pos = st;
    vec2 line1Start=vec2(0.140,0.800);
    vec2 line1End=vec2(0.750,0.340);
#if 1
    vec4 ColorStart1 = vec4(0.805,0.361,0.244,1.0);
    vec4 ColorEnd1 = vec4(0.046,0.570,0.053,1.0);

    vec2 line2Start=vec2(0.730,0.750);
    vec2 line2End=vec2(0.900,0.070);
    vec4 ColorStart2 = vec4(0.985,0.235,0.358,1.0);
    vec4 ColorEnd2 = vec4(0.503,0.283,0.990,1.0);
    
    vec2 line3Start=vec2(0.150,0.180);
    vec2 line3End=vec2(0.550,0.530);
    vec4 ColorStart3 = vec4(0.896,0.995,0.816,1.0);
    vec4 ColorEnd3 = vec4(0.752,0.210,0.960,1.0);
    
 line1Start = anim(line1Start);
 line1End = anim(line1End);
    
 line2Start = anim(line2Start);
 line2End = anim(line2End);
    
 line3Start = anim(line3Start);
 line3End = anim(line3End);
    
	float itFactor1 = factor(pos,line1Start,line1End);
    float itFactor2 = factor(pos,line2Start,line2End);
    float itFactor3 = factor(pos,line3Start,line3End);
    
	vec4 color1 = mix(ColorStart1, ColorEnd1, itFactor1);
    vec4 color2 = mix(ColorStart2, ColorEnd2, itFactor2);
    vec4 color3 = mix(ColorStart3, ColorEnd3, itFactor3);
    
    gl_FragColor = color1;
	gl_FragColor = color1 * (1.0 - itFactor2) 
    			 + color2 * itFactor2;
    

	// gl_FragColor = mix(color1,color2,itFactor1)*0.176+// * smoothstep(line1Start.x,line1End.x, itFactor1)+
	// 	           mix(color2,color3,itFactor2)*0.568+// * smoothstep(line2Start.x,line2End.x, itFactor2)+
	// mix(color3,color1,itFactor3)*0.188// smoothstep(line3Start.x,line3End.x, itFactor3)
	// ;
    
		gl_FragColor = mix(color1,color2,itFactor1) * sinft(0.2,0.3,1.3,634.)+
		        	   mix(color2,color3,itFactor2) * sinft(0.1,0.3,0.88,234.) +
					   mix(color3,color1,itFactor3) * sinft(0.1,0.3,2.68,1534.)
		;
    
    
		float mixf = -2.076;
		float mixf1 = sinft(-2.,0.,.4,120.);//mixf;
    	float mixf2 = sinft(0.,2.,.5,12.);//mixf;
    		gl_FragColor = mix(
                	mix( mix(color1,color2,itFactor1), mix(color2,color3,itFactor2) , mixf1),
					   mix(color3,color1,itFactor3),mixf2);
    
//     float halfFact = 0.880/3.;
//     gl_FragColor = mix(color1,color2,itFactor1) * halfFact+
// 		        	   mix(color2,color3,itFactor2) * halfFact +
// 					   mix(color3,color1,itFactor3) * halfFact
// 		;
    
// gl_FragColor =  drawLine(gl_FragColor, st, line1Start, line1End, ColorStart1, ColorEnd1);
// gl_FragColor = drawLine(gl_FragColor, st, line2Start, line2End, ColorStart2,ColorEnd2);
// gl_FragColor = drawLine(gl_FragColor, st, line3Start, line3End, ColorStart3,ColorEnd3);
#else
    
    vec4 ColorStart = vec4(0.805,0.496,0.418,1.000);
    vec4 ColorEnd = vec4(0.234,0.343,0.825,1.000);
    
	vec2 gradientDirection =  line1Start - line1End;

	float itFactor = 
        dot(pos - line1End, gradientDirection) 
        / dot(gradientDirection, gradientDirection);

	float dist = distance(pos,line1Start);
  
	  // itFactor = dist / length(line1End - line1Start);
    
	  gl_FragColor = mix(ColorStart, ColorEnd, itFactor);
#endif
    
    
    
    
    
//     gl_FragColor =  vec4(hsb2rgb(vec3(interpolationFactor,0.996,1.056)),1.0);
    
}