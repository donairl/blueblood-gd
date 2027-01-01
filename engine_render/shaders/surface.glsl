// Lighting for anything that `surface.vert` draws: a sun, lamps and everything around, with glTF's lamp
// falloff.

#include "frame.glsl"
#include "object.glsl"
#include "light.glsl"
#include "fog.glsl"

layout(location = 0) in vec3 v_normal;
layout(location = 1) in vec3 v_color;
layout(location = 2) in vec2 v_uv;
layout(location = 3) in vec3 v_world;

layout(binding = 6) uniform sampler2D u_returned; // how much of them, by viewing angle and roughness
layout(binding = 7) uniform sampler2DArrayShadow u_view; // the depth of what the camera sees
layout(binding = 8) uniform sampler2D u_last; // the picture before this one, blurred more in each level

const float PI = 3.14159265359;

// The point to look up for `v_world`, in a map that looks along `axis` with texels this big here. It is
// off the surface just far enough that the filter does not find the surface itself: further the more
// edge-on the map sees it.
vec3 off_surface(vec3 n, vec3 axis, float texel) {
    float facing = dot(n, axis);
    return v_world + n * texel * (0.3 + 2.8 * sqrt(max(1.0 - facing * facing, 0.0)));
}

vec3 in_sun_map(int layer, vec3 n) {
    return (shadows.sun[layer] * vec4(off_surface(n, frame.to_light, shadows.sun_texels[layer]), 1.0)).xyz;
}

// How much of the sun reaches this point of a surface facing `n`.
float sunlight(vec3 n) {
    float limit = 1.0 - 4.0 / float(textureSize(u_sun_shadow, 0).x); // leaves room for the filter
    for (int i = 0; i < shadows.cascades; i++) {
        vec3 at = in_sun_map(i, n);
        float edge = max(max(abs(at.x), abs(at.y)), abs(at.z));
        if (edge >= limit) continue;
        // Blend into the next map, or out of the last one, so there is no seam.
        float fade = smoothstep(0.9 * limit, limit, edge);
        float beyond = 1.0;
        if (fade > 0.0 && i + 1 < shadows.cascades) beyond = lit_share(u_sun_shadow, i + 1, in_sun_map(i + 1, n));
        return mix(lit_share(u_sun_shadow, i, at), beyond, fade);
    }
    return 1.0;
}

// How much of a lamp reaches this point past the things in its maps.
float lamplight(Lamp lamp, vec3 n) {
    if (lamp.map < 0 || lamp.map >= shadows.lamp_maps) return 1.0;
    int map = lamp.map + (lamp.cone_scale == 0.0 ? facing_map(v_world - lamp.position) : 0);
    mat4 m = shadows.lamps[map];
    vec3 axis = vec3(m[0][3], m[1][3], m[2][3]); // the way the map looks
    float spread = 1.0 / length(vec3(m[0][0], m[1][0], m[2][0])); // its half-width at a depth of 1
    float depth = (m * vec4(v_world, 1.0)).w;
    float texel = 2.0 * depth * spread / float(textureSize(u_lamp_shadows, 0).x);
    vec4 at = m * vec4(off_surface(n, axis, texel), 1.0);
    return lit_share(u_lamp_shadows, map, at.xyz / at.w);
}

struct Surface {
    vec3 normal;
    vec3 to_eye;
    vec3 diffuse;
    vec3 f0;
    float roughness;
    float a2; // roughness to the fourth power
};

// What the surface reflects of white light from `l`, as strong as `Light` and `Lamp` colours mean it:
// those already have pi in them, so diffuse is not divided by it and the highlight gains it.
vec3 reflected(Surface s, vec3 l) {
    vec3 h = normalize(l + s.to_eye);
    float n_l = max(dot(s.normal, l), 0.0);
    float n_v = max(dot(s.normal, s.to_eye), 1e-4);
    float n_h = max(dot(s.normal, h), 0.0);
    float v_h = max(dot(s.to_eye, h), 0.0);

    // Cook-Torrance: GGX facets, height-correlated Smith masking and Schlick's Fresnel.
    float spread = n_h * n_h * (s.a2 - 1.0) + 1.0;
    float facets = s.a2 / (PI * spread * spread);
    float masking = 0.5 / (n_l * sqrt(n_v * n_v * (1.0 - s.a2) + s.a2) + n_v * sqrt(n_l * n_l * (1.0 - s.a2) + s.a2));
    vec3 fresnel = s.f0 + (1.0 - s.f0) * pow(1.0 - v_h, 5.0);
    return (s.diffuse * (1.0 - fresnel) + PI * facets * masking * fresnel) * n_l;
}

// Whether the camera sees past the point `at`, in clip space.
float in_view(vec4 at) {
    vec3 p = at.xyz / at.w * 0.5 + 0.5;
    return at.w > 0.0 ? texture(u_view, vec4(p.xy, 0.0, p.z)) : 1.0;
}

