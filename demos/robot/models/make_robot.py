#!/usr/bin/env python3
"""Writes robot.glb and hall.glb for demos/robot.

    python3 demos/robot/models/make_robot.py [PARTS.glb]

robot.glb is a walking machine of our own design: a dark frame with pistons under white and orange plates,
lights at its joints and a glowing core behind glass in its chest. It stands 2.4 m tall on 17 bones and has
two clips, "walk" and "idle". The legs are worked out backwards from where the feet should be, so a foot on
the ground stays where it is while the body goes on at SPEED.

Its shape is modelled in Bloodshot, in skills/bloodshot/examples/robot.blood (see skills/bloodshot/SKILL.md). An export
from there has no bones and does not move, so this script puts each piece on its bone and adds the clips:

    cp skills/bloodshot/examples/robot.blood ../bloodshot/src/examples/flagship/ && cd ../bloodshot
    ./scripts/bloodshot verify robot
    ./target/robot --set floor=false --export-glb target/robot_parts.glb --at f0
    python3 ../blueblood/demos/robot/models/make_robot.py target/robot_parts.glb

Without PARTS.glb it keeps the shape that robot.glb has already, and writes the bones and the clips again.

hall.glb is the place it walks in: a round floor with a lit track, a reactor in the middle and eight pylons.

Metres, +Y up, and the robot faces +Z. No dependencies.
"""
import json, math, os, struct, sys

# ---------------------------------------------------------------- vectors and turns

def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def length(a): return math.sqrt(dot(a, a))


def unit(a):
    far = length(a)
    return mul(a, 1 / far) if far > 1e-9 else (0.0, 1.0, 0.0)


def lerp(a, b, t): return add(mul(a, 1 - t), mul(b, t))


def smooth(low, high, x):
    t = min(max((x - low) / (high - low), 0.0), 1.0)
    return t * t * (3.0 - 2.0 * t)


X, Y, Z = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)
STILL = (0.0, 0.0, 0.0, 1.0)


def turn(axis, angle):
    s = math.sin(angle / 2)
    return (axis[0] * s, axis[1] * s, axis[2] * s, math.cos(angle / 2))


def then(a, b):
    """The turn `b`, and then `a`."""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)


def back(q): return (-q[0], -q[1], -q[2], q[3])


def turned(q, v):
    u = (q[0], q[1], q[2])
    t = mul(cross(u, v), 2.0)
    return add(add(v, mul(t, q[3])), cross(u, t))


def arc(a, b):
    """The shortest turn that takes the unit vector `a` to `b`."""
    c = cross(a, b)
    q = (c[0], c[1], c[2], 1.0 + dot(a, b))
    far = math.sqrt(sum(x * x for x in q))
    return tuple(x / far for x in q) if far > 1e-9 else turn(X, math.pi)


# ---------------------------------------------------------------- shapes

class Part:
    """All with one material."""

    def __init__(self):
        self.points, self.normals, self.on, self.corners = [], [], [], []

    def add(self, shape, on=None):
        """`on` names a bone, or says for a point which bones it is on and how much."""
        points, normals, triangles = shape
        base = len(self.points)
        self.points += points
        self.normals += [unit(n) for n in normals]
        self.on += [on(p) if callable(on) else [(on, 1.0)] for p in points]
        for a, b, c in triangles:
            face = cross(sub(points[b], points[a]), sub(points[c], points[a]))
            if dot(face, add(add(normals[a], normals[b]), normals[c])) < 0:
                b, c = c, b
            self.corners += [base + a, base + b, base + c]


def frame(w):
    w = unit(w)
    u = unit(cross(w, X if abs(w[0]) < 0.9 else Y))
    return u, cross(w, u), w


