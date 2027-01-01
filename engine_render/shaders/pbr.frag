#version 450 core

// Metallic-roughness surfaces lit by a sun, lamps and everything around them, with glTF's texture
// conventions and lamp falloff.

layout(location = 0) in vec3 v_normal;
layout(location = 1) in vec3 v_color;
layout(location = 2) in vec2 v_uv;
layout(location = 3) in vec3 v_world;

layout(binding = 0) uniform sampler2D u_albedo;
layout(binding = 1) uniform sampler2D u_normal;      // tangent space, +Y towards the picture's top
layout(binding = 2) uniform sampler2D u_metal_rough; // G: roughness, B: metallic

layout(binding = 3) uniform sampler2DArrayShadow u_sun_shadow;
layout(binding = 4) uniform sampler2DArrayShadow u_lamp_shadows;
layout(binding = 5) uniform samplerCube u_reflections; // one level per step of roughness
layout(binding = 6) uniform sampler2D u_returned; // how much of them, by viewing angle and roughness
layout(binding = 7) uniform sampler2DArrayShadow u_view; // the depth of what the camera sees

layout(std140, binding = 0) uniform Frame {
    mat4 view_proj;
    vec3 to_light; // unit, surface -> light, world space
    float ambient;
    vec3 light_color; // what a white surface facing the light reflects
    float exposure;
    vec3 eye;
} frame;

layout(std140, binding = 1) uniform Object {
    mat4 model;
    vec3 tint;
    float metallic;
    vec3 emissive;
    float roughness;
} object;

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

layout(location = 0) out vec4 out_color; // linear HDR

const float PI = 3.14159265359;

