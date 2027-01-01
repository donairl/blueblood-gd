#version 450 core

#include "fog.glsl"

layout(location = 0) in vec3 v_away;

layout(location = 0) out vec4 out_color; // linear HDR

void main() {
    vec3 sky = textureLod(u_reflections, v_away, 0.0).rgb;
    // Far enough that only fog which thins with height lets any of it through.
    out_color = vec4(fogged(sky, normalize(v_away) * 1e5), 1.0);
}
