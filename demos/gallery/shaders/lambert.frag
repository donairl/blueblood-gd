#version 450 core

layout(location = 0) in vec3 v_normal;
layout(location = 1) in vec3 v_color;
layout(location = 2) in vec2 v_uv;

layout(binding = 0) uniform sampler2D u_albedo;

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light; // unit, surface -> light, world space
    float ambient;
    vec3 light_color;
} frame;

layout(location = 0) out vec4 out_color; // linear HDR

void main() {
    vec3 n = normalize(v_normal);
    float diffuse = max(dot(n, frame.to_light), 0.0);
    vec3 albedo = texture(u_albedo, v_uv).rgb * v_color;
    out_color = vec4(albedo * frame.light_color * (frame.ambient + (1.0 - frame.ambient) * diffuse), 1.0);
}
