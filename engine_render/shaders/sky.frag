#version 450 core

layout(location = 0) in vec3 v_away;

layout(binding = 5) uniform samplerCube u_reflections;

layout(location = 0) out vec4 out_color; // linear HDR

void main() {
    out_color = vec4(textureLod(u_reflections, v_away, 0.0).rgb, 1.0);
}
