// Every shader of the engine and its demos has to be one that WebGL2 takes.
//
//     node --test engine_web/page/          (from the root of the workspace; needs glslangValidator)
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { translate } from "./glsl.js";

const ENGINE = "engine_render/shaders/";
const SCREEN = ["shrink.frag", "tonemap.frag"];

/// As `Assets.load_shader` does it: each file once.
function read(path, seen = new Set()) {
    if (seen.has(path)) return "";
    seen.add(path);
    return readFileSync(path, "utf8").replace(/^\s*#include "(.*)"\s*$/gm, (_, name) => read(join(dirname(path), name), seen));
}

function vertexFor(path) {
    const name = path.split("/").pop();
    const own = path.replace(/\.frag$/, ".vert");
    if (!path.startsWith(ENGINE)) return ["plate.frag", "fish.frag"].includes(name) ? own : `${ENGINE}surface.vert`;
    if (SCREEN.includes(name)) return `${ENGINE}fullscreen.vert`;
    return ["pbr.frag", "depth.frag"].includes(name) ? `${ENGINE}surface.vert` : own;
}

const files = execFileSync("git", ["ls-files", "*.frag"], { encoding: "utf8" }).trim().split("\n");
const pairs = files.map((f) => [vertexFor(f), f]);
pairs.push(["demos/temple/shaders/sway.vert", "demos/temple/shaders/leaf.frag"], ["demos/temple/shaders/sway.vert", `${ENGINE}depth.frag`]);

for (const [vert, frag] of pairs) {
    for (const flatten of [false, true]) {
        test(`${vert} with ${frag}${flatten ? ", without a depth clamp" : ""}`, () => {
            const dir = mkdtempSync(join(tmpdir(), "glsl-"));
            try {
                const es = translate(read(vert), read(frag), flatten);
                writeFileSync(join(dir, "a.vert"), es.vert);
                writeFileSync(join(dir, "a.frag"), es.frag);
                const said = spawnSync("glslangValidator", ["-l", join(dir, "a.vert"), join(dir, "a.frag")], { encoding: "utf8" });
                assert.equal(said.error, undefined, "glslangValidator is needed");
                assert.equal(said.status, 0, said.stdout);
            } finally {
                rmSync(dir, { recursive: true });
            }
        });
    }
}

test("places that ES has no words for are told to the program", () => {
    const es = translate(read(`${ENGINE}surface.vert`), read(`${ENGINE}pbr.frag`), false);
    assert.deepEqual(Object.fromEntries(es.blocks), { Frame: 0, Object: 1, Shadows: 2, Lamps: 3, Environment: 4 });
    assert.equal(es.samplers.get("u_last"), 8);
    assert.equal(es.samplers.size, 9);
});