// How large a texel of that map is here. One and a half of them off the surface is out of its own way,
// whatever its slope.
float view_texel() {
    mat4 m = transpose(frame.view_proj);
    return 2.0 / (gl_FragCoord.w * min(length(m[0].xyz), length(m[1].xyz)) * float(textureSize(u_view, 0).x));
}

// What `openness` found, for the pixel's alpha: there the next picture finds it again.
float open_kept = 1.0;

// How much of the light from all around reaches this point: the share of short rays that nothing in
// view blocks. `flat_normal` is the mesh's own.
// Each pixel of a 2 x 2 block looks along its own quarter of the rays, and then they share. Of those, it
// looks along a quarter in each picture, and adds what the pictures before found, which is in the last
// one's alpha. So a shader that calls this has to write `open_kept` there.
// ponytail: what has just come into view, or moves, is wrong for a few pictures: it takes what was there
// before. Keep the depth of the last picture too if that shows.
// A shader may ask for fewer rays, in fours, where large surfaces come near the camera.
#ifndef OPEN_RAYS
#define OPEN_RAYS 32
#endif
float openness(vec3 flat_normal) {
    const int RAYS = OPEN_RAYS;
    const int STEPS = 4;
    const int EACH = max(RAYS / 16, 1); // rays of one pixel in one picture
    if (shadows.occlusion == 0.0) return 1.0;
    vec3 to_eye = frame.eye - v_world;
    vec4 from = frame.view_proj * vec4(v_world + flat_normal * 1.5 * view_texel(), 1.0);
    // Only what is less than this far in front of a ray can be in its way.
    vec4 nearer = frame.view_proj * vec4(to_eye * min(shadows.occlusion / length(to_eye), 0.5), 0.0);

    vec3 across = normalize(abs(flat_normal.y) > 0.9 ? cross(vec3(1.0, 0.0, 0.0), flat_normal) : cross(vec3(0.0, 1.0, 0.0), flat_normal));
    vec3 up = cross(flat_normal, across);
    int first = block_corner();
    int picture = int(frame.picture);
    // Turned anew once all rays have had their picture.
    float turn = 6.2831853 * fract(block_noise() + 0.61803399 * float(picture >> 2));
    float open = 0.0;
    for (int k = 0; k < EACH; k++) {
        // Towards where a diffuse surface gets its light from, on a golden-angle spiral.
        int i = (first + 4 * (picture & 3) + 16 * k) % RAYS;
        float share = (float(i) + 0.5) / float(RAYS);
        float angle = float(i) * 2.3999632 + turn;
        vec3 d = (across * cos(angle) + up * sin(angle)) * sqrt(share) + flat_normal * sqrt(1.0 - share);
        vec4 along = frame.view_proj * vec4(d * shadows.occlusion, 0.0);
        float clear = 1.0;
        for (int j = 0; j < STEPS; j++) {
            vec4 at = from + along * (float(j) + (float(first) + 0.5) / 4.0) / float(STEPS);
            float seen = in_view(at);
            if (seen < 1.0) clear = min(clear, 1.0 - in_view(at + nearer) * (1.0 - seen));
        }
        open += clear;
    }
    open = block_share(vec3(open / float(EACH))).x;
    if (frame.remembers > 0.0) {
        vec4 was = frame.last_view_proj * vec4(v_world, 1.0);
        vec2 uv = was.xy / was.w;
        if (was.w > 0.0 && max(abs(uv.x), abs(uv.y)) < 1.0) open = mix(textureLod(u_last, uv * 0.5 + 0.5, 0.0).a, open, 0.15);
    }
    open_kept = open;
    return open;
}

// What a white diffuse surface facing `n` reflects of the environment.
vec3 diffuse_around(vec3 n) {
    vec4 sum = environment.diffuse[0]
        + environment.diffuse[1] * n.y + environment.diffuse[2] * n.z + environment.diffuse[3] * n.x
        + environment.diffuse[4] * n.x * n.y + environment.diffuse[5] * n.y * n.z
        + environment.diffuse[6] * (3.0 * n.z * n.z - 1.0)
        + environment.diffuse[7] * n.x * n.z + environment.diffuse[8] * (n.x * n.x - n.y * n.y);
    return max(sum.rgb, 0.0);
}

