#!/usr/bin/env python3
"""Builds a game for the browser into a folder that any web server can give out.

    python3 engine_web/build.py web_starter build/web [FILE_OR_FOLDER ..] [--serve]

Run it from the root of the workspace. The engine's shaders and font come along by themselves; name whatever else
the game reads, by the paths it uses. --serve shows the folder at http://localhost:8000 afterwards. BLOOD names the
compiler, if it is not `blood`, and WASM_LD the linker, if it is not `wasm-ld`. No dependencies.
"""
import argparse, functools, http.server, json, os, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ENGINE = os.path.relpath(os.path.join(HERE, "..", "engine_render"))
PAGE = ["index.html", "blueblood.js", "glsl.js"]


def files_in(path):
    if os.path.isfile(path):
        return [path]
    found = [os.path.join(folder, name) for folder, _, names in os.walk(path) for name in names]
    if not found:
        sys.exit("%s: there is nothing there" % path)
    return found


def build(package, wasm):
    """What the page is to do is not there to link with, and the page needs the game's memory. Saying so in
    package.blood would stop the tests, which are linked for this computer and not for a browser."""
    linker = shutil.which(os.environ.get("WASM_LD", "wasm-ld"))
    if not linker:
        sys.exit("wasm-ld is missing: it comes with LLVM's lld")
    with tempfile.TemporaryDirectory() as folder:
        wrapper = os.path.join(folder, "wasm-ld")
        with open(wrapper, "w") as f:
            f.write('#!/bin/sh\nexec "%s" --allow-undefined --export-memory "$@"\n' % linker)
        os.chmod(wrapper, 0o755)
        command = [os.environ.get("BLOOD", "blood"), "build", package, "--release", "--target", "wasm32-unknown-unknown", "--emit", "cdylib", "-o", wasm]
        if subprocess.run(command, env=dict(os.environ, BLOOD_WASM_LD=wrapper)).returncode != 0:
            sys.exit(1)


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("package")
    p.add_argument("out")
    p.add_argument("files", nargs="*")
    p.add_argument("--serve", action="store_true")
    a = p.parse_args()

    os.makedirs(a.out, exist_ok=True)
    wasm = os.path.join(a.out, "game.wasm")
    build(a.package, wasm)

    wanted = [os.path.join(ENGINE, "shaders"), os.path.join(ENGINE, "fonts", "sans.png")] + a.files
    files = sorted({os.path.normpath(f).replace(os.sep, "/") for w in wanted for f in files_in(w)})
    for f in files:
        if f.startswith("../") or os.path.isabs(f):
            sys.exit("%s is outside the workspace, and a page cannot reach it" % f)
        to = os.path.join(a.out, f)
        os.makedirs(os.path.dirname(to) or ".", exist_ok=True)
        shutil.copyfile(f, to)
    for name in PAGE:
        shutil.copyfile(os.path.join(HERE, "page", name), os.path.join(a.out, name))
    with open(os.path.join(a.out, "files.json"), "w") as f:
        json.dump(files, f, indent=1)
    size = os.path.getsize(wasm) + sum(os.path.getsize(f) for f in files)
    print("%s: %d files and the game, %.1f MB" % (a.out, len(files), size / 1e6))

    if a.serve:
        print("http://localhost:8000   (Ctrl+C ends it)")
        serve = functools.partial(http.server.SimpleHTTPRequestHandler, directory=a.out)
        try:
            http.server.ThreadingHTTPServer(("127.0.0.1", 8000), serve).serve_forever()
        except KeyboardInterrupt:
            pass


main()
