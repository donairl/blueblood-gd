# Makes the temple's textures, which are all its own:
#   uv run --with numpy --with scipy --with pillow make.py
# Each tiles. *_data has height or streaks in red, roughness in green and a second noise in blue.
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

N = 1024
rng = np.random.default_rng(7)


def noise(n, steep, low=1.0, stretch=(1.0, 1.0)):
    """Random hills that tile: louder the longer they are. From 0 to 1, evenly spread."""
    f = np.fft.fftfreq(n) * n
    fy, fx = np.meshgrid(f * stretch[1], f * stretch[0], indexing="ij")
    r = np.hypot(fx, fy)
    r[0, 0] = 1
    wave = np.fft.fft2(rng.normal(size=(n, n))) * r ** -steep * (r >= low)
    wave[0, 0] = 0
    a = np.fft.ifft2(wave).real
    order = np.argsort(np.argsort(a.ravel()))
    return (order / (n * n - 1)).reshape(n, n)


def cells(n, count):
    """Distance to the nearest and the second of `count` points, in pixels."""
    p = rng.random((count, 2)) * n
    tree = cKDTree(p, boxsize=n)
    y, x = np.mgrid[0:n, 0:n]
    d, _ = tree.query(np.stack([y.ravel(), x.ravel()], 1), k=2)
    return d[:, 0].reshape(n, n), d[:, 1].reshape(n, n)


