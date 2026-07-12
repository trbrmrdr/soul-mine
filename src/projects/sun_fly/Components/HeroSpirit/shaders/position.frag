// Position/life half of the Spirit simulation. Surface mode respawns on the
// animated character atlas; point mode remains available as a rollback.
uniform sampler2D texturePosition;
uniform sampler2D textureVelocity;
uniform sampler2D textureDefaultPosition;
uniform sampler2D textureSurfacePosition;
uniform sampler2D textureSurfaceNormal;
uniform vec2 surfaceSize;
uniform float surfaceCount;
uniform vec3 emitterPosition;
uniform float dieSpeed;
uniform float radius;
uniform float delta;
uniform float emit;
uniform float surfaceMode;
uniform float surfaceOffset;
uniform float attachFraction;
uniform float surfaceFollow;

varying vec2 vUv;

vec2 spiritSurfaceUv(float seed) {
    float count = max(1.0, surfaceCount);
    float index = floor(fract(seed * 91.731 + 0.173) * count);
    return (vec2(mod(index, surfaceSize.x), floor(index / surfaceSize.x)) + 0.5) / surfaceSize;
}

void main() {
    vec4 previous = texture2D(texturePosition, vUv);
    vec3 velocity = texture2D(textureVelocity, vUv).xyz;
    vec4 defaults = texture2D(textureDefaultPosition, vUv);
    float life = previous.w - dieSpeed;
    float useSurface = step(0.5, surfaceMode) * step(0.5, surfaceCount);
    vec2 sourceUv = spiritSurfaceUv(defaults.w);
    vec3 surfacePosition = texture2D(textureSurfacePosition, sourceUv).xyz;
    vec3 surfaceNormal = normalize(texture2D(textureSurfaceNormal, sourceUv).xyz + vec3(0.0001));
    vec3 target = surfacePosition + surfaceNormal * surfaceOffset;
    vec3 position = previous.xyz;

    if (life < 0.0) {
        if (emit > 0.5) {
            vec3 pointSpawn = emitterPosition + defaults.xyz * 0.4 * radius;
            position = mix(pointSpawn, target, useSurface);
            life = 1.0;
        } else {
            life = -1.0;
        }
    } else {
        float age = clamp(1.0 - life, 0.0, 1.0);
        float attached = (1.0 - smoothstep(0.0, max(0.0001, attachFraction), age)) * useSurface;
        vec3 integrated = position + velocity * delta;
        vec3 surfaceTarget = target;
        position = mix(integrated, surfaceTarget, clamp(surfaceFollow * attached, 0.0, 1.0));
    }

    gl_FragColor = vec4(position, life);
}
