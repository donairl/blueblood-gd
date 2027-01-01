#version 450 core

// Cloth, which also glows with the light that comes through it. The material's `emissive` is no light here:
// red is the share that comes through, green how much the nap shines where it is seen edge-on, and blue is 1
// for batik, in gold thread on the material's colour, or 2 for the pirates' flag.

#include "shade.glsl"

layout(binding = 0) uniform sampler2D u_albedo;

// 1 inside an almond around the origin that points along `along`, and 0 outside. `soft` is a pixel.
float almond(vec2 p, vec2 along, float soft) {
    vec2 q = vec2(dot(p, along), dot(p, vec2(-along.y, along.x))) / vec2(0.290, 0.118);
    return smoothstep(soft, -soft, (length(q) - 1.0) * 0.118);
}

// How much of this place is gold thread: kawung, four almonds around each crossing, inside a border.
float batik(vec2 uv) {
    float soft = max(length(fwidth(uv)) * 10.0, 0.004);
    vec2 cell = fract(uv * 10.0) - 0.5;
    vec2 middle = vec2(0.25) * sign(cell);
    vec2 along = normalize(sign(cell) + vec2(1e-5));
    float petal = almond(cell - middle, along, soft);
    float heart = almond((cell - middle) * 1.75, along, soft * 1.75);
    float seed = almond((cell - middle) * 4.5, along, soft * 4.5);
    float dot_between = smoothstep(soft, -soft, length(cell) - 0.045);
    float field = max(petal - heart * 0.85 + seed, dot_between);

    // The border: two lines with a row of teeth between them.
    vec2 off = min(uv, 1.0 - uv);
    float edge = min(off.x, off.y) * 10.0;
    float run = (off.x < off.y ? uv.y : uv.x) * 20.0;
    float line = smoothstep(soft, -soft, abs(edge - 0.16) - 0.05) + smoothstep(soft, -soft, abs(edge - 0.95) - 0.035);
    float teeth = smoothstep(soft, -soft, edge - 0.28 - 0.55 * (1.0 - abs(fract(run) * 2.0 - 1.0))) * step(0.28, edge);
    return clamp(edge < 1.0 ? line + teeth : field, 0.0, 1.0);
}

float inside(float away, float soft) { return smoothstep(soft, -soft, away); }

// How far `p` is from a wavy dagger that points along `along`, from its pommel to its tip.
float kris(vec2 p, vec2 along) {
    vec2 q = vec2(dot(p, along), dot(p, vec2(-along.y, along.x)));
    float t = clamp((q.x + 0.26) / 0.72, 0.0, 1.0);
    float blade = max(abs(q.y - 0.016 * sin(t * 25.0) * (1.0 - 0.6 * t)) - 0.030 * (1.0 - t * t), max(-0.26 - q.x, q.x - 0.46));
    float guard = max(abs(q.x + 0.27) - 0.014, abs(q.y) - 0.065);
    float grip = max(abs(q.x + 0.34) - 0.07, abs(q.y) - 0.017);
    return min(min(blade, guard), min(grip, length(q - vec2(-0.42, 0.0)) - 0.030));
}

// A skull before two crossed daggers, over a red line of waves.
vec3 pirates(vec2 uv, vec3 field) {
    vec2 p = vec2((uv.x - 0.5) * 1.5, 0.5 - uv.y);
    float soft = max(length(fwidth(p)) * 0.7, 0.001);
    vec3 bone = vec3(0.82, 0.76, 0.64);
    vec3 color = mix(field, vec3(0.55, 0.025, 0.020), inside(abs(p.y + 0.405 - 0.018 * sin(p.x * 34.0)) - 0.016, soft));
    vec2 at = p - vec2(0.0, 0.035);
    color = mix(color, bone * 0.85, inside(min(kris(at, normalize(vec2(1.0, 0.62))), kris(at, normalize(vec2(-1.0, 0.62)))), soft));

    vec2 half_face = vec2(abs(at.x), at.y);
    float dome = (length((at - vec2(0.0, 0.065)) / vec2(0.175, 0.155)) - 1.0) * 0.155;
    vec2 jaw_off = abs(at - vec2(0.0, -0.105)) - vec2(0.070, 0.055);
    float jaw = length(max(jaw_off, 0.0)) + min(max(jaw_off.x, jaw_off.y), 0.0) - 0.022;
    float skull = min(dome, jaw);
    color = mix(color, field, inside(skull - 0.022, soft)); // keeps the daggers off it
    color = mix(color, bone, inside(skull, soft));
    vec2 eye = half_face - vec2(0.072, 0.030);
    eye = vec2(eye.x * 0.94 + eye.y * 0.34, eye.y * 0.94 - eye.x * 0.34);
    float holes = (length(eye / vec2(0.050, 0.038)) - 1.0) * 0.038;
    holes = min(holes, max(half_face.x * 1.6 + at.y + 0.022, -0.075 - at.y)); // the nose
    float teeth = max(abs(abs(half_face.x - 0.030) - 0.015) - 0.0035, abs(at.y + 0.143) - 0.030);
    return mix(color, field, inside(min(holes, teeth), soft));
}

void main() {
    vec3 flat_normal = normalize(v_normal);
    vec3 albedo = texture(u_albedo, v_uv).rgb * v_color;
    // Threads are never all the same.
    albedo *= 0.90 + 0.12 * noise(v_uv * vec2(14.0, 420.0)) + 0.08 * noise(v_uv * vec2(420.0, 14.0));
    float gold = object.emissive.b == 1.0 ? batik(v_uv) : 0.0;
    if (object.emissive.b == 2.0) albedo = pirates(v_uv, albedo);
    albedo = mix(albedo, vec3(0.95, 0.62, 0.22), gold);
    Surface s = surface_of(albedo, gold * object.metallic, flat_normal, mix(object.roughness, 0.38, gold));

    // Each side of the cloth is a surface of its own. What lights the other one comes through.
    float facing = dot(flat_normal, frame.to_light);
    float sun = sunlight(facing < 0.0 ? -flat_normal : flat_normal);
    // Seen or lit at a slant there are more threads in the way, which is what shows the folds.
    float slant = 1.0 / max(dot(flat_normal, s.to_eye), 0.25) + 1.0 / max(abs(facing), 0.25) - 2.0;
    float through = object.emissive.r * (1.0 - gold) * exp(-0.55 * slant);
    vec3 deeper = albedo * mix(vec3(1.0), albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 1e-3), 0.5);
    float open = openness(flat_normal);

    vec3 color = reflected_around(s) * open + deeper * through * diffuse_around(-flat_normal) * open;
    color += (reflected(s, frame.to_light) + deeper * through * max(-facing, 0.0)) * frame.light_color * sun;
    float rim = pow(1.0 - max(dot(flat_normal, s.to_eye), 0.0), 3.0);
    color += mix(albedo, vec3(1.0), 0.25) * rim * object.emissive.g * (diffuse_around(flat_normal) + frame.light_color * sun * 0.15) * open;
    for (int i = 0; i < lamp_count; i++) {
        vec3 to_lamp = lamps[i].position - v_world;
        float d2 = max(dot(to_lamp, to_lamp), 1e-4);
        vec3 l = to_lamp / sqrt(d2);
        float strength = lamp_strength(lamps[i], l, d2) / d2;
        if (strength == 0.0) continue;
        vec3 side = dot(flat_normal, l) < 0.0 ? -flat_normal : flat_normal;
        color += (reflected(s, l) + deeper * through * max(-dot(flat_normal, l), 0.0)) * lamps[i].color * strength * lamplight(lamps[i], side);
    }
    finish(color);
}