def cyl(a, b, r0, r1=None, around=12, ends=True):
    """From `a` to `b`, as thick as `r0` at the one and `r1` at the other."""
    r1 = r0 if r1 is None else r1
    u, v, w = frame(sub(b, a))
    points, normals, triangles = [], [], []
    for at, r in ((a, r0), (b, r1)):
        for k in range(around):
            t = 2 * math.pi * k / around
            out = add(mul(u, math.cos(t)), mul(v, math.sin(t)))
            points.append(add(at, mul(out, r)))
            normals.append(out)
    for k in range(around):
        n = (k + 1) % around
        triangles += [(k, n, around + k), (n, around + n, around + k)]
    if ends:
        for at, r, face in ((a, r0, mul(w, -1)), (b, r1, w)):
            first = len(points)
            for k in range(around):
                t = 2 * math.pi * k / around
                points.append(add(at, mul(add(mul(u, math.cos(t)), mul(v, math.sin(t))), r)))
                normals.append(face)
            points.append(at)
            normals.append(face)
            for k in range(around):
                triangles.append((len(points) - 1, first + k, first + (k + 1) % around))
    return points, normals, triangles


def ball(middle, radii, rows=8, around=12, q=STILL):
    if not isinstance(radii, tuple):
        radii = (radii, radii, radii)
    points, normals, triangles = [], [], []
    for r in range(rows + 1):
        a = math.pi * r / rows
        for k in range(around):
            t = 2 * math.pi * k / around
            d = (math.sin(a) * math.cos(t), -math.cos(a), math.sin(a) * math.sin(t))
            points.append(add(middle, turned(q, (d[0] * radii[0], d[1] * radii[1], d[2] * radii[2]))))
            normals.append(turned(q, (d[0] / radii[0], d[1] / radii[1], d[2] / radii[2])))
    for r in range(rows):
        for k in range(around):
            a, b = r * around + k, r * around + (k + 1) % around
            if r > 0:
                triangles.append((a, b, a + around))
            if r < rows - 1:
                triangles.append((b, b + around, a + around))
    return points, normals, triangles


def box(middle, half, q=STILL):
    points, normals, triangles = [], [], []
    for axis in range(3):
        for side in (-1.0, 1.0):
            n = [0.0, 0.0, 0.0]
            n[axis] = side
            a, b = (axis + 1) % 3, (axis + 2) % 3
            first = len(points)
            for sa, sb in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = [0.0, 0.0, 0.0]
                p[axis], p[a], p[b] = side * half[axis], sa * half[a], sb * half[b]
                points.append(add(middle, turned(q, tuple(p))))
                normals.append(turned(q, tuple(n)))
            triangles += [(first, first + 1, first + 2), (first, first + 2, first + 3)]
    return points, normals, triangles


def ring(middle, axis, across, thick, around=28, tube=8, squash=1.0):
    """A ring about `axis`. `squash` under 1 makes it narrower one way."""
    u, v, _ = frame(axis)
    w = unit(axis)
    points, normals, triangles = [], [], []
    for k in range(around):
        t = 2 * math.pi * k / around
        out = add(mul(u, math.cos(t)), mul(v, math.sin(t) * squash))
        at = add(middle, mul(out, across))
        out = unit(out)
        for j in range(tube):
            s = 2 * math.pi * j / tube
            n = add(mul(out, math.cos(s)), mul(w, math.sin(s)))
            points.append(add(at, mul(n, thick)))
            normals.append(n)
    for k in range(around):
        for j in range(tube):
            a, b = k * tube + j, k * tube + (j + 1) % tube
            c, d = ((k + 1) % around) * tube + j, ((k + 1) % around) * tube + (j + 1) % tube
            triangles += [(a, b, c), (b, d, c)]
    return points, normals, triangles


def band(y, inner, outer, around=96):
    """A flat ring that lies on the floor, seen from above."""
    points, normals, triangles = [], [], []
    for k in range(around):
        t = 2 * math.pi * k / around
        for r in (inner, outer):
            points.append((r * math.cos(t), y, r * math.sin(t)))
            normals.append(Y)
    for k in range(around):
        a, c = 2 * k, 2 * ((k + 1) % around)
        triangles += [(a, a + 1, c), (a + 1, c + 1, c)]
    return points, normals, triangles


def hose(path, thick, around=8):
    """A round hose through the places of `path`."""
    points, normals, triangles = [], [], []
    for i, at in enumerate(path):
        ahead = sub(path[min(i + 1, len(path) - 1)], path[max(i - 1, 0)])
        u, v, _ = frame(ahead)
        for k in range(around):
            t = 2 * math.pi * k / around
            out = add(mul(u, math.cos(t)), mul(v, math.sin(t)))
            points.append(add(at, mul(out, thick)))
            normals.append(out)
    for i in range(len(path) - 1):
        for k in range(around):
            a, b = i * around + k, i * around + (k + 1) % around
            triangles += [(a, b, a + around), (b, b + around, a + around)]
    return points, normals, triangles


