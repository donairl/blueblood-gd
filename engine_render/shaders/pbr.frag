#version 450 core

// Metallic-roughness surfaces under one directional light, with glTF's texture conventions.

layout(location = 0) in vec3 v_normal;
layout(location = 1) in vec3 v_color;
layout(location = 2) in vec2 v_uv;
layout(location = 3) in vec3 v_world;

layout(binding = 0) uniform sampler2D u_albedo;
layout(binding = 1) uniform sampler2D u_normal;      // tangent space, +Y towards the picture's top
layout(binding = 2) uniform sampler2D u_metal_rough; // G: roughness, B: metallic

layout(binding = 3) uniform sampler2DArrayShadow u_sun_shadow;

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
} shadows;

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
float lit_share(int layer, vec3 at) {
    vec3 p = at * 0.5 + 0.5;
    float texel = 1.0 / float(textureSize(u_sun_shadow, 0).x);
    float lit = 0.0;
    for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++)
            lit += texture(u_sun_shadow, vec4(p.xy + vec2(x, y) * texel, layer, p.z));
    return lit / 9.0;
}

// Where the point `v_world` is in map `layer`, moved off the surface just far enough that the filter
// does not find the surface itself: further the more the light grazes it.
vec3 in_sun_map(int layer, vec3 n) {
    float facing = dot(n, frame.to_light);
    float away = (0.3 + 2.8 * sqrt(max(1.0 - facing * facing, 0.0))) * shadows.sun_texels[layer];
    return (shadows.sun[layer] * vec4(v_world + n * away, 1.0)).xyz;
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
        if (fade > 0.0 && i + 1 < shadows.cascades) beyond = lit_share(i + 1, in_sun_map(i + 1, n));
        return mix(lit_share(i, at), beyond, fade);
    }
    return 1.0;
}

void main() {
    vec3 albedo = texture(u_albedo, v_uv).rgb * v_color; // v_color has the tint in it
    vec3 metal_rough = texture(u_metal_rough, v_uv).rgb;
    float metallic = metal_rough.b * object.metallic;
    // Below this, highlights are too small for the screen and for 32-bit floats.
    float roughness = max(metal_rough.g * object.roughness, 0.045);

    vec3 n = mapped_normal();
    vec3 v = normalize(frame.eye - v_world);
    vec3 l = frame.to_light;
    vec3 h = normalize(l + v);
    float n_l = max(dot(n, l), 0.0);
    float n_v = max(dot(n, v), 1e-4);
    float n_h = max(dot(n, h), 0.0);
    float v_h = max(dot(v, h), 0.0);

    vec3 diffuse = albedo * (1.0 - metallic);
    vec3 f0 = mix(vec3(0.04), albedo, metallic);

    // Cook-Torrance: GGX facets, height-correlated Smith masking and Schlick's Fresnel.
    float a2 = roughness * roughness * roughness * roughness;
    float spread = n_h * n_h * (a2 - 1.0) + 1.0;
    float facets = a2 / (PI * spread * spread);
    float masking = 0.5 / (n_l * sqrt(n_v * n_v * (1.0 - a2) + a2) + n_v * sqrt(n_l * n_l * (1.0 - a2) + a2));
    vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - v_h, 5.0);

    // `light_color` already has pi in it, so diffuse is not divided by it and the highlight gains it.
    vec3 direct = (diffuse * (1.0 - fresnel) + PI * facets * masking * fresnel) * frame.light_color * n_l * sunlight(normalize(v_normal));
    // ponytail: the same light from everywhere; image-based lighting replaces it.
    vec3 ambient = (diffuse + f0) * frame.light_color * frame.ambient;
    out_color = vec4(direct + ambient + object.emissive, 1.0);
}
