#version 450 core

// Turns a linear HDR picture into what the window shows: bloom, exposure, the ACES film curve, then
// sRGB.
// It reads the camera from the `Frame` block that the scene's pass left set.

layout(location = 0) in vec2 v_uv;

layout(binding = 0) uniform sampler2D u_picture; // with the levels `shrink.frag` made, if it blooms

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light;
    float ambient;
    vec3 light_color;
    float exposure;
    vec3 eye;
    float bloom;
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

// Level `level` of the picture, smoothed by a cubic B-spline so that its texels do not show. Four
// looks between texels add up the 4 x 4 around the point.
vec3 smooth_level(int level) {
    vec2 size = vec2(textureSize(u_picture, level));
    vec2 at = v_uv * size - 0.5;
    vec2 f = fract(at);
    vec2 g = 1.0 - f;
    vec2 w0 = g * g * g / 6.0;
    vec2 w1 = 2.0 / 3.0 - f * f * (2.0 - f) * 0.5;
    vec2 w3 = f * f * f / 6.0;
    vec2 near = w0 + w1;
    vec2 a = (floor(at) - 0.5 + w1 / near) / size;
    vec2 b = (floor(at) + 1.5 + w3 / (1.0 - near)) / size;
    return mix(
        mix(textureLod(u_picture, b, level).rgb, textureLod(u_picture, vec2(a.x, b.y), level).rgb, near.x),
        mix(textureLod(u_picture, vec2(b.x, a.y), level).rgb, textureLod(u_picture, a, level).rgb, near.x), near.y);
}

// The picture as light spreads in a lens: as much from each level, which are each twice as wide.
vec3 spread() {
    int levels = textureQueryLevels(u_picture) - 1;
    vec3 sum = vec3(0.0);
    for (int i = 1; i <= levels; i++) sum += smooth_level(i);
    return sum / float(max(levels, 1));
}

void main() {
    vec3 color = textureLod(u_picture, v_uv, 0.0).rgb;
    if (frame.bloom > 0.0) color = mix(color, spread(), frame.bloom);
    out_color = vec4(srgb(film(color * frame.exposure)), 1.0);
}
