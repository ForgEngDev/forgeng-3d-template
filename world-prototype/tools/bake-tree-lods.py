"""Prepare camera-independent tree geometry from the unit-height source meshes."""
from pathlib import Path
import struct

import fast_simplification
import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from PIL import Image


ASSETS = Path(__file__).resolve().parents[1] / "src/assets/landscape"


def read_mesh(name):
    data = (ASSETS / (name + ".bin")).read_bytes()
    n, count = struct.unpack_from("<II", data)
    positions = np.frombuffer(data, "<f4", n * 3, 8).reshape(-1, 3)
    normals = np.frombuffer(data, "<f4", n * 3, 8 + n * 12).reshape(-1, 3)
    uv = np.frombuffer(data, "<f4", n * 2, 8 + n * 24).reshape(-1, 2)
    faces = np.frombuffer(data, "<u4", count, 8 + n * 32).reshape(-1, 3)
    return positions, normals, uv, faces


def stem_centers(tris, heights):
    # Intersect the original stem with horizontal planes to retain its lean.
    edges = tris.reshape(-1,3)
    ends = np.roll(tris, -1, axis=1).reshape(-1,3)
    centers = []
    for h in heights:
        y = np.clip(h, edges[:,1].min()+1e-5, edges[:,1].max()-1e-5)
        mask = (np.minimum(edges[:,1],ends[:,1]) <= y) & (np.maximum(edges[:,1],ends[:,1]) > y)
        a, b = edges[mask], ends[mask]
        section = a + (b-a)*((y-a[:,1])/(b[:,1]-a[:,1]))[:,None]
        centers.append((section.max(axis=0)+section.min(axis=0))/2)
    centers = np.array(centers)
    centers[:,1] = heights
    return centers


def bark_tube(centers, radii, sides, phase, root=False):
    angles = phase + np.arange(sides+1) * (2*np.pi/sides)
    radial = np.stack([np.cos(angles), np.zeros_like(angles), np.sin(angles)], axis=1)
    # Shallow root flutes taper into a rounder trunk above the soil.
    flutes = np.exp(-np.maximum(0,centers[:,1])/0.045) if root else np.zeros(len(radii))
    width = radii[:,None] * (1 + 0.15*flutes[:,None]*np.cos(3*angles))
    rings = centers[:,None] + width[:,:,None] * radial
    tangents = np.roll(rings[:,:-1],-1,axis=1) - np.roll(rings[:,:-1],1,axis=1)
    normals = np.cross(np.gradient(rings[:,:-1],axis=0),tangents)
    normals /= np.maximum(1e-12,np.linalg.norm(normals,axis=2,keepdims=True))
    normals = np.concatenate((normals,normals[:,:1]),axis=1)
    u,v = np.meshgrid(np.linspace(0,1,sides+1), -centers[:,1]*4.5)
    uv = np.stack((u,v),axis=2)
    rings_idx = np.arange(len(rings)*(sides+1)).reshape(len(rings),-1)
    a,b,c,d = rings_idx[:-1,:-1],rings_idx[1:,:-1],rings_idx[1:,1:],rings_idx[:-1,1:]
    faces = np.stack((a,b,c,a,c,d),axis=-1).reshape(-1,3)
    return tuple(grid.reshape(-1,grid.shape[-1])[faces] for grid in (rings,normals,uv))


def alder_stems(points, faces):
    graph = coo_matrix((np.ones(faces.size), (faces.ravel(),np.roll(faces,1,axis=1).ravel())),
                       shape=(len(points),len(points)))
    _, component = connected_components(graph,directed=False)
    basal = np.unique(component[points[:,1] < 0.008])
    labels = component[faces[:,0]]
    stems = sorted((points[faces[labels == k]] for k in basal), key=lambda tris: -tris[:,:,1].max())
    main = stems[0]
    heights = np.array([-0.012,0.008,0.055,0.14,0.25,0.40,0.58,0.75,0.87,main[:,:,1].max()])
    centers = stem_centers(main,heights)
    centers[:2,[0,2]] *= 0.3
    tubes = [bark_tube(centers,np.array([.046,.040,.031,.026,.023,.019,.014,.008,.004,.0006]),10,.27,True)]
    for i,stem in enumerate(stems[1:]):
        fork = .17 + .09*i
        heights = fork + (stem[:,:,1].max()-fork)*np.array([0,.08,.23,.46,.70,.87,1])
        centers = stem_centers(stem,heights)
        attachment = stem_centers(main,heights[:2])
        centers[0] = attachment[0]
        centers[1] = .55*attachment[1] + .45*centers[1]
        tubes.append(bark_tube(centers,np.array([.018,.017,.014,.010,.006,.003,.0005]),7,i+.4))
    return ~np.isin(labels,basal), tubes


