// What the surfaces of the cloth demo have in common.

#include "../../../engine_render/shaders/surface.glsl"

layout(location = 0) out vec4 out_color; // linear HDR

float chance(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}

// Smooth hills about 1 across, from 0 to 1.
float noise(vec2 p) {
    vec2 low = floor(p);
    vec2 t = p - low;
    t = t * t * (3.0 - 2.0 * t);
    return mix(mix(chance(low), chance(low + vec2(1.0, 0.0)), t.x), mix(chance(low + vec2(0.0, 1.0)), chance(low + 1.0), t.x), t.y);
}

// Hills on hills, from 0 to 1.
float hills(vec2 p) {
    float sum = 0.0, high = 0.5;
    for (int i = 0; i < 4; i++) {
        sum += high * noise(p);
        p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + 17.3;
        high *= 0.5;
    }
    return sum / 0.9375;
}

Surface surface_of(vec3 albedo, float metallic, vec3 normal, float roughness) {
    Surface s;
    s.normal = normal;
    s.to_eye = normalize(frame.eye - v_world);
    s.diffuse = albedo * (1.0 - metallic);
    s.f0 = mix(vec3(0.04), albedo, metallic);
    s.roughness = clamp(roughness, 0.045, 1.0);
    s.a2 = pow(s.roughness, 4.0);
    return s;
}

// The light a surface sends to the eye: from the sky, the sun and the lamps.
vec3 lit(Surface s, vec3 flat_normal) {
    vec3 color = reflected_around(s) * openness(flat_normal) + reflected(s, frame.to_light) * frame.light_color * sunlight(flat_normal);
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
