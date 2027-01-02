// Turns the engine's shaders, which are GLSL 4.50, into the GLSL ES 3.00 that WebGL2 takes.
//
// The two are close. What ES lacks is written another way here, so that one set of shaders serves both:
// places of samplers and uniform blocks are told to the program afterwards, and varyings find each other by name.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
precision highp sampler2DArrayShadow;
#define dFdxFine dFdx
#define dFdyFine dFdy
`;

// A target has a level for each halving that leaves its short side 8 pixels or more, as `Size.halvings` has it.
const LEVELS = `
int levels_of(ivec2 size) {
    int n = 1;
    while ((min(size.x, size.y) >> n) >= 8) n++;
    return n;
}
`;

// Flattens what is nearer the sun than a shadow map reaches onto its near side, where the browser has no depth
// clamp. Only views without perspective need it: nothing stands between a lamp and its near plane.
const FLATTEN_VERT = `
out highp float v_flat_depth;
flat out highp float v_flatten;
void main() {
    shader_main();
    v_flatten = gl_Position.w == 1.0 ? 1.0 : 0.0;
    v_flat_depth = gl_Position.z * 0.5 + 0.5;
    if (v_flatten > 0.5) gl_Position.z = 0.0;
}
`;
const FLATTEN_FRAG = `
in highp float v_flat_depth;
flat in highp float v_flatten;
void main() {
    shader_main();
    gl_FragDepth = v_flatten > 0.5 ? clamp(v_flat_depth, 0.0, 1.0) : gl_FragCoord.z;
}
`;

function stage(text, isVertex, samplers, blocks) {
    let out = text.replace(/^\s*#version.*$/m, "");
    out = out.replace(/layout\s*\(\s*binding\s*=\s*(\d+)\s*\)\s*(uniform\s+\w+\s+(\w+))/g, (_, unit, rest, name) => {
        samplers.set(name, Number(unit));
        return rest;
    });
    out = out.replace(/layout\s*\(\s*std140\s*,\s*binding\s*=\s*(\d+)\s*\)\s*(uniform\s+(\w+))/g, (_, place, rest, name) => {
        blocks.set(name, Number(place));
        return `layout(std140) ${rest}`;
    });
    // Only a vertex shader's inputs and a fragment shader's outputs keep their places.
    const between = isVertex ? "out" : "in";
    out = out.replace(new RegExp(`layout\\s*\\(\\s*location\\s*=\\s*\\d+\\s*\\)\\s*((?:flat\\s+)?${between}\\s)`, "g"), "$1");
    if (out.includes("textureQueryLevels")) {
        out = LEVELS.trimStart() + out.replace(/textureQueryLevels\s*\(\s*(\w+)\s*\)/g, "levels_of(textureSize($1, 0))");
    }
    // Without a mask for the samples of a pixel, half of them or more count as all.
    out = out.replace(/gl_SampleMask\[0\]\s*=\s*([^;]+);/g, "if ((($1) & 2) == 0) discard;");
    // The head must not move the numbers of the lines that the driver complains about.
    return `${HEAD}#line 1\n${out}`;
}

/// The two stages for WebGL2, with the unit of each sampler and the place of each uniform block. `flatten` is for
/// browsers without a depth clamp.
export function translate(vert, frag, flatten) {
    const [samplers, blocks] = [new Map(), new Map()];
    let v = stage(vert, true, samplers, blocks);
    let f = stage(frag, false, samplers, blocks);
    // A shader without a colour is for shadow maps.
    if (flatten && !/^\s*(layout\s*\([^)]*\)\s*)?out\s/m.test(frag)) {
        const rename = (text) => text.replace(/void\s+main\s*\(\s*(void)?\s*\)/, "void shader_main()");
        v = rename(v) + FLATTEN_VERT;
        f = rename(f) + FLATTEN_FRAG;
    }
    return { vert: v, frag: f, samplers, blocks };
}
