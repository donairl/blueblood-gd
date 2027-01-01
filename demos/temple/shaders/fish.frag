#version 450 core

// Wet scales.

#include "shade.glsl"

void main() {
    vec3 normal = normalize(v_normal);
    Surface s = surface_of(v_color, normal, object.roughness);
    s.f0 = vec3(0.12, 0.11, 0.10);
    finish(lit(s, normal, 1.0));
}
