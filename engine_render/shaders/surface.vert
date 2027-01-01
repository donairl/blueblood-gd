#version 450 core

// The vertex stage for anything `Assets.draw` draws.

layout(location = 0) in vec3 in_position;
layout(location = 1) in vec3 in_normal;
layout(location = 2) in vec3 in_color;
layout(location = 3) in vec2 in_uv;

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light;
    float ambient;
    vec3 light_color;
    float exposure;
    vec3 eye;
} frame;

layout(std140, binding = 1) uniform Object {
    mat4 model;
    vec3 tint;
    float metallic;
    vec3 emissive;
    float roughness;
} object;

layout(location = 0) out vec3 v_normal; // world space, not unit length
layout(location = 1) out vec3 v_color;
layout(location = 2) out vec2 v_uv;
layout(location = 3) out vec3 v_world;

void main() {
    mat3 m = mat3(object.model);
    // The cofactor matrix keeps normals upright under uneven scale, like the inverse transpose, and
    // needs no division. Its sign follows the determinant's, so mirrored models are flipped back.
    mat3 cofactor = mat3(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1]));
    v_normal = cofactor * in_normal * sign(determinant(m));
    v_color = in_color * object.tint;
    v_uv = in_uv;
    vec4 world = object.model * vec4(in_position, 1.0);
    v_world = world.xyz;
    gl_Position = frame.view_proj * world;
}