# ---------------------------------------------------------------- the robot

HIPS, SPINE, CHEST, NECK, HEAD = (0.0, 1.10, 0.0), (0.0, 1.24, 0.0), (0.0, 1.50, 0.0), (0.0, 1.88, 0.0), (0.0, 2.00, 0.0)
WIDE = 0.17
THIGH_Y, KNEE_Y, ANKLE_Y = 1.05, 0.58, 0.12
UPPER, LOWER = THIGH_Y - KNEE_Y, KNEE_Y - ANKLE_Y

BONES = [("hips", None, HIPS), ("spine", "hips", SPINE), ("chest", "spine", CHEST), ("neck", "chest", NECK), ("head", "neck", HEAD)]
for side, s in (("L", 1.0), ("R", -1.0)):
    BONES += [
        ("shoulder." + side, "chest", (s * 0.36, 1.80, 0.0)), ("elbow." + side, "shoulder." + side, (s * 0.38, 1.40, 0.0)), ("hand." + side, "elbow." + side, (s * 0.38, 1.02, 0.0)),
        ("thigh." + side, "hips", (s * WIDE, THIGH_Y, 0.0)), ("shin." + side, "thigh." + side, (s * WIDE, KNEE_Y, 0.0)), ("foot." + side, "shin." + side, (s * WIDE, ANKLE_Y, 0.0)),
    ]
INDEX = {name: i for i, (name, _, _) in enumerate(BONES)}
PLACE = {name: at for name, _, at in BONES}


def look(name, color, metal, rough, glow=None, strength=1.0, seen=1.0):
    m = {"name": name, "pbrMetallicRoughness": {"baseColorFactor": [color[0], color[1], color[2], seen], "metallicFactor": metal, "roughnessFactor": rough}}
    if glow:
        m["emissiveFactor"] = list(glow)
        m["extensions"] = {"KHR_materials_emissive_strength": {"emissiveStrength": strength}}
    if seen < 1.0:
        m["alphaMode"] = "BLEND"
    return m


ROBOT_LOOKS = [
    look("steel", (0.56, 0.58, 0.62), 1.0, 0.30), look("dark", (0.045, 0.05, 0.055), 0.7, 0.42), look("plate", (0.86, 0.87, 0.88), 0.0, 0.28),
    look("paint", (0.95, 0.22, 0.03), 0.0, 0.32), look("chrome", (0.92, 0.93, 0.95), 1.0, 0.07), look("rubber", (0.015, 0.015, 0.017), 0.0, 0.75),
    look("light", (0.0, 0.0, 0.0), 0.0, 1.0, (0.15, 0.85, 1.0), 7.0), look("core", (0.0, 0.0, 0.0), 0.0, 1.0, (1.0, 0.42, 0.08), 4.5),
    look("glass", (0.70, 0.90, 1.0), 0.0, 0.05, seen=0.22),
]
STEEL, DARK, PLATE, PAINT, CHROME, RUBBER, LIGHT, CORE, GLASS = range(9)


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    n = struct.unpack_from("<I", data, 12)[0]
    return json.loads(data[20:20 + n]), data[28 + n:]


def rows(doc, blob, which):
    """What an accessor holds: numbers, or a tuple for each."""
    a = doc["accessors"][which]
    view = doc["bufferViews"][a["bufferView"]]
    size = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    fmt = "<%d%s" % (size, {5126: "f", 5125: "I", 5123: "H", 5121: "B"}[a["componentType"]])
    step = view.get("byteStride") or struct.calcsize(fmt)
    start = view.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = [struct.unpack_from(fmt, blob, start + k * step) for k in range(a["count"])]
    return [r[0] for r in out] if size == 1 else out


def along_back(y):
    """The waist bends: a point of it is on the bones of its own height."""
    chest = smooth(SPINE[1], CHEST[1], y)
    hips = 1.0 - smooth(HIPS[1] + 0.02, SPINE[1] + 0.06, y)
    return [(INDEX["hips"], hips), (INDEX["chest"], chest), (INDEX["spine"], max(1.0 - hips - chest, 0.0))]


