#version 450 core

// Hewn stone: the columns, the beam and the plinths.

#include "shade.glsl"

void main() {
    vec3 flat_normal = normalize(v_normal);
    vec2 side = abs(flat_normal.y) > 0.7 ? v_world.xz : vec2(v_world.x + v_world.z, v_world.y);
    float grain = hills(side * 9.0);
    float stains = hills(side * vec2(1.7, 0.6) + 11.0);
    vec3 albedo = v_color * (0.72 + 0.36 * grain) * mix(vec3(0.72, 0.66, 0.60), vec3(1.0), smoothstep(0.25, 0.6, stains));
    finish(lit(surface_of(albedo, 0.0, flat_normal, object.roughness + 0.15 * grain), flat_normal));
}
