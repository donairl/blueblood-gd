#version 450 core

// Old stone and bark, textured from three sides by their place in the world, so that meshes need no UVs.
// The material's `metallic` is how mossy it is, and its `emissive` has, in order, how many times the
// pictures repeat in a metre, how wet it is, and up to what height water splashes it.

#include "shade.glsl"

void main() {
    vec3 flat_normal = normalize(v_normal);
    vec3 share = pow(abs(flat_normal), vec3(5.0));
    share /= share.x + share.y + share.z;
    vec3 p = v_world * object.emissive.x;
    vec2 x = vec2(p.z, -p.y), y = vec2(p.x, -p.z), z = vec2(p.x, -p.y);
    vec3 albedo = texture(u_albedo, x).rgb * share.x + texture(u_albedo, y).rgb * share.y + texture(u_albedo, z).rgb * share.z;
    vec3 data = texture(u_data, x).rgb * share.x + texture(u_data, y).rgb * share.y + texture(u_data, z).rgb * share.z;
    vec2 nx = slopes(x), ny = slopes(y), nz = slopes(z);
    // Where the pictures are smaller, so are the pits in them.
    vec3 normal = flat_normal + 0.7 * min(1.0, 0.8 / object.emissive.x) * (share.x * vec3(0.0, nx.y, nx.x) + share.y * vec3(ny.x, 0.0, ny.y) + share.z * vec3(nz, 0.0));

    // Moss grows on what faces up, near the ground, and in patches and pits.
    float broad = texture(u_data, v_world.xz * 0.06 + v_world.y * vec2(0.031, 0.047)).b;
    float patchy = texture(u_data, v_world.zy * 0.23 + v_world.x * 0.11).b;
    float grows = object.metallic * 0.75 + flat_normal.y * 0.38 + (broad - 0.5) * 0.9 + (patchy - 0.5) * 0.55 + (0.5 - data.r) * 0.45
        + 0.22 * exp(-max(v_world.y, 0.0) * 0.45) - 0.45;
    float moss = object.metallic > 0.0 ? smoothstep(0.12, 0.42, grows) : 0.0;
    vec3 green = mix(vec3(0.030, 0.062, 0.010), vec3(0.125, 0.170, 0.022), clamp(data.g * 1.5 - 0.95 + (patchy - 0.5) * 0.7, 0.0, 1.0));
    vec3 color = mix(albedo * v_color, green, moss);
    normal = normalize(mix(normal, flat_normal * 0.5 + normal, moss));

    // Water runs down in streaks.
    float streak = texture(u_data, vec2(v_world.x + v_world.z, v_world.y * 0.12) * 0.35).b;
    float splashed = object.emissive.z > -50.0 ? smoothstep(object.emissive.z + 0.5, object.emissive.z - 0.1, v_world.y + 0.4 * (patchy - 0.5)) : 0.0;
    float wet = clamp(max(object.emissive.y * smoothstep(0.25, 0.65, streak), splashed), 0.0, 1.0);
    color *= mix(1.0, 0.45, wet);
    float roughness = mix(mix(data.g * object.roughness, 0.95, moss), 0.30, wet * (1.0 - 0.6 * moss));

    Surface s = surface_of(color, normal, roughness);
    vec3 sum = lit(s, flat_normal, openness(flat_normal) * mix(0.55, 1.0, smoothstep(0.15, 0.55, data.r)));
    // Moss is fuzzy: its edge catches light.
    sum += moss * green * pow(1.0 - max(dot(flat_normal, s.to_eye), 0.0), 3.0) * (diffuse_around(flat_normal) + frame.light_color * 0.25 * sunlight(flat_normal));
    finish(sum);
}
