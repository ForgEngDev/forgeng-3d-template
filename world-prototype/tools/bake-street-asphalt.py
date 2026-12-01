"""Bake repeatable neighborhood asphalt from the Formula 3D track atlases."""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter


SIZE = 1024
OVERLAP = 64
OUTPUT = Path(__file__).resolve().parents[1] / "src/assets/asphalt"


def grain(source, name):
    # The left 2048 square is mip zero. Avoid the painted track shoulder.
    with Image.open(source / f"{name}-2k.webp") as atlas:
        tile = atlas.crop((480, 480, 480 + SIZE + OVERLAP, 480 + SIZE + OVERLAP)).convert("RGB")
    detail = np.asarray(tile, dtype=np.float32) - np.asarray(tile.filter(ImageFilter.GaussianBlur(5)))
    # Track wear runs along V, including a narrow seam with a high-frequency edge.
    detail -= detail.mean(axis=0, keepdims=True)
    blend = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, OVERLAP))).astype(np.float32)
    for axis in (0, 1):
        strip = detail.swapaxes(0, axis)
        strip[:OVERLAP] = strip[SIZE:] * (1 - blend[:, None, None]) + strip[:OVERLAP] * blend[:, None, None]
        detail = strip[:SIZE].swapaxes(0, axis)
    return detail


def save(name, pixels):
    data = np.uint8(np.clip(np.rint(pixels), 0, 255))
    Image.fromarray(data).save(OUTPUT / f"{name}.webp", lossless=True, method=4)


def bake(source):
    color = grain(source, "color")
    save("color", [81, 82, 83] + 0.72 * color)
    normal_xy = np.clip(grain(source, "normal")[:, :, :2] * (0.58 / 127.5), -1, 1)
    length_sq = (normal_xy ** 2).sum(axis=2, keepdims=True)
    normal_xy /= np.sqrt(np.maximum(length_sq, 1))
    normal_z = np.sqrt(np.maximum(1 - length_sq, 0))
    save("normal", 127.5 * (1 + np.concatenate([normal_xy, normal_z], axis=2)))
    orm = grain(source, "orm")
    save("orm", np.stack([241 + 0.35 * orm[:, :, 0], 224 + 0.55 * orm[:, :, 1],
                          np.zeros_like(orm[:, :, 2])], axis=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Formula 3D/src/assets/asphalt")
    bake(parser.parse_args().source)
