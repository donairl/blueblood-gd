#version 450 core

// Letters from a picture that tells how far each pixel is from a letter's edge: half is on it. That gives
// sharp edges at any size, and a soft dark rim that keeps words readable on anything.
// It draws on the finished picture, so its colours go straight to sRGB. What it gives is already times
// how much it hides.

layout(location = 0) in vec4 v_color;
layout(location = 1) in vec2 v_uv;
layout(location = 2) in float v_panel;

layout(binding = 0) uniform sampler2D u_font;

layout(location = 0) out vec4 out_color;

vec3 srgb(vec3 c) {
    return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, 12.92 * c, lessThanEqual(c, vec3(0.0031308)));
}

void main() {
    vec3 color = srgb(clamp(v_color.rgb, 0.0, 1.0));
    if (v_panel > 0.5) {
        out_color = vec4(color, 1.0) * v_color.a;
        return;
    }
    float far = texture(u_font, v_uv).r;
    float soft = clamp(fwidth(far) * 0.7, 0.001, 0.25);
    float ink = smoothstep(0.5 - soft, 0.5 + soft, far);
    float rim = smoothstep(0.12, 0.5, far) * 0.6;
    out_color = vec4(color * ink, ink + rim * (1.0 - ink)) * v_color.a;
}
