#version 450 core

// A label on rounded glass. The material's `metallic` is how it looks: plain below 0.4, and above that a
// button with a rim, which glows at 1, while the cursor is there. Exposure and the film curve come after this, so it is made to suit them.

#include "shade.glsl"

float box(vec2 p, vec2 half_size, float round) {
    vec2 q = abs(p) - half_size + round;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round;
}

void main() {
    vec2 ink = texture(u_albedo, v_uv).rg;
    vec2 wide = vec2(object.emissive.z, 1.0);
    vec2 p = (v_uv * 2.0 - 1.0) * wide;
    float pixel = fwidth(p.y);
    float glass = object.metallic;
    float off = box(p, wide, 0.5);
    float panel = clamp(0.5 - off / pixel, 0.0, 1.0);
    float rim = panel * smoothstep(3.0, 1.0, abs(off + 1.5 * pixel) / pixel);
    float letters = max(ink.r, ink.g * 0.55);
    float cover = max(panel, letters);
    int samples = int(floor(cover * 4.0 + 0.5));
    if (samples <= 0) discard;
    gl_SampleMask[0] = (1 << samples) - 1;

    vec3 behind = textureLod(u_last, gl_FragCoord.xy / vec2(textureSize(u_last, 0)), 5.0).rgb;
    vec3 color = mix(vec3(0.006, 0.014, 0.011), min(behind, vec3(1.0)) * 0.22, 0.5) / max(frame.exposure, 0.05);
    color = mix(color, vec3(0.75, 0.52, 0.20) / frame.exposure, glass * glass * 0.35);
    color = mix(color, vec3(1.0, 0.74, 0.34) * 0.9 / frame.exposure, rim * 0.75 * step(0.4, glass));
    out_color = vec4(mix(color, vec3(0.95, 0.90, 0.78) / frame.exposure, letters), 1.0);
}
