// What every object in a pass shares: `FrameParams`.

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light; // unit, surface -> light, world space
    float ambient;
    vec3 light_color; // what a white surface facing the light reflects
    float exposure;
    vec3 eye;
    float bloom; // the share of the light that spreads over the picture
} frame;
