#version 450 core

// Falling water. U goes across and V down it, in metres. The mesh's red is how steeply it falls, green
// how far inside the edge it is, and blue how torn. What is torn away leaves holes.

#include "shade.glsl"

void main() {
    float t = frame.time;
    float steep = v_color.r;
    float fast = mix(0.35, 1.0, steep);
    vec2 uv = v_uv;
    // Slower and broader veils behind quick streaks.
    float veil = texture(u_data, vec2(uv.x * 0.17, uv.y * 0.055 - t * 0.30 * fast)).r;
    float streak = texture(u_data, vec2(uv.x * 0.43 + 0.3, uv.y * 0.11 - t * 0.62 * fast)).r;
    float fine = texture(u_data, vec2(uv.x * 1.1 + 0.6, uv.y * 0.19 - t * 0.95 * fast)).r;
    float lace = texture(u_data, vec2(uv.x * 0.5, uv.y * 0.30 - t * 0.8 * fast)).b;
    float body = veil * 0.42 + streak * 0.38 + fine * 0.20;

    float cover = smoothstep(0.0, 0.30, v_color.g - (1.0 - body) * 0.42) * smoothstep(v_color.b - 0.16, v_color.b + 0.10, body);
    // Coverage in four steps, one for each sample of a pixel, in an order that differs between blocks.
    int samples = int(floor(cover * 4.0 + block_noise()));
    if (samples <= 0) discard;
    gl_SampleMask[0] = (1 << samples) - 1;

    vec3 flat_normal = normalize(v_normal);
    vec3 across = normalize(cross(vec3(0.0, 1.0, 0.0), flat_normal) + vec3(1e-4, 0.0, 0.0));
    float left = texture(u_data, vec2(uv.x * 0.43 + 0.3 - 0.008, uv.y * 0.11 - t * 0.62 * fast)).r;
    float right = texture(u_data, vec2(uv.x * 0.43 + 0.3 + 0.008, uv.y * 0.11 - t * 0.62 * fast)).r;
    vec3 normal = normalize(flat_normal + across * (left - right) * 1.6 + vec3(0.0, (fine - 0.5) * 0.5, 0.0));

    float foam = clamp(smoothstep(0.42, 0.95, body + 0.18 * steep) + 0.40 * lace * (1.0 - steep), 0.0, 1.0);
    vec3 clear = vec3(0.035, 0.115, 0.110);
    Surface s = surface_of(mix(clear, vec3(0.62, 0.67, 0.68), foam), normal, mix(0.12, 0.55, foam));
    float sun = sunlight(flat_normal);
    vec3 color = lit(s, flat_normal, 1.0);
    // Light goes through thin sheets, and about in the foam.
    float through = pow(max(dot(-s.to_eye, frame.to_light), 0.0), 4.0) * 0.7 + 0.22;
    color += frame.light_color * sun * through * mix(vec3(0.10, 0.26, 0.25), vec3(0.40), foam) * (0.35 + 0.65 * body);
    finish(color);
}
