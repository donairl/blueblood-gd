#version 450 core

// The sea, with small waves that flatten out of sight.

#include "shade.glsl"

// The slopes of waves running several ways.
vec2 waves(vec2 at, float t) {
    vec2 sum = vec2(0.0);
    vec2 way = vec2(0.62, 0.78);
    float span = 7.0, steep = 0.07;
    for (int i = 0; i < 7; i++) {
        float k = 6.2831853 / span;
        float swell = 5.0 * noise(at / span * 0.45 + float(i) * 9.0);
        // Waves shorter than a few pixels only make noise.
        float seen = 1.0 - smoothstep(0.15, 0.5, length(fwidth(at)) / span);
        sum += way * cos(dot(way, at) * k + swell * 2.0 + t * sqrt(9.8 * k)) * steep * seen;
        way = mat2(0.62, 0.78, -0.78, 0.62) * way;
        span *= 0.62;
    }
    return sum;
}

void main() {
    vec2 slope = waves(v_world.xz, frame.time);
    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 to_eye = normalize(frame.eye - v_world);
    float far = length(frame.eye - v_world);
    Surface s = surface_of(vec3(0.010, 0.045, 0.055), 0.0, normal, mix(0.14, 0.34, smoothstep(10.0, 120.0, far)));
    s.f0 = vec3(0.02);
    vec3 color = s.diffuse * diffuse_around(normal) + reflected(s, frame.to_light) * frame.light_color * 0.6;
    float bounced = 0.02 + 0.98 * pow(1.0 - max(dot(normal, to_eye), 0.0), 5.0);
    vec3 mirrored = reflect(-to_eye, normal);
    mirrored.y = abs(mirrored.y);
    color += textureLod(u_reflections, mirrored, 0.0).rgb * bounced;
    finish(color);
}
