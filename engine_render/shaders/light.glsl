// Everything that lights a scene, and its shadows: `ShadowParams`, `LampList` and `EnvironmentParams`.

layout(binding = 3) uniform sampler2DArrayShadow u_sun_shadow;
layout(binding = 4) uniform sampler2DArrayShadow u_lamp_shadows;
layout(binding = 5) uniform samplerCube u_reflections; // one level per step of roughness

layout(std140, binding = 2) uniform Shadows {
    mat4 sun[4];     // world space to each map, nearest first
    vec4 sun_texels; // the size of a texel of each in the world
    int cascades;    // how many of them to use
    int lamp_maps;   // how many of these are drawn
    float occlusion; // how far away things dim the light from all around, or 0
    mat4 lamps[16];  // world space to each lamp map
} shadows;

struct Lamp {
    vec3 position;
    float range;
    vec3 color; // what a white surface facing it from a distance of 1 reflects
    float cone_scale; // 0 for a point lamp
    vec3 direction; // unit, along the beam
    float cone_offset;
    int map; // the first of its maps, or -1: a point lamp has six
};

layout(std140, binding = 3) uniform Lamps {
    Lamp lamps[16];
    int lamp_count;
};

layout(std140, binding = 4) uniform Environment {
    vec4 diffuse[9]; // what a white diffuse surface reflects, by its normal
    int levels;      // of u_reflections: 0 for no environment
} environment;

// Which of a point lamp's maps shows what is `away` from it: +X, -X, +Y, -Y, +Z or -Z.
int facing_map(vec3 away) {
    vec3 a = abs(away);
    if (a.x >= a.y && a.x >= a.z) return away.x > 0.0 ? 0 : 1;
    if (a.y >= a.z) return away.y > 0.0 ? 2 : 3;
    return away.z > 0.0 ? 4 : 5;
}

// The lit share of the 3 x 3 texels around `at`, which spans -1 to 1 in the map.
float lit_share(sampler2DArrayShadow maps, int layer, vec3 at) {
    vec3 p = at * 0.5 + 0.5;
    float texel = 1.0 / float(textureSize(maps, 0).x);
    float lit = 0.0;
    for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++)
            lit += texture(maps, vec4(p.xy + vec2(x, y) * texel, layer, p.z));
    return lit / 9.0;
}
