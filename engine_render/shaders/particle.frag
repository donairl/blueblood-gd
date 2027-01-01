#version 450 core

#include "fog.glsl"

layout(location = 0) in vec2 v_at;
layout(location = 1) flat in vec3 v_color;
layout(location = 2) flat in vec3 v_away;
layout(location = 3) flat in float v_cover;

layout(location = 0) out vec4 out_color; // linear HDR, already times the share it hides

void main() {
    float inside = max(1.0 - dot(v_at, v_at), 0.0);
    float cover = v_cover * inside * inside;
    out_color = vec4(min(fogged(v_color, v_away), vec3(60000.0)) * cover, cover);
}
