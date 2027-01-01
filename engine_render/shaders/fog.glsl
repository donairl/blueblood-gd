// Fog, and the light in it. It thins with height: by a factor of e every `frame.fog_fade`.
// ponytail: light is not dimmed on its way from a lamp or the sun, only on its way to the eye.

#include "light.glsl"
#include "block.glsl"

// How thick the fog is at a height of `y`. The limits keep what is made of it within 32-bit floats.
float fog_at(float y) { return frame.fog_density * exp(clamp((frame.fog_base - y) / frame.fog_fade, -70.0, 40.0)); }

// How much fog there is from the eye to `far` along `dir`: a share of exp(-this) gets through.
float fog_to(vec3 dir, float far) {
    // From the lower end, where it is thickest: from above low fog there is none at the eye to go by.
    float k = abs(dir.y) * far / frame.fog_fade;
    float thinning = k < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
    return min(fog_at(frame.eye.y + min(dir.y * far, 0.0)) * far * thinning, 50.0); // no light gets through 50
}

// How far along `dir` there is `depth` of it: the other way round.
float fog_reach(vec3 dir, float depth) {
    float here = fog_at(frame.eye.y);
    float q = depth * dir.y / (here * frame.fog_fade);
    return depth / here * (abs(q) < 1e-3 ? 1.0 + 0.5 * q : -log(max(1.0 - q, 1e-30)) / q);
}

// How strongly fog turns light towards the eye, when the light comes from an angle with cosine `c` to
// where the eye looks (Henyey-Greenstein). It has the pi that light colours go without.
float fog_turn(float c) {
    float g = frame.fog_forward;
    return (1.0 - g * g) / (4.0 * pow(1.0 + g * g - 2.0 * g * c, 1.5));
}

// The part of the way from the eye along `dir` that `lamp` can light, no further than `far`. It is
// empty if the second is not more than the first.
vec2 lit_way(Lamp lamp, vec3 dir, float far) {
    vec3 to = lamp.position - frame.eye;
    float middle = dot(to, dir);
    float across = lamp.range * lamp.range - dot(to, to) + middle * middle;
    if (across <= 0.0) return vec2(0.0);
    vec2 way = vec2(max(middle - sqrt(across), 0.0), min(middle + sqrt(across), far));
    if (lamp.cone_scale == 0.0) return way;
    // In the cone, a t^2 + 2 b t + c is positive.
    float edge = lamp.cone_offset / lamp.cone_scale;
    float along = dot(lamp.direction, dir);
    float start = -dot(lamp.direction, to);
    float a = along * along - edge * edge;
    float b = along * start + edge * edge * middle;
    float c = start * start - edge * edge * dot(to, to);
    float d = b * b - a * c;
    if (abs(a) < 1e-6) return way;
    if (d <= 0.0) return a < 0.0 ? vec2(0.0) : way;
    vec2 cross = (-b + vec2(-1.0, 1.0) * sqrt(d) * sign(a)) / a;
    if (a < 0.0) return vec2(max(way.x, cross.x), min(way.y, cross.y));
    return along > 0.0 ? vec2(max(way.x, cross.y), way.y) : vec2(way.x, min(way.y, cross.x));
}

// Where each ray looks for the sun's shadow. A shader may ask for more, for fine shafts of light in thick fog.
#ifndef SUN_STEPS
#define SUN_STEPS 4
#endif

// `color` seen through the fog from `away` of the eye, with the light that the fog adds.
vec3 fogged(vec3 color, vec3 away) {
    const int STEPS = 4;
    if (frame.fog_density == 0.0) return color;
    float far = length(away);
    vec3 dir = away / far;
    float through = exp(-fog_to(dir, far));
    float first = (float(block_corner()) + block_noise()) / 4.0;

    float sunlit = 0.0;
    for (int i = 0; i < SUN_STEPS; i++) {
        // Spread as the light that reaches the eye is.
        float share = (float(i) + first) / float(SUN_STEPS);
        sunlit += sun_reaches(frame.eye + dir * fog_reach(dir, -log(1.0 - share * (1.0 - through))));
    }
    vec3 light = (1.0 - through) * (light_around() + frame.light_color * fog_turn(dot(dir, frame.to_light)) * sunlit / float(SUN_STEPS));

    for (int l = 0; l < lamp_count; l++) {
        vec2 way = lit_way(lamps[l], dir, far);
        if (way.y <= way.x) continue;
        // Evenly spread angles around the lamp cancel how light falls off with distance (Kulla and
        // Fajardo 2012).
        vec3 to = lamps[l].position - frame.eye;
        float middle = dot(to, dir);
        float off = sqrt(max(dot(to, to) - middle * middle, 1e-4));
        vec2 angles = atan((way - middle) / off);
        float sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
            float t = middle + off * tan(mix(angles.x, angles.y, (float(i) + first) / float(STEPS)));
            vec3 at = frame.eye + dir * t;
            vec3 to_lamp = lamps[l].position - at;
            float d2 = max(dot(to_lamp, to_lamp), 1e-4);
            vec3 to_light = to_lamp / sqrt(d2);
            sum += lamp_strength(lamps[l], to_light, d2) * fog_at(at.y) * exp(-fog_to(dir, t)) * fog_turn(dot(to_light, dir)) * lamp_reaches(lamps[l], at);
        }
        light += lamps[l].color * sum * (angles.y - angles.x) / (off * float(STEPS));
    }
    return color * through + frame.fog_color * block_share(light);
}