// What is in view from `from` towards `dir`, which the last picture shows, and how sure that is. Rougher
// surfaces see it more blurred.
// ponytail: only what the camera sees can show in a reflection. What is behind it, out of the picture or
// hidden takes a second camera or ray tracing.
vec4 seen_in_view(vec3 from, vec3 dir, float roughness) {
    const int STEPS = 40;
    if (frame.mirror == 0.0) return vec4(0.0);
    vec4 start = frame.view_proj * vec4(from, 1.0);
    vec4 along = frame.view_proj * vec4(dir * frame.mirror, 0.0);
    vec4 eye = frame.view_proj * vec4(frame.eye, 1.0);
    // Each pixel of a 2 x 2 block looks at every fourth place along its ray, and then they share the
    // nearest place where one of them found something. 2 is for nothing.
    float noise = block_noise();
    float found = 2.0;
    for (int i = block_corner(); i < STEPS; i += 4) {
        // Closer together near the surface, where things that touch it are.
        float t = (float(i) + noise) / float(STEPS);
        t = max(t * t, 0.002);
        vec4 at = start + along * t;
        vec2 spot = at.xy / at.w;
        if (at.w <= 0.0 || max(abs(spot.x), abs(spot.y)) >= 1.0) break;
        if (in_view(at) < 0.5) {
            // Behind something: in it, or only hidden by it?
            float step_before = max(float(i) - 1.0 + noise, 0.0) / float(STEPS);
            float deep = max((t - step_before * step_before) * frame.mirror * 1.5, 0.12);
            if (in_view(mix(at, eye, min(deep / at.w, 0.5))) < 0.5) continue;
            found = t;
            break;
        }
    }
    vec2 corner = vec2(ivec2(gl_FragCoord.xy) & 1);
    float row = min(found, found + dFdxFine(found) * (1.0 - 2.0 * corner.x));
    float t = min(row, row + dFdyFine(row) * (1.0 - 2.0 * corner.y));
    // A neighbour's ray is not quite this one, where the surface is bumpy or ends: this one may come
    // behind the same thing a little later, before the next place it looked at itself.
    if (!(t > 0.0)) t = found;
    if (t < found && in_view(start + along * t) >= 0.5) {
        float place = round(sqrt(t) * float(STEPS) - noise);
        t = found;
        for (int k = 1; k < 4; k++) {
            float next = (place + float(k) + noise) / float(STEPS);
            next *= next;
            if (next >= found) break;
            if (in_view(start + along * next) < 0.5) { t = next; break; }
        }
    }
    if (t > 1.0) return vec4(0.0);
    // Between there and the place before it, where the surface is.
    float low = max(sqrt(t) - 1.0 / float(STEPS), 0.0);
    low *= low;
    for (int j = 0; j < 5; j++) {
        float middle = 0.5 * (low + t);
        if (in_view(start + along * middle) < 0.5) t = middle; else low = middle;
    }
    vec3 hit = from + dir * frame.mirror * t;
    vec4 was = frame.last_view_proj * vec4(hit, 1.0);
    vec2 uv = was.xy / was.w;
    if (was.w <= 0.0 || max(abs(uv.x), abs(uv.y)) >= 1.0) return vec4(0.0);
    float pixel = was.w / (length(transpose(frame.last_view_proj)[1].xyz) * 0.5 * float(textureSize(u_last, 0).y));
    float blur = roughness * roughness * frame.mirror * t / pixel;
    vec3 color = textureLod(u_last, uv * 0.5 + 0.5, log2(max(blur, 1.0))).rgb;
    vec2 edge = smoothstep(vec2(1.0), vec2(0.8), abs(uv));
    return vec4(min(color, vec3(50.0)), edge.x * edge.y * smoothstep(1.0, 0.7, t));
}

// The light that comes from `dir` to this surface, which spreads it by its roughness.
vec3 light_from(vec3 dir, float roughness) {
    vec3 sky = textureLod(u_reflections, dir, roughness * float(environment.levels - 1)).rgb;
    // Blurring one sharp look is no substitute for many on rough surfaces, so these fade out of it.
    float sharp = smoothstep(0.55, 0.35, roughness);
    if (sharp == 0.0) return sky;
    // A normal map can turn `dir` into the surface, which then would reflect itself.
    vec3 flat_normal = normalize(v_normal);
    dir = normalize(dir + flat_normal * 2.0 * max(0.03 - dot(dir, flat_normal), 0.0));
    vec4 seen = seen_in_view(v_world + flat_normal * 2.0 * view_texel(), dir, roughness);
    return mix(sky, seen.rgb, seen.a * sharp);
}

// What the surface reflects of the light from all around it.
vec3 reflected_around(Surface s) {
    if (environment.levels == 0) return (s.diffuse + s.f0) * frame.light_color * frame.ambient;
    float n_v = max(dot(s.normal, s.to_eye), 1e-4);
    vec3 mirrored = reflect(-s.to_eye, s.normal);
    vec3 seen = light_from(mirrored, s.roughness);
    // The split sum (Karis 2013): the table spans 0 to 1 between its outermost texels' centres.
    vec2 steps = vec2(textureSize(u_returned, 0));
    vec2 returned = textureLod(u_returned, (vec2(n_v, s.roughness) * (steps - 1.0) + 0.5) / steps, 0.0).rg;
    vec3 share = s.f0 * returned.x + returned.y;
    return s.diffuse * (1.0 - share) * diffuse_around(s.normal) + seen * share;
}
