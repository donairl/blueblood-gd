#version 450 core

// Words and panels on the glass of the screen, for `Renderer.draw_overlay`. A corner's place is in
// hundredths of the window's height, measured from the place on the screen that its normal names: 0 to 1
// across and down. The third number of its place is how much it hides, and of its normal whether it is a
// plain panel.

layout(location = 0) in vec3 in_position;
layout(location = 1) in vec3 in_normal;
layout(location = 2) in vec3 in_color;
layout(location = 3) in vec2 in_uv;

#include "object.glsl"

layout(location = 0) out vec4 v_color;
layout(location = 1) out vec2 v_uv;
layout(location = 2) out float v_panel;

void main() {
    vec2 at = in_normal.xy * 2.0 - 1.0 + in_position.xy * vec2(object.model[0][0], object.model[1][1]);
    v_color = vec4(in_color, in_position.z);
    v_uv = in_uv;
    v_panel = in_normal.z;
    gl_Position = vec4(at.x, -at.y, 0.0, 1.0);
}
