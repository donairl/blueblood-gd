#version 450 core

// A fish that beats its tail. It lies along Z with its head towards -Z.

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
    float tail = smoothstep(-0.15, 0.40, in_position.z);
    vec3 place = in_position;
    place.x += tail * 0.11 * sin(frame.time * 26.0 - in_position.z * 7.0);
    v_normal = mat3(object.model) * in_normal;
    v_color = in_color * object.tint;
    v_uv = in_uv;
    vec4 world = object.model * vec4(place, 1.0);
    v_world = world.xyz;
    gl_Position = frame.view_proj * world;
}
