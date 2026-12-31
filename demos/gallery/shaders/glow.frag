#version 450 core

// A surface that is its own light: no shading, and a tint above 1 is brighter than white.

layout(location = 1) in vec3 v_color;
layout(location = 2) in vec2 v_uv;

layout(binding = 0) uniform sampler2D u_albedo;

layout(location = 0) out vec4 out_color; // linear HDR

void main() {
    out_color = vec4(texture(u_albedo, v_uv).rgb * v_color, 1.0);
}
