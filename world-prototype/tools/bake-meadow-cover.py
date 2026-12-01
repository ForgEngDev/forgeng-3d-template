"""Bake the ground fibre, tussock relief and swath channels used by the meadow shader."""
from pathlib import Path

import numpy as np
from PIL import Image

assets = Path(__file__).resolve().parents[1] / "src/assets/landscape"
size = 512
rng = np.random.default_rng(57231)
y, x = np.mgrid[:size, :size] / size


def periodic_noise(cols, rows):
    grid = rng.uniform(-1, 1, (rows, cols))
    ix, iy = (x * cols).astype(int), (y * rows).astype(int)
    u, v = x * cols - ix, y * rows - iy
    u, v = u*u*(3-2*u), v*v*(3-2*v)
    a = grid[iy, ix] * (1-u) + grid[iy, (ix+1) % cols] * u
    b = grid[(iy+1) % rows, ix] * (1-u) + grid[(iy+1) % rows, (ix+1) % cols] * u
    return a * (1-v) + b * v


# This channel is sampled independently at the original ground-fibre scale.
photo = Image.open(assets / "grass-color.webp").convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
srgb = np.asarray(photo) / 255
linear = np.where(srgb <= .04045, srgb/12.92, ((srgb+.055)/1.055)**2.4)
fibre = (linear @ [.2126, .7152, .0722]) / (.144*2)

# A seamless 13 m patch of tussocks. The leeward side of each crown is shaded
# and its windward tips catch light. Both survive filtering at oblique angles.
mass = .61*periodic_noise(20, 29) + .28*periodic_noise(45, 64) + .11*periodic_noise(80, 121)
shade = mass - np.roll(mass, (4, 6), (0, 1))
relief = .50 + .63*mass + .62*shade
swaths = .50 + .43*periodic_noise(6, 9) + .18*periodic_noise(13, 21)
channels = np.stack([fibre, relief, swaths], axis=2)
Image.fromarray(np.uint8(np.clip(channels, 0, 1)*255)).save(assets / "meadow-cover.webp", lossless=True)
