#version 450 core

// Leaves, which also glow with the light that comes through them.

#include "shade.glsl"

void main() {
    vec3 normal = normalize(v_normal);
    float open = v_uv.y;
    vec3 albedo = v_color * (0.8 + 0.4 * texture(u_data, v_world.xz * 0.21 + v_world.y * 0.13).b);
    Surface s = surface_of(albedo, normal, object.roughness);
    float facing = dot(normal, frame.to_light);
    float sun = sunlight(facing < 0.0 ? -normal : normal);
    // What comes through has lost its blue, and some more on a second way through.
    vec3 through = albedo * vec3(1.15, 1.25, 0.35) * max(-facing, 0.0) * 0.85;
    vec3 color = reflected_around(s) * open * open + (reflected(s, frame.to_light) + through) * frame.light_color * sun * mix(0.5, 1.0, open);
    for (int i = 0; i < lamp_count; i++) {
        vec3 to_lamp = lamps[i].position - v_world;
        float d2 = max(dot(to_lamp, to_lamp), 1e-4);
        float strength = lamp_strength(lamps[i], to_lamp / sqrt(d2), d2) / d2;
        if (strength > 0.0) color += albedo * abs(dot(normal, to_lamp) / sqrt(d2)) * 0.6 * lamps[i].color * strength;
    }
    finish(color);
}
