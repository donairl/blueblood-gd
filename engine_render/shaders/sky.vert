#version 450 core

// The vertex stage for `Renderer.draw_background`: one triangle that covers the picture at the far
// plane, looking out from the camera.

#include "frame.glsl"

layout(location = 0) out vec3 v_away; // from the camera, not unit length

void main() {
    vec2 at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
    gl_Position = vec4(at, 1.0, 1.0);
    vec4 world = inverse(frame.view_proj) * gl_Position;
    v_away = world.xyz / world.w - frame.eye;
}
