// Sharing work between the pixels of each 2 x 2 block: each takes different samples, and then they
// swap results. Blocks differ by noise, which makes grain of what would be visible edges.

// Which of its block's four pixels this is.
int block_corner() {
    ivec2 corner = ivec2(gl_FragCoord.xy) & 1;
    return corner.x + 2 * corner.y;
}

// From 0 to 1, different in every block (interleaved gradient noise, Jimenez 2014).
float block_noise() {
    return fract(52.9829189 * fract(dot(vec2(ivec2(gl_FragCoord.xy) >> 1), vec2(0.06711056, 0.00583715))));
}

// The average of what the block's four pixels have.
vec3 block_share(vec3 mine) {
    vec2 corner = vec2(ivec2(gl_FragCoord.xy) & 1);
    mine += dFdxFine(mine) * (0.5 - corner.x);
    return mine + dFdyFine(mine) * (0.5 - corner.y);
}
