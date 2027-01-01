#version 450 core

// The forest floor. The mesh's colour says how wet it is, how green, and how much people walk there.

#include "shade.glsl"

void main() {
    vec3 flat_normal = normalize(v_normal);
    // Two sizes of the same picture, one turned, in patches, so that no repeat shows.
    vec2 near = vec2(v_world.x, -v_world.z) * 0.36;
    vec2 other = mat2(0.80, 0.60, -0.60, 0.80) * near * 0.71 + 0.37;
    float broad = texture(u_data, v_world.xz * 0.045).b;
    float patchy = texture(u_data, v_world.zx * 0.17).b;
    float which = smoothstep(0.40, 0.60, broad);
    vec3 albedo = mix(texture(u_albedo, near).rgb, texture(u_albedo, other).rgb, which);
    vec3 data = mix(texture(u_data, near).rgb, texture(u_data, other).rgb, which);
    vec2 slope = mix(slopes(near), slopes(other) * mat2(0.80, 0.60, -0.60, 0.80), which);

    // Steep ground takes its picture from the side, or that would be stretched.
    float steep = smoothstep(0.85, 0.60, flat_normal.y);
    vec2 side = vec2(abs(flat_normal.x) > abs(flat_normal.z) ? v_world.z : v_world.x, -v_world.y) * 0.30;
    albedo = mix(albedo, texture(u_albedo, side).rgb * vec3(0.75, 0.66, 0.55), steep);
    data = mix(data, texture(u_data, side).rgb, steep);

    // Where people walk the leaves are gone, and moss and low herbs grow beside it.
    float walked = smoothstep(0.35, 0.75, v_color.b + (patchy - 0.5) * 0.5);
    albedo = mix(albedo, vec3(0.155, 0.108, 0.066) * (0.7 + 0.6 * data.b), walked * 0.85);
    float moss = smoothstep(0.42, 0.68, v_color.g * 0.9 + (broad - 0.5) * 0.7 + (patchy - 0.5) * 0.6 - walked * 0.35);
    vec3 green = mix(vec3(0.030, 0.060, 0.010), vec3(0.115, 0.165, 0.024), clamp(data.g * 1.6 - 0.8 + (patchy - 0.5) * 0.6, 0.0, 1.0));
    albedo = mix(albedo, green, moss * 0.92);
    vec3 normal = normalize(flat_normal + vec3(slope.x, 0.0, slope.y) * mix(1.0, 0.45, max(moss, walked)));

    float wet = clamp(v_color.r + (patchy - 0.6) * 0.6, 0.0, 1.0) * smoothstep(0.02, 0.1, v_color.r);
    albedo *= mix(1.0, 0.42, wet);
    Surface s = surface_of(albedo, normal, mix(mix(data.g, 0.95, moss), 0.22, wet));
    finish(lit(s, flat_normal, openness(flat_normal) * mix(0.6, 1.0, data.r)));
}
