#!/usr/bin/env python3
"""Writes walker.glb: a small figure in a suit with a glass helmet, on bones, with three clips.

    python3 demos/viewer/models/make_walker.py

It is made here from a few tubes and balls, to have a model that moves without taking one from elsewhere.
Metres, +Y up, and it faces +Z. At rest it stands with its arms down.
"""
import json, math, os, struct

AROUND = 16

# name, parent, where it is in the model
BONES = [
    ("hips", None, (0.0, 0.62, 0.0)),
    ("chest", "hips", (0.0, 0.80, 0.0)),
    ("head", "chest", (0.0, 1.08, 0.0)),
    ("arm.L", "chest", (0.21, 1.00, 0.0)), ("fore.L", "arm.L", (0.21, 0.79, 0.0)),
    ("arm.R", "chest", (-0.21, 1.00, 0.0)), ("fore.R", "arm.R", (-0.21, 0.79, 0.0)),
    ("leg.L", "hips", (0.09, 0.58, 0.0)), ("shin.L", "leg.L", (0.09, 0.32, 0.0)), ("foot.L", "shin.L", (0.09, 0.06, 0.0)),
    ("leg.R", "hips", (-0.09, 0.58, 0.0)), ("shin.R", "leg.R", (-0.09, 0.32, 0.0)), ("foot.R", "shin.R", (-0.09, 0.06, 0.0)),
]
INDEX = {name: i for i, (name, _, _) in enumerate(BONES)}
PLACE = {name: at for name, _, at in BONES}

