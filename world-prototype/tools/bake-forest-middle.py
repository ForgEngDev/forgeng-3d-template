"""Prepare the intermediate forest meshes and alpha-tested mip levels from the shipped near trees."""
from pathlib import Path
import struct

import fast_simplification
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

assets = Path(__file__).resolve().parents[1] / "src/assets/landscape"


def make_middle(name, leaves):
    data = (assets / (name + "-stand.bin")).read_bytes()
    n, count = struct.unpack_from("<II", data)
    pos = np.frombuffer(data, "<f4", n * 3, 8).reshape(-1, 3)
    normal = np.frombuffer(data, "<f4", n * 3, 8 + n * 12).reshape(-1, 3)
    uv = np.frombuffer(data, "<f4", n * 2, 8 + n * 24).reshape(-1, 2)
    faces = np.frombuffer(data, "<u4", count, 8 + n * 32).reshape(-1, 3)
    tris = pos[faces]
    centers = tris.mean(axis=1)
    if leaves:
        # Retain an outward-facing spray in each occupied volume and the extremal tips.
        radius = np.linalg.norm(centers - np.array([0, .58, 0]), axis=1)
        order = np.argsort(-radius, kind="stable")
        _, ids, occupancy = np.unique(np.floor(centers[order] / .119), axis=0,
                                      return_index=True, return_counts=True)
        selected = order[ids]
        spread = np.clip(np.sqrt(occupancy), 1, 2.25)
        result = centers[selected, None] + (tris[selected] - centers[selected, None]) * spread[:, None, None]
        tips = np.unique(np.r_[tris.reshape(-1, 3).argmax(axis=0), tris.reshape(-1, 3).argmin(axis=0)] // 3)
        result = np.concatenate([result, tris[tips]])
        result = np.clip(result, pos.min(axis=0), pos.max(axis=0))
        src = faces[np.r_[selected, tips]]
    else:
        welded, inverse = np.unique(pos, axis=0, return_inverse=True)
        cells, mapping = np.unique(np.rint(welded / .026), axis=0, return_inverse=True)
        average = np.zeros((len(cells), 3))
        np.add.at(average, mapping, welded)
        average /= np.bincount(mapping)[:, None]
        coarse = mapping[inverse[faces]]
        valid = np.all(np.diff(np.sort(coarse, axis=1), axis=1) > 0, axis=1)
        coarse = coarse[valid]
        _, unique = np.unique(np.sort(coarse, axis=1), axis=0, return_index=True)
        points, reduced = fast_simplification.simplify(average, coarse[unique].astype("int32"),
                                                        target_count=min(72, len(unique)))
        result = points[reduced]
        _, ids = cKDTree(centers).query(result.mean(axis=1))
        dist = np.linalg.norm(result[:, :, None] - tris[ids, None, :], axis=3)
        src = np.take_along_axis(faces[ids], dist.argmin(axis=2), axis=1)
    vertices = result.size // 3
    with (assets / (name + "-middle.bin")).open("wb") as f:
        f.write(struct.pack("<II", vertices, vertices))
        for array in [result, normal[src], uv[src]]:
            f.write(array.astype("<f4").tobytes())
        f.write(np.arange(vertices, dtype="<u4").tobytes())


def mask_mips(name, tiles):
    base = Image.open(assets / (name + ".webp")).convert("RGBA")
    size = base.width // 2
    sheet = Image.new("RGBA", (size, base.width))
    tile = base.width // tiles
    y = 0
    while size >= tiles * 2:
        level = base.resize((size, size), Image.Resampling.BOX)
        width = size // tiles
        for row in range(tiles):
            for col in range(tiles):
                box = (col * width, row * width, (col + 1) * width, (row + 1) * width)
                region = level.crop(box)
                src = np.array(base.getchannel("A").crop(tuple(v * tile for v in (col,row,col+1,row+1))))
                coverage = (src >= 41).mean()
                alpha = np.array(region.getchannel("A")).astype(float)
                boundary = np.quantile(alpha, 1 - coverage)
                gain = np.clip(41 / max(1, boundary), .18, 1.8)
                region.putalpha(Image.fromarray(np.uint8(np.clip(np.rint(alpha * gain), 0, 255))))
                level.paste(region, box)
        sheet.paste(level, (0, y))
        y += size
        size //= 2
    sheet.crop((0, 0, sheet.width, y)).save(assets / (name + "-mips.webp"), lossless=True, method=6)


if __name__ == "__main__":
    for species in ("alder-a", "alder-b", "hornbeam"):
        make_middle(species + "-bark", False)
        make_middle(species + ("-leaves" if species == "hornbeam" else "-sprigs"), True)
    mask_mips("woodland-crowns", 3)
    mask_mips("hornbeam-canopy-color", 2)
