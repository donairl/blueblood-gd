// What every object in a pass shares: `FrameParams`.

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light; // unit, surface -> light, world space
    float ambient;
    vec3 light_color; // what a white surface facing the light reflects
    float exposure;
    vec3 eye;
    float bloom; // the share of the light that spreads over the picture
    vec3 fog_color; // the share of the light it takes that it scatters
    float fog_density; // how much it takes per unit of distance at a height of fog_base, or 0
    float fog_base;
    float fog_fade;
    float fog_forward; // from -1, all back where it came from, to 1, all straight on
    float mirror; // how far away surfaces look for things in view to reflect, or 0
    mat4 last_view_proj; // what `view_proj` was in the last picture
    float time; // in seconds, from 0 to 3600
    float picture; // how many pictures there were before this one, from 0 to 1023
    float remembers; // 1 if the last picture is there to look at, with last_view_proj
} frame;
