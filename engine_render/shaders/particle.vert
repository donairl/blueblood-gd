#version 450 core

// A triangle facing the camera for each particle, which moves by a formula: nothing is kept from one
// frame to the next.
// ponytail: so they pass through things, and go along when their emitter moves. To change that, keep
// them in a buffer that a compute shader updates.

#include "light.glsl"
#include "particle.glsl"

layout(location = 0) out vec2 v_at; // the particle is the circle of radius 1
layout(location = 1) flat out vec3 v_color;
layout(location = 2) flat out vec3 v_away; // from the camera
layout(location = 3) flat out float v_cover; // how much of what is behind its middle it hides

const vec2 CORNERS[3] = vec2[](vec2(-1.7320508, -1.0), vec2(1.7320508, -1.0), vec2(0.0, 2.0));

// Three numbers from 0 to 1, and the next state (pcg3d, Jarzynski and Olano 2020).
vec3 random(inout uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z;
    v.y += v.z * v.x;
    v.z += v.x * v.y;
    return vec3(v >> 8u) / 16777216.0;
}

// How far along it gets in `t` seconds against the drag: from the speed it starts with in x, and from
// the acceleration in y.
vec2 travel(float t) {
    float k = particles.drag * t;
    if (k < 0.01) return vec2(t * (1.0 - 0.5 * k), t * t * (0.5 - k / 6.0));
    float slowed = (1.0 - exp(-k)) / k;
    return vec2(t * slowed, t * t * (1.0 - slowed) / k);
}

// What something white at `at` sends every way of the light that reaches it.
vec3 scattered(vec3 at) {
    vec3 direct = frame.light_color * sun_reaches(at);
    for (int i = 0; i < lamp_count; i++) {
        vec3 to_lamp = lamps[i].position - at;
        float d2 = max(dot(to_lamp, to_lamp), 1e-4);
        float strength = lamp_strength(lamps[i], to_lamp / sqrt(d2), d2) / d2;
        if (strength > 0.0) direct += lamps[i].color * strength * lamp_reaches(lamps[i], at);
    }
    return light_around() + direct / 4.0; // light colours go without a pi
}

void main() {
    int i = gl_VertexID / 3;
    float lives = particles.phase + particles.apart * float(i) / float(particles.count);
    float age = fract(lives);

    uvec3 state = uvec3(i, particles.generation + uint(lives), particles.seed);
    vec3 start = (random(state) * 2.0 - 1.0) * particles.spread;
    vec3 r = random(state);
    float z = r.x * 2.0 - 1.0;
    vec3 aside = vec3(sqrt(1.0 - z * z) * vec2(cos(6.2831853 * r.y), sin(6.2831853 * r.y)), z) * pow(r.z, 1.0 / 3.0);
    float size = particles.size * (0.5 + 0.5 * random(state).x);

    vec2 gone = travel(age * particles.life);
    vec3 local = start + (particles.velocity + aside * particles.scatter) * gone.x;
    vec3 at = (particles.model * vec4(local, 1.0)).xyz + vec3(0.0, particles.rise * gone.y, 0.0);

    // Smaller than a few pixels it would flicker, so then it is drawn bigger and fainter.
    mat4 m = frame.view_proj;
    vec2 zoom = vec2(length(vec3(m[0][0], m[1][0], m[2][0])), length(vec3(m[0][1], m[1][1], m[2][1])));
    vec4 middle = m * vec4(at, 1.0);
    float pixel = particles.pixel * middle.w / zoom.y; // the size of one there, in the world
    float drawn = max(size, 1.5 * pixel);

    v_at = CORNERS[gl_VertexID % 3] * (1.0 + pixel / drawn); // room for the pixels across its edge
    v_color = particles.color * (particles.glows != 0 ? vec3(1.0) : scattered(at));
    v_away = at - frame.eye;
    float shown = mix(1.0, smoothstep(0.0, 0.1, age), particles.apart); // a burst is there at once
    v_cover = particles.opacity * shown * (1.0 - age * age) * (size * size) / (drawn * drawn);
    gl_Position = middle + vec4(v_at * drawn * zoom, 0.0, 0.0);
}
