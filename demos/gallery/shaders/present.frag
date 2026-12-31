#version 450 core

// Turns the linear HDR picture into what the window shows.

layout(location = 0) in vec2 v_uv;

layout(binding = 0) uniform sampler2D u_picture;

layout(location = 0) out vec4 out_color;

void main() {
    vec3 hdr = texture(u_picture, v_uv).rgb;
    out_color = vec4(pow(clamp(hdr, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}
