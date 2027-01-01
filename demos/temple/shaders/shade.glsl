// What the temple's surfaces have in common.

// Finer shafts of light than the engine makes by itself, and rougher contact shadows.
#define SUN_STEPS 6
#define OPEN_RAYS 16
#include "../../../engine_render/shaders/surface.glsl"

layout(binding = 0) uniform sampler2D u_albedo;
layout(binding = 1) uniform sampler2D u_normal;
layout(binding = 2) uniform sampler2D u_data; // R: height or streaks, G: roughness, B: a slower noise

layout(location = 0) out vec4 out_color; // linear HDR

// A normal map's slopes: to the right and up the picture.
vec2 slopes(vec2 uv) { return (texture(u_normal, uv).xy * 255.0 - 128.0) / 127.0; }

Surface surface_of(vec3 albedo, vec3 normal, float roughness) {
    Surface s;
    s.normal = normal;
    s.to_eye = normalize(frame.eye - v_world);
    s.diffuse = albedo;
    s.f0 = vec3(0.04);
    s.roughness = clamp(roughness, 0.045, 1.0);
    s.a2 = pow(s.roughness, 4.0);
    return s;
}

// What a surface reflects of all around it, but not sharp enough to look for that on the screen, which
// takes long: only the water does that.
vec3 softly_around(Surface s) {
    s.roughness = max(s.roughness, 0.55);
    return reflected_around(s);
}

// The light a surface sends to the eye: from the sky, the sun and the lamps.
vec3 lit(Surface s, vec3 flat_normal, float open) {
    vec3 color = softly_around(s) * open + reflected(s, frame.to_light) * frame.light_color * sunlight(flat_normal);
    for (int i = 0; i < lamp_count; i++) {
        vec3 to_lamp = lamps[i].position - v_world;
        float d2 = max(dot(to_lamp, to_lamp), 1e-4);
        vec3 l = to_lamp / sqrt(d2);
        float strength = lamp_strength(lamps[i], l, d2) / d2;
        if (strength == 0.0 || dot(s.normal, l) <= 0.0) continue;
        color += reflected(s, l) * lamps[i].color * strength * lamplight(lamps[i], flat_normal);
    }
    return color;
}

void finish(vec3 color) { out_color = vec4(min(fogged(color, v_world - frame.eye), vec3(60000.0)), open_kept); }
