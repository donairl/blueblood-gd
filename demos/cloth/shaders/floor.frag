#version 450 core

// The terrace: polished slabs, a little uneven, that mirror what stands on them.

#include "shade.glsl"

const float SLAB = 1.2; // metres

void main() {
    vec3 flat_normal = normalize(v_normal);
    vec2 at = v_world.xz / SLAB;
    vec2 slab = floor(at);
    vec2 in_slab = abs(fract(at) - 0.5);
    float own = chance(slab + 7.0);
    vec2 soft = fwidth(at);
    vec2 joints = smoothstep(vec2(0.5) - 0.008 - soft, vec2(0.5) - 0.006, in_slab) * 0.014 / max(soft, vec2(0.014));
    float joint = clamp(max(joints.x, joints.y), 0.0, 1.0) * step(0.5, flat_normal.y);

    // Each slab is cut from another place in the rock.
    vec2 rock = (at + slab * 5.37) * 1.3 + own * 40.0;
    float clouds = hills(rock * 1.6);
    float vein = 1.0 - smoothstep(0.0, 0.035, abs(hills(rock * 0.9 + clouds * 0.8) - 0.5));
    vec3 albedo = mix(vec3(0.115, 0.098, 0.090), vec3(0.225, 0.190, 0.165), clouds) * (0.80 + 0.40 * own);
    albedo = mix(albedo, vec3(0.46, 0.38, 0.30), vein * 0.35 * clouds);
    albedo = mix(albedo, vec3(0.035, 0.030, 0.028), joint);

    float worn = hills(v_world.xz * 0.7 + 3.0);
    vec2 tilt = (vec2(chance(slab + 1.3), chance(slab + 9.1)) - 0.5) * 0.010;
    vec3 normal = normalize(flat_normal + vec3(tilt.x, 0.0, tilt.y));
    float roughness = mix(mix(0.13, 0.34, smoothstep(0.35, 0.75, worn)), 0.8, joint);
    finish(lit(surface_of(albedo, 0.0, normal, roughness), flat_normal));
}