def normal(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    v = np.stack([-dx, dy, np.ones_like(dx)], 2)  # +Y is up the picture
    return v / np.linalg.norm(v, axis=2, keepdims=True) * 127 / 255 + 128 / 255


def save(name, a):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(name + ".png", optimize=True)


def mix(a, b, t):
    return np.array(a) * (1 - t[..., None]) + np.array(b) * t[..., None]


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# Andesite: grey volcanic stone with pits, chips, cracks and lichen.
broad, fine = noise(N, 1.7), noise(N, 0.9, 12)
near, _ = cells(N, 2600)
pits = step(5.5, 1.5, near) * step(0.35, 0.7, noise(N, 1.2, 4))
a, b = cells(N, 26)
cracks = step(3.2, 0.0, np.abs(b - a + (noise(N, 1.4, 3) - 0.5) * 60)) * step(0.5, 0.75, noise(N, 1.5, 2))
height = broad * 0.5 + fine * 0.34 - pits * 0.32 - cracks * 0.6
stone = mix([0.235, 0.225, 0.21], [0.47, 0.45, 0.41], np.clip(0.55 * broad + 0.5 * fine - 0.05, 0, 1))
lichen = step(0.80, 0.90, noise(N, 1.25, 5)) * step(0.3, 0.6, fine)
stone = stone * (1 - 0.55 * lichen[..., None]) + np.array([0.60, 0.61, 0.52]) * 0.55 * lichen[..., None]
stone *= (1 - 0.5 * pits - 0.6 * cracks)[..., None]
save("stone", stone)
save("stone_normal", normal(gaussian_filter(height, 0.8, mode="wrap"), 7.0))
save("stone_data", np.stack([np.clip(height * 0.9 + 0.1, 0, 1), 0.72 + 0.25 * fine, noise(N, 1.5, 3)], 2))

# The forest floor: soil under dead leaves and twigs.
height = noise(N, 1.3, 3) * 0.35
floor = mix([0.085, 0.06, 0.038], [0.19, 0.135, 0.085], noise(N, 1.0, 5))
colors = np.array([[0.36, 0.20, 0.08], [0.27, 0.15, 0.07], [0.45, 0.30, 0.11], [0.20, 0.13, 0.07], [0.30, 0.30, 0.10], [0.16, 0.20, 0.07]])
for k in range(1500):
    long, turn = rng.uniform(22, 52), rng.uniform(0, 2 * np.pi)
    wide = long * rng.uniform(0.28, 0.46)
    cy, cx = rng.integers(0, N, 2)
    r = int(long) + 2
    y, x = np.mgrid[-r:r + 1, -r:r + 1]
    u = (x * np.cos(turn) + y * np.sin(turn)) / long
    v = (-x * np.sin(turn) + y * np.cos(turn)) / wide
    edge = np.clip(1 - u * u, 0, 1) ** 0.8 * (1 - 0.25 * u)
    on = np.abs(v) < edge
    vein = np.exp(-(v / 0.05) ** 2) + 0.5 * np.exp(-((np.abs(v) * 1.1 - u * 1.0) * 6 % 1 - 0.5) ** 2 / 0.01)
    iy, ix = (y[on] + cy) % N, (x[on] + cx) % N
    shade = rng.uniform(0.7, 1.2)
    floor[iy, ix] = colors[rng.integers(len(colors))] * shade * (0.85 + 0.25 * vein[on])[:, None] * (0.8 + 0.2 * (1 - np.abs(v[on] / edge[on])))[:, None]
    height[iy, ix] = 0.35 + 0.35 * k / 1500 + 0.12 * (np.abs(v[on])) * rng.uniform(-1, 1) + 0.05 * u[on] - 0.03 * vein[on]
save("floor", floor * (0.75 + 0.5 * noise(N, 1.4, 2))[..., None])
save("floor_normal", normal(gaussian_filter(height, 0.9, mode="wrap"), 5.5))
save("floor_data", np.stack([height, 0.62 + 0.3 * noise(N, 1.0, 6), noise(N, 1.6, 2)], 2))

# Bark: ridges along the trunk.
n = 512
ridges = noise(n, 1.15, 3, (1.0, 5.0))
height = np.abs(ridges * 2 - 1) ** 0.7 * 0.7 + noise(n, 1.0, 10) * 0.3
save("bark", mix([0.10, 0.075, 0.055], [0.36, 0.30, 0.235], np.clip(height, 0, 1)) * (0.8 + 0.4 * noise(n, 1.5, 2))[..., None])
save("bark_normal", normal(gaussian_filter(height, 0.8, mode="wrap"), 5.0))
save("bark_data", np.stack([height, np.full((n, n), 0.88), noise(n, 1.5, 3)], 2))

# Small waves for water, and what falls: streaks in red, foam in green and cells in blue.
waves = noise(n, 2.1, 4)
save("ripples_normal", normal(gaussian_filter(waves, 1.0, mode="wrap"), 9.0))
a, b = cells(n, 190)
foam = np.clip(1 - (b - a) / 13, 0, 1) ** 1.5 * (0.4 + 0.6 * noise(n, 1.3, 3))
save("falling", np.stack([noise(n, 1.0, 2, (1.0, 11.0)), noise(n, 1.25, 2), foam], 2))


# The button and the hints, white on nothing: how much of a letter is in red, and the key's edge in green.
def font(size, bold=False):
    return ImageFont.truetype("/usr/share/fonts/noto/NotoSans-%s.ttf" % ("Bold" if bold else "Medium"), size)


def label(name, size, parts):
    ink, keys = Image.new("L", size, 0), Image.new("L", size, 0)
    d, k = ImageDraw.Draw(ink), ImageDraw.Draw(keys)
    wide = 0
    for text, key, f in parts:
        wide += d.textlength(text, f) + (36 if key else 0) + 22
    x = (size[0] - wide + 22) / 2
    for text, key, f in parts:
        w = d.textlength(text, f)
        if key:
            tall = f.size * 0.86
            k.rounded_rectangle([x, size[1] / 2 - tall, x + w + 36, size[1] / 2 + tall], 12, outline=255, width=3)
            x += 18
        d.text((x, size[1] / 2), text, 255, f, anchor="lm")
        x += w + (18 if key else 0) + 22
    zero = Image.new("L", size, 0)
    Image.merge("RGB", [ink, keys, zero]).save(name + ".png", optimize=True)


big, small = font(46, True), font(30)
label("button_walk", (720, 128), [("Walking Mode", False, big), ("Tab", True, small)])
label("button_orbit", (720, 128), [("Cinematic Orbit Camera", False, font(42, True)), ("Tab", True, small)])
label("hint_walk", (1200, 64), [("W A S D", True, font(24)), ("Walk", False, font(26)), ("Shift", True, font(24)), ("Hurry", False, font(26)), ("Mouse", True, font(24)), ("Look", False, font(26)), ("Esc", True, font(24)), ("Free the mouse", False, font(26))])
label("hint_orbit", (1200, 64), [("Drag", True, font(24)), ("Turn", False, font(26)), ("Wheel", True, font(24)), ("Closer or further", False, font(26)), ("Esc", True, font(24)), ("Quit", False, font(26))])
