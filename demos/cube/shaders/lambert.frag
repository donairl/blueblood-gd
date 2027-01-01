#version 450 core

layout(location = 0) in vec3 v_normal;
layout(location = 1) in vec3 v_color;

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light; // unit, surface -> light, world space
    float ambient;
    vec3 light_color;
    float exposure;
    vec3 eye;
} frame;

layout(location = 0) out vec4 out_color;

void main() {
    vec3 n = normalize(v_normal);
    float diffuse = max(dot(n, frame.to_light), 0.0);
    vec3 linear_rgb = v_color * frame.light_color * (frame.ambient + (1.0 - frame.ambient) * diffuse);
    out_color = vec4(pow(linear_rgb, vec3(1.0 / 2.2)), 1.0); // the window is not an sRGB target
}
