#version 450 core

// The vertex stage for `Renderer.draw_background`: one triangle that covers the picture at the far
// plane, looking out from the camera.

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light;
    float ambient;
    vec3 light_color;
    float exposure;
    vec3 eye;
} frame;

layout(location = 0) out vec3 v_away; // from the camera, not unit length

void main() {
    vec2 at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
    gl_Position = vec4(at, 1.0, 1.0);
    vec4 world = inverse(frame.view_proj) * gl_Position;
    v_away = world.xyz / world.w - frame.eye;
}