def robot_from_bloodshot(path):
    """The pieces that robot.blood made. Each is named "b<bone> m<look>" and goes on that bone whole."""
    doc, blob = read_glb(path)
    p = [Part() for _ in ROBOT_LOOKS]
    for node in doc["nodes"]:
        bone, which = (int(word[1:]) for word in node["name"].split())
        assert node.get("matrix", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) == [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], node["name"]
        part = p[which]
        for prim in doc["meshes"][node["mesh"]]["primitives"]:
            points = rows(doc, blob, prim["attributes"]["POSITION"])
            base = len(part.points)
            part.points += points
            part.normals += [unit(n) for n in rows(doc, blob, prim["attributes"]["NORMAL"])]
            part.on += [along_back(q[1]) if BONES[bone][0] == "spine" else [(bone, 1.0)] for q in points]
            part.corners += [base + i for i in rows(doc, blob, prim["indices"])]
    return p


def robot_from_before(path):
    """The robot as it was written the last time, for when only the way it moves has changed."""
    doc, blob = read_glb(path)
    names = [m["name"] for m in ROBOT_LOOKS]
    p = [Part() for _ in ROBOT_LOOKS]
    for prim in doc["meshes"][0]["primitives"]:
        part = p[names.index(doc["materials"][prim["material"]]["name"])]
        at = prim["attributes"]
        part.points, part.normals, part.corners = rows(doc, blob, at["POSITION"]), rows(doc, blob, at["NORMAL"]), rows(doc, blob, prim["indices"])
        part.on = [list(zip(b, w)) for b, w in zip(rows(doc, blob, at["JOINTS_0"]), rows(doc, blob, at["WEIGHTS_0"]))]
    return p


# ---------------------------------------------------------------- how it moves

STEP, CYCLE = 0.52, 1.1
SPEED = 2 * STEP / CYCLE
ON_GROUND = 0.6


def leg(hips_at, hips_turn, side, ankle, pitch):
    """The turns of a thigh, a shin and a foot that put the ankle at a place, with the knee forward and the sole level but for `pitch`."""
    s = 1.0 if side == "L" else -1.0
    hip = add(hips_at, turned(hips_turn, sub((s * WIDE, THIGH_Y, 0.0), HIPS)))
    d = turned(back(hips_turn), sub(ankle, hip))
    far = min(length(d), UPPER + LOWER - 0.003)
    at_hip = math.acos((UPPER ** 2 + far ** 2 - LOWER ** 2) / (2 * UPPER * far))
    at_knee = math.pi - math.acos((UPPER ** 2 + LOWER ** 2 - far ** 2) / (2 * UPPER * LOWER))
    thigh = then(arc((0.0, -1.0, 0.0), unit(d)), turn(X, -at_hip))
    shin = turn(X, at_knee)
    foot = then(back(then(hips_turn, then(thigh, shin))), turn(X, pitch))
    return {"thigh." + side: thigh, "shin." + side: shin, "foot." + side: foot}


def walk(t):
    f = t / CYCLE
    p = 2 * math.pi * f
    swing = -0.085 * math.cos(p)
    hips_at = (0.034 * math.cos(p - 0.6 * math.pi), HIPS[1] - 0.062 + 0.017 * math.cos(2 * (p - 0.6 * math.pi)), 0.0)
    hips_turn = then(turn(Y, swing), turn(Z, 0.025 * math.cos(p - 0.6 * math.pi)))
    turns = {"hips": hips_turn, "spine": then(turn(Y, -0.6 * swing), turn(X, 0.06)), "chest": then(turn(Y, -1.3 * swing), turn(X, 0.03)),
             "neck": turn(Y, 0.5 * swing), "head": then(turn(Y, 0.4 * swing), turn(X, -0.05))}
    for side, s, ahead in (("L", 1.0, f), ("R", -1.0, f + 0.5)):
        u = ahead % 1.0
        if u < ON_GROUND:
            z, y, pitch = STEP * (ON_GROUND - 2 * u), ANKLE_Y, 0.0
        else:
            a = (u - ON_GROUND) / (1.0 - ON_GROUND)
            z = STEP * ON_GROUND * (-1.0 + 2.0 * (a - math.sin(2 * math.pi * a) / (2 * math.pi)))
            y = ANKLE_Y + 0.15 * math.sin(math.pi * a) ** 1.5
            pitch = 0.32 * math.sin(2 * math.pi * a) * (1.0 - 0.4 * a)
        turns.update(leg(hips_at, hips_turn, side, (s * (WIDE - 0.02), y, z), pitch))
        arm = 0.40 * math.cos(2 * math.pi * ahead)
        turns["shoulder." + side] = then(turn(X, arm + 0.05), turn(Z, s * 0.06))
        turns["elbow." + side] = turn(X, -0.42 + 0.22 * math.cos(2 * math.pi * ahead + 0.5))
        turns["hand." + side] = turn(X, -0.10)
    return {"hips": hips_at}, turns