// The tangent frame comes from how position and UV change across the screen (Mikkelsen 2010), so
// meshes need no tangents.
// ponytail: it is flat within each triangle; add vertex tangents if a baked normal map shows facets.
vec3 mapped_normal() {
    vec3 n = normalize(v_normal);
    // 128 is exactly zero, so a flat map leaves the surface alone.
    vec3 m = (texture(u_normal, v_uv).xyz * 255.0 - 128.0) / 127.0;
    vec3 a = cross(dFdy(v_world), n);
    vec3 b = cross(n, dFdx(v_world));
    vec2 uv_x = dFdx(v_uv);
    vec2 uv_y = dFdy(v_uv);
    vec3 along_u = a * uv_x.x + b * uv_y.x;
    vec3 along_v = a * uv_x.y + b * uv_y.y; // down the picture
    float longest = max(dot(along_u, along_u), dot(along_v, along_v));
    if (longest == 0.0) return n; // the mesh has no usable UVs here
    return normalize((along_u * m.x - along_v * m.y) * inversesqrt(longest) + n * m.z);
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

// The point to look up for `v_world`, in a map that looks along `axis` with texels this big here. It is
// off the surface just far enough that the filter does not find the surface itself: further the more
// edge-on the map sees it.
vec3 off_surface(vec3 n, vec3 axis, float texel) {
    float facing = dot(n, axis);
    return v_world + n * texel * (0.3 + 2.8 * sqrt(max(1.0 - facing * facing, 0.0)));
}

vec3 in_sun_map(int layer, vec3 n) {
    return (shadows.sun[layer] * vec4(off_surface(n, frame.to_light, shadows.sun_texels[layer]), 1.0)).xyz;
}

// How much of the sun reaches this point of a surface facing `n`.
float sunlight(vec3 n) {
    float limit = 1.0 - 4.0 / float(textureSize(u_sun_shadow, 0).x); // leaves room for the filter
    for (int i = 0; i < shadows.cascades; i++) {
        vec3 at = in_sun_map(i, n);
        float edge = max(max(abs(at.x), abs(at.y)), abs(at.z));
        if (edge >= limit) continue;
        // Blend into the next map, or out of the last one, so there is no seam.
        float fade = smoothstep(0.9 * limit, limit, edge);
        float beyond = 1.0;
        if (fade > 0.0 && i + 1 < shadows.cascades) beyond = lit_share(u_sun_shadow, i + 1, in_sun_map(i + 1, n));
        return mix(lit_share(u_sun_shadow, i, at), beyond, fade);
    }
    return 1.0;
}

// Which of a point lamp's maps shows what is `away` from it: +X, -X, +Y, -Y, +Z or -Z.
int facing_map(vec3 away) {
    vec3 a = abs(away);
    if (a.x >= a.y && a.x >= a.z) return away.x > 0.0 ? 0 : 1;
    if (a.y >= a.z) return away.y > 0.0 ? 2 : 3;
    return away.z > 0.0 ? 4 : 5;
}

// How much of a lamp reaches this point past the things in its maps.
float lamplight(Lamp lamp, vec3 n) {
    if (lamp.map < 0 || lamp.map >= shadows.lamp_maps) return 1.0;
    int map = lamp.map + (lamp.cone_scale == 0.0 ? facing_map(v_world - lamp.position) : 0);
    mat4 m = shadows.lamps[map];
    vec3 axis = vec3(m[0][3], m[1][3], m[2][3]); // the way the map looks
    float spread = 1.0 / length(vec3(m[0][0], m[1][0], m[2][0])); // its half-width at a depth of 1
    float depth = (m * vec4(v_world, 1.0)).w;
    float texel = 2.0 * depth * spread / float(textureSize(u_lamp_shadows, 0).x);
    vec4 at = m * vec4(off_surface(n, axis, texel), 1.0);
    return lit_share(u_lamp_shadows, map, at.xyz / at.w);
}

struct Surface {
    vec3 normal;
    vec3 to_eye;
    vec3 diffuse;
    vec3 f0;
    float roughness;
    float a2; // roughness to the fourth power
};

// What the surface reflects of white light from `l`, as strong as `Light` and `Lamp` colours mean it:
// those already have pi in them, so diffuse is not divided by it and the highlight gains it.
vec3 reflected(Surface s, vec3 l) {
    vec3 h = normalize(l + s.to_eye);
    float n_l = max(dot(s.normal, l), 0.0);
    float n_v = max(dot(s.normal, s.to_eye), 1e-4);
    float n_h = max(dot(s.normal, h), 0.0);
    float v_h = max(dot(s.to_eye, h), 0.0);

    // Cook-Torrance: GGX facets, height-correlated Smith masking and Schlick's Fresnel.
    float spread = n_h * n_h * (s.a2 - 1.0) + 1.0;
    float facets = s.a2 / (PI * spread * spread);
    float masking = 0.5 / (n_l * sqrt(n_v * n_v * (1.0 - s.a2) + s.a2) + n_v * sqrt(n_l * n_l * (1.0 - s.a2) + s.a2));
    vec3 fresnel = s.f0 + (1.0 - s.f0) * pow(1.0 - v_h, 5.0);
    return (s.diffuse * (1.0 - fresnel) + PI * facets * masking * fresnel) * n_l;
}

// Whether the camera sees past the point `at`, in clip space.
float in_view(vec4 at) {
    vec3 p = at.xyz / at.w * 0.5 + 0.5;
    return at.w > 0.0 ? texture(u_view, vec4(p.xy, 0.0, p.z)) : 1.0;
}

// How much of the light from all around reaches this point: the share of short rays that nothing in
// view blocks. `flat_normal` is the mesh's own.
// Each pixel of a 2 x 2 block looks along its own quarter of the rays, and then they share.
// ponytail: it runs for every pixel of every surface; move it to a smaller picture and blur that
// if a profile shows it.
float openness(vec3 flat_normal) {
    const int RAYS = 32;
    const int STEPS = 4;
    if (shadows.occlusion == 0.0) return 1.0;
    vec3 to_eye = frame.eye - v_world;
    // The size of the map's texels here. Starting one and a half off the surface keeps it out of
    // its own way, whatever its slope.
    mat4 m = transpose(frame.view_proj);
    float texel = 2.0 / (gl_FragCoord.w * min(length(m[0].xyz), length(m[1].xyz)) * float(textureSize(u_view, 0).x));
    vec4 from = frame.view_proj * vec4(v_world + flat_normal * 1.5 * texel, 1.0);
    // Only what is less than this far in front of a ray can be in its way.
    vec4 nearer = frame.view_proj * vec4(to_eye * min(shadows.occlusion / length(to_eye), 0.5), 0.0);

    vec3 across = normalize(abs(flat_normal.y) > 0.9 ? cross(vec3(1.0, 0.0, 0.0), flat_normal) : cross(vec3(0.0, 1.0, 0.0), flat_normal));
    vec3 up = cross(flat_normal, across);
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    ivec2 corner = pixel & 1;
    int first = corner.x + 2 * corner.y;
    // Each block turns its rays by its own angle, which makes grain of what would be visible edges
    // (interleaved gradient noise, Jimenez 2014).
    float turn = 6.2831853 * fract(52.9829189 * fract(dot(vec2(pixel >> 1), vec2(0.06711056, 0.00583715))));
    float open = 0.0;
    for (int i = first; i < RAYS; i += 4) {
        // Towards where a diffuse surface gets its light from, on a golden-angle spiral.
        float share = (float(i) + 0.5) / float(RAYS);
        float angle = float(i) * 2.3999632 + turn;
        vec3 d = (across * cos(angle) + up * sin(angle)) * sqrt(share) + flat_normal * sqrt(1.0 - share);
        vec4 along = frame.view_proj * vec4(d * shadows.occlusion, 0.0);
        float clear = 1.0;
        for (int j = 0; j < STEPS; j++) {
            vec4 at = from + along * (float(j) + (float(first) + 0.5) / 4.0) / float(STEPS);
            float seen = in_view(at);
            if (seen < 1.0) clear = min(clear, 1.0 - in_view(at + nearer) * (1.0 - seen));
        }
        open += clear;
    }
    open /= float(RAYS / 4);
    open += dFdxFine(open) * (0.5 - float(corner.x));
    open += dFdyFine(open) * (0.5 - float(corner.y));
    return open;
}

// What a white diffuse surface facing `n` reflects of the environment.
vec3 diffuse_around(vec3 n) {
    vec4 sum = environment.diffuse[0]
        + environment.diffuse[1] * n.y + environment.diffuse[2] * n.z + environment.diffuse[3] * n.x
        + environment.diffuse[4] * n.x * n.y + environment.diffuse[5] * n.y * n.z
        + environment.diffuse[6] * (3.0 * n.z * n.z - 1.0)
        + environment.diffuse[7] * n.x * n.z + environment.diffuse[8] * (n.x * n.x - n.y * n.y);
    return max(sum.rgb, 0.0);
}

// What the surface reflects of the light from all around it.
// ponytail: nothing blocks it, so balls do not reflect the floor; that takes reflection probes.
vec3 reflected_around(Surface s) {
    if (environment.levels == 0) return (s.diffuse + s.f0) * frame.light_color * frame.ambient;
    float n_v = max(dot(s.normal, s.to_eye), 1e-4);
    vec3 mirrored = reflect(-s.to_eye, s.normal);
    vec3 seen = textureLod(u_reflections, mirrored, s.roughness * float(environment.levels - 1)).rgb;
    // The split sum (Karis 2013): the table spans 0 to 1 between its outermost texels' centres.
    vec2 steps = vec2(textureSize(u_returned, 0));
    vec2 returned = textureLod(u_returned, (vec2(n_v, s.roughness) * (steps - 1.0) + 0.5) / steps, 0.0).rg;
    vec3 share = s.f0 * returned.x + returned.y;
    return s.diffuse * (1.0 - share) * diffuse_around(s.normal) + seen * share;
}

void main() {
    vec3 albedo = texture(u_albedo, v_uv).rgb * v_color; // v_color has the tint in it
    vec3 metal_rough = texture(u_metal_rough, v_uv).rgb;
    float metallic = metal_rough.b * object.metallic;
    // Below this, highlights are too small for the screen and for 32-bit floats.
    float roughness = max(metal_rough.g * object.roughness, 0.045);

    Surface s;
    s.normal = mapped_normal();
    s.to_eye = normalize(frame.eye - v_world);
    s.diffuse = albedo * (1.0 - metallic);
    s.f0 = mix(vec3(0.04), albedo, metallic);
    s.roughness = roughness;
    s.a2 = roughness * roughness * roughness * roughness;
    vec3 flat_normal = normalize(v_normal);

    vec3 color = object.emissive + reflected_around(s) * openness(flat_normal);
    color += reflected(s, frame.to_light) * frame.light_color * sunlight(flat_normal);

    for (int i = 0; i < lamp_count; i++) {
        vec3 to_lamp = lamps[i].position - v_world;
        float d2 = max(dot(to_lamp, to_lamp), 1e-4);
        vec3 l = to_lamp / sqrt(d2);
        float reach = d2 / (lamps[i].range * lamps[i].range);
        float cone = clamp(dot(-l, lamps[i].direction) * lamps[i].cone_scale + lamps[i].cone_offset, 0.0, 1.0);
        float strength = max(1.0 - reach * reach, 0.0) / d2 * cone * cone;
        if (strength == 0.0 || dot(s.normal, l) <= 0.0) continue;
        color += reflected(s, l) * lamps[i].color * strength * lamplight(lamps[i], flat_normal);
    }
    // The picture cannot hold more than 65504, and bloom would spread an overflow all over it.
    out_color = vec4(min(color, vec3(60000.0)), 1.0);
}
