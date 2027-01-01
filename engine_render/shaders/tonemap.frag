#version 450 core

// Turns a linear HDR picture into what the window shows: exposure, the ACES film curve, then sRGB.
// It reads the camera from the `Frame` block that the scene's pass left set.

layout(location = 0) in vec2 v_uv;

layout(binding = 0) uniform sampler2D u_picture;

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light;
    float ambient;
    vec3 light_color;
    float exposure;
    vec3 eye;
} frame;

layout(location = 0) out vec4 out_color;

// Stephen Hill's fit of the ACES reference and sRGB output transforms. The matrices go from linear
// sRGB to the space the curve works in, and back.
const mat3 TO_FILM = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777);
const mat3 FROM_FILM = mat3(
     1.60475, -0.10208, -0.00327,
    -0.53108,  1.10813, -0.07276,
    -0.07367, -0.00605,  1.07602);

vec3 film(vec3 linear_rgb) {
    vec3 c = TO_FILM * linear_rgb;
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(FROM_FILM * c, 0.0, 1.0);
}

vec3 srgb(vec3 c) {
    return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, 12.92 * c, lessThanEqual(c, vec3(0.0031308)));
}

void main() {
    out_color = vec4(srgb(film(texture(u_picture, v_uv).rgb * frame.exposure)), 1.0);
}