IDLE = 5.0


def idle(t):
    p = 2 * math.pi * t / IDLE
    hips_at = (0.0, HIPS[1] - 0.025 + 0.006 * math.sin(2 * p), 0.0)
    turns = {"hips": STILL, "spine": turn(X, 0.02 + 0.012 * math.sin(2 * p)), "chest": turn(X, 0.012 * math.sin(2 * p + 0.5)),
             "neck": turn(Y, 0.30 * math.sin(p)), "head": then(turn(Y, 0.32 * math.sin(p)), turn(X, 0.06 * math.sin(2 * p)))}
    for side, s in (("L", 1.0), ("R", -1.0)):
        turns.update(leg(hips_at, STILL, side, (s * WIDE, ANKLE_Y, 0.0), 0.0))
        turns["shoulder." + side] = then(turn(X, 0.03 * math.sin(2 * p)), turn(Z, s * (0.07 + 0.015 * math.sin(2 * p))))
        turns["elbow." + side] = turn(X, -0.16 - 0.03 * math.sin(2 * p + 1.0))
        turns["hand." + side] = STILL
    return {"hips": hips_at}, turns


CLIPS = [("walk", CYCLE, 44, walk), ("idle", IDLE, 50, idle)]

# ---------------------------------------------------------------- the hall

TRACK, PYLONS, LAMP_UP = 7.0, 8, 6.2

HALL_LOOKS = [
    look("floor", (0.030, 0.034, 0.040), 0.0, 0.16), look("stone", (0.17, 0.18, 0.20), 0.0, 0.62), look("steel", (0.50, 0.52, 0.56), 1.0, 0.34),
    look("dark", (0.04, 0.045, 0.05), 0.6, 0.45), look("cold", (0.0, 0.0, 0.0), 0.0, 1.0, (0.12, 0.80, 1.0), 6.0), look("warm", (0.0, 0.0, 0.0), 0.0, 1.0, (1.0, 0.40, 0.07), 7.0),
    look("glass", (0.65, 0.88, 1.0), 0.0, 0.05, seen=0.18), look("paint", (0.95, 0.22, 0.03), 0.0, 0.4),
]
FLOOR, STONE, HSTEEL, HDARK, COLD, WARM, HGLASS, HPAINT = range(8)


