#version 450 core

// A glass marble with ribbons of two colours twisted inside it: the material's `tint` and `emissive`.
// Its mesh is a ball with a radius of 0.5 that is the same size each way.

#include "../../../engine_render/shaders/surface.glsl"

layout(location = 0) out vec4 out_color; // linear HDR

const float GLASS = 1.5; // how much slower light is in it
const float RIBBONS = 3.0;
const float TWIST = 2.4; // radians for each radius along the axis

// How much ribbon there is at `p`, a place in a ball with a radius of 1, and which side and colour.
// Their edges are at least as soft as a pixel, `soft`, is large.
float ribbon(vec3 p, float soft, out vec3 side, out vec3 color) {
    float around = atan(p.z, p.x) + TWIST * p.y;
    float place = around * RIBBONS / (2.0 * PI);
    float nearest = round(place);
    float out_from_axis = length(p.xz);
    float off = (place - nearest) * (2.0 * PI / RIBBONS) * out_from_axis;
    float angle = nearest * (2.0 * PI / RIBBONS) - TWIST * p.y;
    side = vec3(-sin(angle), 0.0, cos(angle));
    // Each is of one colour, with the other along its rim.
    color = mix(object.tint, object.emissive, smoothstep(0.26 - soft, 0.34 + soft, out_from_axis));
    // They narrow towards the poles and have wavy edges.
    float wide = 0.56 * sqrt(max(1.0 - p.y * p.y / 0.66, 0.0)) + 0.04 * sin(5.0 * p.y + 2.0 * nearest);
    return smoothstep(0.06 + soft, 0.02, abs(off)) * smoothstep(wide, wide - 0.06 - soft, out_from_axis);
}

// What is behind the marble where a ray leaves it at `from` towards `dir`: the sky, or what it stands on,
// as the last picture shows it.
// ponytail: it takes the ground to be right below the marble, which is wrong for one in the air.
vec3 seen_through(vec3 from, vec3 dir, float ground) {
    vec3 around = textureLod(u_reflections, dir, 1.0).rgb;
    float down = smoothstep(0.05, -0.15, dir.y);
    if (down == 0.0 || frame.mirror == 0.0) return around;
    vec3 hit = from + dir * min((from.y - ground + 0.02) / max(-dir.y, 0.05), 1.5);
    vec4 was = frame.last_view_proj * vec4(hit, 1.0);
    vec2 uv = was.xy / was.w;
    vec2 edge = smoothstep(vec2(1.0), vec2(0.9), abs(uv));
    return mix(around, min(textureLod(u_last, uv * 0.5 + 0.5, 2.0).rgb, vec3(20.0)), was.w > 0.0 ? down * edge.x * edge.y : 0.0);
}

void main() {
    const int STEPS = 32;
    vec3 normal = normalize(v_normal);
    vec3 to_eye = normalize(frame.eye - v_world);
    float size = length(object.model[0].xyz);
    float radius = 0.5 * size;
    mat3 turn = mat3(object.model) / size;
    vec3 middle = object.model[3].xyz;

    // How much sun gets to the marble, whichever way this point of it faces.
    vec3 across = normalize(cross(frame.to_light, vec3(0.31, 0.2, 0.93)));
    vec3 up = cross(frame.to_light, across);
    float sun = 0.0;
    for (int i = 0; i < 4; i++) {
        vec2 corner = vec2(i & 1, i >> 1) - 0.5;
        sun += 0.25 * sun_reaches(middle + radius * (1.1 * frame.to_light + corner.x * across + corner.y * up));
    }
    float open = openness(normal);
    float soft = 1.5 * view_texel() / radius;

    // The way through: bent on entering, past the ribbons, and bent again on leaving.
    vec3 inside = refract(-to_eye, normal, 1.0 / GLASS);
    float through = -2.0 * dot(inside, normal); // in radii
    vec3 p = transpose(turn) * normal;
    vec3 step_by = transpose(turn) * inside * through / float(STEPS);
    vec3 color = vec3(0.0);
    float left = 1.0;
    for (int i = 0; i < STEPS && left > 0.02; i++) {
        vec3 at = p + step_by * (float(i) + 0.5);
        vec3 side, paint;
        float much = ribbon(at, soft, side, paint);
        if (much == 0.0) continue;
        vec3 facing = turn * side;
        facing *= dot(facing, to_eye) < 0.0 ? -1.0 : 1.0;
        // The ball gathers sunlight towards its far side.
        float gathered = 1.0 + 2.0 * pow(max(dot(turn * at, -frame.to_light), 0.0), 2.0);
        vec3 light = diffuse_around(facing) * open + frame.light_color * sun * (0.35 + 0.45 * abs(dot(facing, frame.to_light))) * gathered;
        float hides = 1.0 - exp(-much * through * 40.0 / float(STEPS));
        color += left * hides * paint * light;
        left *= 1.0 - hides;
    }
    vec3 far_side = normalize(normal + inside * through);
    vec3 leaving = refract(inside, -far_side, GLASS);
    // The glass itself has a little of the first colour, which shows more where it is thicker.
    vec3 clear = exp(-through * (0.06 + 0.55 * (1.0 - object.tint)));
    vec3 behind = seen_through(middle + far_side * radius, leaving, middle.y - radius);
    behind += frame.light_color * sun * 0.5 * pow(max(dot(far_side, -frame.to_light), 0.0), 8.0);
    color = (color + left * behind) * clear;

    Surface s;
    s.normal = normal;
    s.to_eye = to_eye;
    s.diffuse = vec3(0.0);
    s.f0 = vec3(0.04);
    s.roughness = object.roughness;
    s.a2 = pow(object.roughness, 4.0);
    float bounced = 0.04 + 0.96 * pow(1.0 - max(dot(normal, to_eye), 0.0), 5.0);
    color = mix(color, light_from(reflect(-to_eye, normal), s.roughness) * open, bounced);
    color += reflected(s, frame.to_light) * frame.light_color * sun;
    out_color = vec4(min(fogged(color, v_world - frame.eye), vec3(60000.0)), open_kept);
}
