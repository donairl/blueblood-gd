#version 450 core

// Leaves in the wind. U is how far a vertex swings, in metres, and V how open it is to the sky.
// Lighting uses the place where the leaf is at rest: shadow maps are drawn without wind.

layout(location = 0) in vec3 in_position;
layout(location = 1) in vec3 in_normal;
layout(location = 2) in vec3 in_color;
layout(location = 3) in vec2 in_uv;

#include "../../../engine_render/shaders/frame.glsl"
#include "../../../engine_render/shaders/object.glsl"

layout(location = 0) out vec3 v_normal;
layout(location = 1) out vec3 v_color;
layout(location = 2) out vec2 v_uv;
layout(location = 3) out vec3 v_world;

void main() {
    mat3 m = mat3(object.model);
    v_normal = m * in_normal; // plants are scaled the same each way
    v_color = in_color * object.tint;
    v_uv = in_uv;
    vec4 world = object.model * vec4(in_position, 1.0);
    v_world = world.xyz;
    // Slow gusts cross the clearing, and each leaf flutters on top of that.
    float t = frame.time;
    float gust = 0.55 + 0.45 * sin(0.45 * t - 0.11 * world.x - 0.07 * world.z) * sin(0.23 * t + 0.05 * world.x);
    vec3 swing = vec3(sin(1.3 * t + 0.35 * world.x + 0.2 * world.y), 0.35 * sin(1.9 * t + 0.6 * world.z), cos(1.1 * t + 0.31 * world.z + 0.25 * world.y));
    vec3 flutter = vec3(sin(5.3 * t + 7.0 * world.x + 3.0 * world.y), sin(6.1 * t + 9.0 * world.z), cos(4.7 * t + 8.0 * world.z + 5.0 * world.y));
    world.xyz += in_uv.x * gust * (swing * vec3(1.0, 0.5, 1.0) + 0.3 * flutter + vec3(0.5, 0.0, -0.15));
    gl_Position = frame.view_proj * world;
}
