#version 450 core

// The sun's own disc, seen through nothing.

layout(location = 2) in vec2 v_uv;
layout(location = 0) out vec4 out_color; // linear HDR

#include "../../../engine_render/shaders/object.glsl"

void main() { out_color = vec4(object.emissive * smoothstep(0.0, 0.08, v_uv.x), 1.0); }
