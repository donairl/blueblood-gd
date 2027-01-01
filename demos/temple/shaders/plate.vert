#version 450 core

// Something flat on the glass of the screen. All the mesh's corners are at one point, so that it is in
// no shadow map. U and V say where each belongs on the plate. The material's `emissive` has the middle
// of the plate, as shares of the picture from its top left corner, and how wide it is for its height.
// Its `tint.x` is that height, as a share of the picture's.

layout(location = 3) in vec2 in_uv;

#include "../../../engine_render/shaders/frame.glsl"
#include "../../../engine_render/shaders/object.glsl"

layout(location = 0) out vec3 v_normal;
layout(location = 1) out vec3 v_color;
layout(location = 2) out vec2 v_uv;
layout(location = 3) out vec3 v_world;

void main() {
    // The rows of the camera's matrix tell how wide the picture is for its height.
    mat4 m = transpose(frame.view_proj);
    float aspect = length(m[1].xyz) / length(m[0].xyz);
    vec2 half_size = vec2(object.tint.x * object.emissive.z / aspect, object.tint.x);
    vec2 middle = object.emissive.xy * 2.0 - 1.0;
    vec2 at = middle + (in_uv * 2.0 - 1.0) * half_size;
    v_normal = vec3(0.0, 1.0, 0.0);
    v_color = vec3(1.0);
    v_uv = in_uv;
    v_world = frame.eye;
    gl_Position = vec4(at.x, -at.y, -0.999, 1.0);
}