def build_hall():
    p = [Part() for _ in HALL_LOOKS]
    p[FLOOR].add(cyl((0.0, -0.3, 0.0), (0.0, 0.0, 0.0), 19.0, around=96))
    # The track: two lines of light, and marks across it.
    for r in (TRACK - 0.95, TRACK + 0.95):
        p[COLD].add(band(0.004, r - 0.022, r + 0.022, around=160))
    p[WARM].add(band(0.004, 3.05, 3.10, around=96))
    p[WARM].add(band(0.004, 12.6, 12.66, around=160))
    for k in range(48):
        a = 2 * math.pi * k / 48
        q = turn(Y, -a)
        long = k % 4 == 0
        p[COLD if long else HSTEEL].add(box((TRACK * math.cos(a), 0.003, TRACK * math.sin(a)), (0.55 if long else 0.18, 0.003, 0.012), q))

    # The reactor in the middle: a core of light in a column of glass.
    p[STONE].add(cyl((0.0, 0.0, 0.0), (0.0, 0.45, 0.0), 2.4, 2.1, around=48))
    p[HSTEEL].add(ring((0.0, 0.45, 0.0), Y, 2.02, 0.05, around=64))
    p[HDARK].add(cyl((0.0, 0.45, 0.0), (0.0, 0.75, 0.0), 1.25, 1.05, around=32))
    p[WARM].add(cyl((0.0, 0.75, 0.0), (0.0, 6.4, 0.0), 0.16, around=16, ends=False))
    p[HGLASS].add(cyl((0.0, 0.75, 0.0), (0.0, 6.4, 0.0), 0.85, around=40, ends=False))
    for k in range(8):
        y = 1.15 + 0.7 * k
        p[COLD].add(ring((0.0, y, 0.0), Y, 0.50, 0.022, around=40, tube=6))
        p[HSTEEL].add(ring((0.0, y + 0.35, 0.0), Y, 0.88, 0.03, around=40, tube=6))
    p[HDARK].add(cyl((0.0, 6.4, 0.0), (0.0, 7.1, 0.0), 1.05, 1.45, around=32))
    p[WARM].add(ring((0.0, 6.42, 0.0), Y, 1.02, 0.03, around=48, tube=6))
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.26
        p[HSTEEL].add(cyl((1.95 * math.cos(a), 0.45, 1.95 * math.sin(a)), (1.20 * math.cos(a), 6.5, 1.20 * math.sin(a)), 0.055, around=10))

    # Pylons round the track, each with an arm that holds a lamp over it.
    for k in range(PYLONS):
        a = 2 * math.pi * (k + 0.5) / PYLONS
        c, s = math.cos(a), math.sin(a)
        q = turn(Y, -a)
        at = lambda r, y: (r * c, y, r * s)
        p[STONE].add(cyl(at(11.2, 0.0), at(11.2, 0.5), 0.80, 0.70, around=6))
        p[STONE].add(cyl(at(11.2, 0.5), at(11.0, 7.2), 0.50, 0.32, around=6))
        p[HSTEEL].add(box(at(9.25, 7.05), (1.95, 0.09, 0.11), q))
        p[HSTEEL].add(cyl(at(10.9, 5.6), at(9.2, 6.98), 0.045, around=8))
        p[HDARK].add(cyl(at(TRACK + 0.35, 7.0), at(TRACK + 0.35, LAMP_UP + 0.12), 0.20, 0.30, around=16))
        p[COLD if k % 2 == 0 else WARM].add(cyl(at(TRACK + 0.35, LAMP_UP + 0.12), at(TRACK + 0.35, LAMP_UP + 0.10), 0.26, around=16))
        p[COLD if k % 2 == 0 else WARM].add(box(at(10.74, 3.2), (0.012, 2.3, 0.05), q))
        p[HPAINT].add(box(at(11.16, 0.72), (0.66, 0.05, 0.66), then(q, turn(Y, math.pi / 6))))
    # A low wall at the edge, with a line of light on it.
    p[STONE].add(ring((0.0, 0.45, 0.0), Y, 15.5, 0.45, around=96, tube=4))
    p[WARM].add(band(0.905, 15.47, 15.53, around=160))
    # Some things left standing about.
    for a, r, size, q in ((0.55, 12.9, (0.5, 0.5, 0.5), 0.3), (0.62, 13.6, (0.35, 0.35, 0.35), 1.0), (2.45, 13.1, (0.6, 0.4, 0.4), 0.8), (4.05, 12.8, (0.45, 0.6, 0.45), 0.2), (5.3, 13.3, (0.5, 0.35, 0.7), 1.3)):
        p[HDARK].add(box((r * math.cos(a), size[1], r * math.sin(a)), size, turn(Y, q)))
        p[HPAINT].add(box((r * math.cos(a), 2 * size[1] + 0.012, r * math.sin(a)), (size[0] * 0.8, 0.012, size[2] * 0.25), turn(Y, q)))
    return p


# ---------------------------------------------------------------- writing

