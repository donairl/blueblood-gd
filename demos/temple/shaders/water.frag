#version 450 core

// The lagoon. The mesh's red is how deep it is, as a share of DEEPEST, and the material's `emissive`
// is where the waterfall hits it. There is no second picture to look through: the bed is worked out
// here, where the bent ray meets it.
// The pictures are the floor's, the ripples' normals, and the waterfall's streaks and foam.

#include "shade.glsl"

const float DEEPEST = 2.4;

// Light that waves focus on the bed.
float caustics(vec2 at) {
    vec2 a = slopes(at * 0.19 + frame.time * vec2(0.021, 0.013));
    vec2 b = slopes(at * 0.23 - frame.time * vec2(0.017, 0.023) + 0.5);
    return pow(1.0 - min(length(a + b) * 1.35, 1.0), 3.0) * 3.2;
}

void main() {
    vec3 flat_normal = normalize(v_normal);
    vec2 at = vec2(v_world.x, -v_world.z);
    float t = frame.time;
    vec2 from_fall = v_world.xz - object.emissive.xz;
    float away = length(from_fall);
    vec2 outward = from_fall / max(away, 0.01);
    float stirred = exp(-away * 0.30);

    vec2 slope = slopes(at * 0.11 + t * vec2(0.012, -0.018)) * 0.5 + slopes(at * 0.27 + t * vec2(-0.021, -0.026)) * 0.35;
    slope *= 0.16 + 0.9 * stirred;
    // Rings run out from where the water falls in.
    float wobble = 2.2 * (texture(u_data, v_world.xz * 0.05).b - 0.5);
    float ring = cos(away * 5.2 - t * 6.5 + wobble * 3.0) * exp(-away * 0.26) * smoothstep(0.3, 1.5, away);
    vec3 normal = normalize(flat_normal + vec3(slope.x - outward.x * ring * 0.16, 0.0, slope.y - outward.y * ring * 0.16));

    vec3 to_eye = normalize(frame.eye - v_world);
    float deep = max(v_color.r, 0.0) * DEEPEST;
    vec3 inside = refract(-to_eye, normal, 1.0 / 1.33);
    float way = deep / max(-inside.y, 0.25);
    vec2 bed = at + vec2(inside.x, -inside.z) * way;
    float sun = sunlight(flat_normal);
    vec3 sky = diffuse_around(vec3(0.0, 1.0, 0.0));
    vec3 ground = texture(u_albedo, bed * 0.30).rgb * vec3(1.0, 1.25, 0.95) + vec3(0.05, 0.055, 0.03);
    vec3 keeps = vec3(0.95, 0.22, 0.27); // how much of each colour a metre of water takes
    vec3 below = ground * (sky + frame.light_color * sun * 0.55 * (0.35 + caustics(bed) * exp(-deep * 0.6))) * exp(-keeps * (way + deep));
    vec3 milk = vec3(0.012, 0.165, 0.150) * (sky * 1.1 + frame.light_color * sun * 0.34);
    below += milk * (1.0 - exp(-vec3(0.55, 0.62, 0.60) * way));

    // Foam where the water falls in, drifting out, and a thin line along the shore.
    vec2 drift = at * 0.42 + vec2(outward.x, -outward.y) * -t * 0.10;
    float lace = texture(u_data, drift).b * 0.75 + texture(u_data, at * 0.9 + vec2(-t * 0.03, t * 0.05)).b * 0.55;
    float churn = exp(-max(away - 1.4, 0.0) * 0.85);
    float foam = smoothstep(0.30, 0.85, churn * (0.45 + 0.75 * lace) + lace * 0.55 * exp(-away * 0.24));
    float shore = smoothstep(0.16, 0.02, deep + 0.05 * sin(t * 0.9 + at.x * 1.7 + at.y * 1.3)) * smoothstep(0.1, 0.5, lace);
    foam = clamp(max(foam, shore * 0.55), 0.0, 1.0);

    Surface s = surface_of(vec3(0.0), normal, mix(0.06, 0.16, stirred));
    s.f0 = vec3(0.02);
    float bounced = 0.02 + 0.98 * pow(1.0 - max(dot(normal, to_eye), 0.0), 5.0);
    vec3 color = below * (1.0 - bounced) + light_from(reflect(-to_eye, normal), s.roughness) * bounced;
    color += reflected(s, frame.to_light) * frame.light_color * sun;
    vec3 white = vec3(0.78) * (sky + frame.light_color * sun * max(dot(normalize(normal + vec3(0.0, 0.6, 0.0)), frame.to_light), 0.0));
    finish(mix(color, white, foam));
}
