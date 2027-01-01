#version 450 core

// Metallic-roughness surfaces, with glTF's texture conventions.

#include "surface.glsl"

layout(binding = 0) uniform sampler2D u_albedo;
layout(binding = 1) uniform sampler2D u_normal;      // tangent space, +Y towards the picture's top
layout(binding = 2) uniform sampler2D u_metal_rough; // G: roughness, B: metallic

layout(location = 0) out vec4 out_color; // linear HDR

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
        float strength = lamp_strength(lamps[i], l, d2) / d2;
        if (strength == 0.0 || dot(s.normal, l) <= 0.0) continue;
        color += reflected(s, l) * lamps[i].color * strength * lamplight(lamps[i], flat_normal);
    }
    color = fogged(color, v_world - frame.eye);
    // The picture cannot hold more than 65504, and bloom would spread an overflow all over it.
    out_color = vec4(min(color, vec3(60000.0)), open_kept);
}