def write(name, looks, parts, bones=None, clips=()):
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

    primitives, used, count = [], [], 0
    for which, part in enumerate(parts):
        if not part.points:
            continue
        count += len(part.points)
        attributes = {"POSITION": store("VEC3", 5126, "3f", part.points, True), "NORMAL": store("VEC3", 5126, "3f", part.normals)}
        if bones:
            on_bones, shares = [], []
            for on in part.on:
                on = [(INDEX[b] if isinstance(b, str) else b, w) for b, w in on]
                on = sorted([o for o in on if o[1] > 0.0], key=lambda o: -o[1])[:4]
                total = sum(w for _, w in on)
                on += [(0, 0.0)] * (4 - len(on))
                on_bones.append(tuple(b for b, _ in on))
                shares.append(tuple(w / total for _, w in on))
            attributes["JOINTS_0"] = store("VEC4", 5121, "4B", on_bones)
            attributes["WEIGHTS_0"] = store("VEC4", 5126, "4f", shares)
        wide = len(part.points) > 65535
        primitives.append({"attributes": attributes, "indices": store("SCALAR", 5125 if wide else 5123, "I" if wide else "H", part.corners), "material": len(used)})
        used.append(looks[which])

    doc = {"asset": {"version": "2.0", "generator": "make_robot.py"}, "scene": 0, "meshes": [{"primitives": primitives}], "materials": used, "extensionsUsed": ["KHR_materials_emissive_strength"]}
    if bones:
        nodes = [{"name": n, "translation": list(sub(at, PLACE[parent]) if parent else at)} for n, parent, at in bones]
        for i, (_, parent, _) in enumerate(bones):
            if parent:
                nodes[INDEX[parent]].setdefault("children", []).append(i)
        nodes.append({"name": name, "mesh": 0, "skin": 0})
        binds = store("MAT4", 5126, "16f", [(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[0], -at[1], -at[2], 1) for _, _, at in bones])
        doc["nodes"], doc["scenes"] = nodes, [{"nodes": [0, len(bones)]}]
        doc["skins"] = [{"joints": list(range(len(bones))), "inverseBindMatrices": binds, "skeleton": 0}]
        doc["animations"] = []
        for clip, seconds, keys, at in clips:
            times = [seconds * k / keys for k in range(keys + 1)]
            moved = [at(t if k < keys else 0.0) for k, t in enumerate(times)]
            when = store("SCALAR", 5126, "f", times)
            accessors[when]["min"], accessors[when]["max"] = [0.0], [seconds]
            channels, samplers = [], []
            for bone in moved[0][1]:
                # The same turn can be written two ways. Each is written the way that is nearest the one before.
                rows = []
                for m in moved:
                    q = m[1][bone]
                    if rows and sum(a * b for a, b in zip(q, rows[-1])) < 0:
                        q = tuple(-x for x in q)
                    rows.append(q)
                samplers.append({"input": when, "output": store("VEC4", 5126, "4f", rows)})
                channels.append({"sampler": len(samplers) - 1, "target": {"node": INDEX[bone], "path": "rotation"}})
            for bone in moved[0][0]:
                samplers.append({"input": when, "output": store("VEC3", 5126, "3f", [m[0][bone] for m in moved])})
                channels.append({"sampler": len(samplers) - 1, "target": {"node": INDEX[bone], "path": "translation"}})
            doc["animations"].append({"name": clip, "channels": channels, "samplers": samplers})
    else:
        doc["nodes"], doc["scenes"] = [{"name": name, "mesh": 0}], [{"nodes": [0]}]

    while len(blob) % 4:
        blob.append(0)
    doc["buffers"], doc["bufferViews"], doc["accessors"] = [{"byteLength": len(blob)}], views, accessors
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), name + ".glb")
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)))
        f.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
        f.write(struct.pack("<II", len(blob), 0x004E4942) + blob)
    print("%s: %d bytes, %d points" % (path, 28 + len(text) + len(blob), count))


HERE = os.path.dirname(os.path.abspath(__file__))
write("robot", ROBOT_LOOKS, robot_from_bloodshot(sys.argv[1]) if len(sys.argv) > 1 else robot_from_before(os.path.join(HERE, "robot.glb")), BONES, CLIPS)
write("hall", HALL_LOOKS, build_hall())
print("it walks at %.4f m/s, a step of %.2f m every %.2f s" % (SPEED, STEP, CYCLE / 2))
