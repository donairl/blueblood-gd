# Makes the engine's font: sans.png, and the widths in ../src/font_data.blood.
#   python3 make.py /usr/share/fonts/noto/NotoSans-Medium.ttf
# The picture holds the letters of ASCII in 16 columns. Each pixel says how far it is from the letter's
# edge: half is on it, and more is inside. That keeps letters sharp at any size.
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

CELL, EM, REACH = 48, 32, 6      # pixels: a cell's side, the font's size, and how far the distance is told
LEFT, BASE = 8, 36               # where a letter begins in its cell, and the line it stands on
FINE = 8                         # drawn this much larger, to measure finely
FIRST, LAST, COLUMNS = 32, 126, 16

font = ImageFont.truetype(sys.argv[1], EM * FINE)
rows = (LAST - FIRST) // COLUMNS + 1
big = Image.new("L", (COLUMNS * CELL * FINE, rows * CELL * FINE), 0)
draw = ImageDraw.Draw(big)
widths = []
for code in range(FIRST, LAST + 1):
    i = code - FIRST
    x, y = (i % COLUMNS) * CELL + LEFT, (i // COLUMNS) * CELL + BASE
    draw.text((x * FINE, y * FINE), chr(code), font=font, fill=255, anchor="ls")
    widths.append(font.getlength(chr(code)) / (EM * FINE))
inside = np.asarray(big) >= 128


def away(mask, reach):
    """How far each pixel is from the nearest one in `mask`, up to `reach`: along columns, then rows."""
    n = reach + 1.0
    down = np.where(mask, 0.0, n)
    for step in (1, -1):
        for y in (range(1, down.shape[0]) if step == 1 else range(down.shape[0] - 2, -1, -1)):
            down[y] = np.minimum(down[y], down[y - step] + 1)
    best = np.full(down.shape, n * n)
    for dx in range(-reach, reach + 1):
        moved = np.roll(down, dx, axis=1)
        best = np.minimum(best, moved * moved + dx * dx)
    return np.minimum(np.sqrt(best), reach)


reach = REACH * FINE
far = away(inside, reach) - away(~inside, reach)          # outside is more than 0
far = far.reshape(rows * CELL, FINE, COLUMNS * CELL, FINE).mean(axis=(1, 3)) / FINE
grey = np.clip(np.round((0.5 - far / (2 * REACH)) * 255), 0, 255).astype(np.uint8)
Image.fromarray(np.stack([grey, grey, grey, np.full_like(grey, 255)], 2), "RGBA").save("sans.png", optimize=True)

with open("../src/font_data.blood", "w") as out:
    out.write("// Made by fonts/make.py together with fonts/sans.png. Do not change one without the other.\n")
    out.write("namespace engine_render\n\n")
    out.write(f"/// The font's picture: its cells' side, the size its letters were drawn at, and how many pixels the\n/// distance in it reaches, all in its pixels.\n")
    out.write(f"priv const FONT_CELL: f32 = {CELL}.0\npriv const FONT_EM: f32 = {EM}.0\npriv const FONT_REACH: f32 = {REACH}.0\n")
    out.write(f"/// Where a letter begins in its cell, and the line it stands on.\npriv const FONT_LEFT: f32 = {LEFT}.0\npriv const FONT_BASE: f32 = {BASE}.0\n")
    out.write(f"priv const FONT_COLUMNS: u64 = {COLUMNS}\npriv const FONT_ROWS: u64 = {rows}\npriv const FONT_FIRST: u8 = {FIRST}\n\n")
    out.write(f"/// How far each letter moves on to the next, as a share of the size, from the space to the tilde.\n")
    out.write(f"priv const FONT_WIDTHS: [f32; {len(widths)}] = [\n")
    for i in range(0, len(widths), 12):
        out.write("    " + ", ".join(f"{w:.4f}" for w in widths[i:i + 12]) + "\n")
    out.write("]\n")