MATERIALS = [
    {"name": "suit", "pbrMetallicRoughness": {"baseColorFactor": [0.90, 0.42, 0.10, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.55}},
    {"name": "rubber", "pbrMetallicRoughness": {"baseColorFactor": [0.07, 0.07, 0.08, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.7}},
    {"name": "eyes", "pbrMetallicRoughness": {"baseColorFactor": [0.0, 0.0, 0.0, 1.0], "roughnessFactor": 1.0}, "emissiveFactor": [0.3, 1.0, 0.8],
     "extensions": {"KHR_materials_emissive_strength": {"emissiveStrength": 4.0}}},
    {"name": "glass", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorFactor": [0.75, 0.88, 1.0, 0.28], "metallicFactor": 0.0, "roughnessFactor": 0.06}},
]
SUIT, RUBBER, EYES, GLASS = 0, 1, 2, 3


def smooth(low, high, x):
    t = min(max((x - low) / (high - low), 0.0), 1.0)
    return t * t * (3.0 - 2.0 * t)


class Part:
    """All with one material: points, which bones they are on, and triangles."""

    def __init__(self):
        self.points, self.on, self.corners = [], [], []

    def add(self, points, triangles, middle, on):
        """`on` says for a point which bones it is on and how much. Triangles are turned to face away from `middle`."""
        base = len(self.points)
        self.points += points
        self.on += [on(p) for p in points]
        for a, b, c in triangles:
            pa, pb, pc = points[a], points[b], points[c]
            n = cross(sub(pb, pa), sub(pc, pa))
            out = sub(scale(add(add(pa, pb), pc), 1 / 3), middle)
            if dot(n, out) < 0:
                b, c = c, b
            self.corners += [base + a, base + b, base + c]

    def normals(self):
        sums = [(0.0, 0.0, 0.0)] * len(self.points)
        for t in range(0, len(self.corners), 3):
            a, b, c = self.corners[t:t + 3]
            n = cross(sub(self.points[b], self.points[a]), sub(self.points[c], self.points[a]))
            for v in (a, b, c):
                sums[v] = add(sums[v], n)
        return [unit(n) for n in sums]


def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def scale(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def unit(a):
    far = math.sqrt(dot(a, a))
    return scale(a, 1 / far) if far > 0 else (0.0, 1.0, 0.0)


def tube(rings):
    """Rings of (x, y, z, radius across, radius front to back), from one end to the other, closed at both."""
    points, triangles = [], []
    for x, y, z, rx, rz in rings:
        for k in range(AROUND):
            a = 2 * math.pi * k / AROUND
            points.append((x + rx * math.cos(a), y, z + rz * math.sin(a)))
    for r in range(len(rings) - 1):
        for k in range(AROUND):
            a, b = r * AROUND + k, r * AROUND + (k + 1) % AROUND
            triangles += [(a, b, a + AROUND), (b, b + AROUND, a + AROUND)]
    for r, ring in ((0, rings[0]), (len(rings) - 1, rings[-1])):
        points.append(ring[:3])
        for k in range(AROUND):
            triangles.append((len(points) - 1, r * AROUND + k, r * AROUND + (k + 1) % AROUND))
    return points, triangles


def ball(middle, radii, rows=10):
    rings = []
    for r in range(1, rows):
        a = math.pi * r / rows
        rings.append((middle[0], middle[1] - radii[1] * math.cos(a), middle[2], radii[0] * math.sin(a), radii[2] * math.sin(a)))
    points, triangles = tube(rings)
    # The two middles of the ends go out to the poles.
    points[-2] = (middle[0], middle[1] - radii[1], middle[2])
    points[-1] = (middle[0], middle[1] + radii[1], middle[2])
    return points, triangles


def all_on(bone):
    return lambda p: [(INDEX[bone], 1.0)]


def two(lower, upper, y, soft):
    """On `upper` above the height `y`, on `lower` below it, and on both within `soft` of it."""
    def on(p):
        up = smooth(y - soft, y + soft, p[1])
        return [(INDEX[upper], up), (INDEX[lower], 1.0 - up)]
    return on


def limb(x, top, joint, bottom, wide, thin, rows=7):
    # Round at the top, where it meets the body.
    rings = [(x, top + 0.6 * wide, 0.0, 0.55 * wide, 0.55 * wide), (x, top + 0.35 * wide, 0.0, 0.85 * wide, 0.85 * wide)]
    for a, b, r0, r1 in ((top, joint, wide, 0.5 * (wide + thin)), (joint, bottom, 0.5 * (wide + thin), thin)):
        for r in range(rows + (1 if b == bottom else 0)):
            t = r / rows
            rings.append((x, a + (b - a) * t, 0.0, r0 + (r1 - r0) * t, r0 + (r1 - r0) * t))
    return tube(rings)


def build():
    parts = [Part() for _ in MATERIALS]
    body = [(0.0, 0.54, 0.0, 0.10, 0.08), (0.0, 0.58, 0.0, 0.135, 0.10), (0.0, 0.66, 0.0, 0.13, 0.095), (0.0, 0.74, 0.0, 0.115, 0.085),
            (0.0, 0.82, 0.0, 0.13, 0.095), (0.0, 0.92, 0.0, 0.165, 0.11), (0.0, 1.00, 0.0, 0.17, 0.11), (0.0, 1.05, 0.0, 0.12, 0.09), (0.0, 1.08, 0.0, 0.07, 0.07)]
    parts[SUIT].add(*tube(body), (0.0, 0.8, 0.0), two("hips", "chest", 0.76, 0.08))
    # A pack on its back.
    pack = [(0.0, 0.80, -0.13, 0.09, 0.05), (0.0, 0.84, -0.13, 0.11, 0.06), (0.0, 1.00, -0.13, 0.11, 0.06), (0.0, 1.04, -0.13, 0.09, 0.05)]
    parts[RUBBER].add(*tube(pack), (0.0, 0.92, -0.13), all_on("chest"))
    for side, x in (("L", 0.21), ("R", -0.21)):
        parts[SUIT].add(*limb(x, 1.00, 0.79, 0.60, 0.052, 0.040), (x, 0.8, 0.0), two("fore." + side, "arm." + side, 0.79, 0.06))
        parts[RUBBER].add(*ball((x, 0.565, 0.0), (0.048, 0.055, 0.048)), (x, 0.565, 0.0), all_on("fore." + side))
    for side, x in (("L", 0.09), ("R", -0.09)):
        parts[SUIT].add(*limb(x, 0.60, 0.32, 0.07, 0.072, 0.052), (x, 0.32, 0.0), two("shin." + side, "leg." + side, 0.32, 0.07))
        parts[RUBBER].add(*ball((x, 0.04, 0.035), (0.062, 0.04, 0.115)), (x, 0.04, 0.035), all_on("foot." + side))
    head = (0.0, 1.21, 0.0)
    parts[RUBBER].add(*ball(head, (0.09, 0.10, 0.09)), head, all_on("head"))
    for x in (0.035, -0.035):
        parts[EYES].add(*ball((x, 1.225, 0.078), (0.018, 0.024, 0.014), rows=6), (x, 1.225, 0.078), all_on("head"))
    parts[GLASS].add(*ball(head, (0.15, 0.15, 0.15), rows=14), head, all_on("head"))
    return parts


def turn(axis, angle):
    s = math.sin(angle / 2)
    return (axis[0] * s, axis[1] * s, axis[2] * s, math.cos(angle / 2))


def times_two(a, b):
    """The turn `b`, and then `a`."""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)


X, Y, Z = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)


def walk(t):
    p = 2 * math.pi * t
    out = {"hips": ("translation", (0.012 * math.sin(p), 0.605 + 0.015 * math.cos(2 * p), 0.0))}
    turns = {"hips": turn(Y, 0.10 * math.sin(p)), "chest": times_two(turn(Y, -0.22 * math.sin(p)), turn(X, 0.06)), "head": turn(Y, 0.12 * math.sin(p))}
    for side, ahead in (("L", p), ("R", p + math.pi)):
        # A leg that comes forward bends its knee to clear the ground.
        turns["leg." + side] = turn(X, -0.55 * math.sin(ahead) - 0.12)
        turns["shin." + side] = turn(X, 0.18 + 0.95 * (0.5 + 0.5 * math.cos(ahead)) ** 2)
        turns["foot." + side] = turn(X, -0.06 + 0.22 * math.sin(ahead))
        turns["arm." + side] = turn(X, 0.50 * math.sin(ahead))
        turns["fore." + side] = turn(X, -0.45 - 0.25 * math.sin(ahead))
    return out, turns


def wave(t):
    up = smooth(0.0, 0.45, t) * (1.0 - smooth(1.55, 2.0, t))
    return {}, {
        "arm.R": turn(Z, -2.55 * up), "fore.R": turn(Z, (-0.45 + 0.5 * math.sin(2 * math.pi * 2.5 * t)) * up),
        "head": turn(Z, -0.14 * up), "chest": turn(Z, -0.05 * up), "arm.L": turn(Z, 0.12 * up),
    }


def idle(t):
    p = 2 * math.pi * t / 3.0
    breath = 1.0 + 0.025 * math.sin(2 * p)
    return {"chest": ("scale", (breath, 1.0, breath))}, {
        "head": times_two(turn(Y, 0.45 * math.sin(p)), turn(X, 0.08 * math.sin(2 * p))),
        "arm.L": turn(Z, 0.10 + 0.03 * math.sin(2 * p)), "arm.R": turn(Z, -0.10 - 0.03 * math.sin(2 * p)),
        "hips": turn(Y, 0.05 * math.sin(p)),
    }


CLIPS = [("walk", 1.0, 24, walk), ("wave", 2.0, 48, wave), ("idle", 3.0, 36, idle)]


def main():
    blob, views, accessors = bytearray(), [], []

    def store(kind, code, fmt, rows, bounds=False):
        while len(blob) % 4:
            blob.append(0)
        start = len(blob)
        for row in rows:
            blob.extend(struct.pack("<" + fmt, *row) if isinstance(row, (tuple, list)) else struct.pack("<" + fmt, row))
        views.append({"buffer": 0, "byteOffset": start, "byteLength": len(blob) - start})
        a = {"bufferView": len(views) - 1, "componentType": code, "count": len(rows), "type": kind}
        if bounds:
            a["min"] = [min(r[k] for r in rows) for k in range(3)]
            a["max"] = [max(r[k] for r in rows) for k in range(3)]
        accessors.append(a)
        return len(accessors) - 1

    primitives = []
    for material, part in enumerate(build()):
        bones, shares = [], []
        for on in part.on:
            on = sorted([o for o in on if o[1] > 0.0], key=lambda o: -o[1])[:4]
            total = sum(w for _, w in on)
            on += [(0, 0.0)] * (4 - len(on))
            bones.append(tuple(b for b, _ in on))
            shares.append(tuple(w / total for _, w in on))
        primitives.append({
            "attributes": {"POSITION": store("VEC3", 5126, "3f", part.points, True), "NORMAL": store("VEC3", 5126, "3f", part.normals()),
                           "JOINTS_0": store("VEC4", 5121, "4B", bones), "WEIGHTS_0": store("VEC4", 5126, "4f", shares)},
            "indices": store("SCALAR", 5123, "H", part.corners), "material": material,
        })

    nodes = []
    for name, parent, at in BONES:
        nodes.append({"name": name, "translation": list(sub(at, PLACE[parent]) if parent else at)})
    for i, (name, parent, _) in enumerate(BONES):
        if parent:
            nodes[INDEX[parent]].setdefault("children", []).append(i)
    nodes.append({"name": "walker", "mesh": 0, "skin": 0})
    # No bone is turned at rest, so the way back into each is only a move.
    binds = store("MAT4", 5126, "16f", [(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1) for _, _, at in BONES])

    animations = []
    for name, seconds, keys, at in CLIPS:
        times = [seconds * k / keys for k in range(keys + 1)]
        moved = [at(t) for t in times]
        when = store("SCALAR", 5126, "f", times)
        accessors[when]["min"], accessors[when]["max"] = [0.0], [seconds]
        channels, samplers = [], []
        for bone in moved[0][1]:
            samplers.append({"input": when, "output": store("VEC4", 5126, "4f", [m[1][bone] for m in moved])})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": INDEX[bone], "path": "rotation"}})
        for bone, (path, _) in moved[0][0].items():
            samplers.append({"input": when, "output": store("VEC3", 5126, "3f", [m[0][bone][1] for m in moved])})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": INDEX[bone], "path": path}})
        animations.append({"name": name, "channels": channels, "samplers": samplers})

    while len(blob) % 4:
        blob.append(0)
    doc = {
        "asset": {"version": "2.0", "generator": "make_walker.py"}, "scene": 0, "scenes": [{"nodes": [0, len(BONES)]}], "nodes": nodes,
        "meshes": [{"primitives": primitives}], "skins": [{"joints": list(range(len(BONES))), "inverseBindMatrices": binds, "skeleton": 0}],
        "animations": animations, "materials": MATERIALS, "extensionsUsed": ["KHR_materials_emissive_strength"],
        "buffers": [{"byteLength": len(blob)}], "bufferViews": views, "accessors": accessors,
    }
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "walker.glb")
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
    print(path, 28 + len(text) + len(blob), "bytes,", sum(len(p.points) for p in build()), "points")


main()