def bake(name, foliage):
    positions, normals, uv, faces = read_mesh(name)
    points, welded = np.unique(positions, axis=0, return_inverse=True)
    welded_faces = welded[faces]
    _, front = np.unique(np.sort(welded_faces, axis=1), axis=0, return_index=True)
    stems = []
    if foliage:
        # Gather the largest leaf in each cell and enlarge it to cover its neighbours.
        ids = faces[front]
        tris = positions[ids]
        centers = tris.mean(axis=1)
        areas = np.linalg.norm(np.cross(tris[:,1]-tris[:,0], tris[:,2]-tris[:,0]), axis=1)
        order = np.argsort(-areas, kind="stable")
        _, first = np.unique(np.floor(centers[order] / 0.064), axis=0, return_index=True)
        chosen = order[first]
        weights = np.clip(0.090 / np.sqrt(np.maximum(areas[chosen], 1e-8)), 1.15, 7)
        tri = centers[chosen,None] + (tris[chosen] - centers[chosen,None]) * weights[:,None,None]
        source = ids[chosen]
    else:
        if name.startswith("alder-"):
            branches, stems = alder_stems(points, welded_faces[front])
            front = front[branches]
        # Weld sub-pixel twigs before decimation. The two alders contain
        # disconnected bark strips that quadric collapse alone cannot remove.
        grid = 0.016 if stems else 0.009
        cells, inverse = np.unique(np.round(points / grid), axis=0, return_inverse=True)
        average = np.zeros((len(cells), 3))
        np.add.at(average, inverse, points)
        average /= np.bincount(inverse)[:,None]
        coarse = inverse[welded_faces[front]]
        valid = np.all(np.diff(np.sort(coarse,axis=1),axis=1) != 0, axis=1)
        coarse = coarse[valid]
        _, unique = np.unique(np.sort(coarse,axis=1), axis=0, return_index=True)
        coarse = coarse[unique].astype("int32")
        budget = max(120,540 - sum(len(tube[0]) for tube in stems))
        slim, indices = fast_simplification.simplify(average, coarse, target_count=min(budget,len(coarse)))
        tri = slim[indices]
        # Transfer UVs per face to keep the seam on the correct side of a branch.
        originals = positions[faces[front]]
        _, nearest = cKDTree(originals.mean(axis=1)).query(tri.mean(axis=1))
        distances = np.linalg.norm(tri[:,:,None,:] - originals[nearest,None,:,:], axis=3)
        source = np.take_along_axis(faces[front[nearest]], distances.argmin(axis=2), axis=1)
    surfaces = [(tri,normals[source],uv[source]), *stems]
    write_cards(name + "-stand", *(np.concatenate(channel) for channel in zip(*surfaces)))


def write_cards(name, tri, normals, uv):
    vertices = tri.reshape(-1,3)
    # Both instanced passes draw two-sided triangles, including the masked shadow pass.
    idx = np.arange(len(vertices), dtype="<u4")
    with (ASSETS / (name + ".bin")).open("wb") as out:
        out.write(struct.pack("<II", len(vertices), idx.size))
        for array in (vertices, normals, uv):
            out.write(array.astype("<f4").tobytes())
        out.write(idx.tobytes())


def bake_alder_sprigs(species, cell, suffix):
    positions, _, _, faces = read_mesh(species + "-leaves")
    original = positions[faces]
    centers = original.mean(axis=1)
    areas = np.linalg.norm(np.cross(original[:,1]-original[:,0], original[:,2]-original[:,0]), axis=1)
    order = np.argsort(-areas, kind="stable")
    _, first = np.unique(np.floor(centers[order] / cell), axis=0, return_index=True)
    # Anchor each spray of leaves inside an original cluster on this particular tree.
    anchors = centers[order[first]]
    count = len(anchors)
    rng = np.random.default_rng(341 if species == "alder-a" else 762)
    yaw = np.arctan2(anchors[:,2], anchors[:,0]) + rng.uniform(-0.95, 0.95, count)
    pitch = rng.uniform(-0.8, 0.85, count)
    axis = np.stack([np.cos(yaw)*np.cos(pitch), np.sin(pitch), np.sin(yaw)*np.cos(pitch)], axis=1)
    tangent = np.stack([-np.sin(yaw), np.zeros(count), np.cos(yaw)], axis=1)
    roll = rng.uniform(-1.1, 1.1, (count,1))
    side = tangent*np.cos(roll) + np.cross(tangent,axis)*np.sin(roll)
    length = cell*rng.uniform(2.15, 3.15, (count,1))
    base = anchors - axis*length/3
    half_width = side*length*rng.uniform(0.47, 0.63, (count,1))
    tri = np.stack([base-half_width, base+half_width, base+axis*length], axis=1)
    normals = np.repeat(np.cross(side,axis)[:,None], 3, axis=1)
    uv = np.tile([[0.07,0.96],[0.93,0.96],[0.5,0.055]], (count,1,1))
    write_cards(species + "-sprigs" + suffix, tri, normals, uv)


for species in ("alder-a", "alder-b", "hornbeam"):
    bake(species + "-bark", False)
    if species == "hornbeam":
        bake(species + "-leaves", True)
    else:
        bake_alder_sprigs(species, 0.046, "-stand")

# Four canopy exposures share one material and one draw call. The original UV
# margins keep neighbouring atlas tiles apart when the texture is mipmapped.
for channel in ("color", "normal"):
    src = Image.open(ASSETS / f"hornbeam-leaves-{channel}.webp").convert("RGBA")
    tile = src.resize((512,512), Image.Resampling.LANCZOS)
    atlas = Image.new("RGBA", (1024,1024))
    for i, tint in enumerate(((0.80,0.87,0.82),(1.00,1.03,0.93),(1.24,1.17,0.98),(1.49,1.35,1.04))):
        pixels = np.array(tile)
        if channel == "color":
            pixels[:,:,:3] = np.clip(pixels[:,:,:3] * tint, 0, 255)
        atlas.paste(Image.fromarray(pixels), ((i%2)*512,(i//2)*512))
    atlas.save(ASSETS / f"hornbeam-canopy-{channel}.webp", quality=91, method=4)
