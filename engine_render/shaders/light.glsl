// Everything that lights a scene, and its shadows: `ShadowParams`, `LampList` and `EnvironmentParams`.

#include "frame.glsl"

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

// The average of the light from all around.
vec3 light_around() { return environment.levels > 0 ? environment.diffuse[0].rgb : frame.light_color * frame.ambient; }

// A lamp's strength at the end of `to_lamp`, a unit vector, `d2` being its squared distance: by its
// range and beam, and not yet over `d2`.
float lamp_strength(Lamp lamp, vec3 to_lamp, float d2) {
    float reach = d2 / (lamp.range * lamp.range);
    float cone = clamp(dot(-to_lamp, lamp.direction) * lamp.cone_scale + lamp.cone_offset, 0.0, 1.0);
    return max(1.0 - reach * reach, 0.0) * cone * cone;
}

// Whether the sun reaches the point `at` in the air. `sunlight` in `surface.glsl` is for surfaces.
float sun_reaches(vec3 at) {
    for (int i = 0; i < shadows.cascades; i++) {
        vec3 p = (shadows.sun[i] * vec4(at, 1.0)).xyz;
        if (max(max(abs(p.x), abs(p.y)), abs(p.z)) < 0.995) return texture(u_sun_shadow, vec4(p.xy * 0.5 + 0.5, i, p.z * 0.5 + 0.5));
    }
    return 1.0;
}

// Whether a lamp does, past the things in its maps.
float lamp_reaches(Lamp lamp, vec3 at) {
    if (lamp.map < 0 || lamp.map >= shadows.lamp_maps) return 1.0;
    int map = lamp.map + (lamp.cone_scale == 0.0 ? facing_map(at - lamp.position) : 0);
    vec4 p = shadows.lamps[map] * vec4(at, 1.0);
    vec3 q = p.xyz / p.w * 0.5 + 0.5;
    return texture(u_lamp_shadows, vec4(q.xy, map, q.z));
}
