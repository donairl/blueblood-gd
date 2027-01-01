#version 450 core

// Half the size of `u_picture`, for `Renderer.shrink`.

layout(location = 0) in vec2 v_uv;

layout(binding = 0) uniform sampler2D u_picture;

layout(location = 0) out vec4 out_color;

void main() {
    // Four looks, each between four texels, weigh the nearest 4 x 4 by 1 3 3 1 each way. Plain 2 x 2
    // averages would make glows jump from texel to texel as lights move.
    vec2 off = 0.75 / vec2(textureSize(u_picture, 0));
    out_color = 0.25 * (textureLod(u_picture, v_uv + vec2(-off.x, -off.y), 0.0)
        + textureLod(u_picture, v_uv + vec2(off.x, -off.y), 0.0)
        + textureLod(u_picture, v_uv + vec2(-off.x, off.y), 0.0)
        + textureLod(u_picture, v_uv + vec2(off.x, off.y), 0.0));
}
