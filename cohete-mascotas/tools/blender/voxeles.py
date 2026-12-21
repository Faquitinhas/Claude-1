"""Animales de bloques para el juego (estilo studs).

Convierte los animales de animales.py (campos de distancia, los mismos que usa
Blender para los modelos) en cajas de plástico: se rellena una grilla de vóxeles
con la forma de cada pieza, se pinta cada vóxel con la pintura del animal, se
reducen los colores a una paleta corta y se juntan los vóxeles iguales en cajas
grandes (menos piezas). Lune (tools/builders/Voxels.luau) arma con eso los
modelos de ReplicatedStorage.Assets.Pets, así que el juego los trae puestos sin
importar nada en Studio.

Uso (con el Python que tiene bpy, porque bichos.py lo importa):
    python tools/blender/voxeles.py [--solo zorro,vaca] [--out ruta.json]

Coordenadas del juego: Y arriba, el frente mira a -Z, patas en y = 0, studs.
"""

import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402,F401  (bichos.py usa bmesh, que viene con bpy)
import animales  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_OUT = os.path.normpath(os.path.join(HERE, "..", "builders", "data", "voxel_pets.json"))

ROWS = 15  # vóxeles de alto de un animal mediano
MIN_VOX, MAX_VOX = 0.16, 0.3
PALETTE = 12  # colores por animal (como mucho)
GLASS = ("Bubble", "Glass")


def voxel_size(height):
    return float(np.clip(height / ROWS, MIN_VOX, MAX_VOX))


def _union_top(cr, step):
    """Punto más alto del animal (unidades del modelo), buscando en una grilla."""
    lo = np.min([p.solid.bounds()[0] for p in cr.pieces], axis=0)
    hi = np.max([p.solid.bounds()[1] for p in cr.pieces], axis=0)
    xs = np.arange(lo[0], hi[0] + step, step, dtype=np.float32)
    ys = np.arange(lo[1], hi[1] + step, step, dtype=np.float32)
    zs = np.arange(lo[2], hi[2] + step, step, dtype=np.float32)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], axis=1)
    inside = np.zeros(len(P), dtype=bool)
    for piece in cr.pieces:
        plo, phi = piece.solid.bounds()
        m = np.all((P >= plo - step) & (P <= phi + step), axis=1)
        if m.any():
            inside[m] |= piece.solid(P[m]) < 0
    if not inside.any():
        return float(hi[1])
    return float(P[inside, 1].max())


def _kmeans(colors, weights, k, seed=1):
    """Paleta corta: k-means sobre los colores visibles (pesados por cuántos hay)."""
    uniq, inv = np.unique(np.round(colors * 255).astype(np.int32), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    w = np.bincount(inv, weights=weights, minlength=len(uniq)).astype(np.float64)
    pts = uniq.astype(np.float64) / 255
    if len(pts) <= k:
        return pts, inv
    rng = np.random.default_rng(seed)
    centers = [pts[np.argmax(w)]]
    for _ in range(k - 1):
        d2 = np.min(((pts[:, None, :] - np.array(centers)[None]) ** 2).sum(-1), axis=1)
        prob = d2 * w
        if prob.sum() <= 0:
            break
        centers.append(pts[rng.choice(len(pts), p=prob / prob.sum())])
    C = np.array(centers)
    for _ in range(25):
        lab = np.argmin(((pts[:, None, :] - C[None]) ** 2).sum(-1), axis=1)
        for j in range(len(C)):
            m = lab == j
            if m.any():
                C[j] = np.average(pts[m], axis=0, weights=w[m] + 1e-9)
    lab = np.argmin(((pts[:, None, :] - C[None]) ** 2).sum(-1), axis=1)
    return C, lab[inv]


def _merge_close(palette, lab, weights, limit=0.07):
    """Junta colores de la paleta que casi no se distinguen (dos blancos, dos
    marrones): cada borde de color es una caja más."""
    pal = [np.array(c, dtype=np.float64) for c in palette]
    w = [float(weights[lab == i].sum()) for i in range(len(pal))]
    alias = list(range(len(pal)))
    alive = [True] * len(pal)
    while True:
        best = None
        for a in range(len(pal)):
            for b in range(a + 1, len(pal)):
                if alive[a] and alive[b]:
                    dist = float(np.linalg.norm(pal[a] - pal[b]))
                    if dist < limit and (best is None or dist < best[0]):
                        best = (dist, a, b)
        if best is None:
            break
        _, a, b = best
        keep, drop = (a, b) if w[a] >= w[b] else (b, a)
        alive[drop] = False
        w[keep] += w[drop]
        for i in range(len(alias)):
            if alias[i] == drop:
                alias[i] = keep
    alias = np.array(alias)
    return palette, alias[lab]


def _greedy_once(keys, groups, wild):
    """Junta celdas en cajas (x, luego z, luego y).
    keys: clave por celda (-1 = vacío) de las que hay que cubrir sí o sí.
    wild: celdas de adentro que no se ven: pueden ir en cualquier caja de su
    mismo grupo (también en más de una) o quedar sin cubrir."""
    nx, ny, nz = keys.shape
    used = np.zeros(keys.shape, dtype=bool)
    boxes = []

    def ok(sl, key, grp):
        return np.all(((keys[sl] == key) & ~used[sl]) | (wild[sl] & (groups[sl] == grp)))

    for j in range(ny):
        for k in range(nz):
            for i in range(nx):
                key = keys[i, j, k]
                if key < 0 or used[i, j, k]:
                    continue
                grp = groups[i, j, k]
                i1 = i + 1
                while i1 < nx and ok((slice(i1, i1 + 1), j, k), key, grp):
                    i1 += 1
                k1 = k + 1
                while k1 < nz and ok((slice(i, i1), j, k1), key, grp):
                    k1 += 1
                j1 = j + 1
                while j1 < ny and ok((slice(i, i1), j1, slice(k, k1)), key, grp):
                    j1 += 1
                used[i:i1, j:j1, k:k1] |= keys[i:i1, j:j1, k:k1] == key
                boxes.append((i, j, k, i1, j1, k1, int(key)))
    return boxes


def _greedy_boxes(keys, groups, wild):
    """Prueba los seis órdenes de ejes y se queda con el que da menos cajas.
    Devuelve [(i0, j0, k0, i1, j1, k1, key)]."""
    best = None
    for order in ((0, 1, 2), (2, 1, 0), (0, 2, 1), (2, 0, 1), (1, 0, 2), (1, 2, 0)):
        # _greedy_once barre x, z, y: llevamos los ejes elegidos a ese lugar
        perm = (order[0], order[2], order[1])
        t = lambda a: np.transpose(a, perm)  # noqa: E731
        found = _greedy_once(t(keys), t(groups), t(wild))
        if best is None or len(found) < len(best[0]):
            best = (found, perm)
    found, perm = best
    inv = np.argsort(perm)
    out = []
    for b in found:
        lo = (b[0], b[1], b[2])
        hi = (b[3], b[4], b[5])
        lo = tuple(lo[inv[a]] for a in range(3))
        hi = tuple(hi[inv[a]] for a in range(3))
        out.append((lo[0], lo[1], lo[2], hi[0], hi[1], hi[2], b[6]))
    return out


def _bubbles(cr, f, v):
    """Cascos de burbuja: una cáscara transparente con bloques del doble de
    grandes (el vidrio no necesita detalle y cada caja de más se nota en el
    rendimiento)."""
    out = []
    solids = [p for p in cr.pieces if p.material != "Bubble"]
    for piece in cr.pieces:
        if piece.material != "Bubble":
            continue
        w = 2 * v
        lo, hi = piece.solid.bounds()
        lo, hi = lo * f, hi * f
        hx = int(np.ceil(max(abs(lo[0]), abs(hi[0])) / w)) + 1
        xs = (np.arange(-hx, hx) + 0.5) * w
        ys = (np.arange(max(0, int(np.floor(lo[1] / w)) - 1), int(np.ceil(hi[1] / w)) + 1) + 0.5) * w
        zs = (np.arange(np.floor(lo[2] / w) - 1, np.ceil(hi[2] / w) + 1) + 0.5) * w
        X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
        P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], axis=1).astype(np.float32)
        d = piece.solid(P / f) * f
        occ = (d < 0) & (d > -1.05 * w)
        for other in solids:
            occ &= other.solid(P / f) * f > 0  # donde hay cuerpo, gana el cuerpo
        if not occ.any():
            continue
        rgb = np.clip(cr.colorize(piece, (P / f)[occ], crisp=True), 0, 1).mean(axis=0)
        key = np.where(occ, 0, -1).reshape(X.shape)
        no = np.zeros(X.shape, dtype=bool)
        for i0, j0, k0, i1, j1, k1, _ in _greedy_boxes(key, key, no):
            out.append(
                {
                    "p": [round(float((xs[i0] + xs[i1 - 1]) / 2), 4), round(float((ys[j0] + ys[j1 - 1]) / 2), 4), round(float((zs[k0] + zs[k1 - 1]) / 2), 4)],
                    "s": [round((i1 - i0) * w, 4), round((j1 - j0) * w, 4), round((k1 - k0) * w, 4)],
                    "c": [int(round(x * 255)) for x in rgb],
                    "mat": "Bubble",
                    **({"limb": piece.limb} if piece.limb else {}),
                }
            )
    return out


def voxelize(cr):
    pieces = cr.pieces
    lo = np.min([p.solid.bounds()[0] for p in pieces], axis=0)
    hi = np.max([p.solid.bounds()[1] for p in pieces], axis=0)
    ext = float((hi - lo).max())
    top = _union_top(cr, ext / 90)
    f = cr.height / top if cr.height and top > 0 else 1.0
    height = (cr.info.get("height") or top) * f
    v = voxel_size(height)

    # grilla en studs finales: piso en y = 0 y simétrica en x (borde en x = 0)
    flo, fhi = lo * f, hi * f
    hx = int(np.ceil(max(abs(flo[0]), abs(fhi[0])) / v)) + 1
    xs = (np.arange(-hx, hx) + 0.5) * v
    ys = (np.arange(0, int(np.ceil(fhi[1] / v)) + 1) + 0.5) * v
    z0 = np.floor(flo[2] / v) - 1
    zs = (np.arange(z0, np.ceil(fhi[2] / v) + 1) + 0.5) * v
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    shape = X.shape
    P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], axis=1).astype(np.float32)
    Pm = P / f

    n = len(P)
    # dueño de cada vóxel: la pieza cuya superficie queda más afuera en ese
    # punto (la "más adentro" según su distancia). Ojos, nariz y accesorios
    # tienen una ventaja chica para no perderse con vóxeles grandes; el vidrio
    # (casco) pierde contra todo.
    best = np.full(n, np.inf, dtype=np.float32)
    owner = np.full(n, -1, dtype=np.int32)
    clear = np.array([p.material in GLASS for p in pieces])
    for idx, piece in enumerate(pieces):
        if piece.material == "Bubble":
            continue  # las burbujas van aparte, con bloques más grandes
        d = piece.solid(Pm) * f
        small = piece.fixed or piece.material == "Neon"
        # los detalles chicos no se engordan (si no, los ojos se juntan)
        tol = 0.0 if small else 0.22 * v
        occ = d < tol
        if occ.sum() == 0:
            # piezas finitas (bigotes, cuernitos): que aparezcan igual
            tol = 0.55 * v
            occ = d < tol
        if clear[idx]:
            occ &= d > -1.05 * v  # sólo la cáscara
            score = d + 50.0
        else:
            score = d - (0.35 * v if small else 0.0)
        take = occ & (score < best)
        owner[take] = idx
        best[take] = score[take]

    occ = owner >= 0
    grid = occ.reshape(shape)

    # grupo de cada vóxel: miembro que se mueve + material + fijo
    groups = []
    group_of_piece = []
    for piece in pieces:
        g = (piece.limb or "", piece.material or "", bool(piece.fixed))
        if g not in groups:
            groups.append(g)
        group_of_piece.append(groups.index(g))
    group_of_piece = np.array(group_of_piece, dtype=np.int32)
    group = np.full(n, -1, dtype=np.int32)
    group[occ] = group_of_piece[owner[occ]]
    limb_names = sorted({g[0] for g in groups})
    limb_of_group = np.array([limb_names.index(g[0]) for g in groups], dtype=np.int32)
    limb = np.full(n, -1, dtype=np.int32)
    limb[occ] = limb_of_group[group[occ]]

    # escondidos: las seis caras tocan otro vóxel sólido del mismo miembro (el
    # vidrio deja ver lo de adentro, y donde se juntan una pata y el cuerpo la
    # pata se mueve y deja ver lo de abajo)
    solid = occ & ~clear[np.maximum(owner, 0)]
    lgrid = np.where(solid, limb, -2).reshape(shape)
    pad = np.pad(lgrid, 1, constant_values=-3)
    core = pad[1:-1, 1:-1, 1:-1]
    hidden = (
        (core >= 0)
        & (pad[2:, 1:-1, 1:-1] == core)
        & (pad[:-2, 1:-1, 1:-1] == core)
        & (pad[1:-1, 2:, 1:-1] == core)
        & (pad[1:-1, :-2, 1:-1] == core)
        & (pad[1:-1, 1:-1, 2:] == core)
        & (pad[1:-1, 1:-1, :-2] == core)
    ).ravel()
    visible = occ & ~hidden

    # color de cada vóxel visible con la pintura del animal
    col = np.zeros((n, 3), dtype=np.float32)
    for idx, piece in enumerate(pieces):
        m = visible & (owner == idx)
        if m.any():
            col[m] = np.clip(cr.colorize(piece, Pm[m], crisp=True), 0, 1)

    # paleta corta (como un juego de ladrillos)
    vis_idx = np.nonzero(visible)[0]
    palette, lab = _kmeans(col[vis_idx], np.ones(len(vis_idx)), PALETTE)
    palette, lab = _merge_close(palette, lab, np.ones(len(vis_idx)))
    color_id = np.full(n, -1, dtype=np.int32)
    color_id[vis_idx] = lab

    # los visibles hay que cubrirlos con su color; los de adentro son relleno
    # libre: cualquier caja de su grupo puede pasar por ahí
    key = np.full(n, -1, dtype=np.int64)
    key[visible] = group[visible].astype(np.int64) * 1000 + color_id[visible]
    wild = occ & hidden
    boxes = _greedy_boxes(key.reshape(shape), group.reshape(shape), wild.reshape(shape))

    out = []
    for i0, j0, k0, i1, j1, k1, kk in boxes:
        g, c = divmod(kk, 1000)
        limb, material, fixed = groups[g]
        cx = (xs[i0] + xs[i1 - 1]) / 2
        cy = (ys[j0] + ys[j1 - 1]) / 2
        cz = (zs[k0] + zs[k1 - 1]) / 2
        rgb = palette[c]
        out.append(
            {
                "p": [round(float(cx), 4), round(float(cy), 4), round(float(cz), 4)],
                "s": [round((i1 - i0) * v, 4), round((j1 - j0) * v, 4), round((k1 - k0) * v, 4)],
                "c": [int(round(x * 255)) for x in rgb],
                **({"limb": limb} if limb else {}),
                **({"mat": material} if material else {}),
                **({"fixed": True} if fixed else {}),
            }
        )
    out += _bubbles(cr, f, v)
    top_y = float(ys[np.nonzero(grid.any(axis=(0, 2)))[0].max()] + v / 2)
    return {"voxel": round(v, 4), "height": round(top_y, 3), "boxes": out, "voxels": int(occ.sum())}


def main():
    argv = sys.argv[1:]
    solo = None
    out_path = DEFAULT_OUT
    if "--solo" in argv:
        solo = argv[argv.index("--solo") + 1].split(",")
    if "--out" in argv:
        out_path = argv[argv.index("--out") + 1]
    result = {}
    if solo is None and os.path.exists(out_path):
        result = {}
    elif os.path.exists(out_path):
        with open(out_path, encoding="utf-8") as fh:
            result = json.load(fh)
    for cr in animales.all_creatures(solo):
        data = voxelize(cr)
        result[cr.id] = data
        print(f"{cr.id:22s} vóxel {data['voxel']:.3f}  alto {data['height']:.2f}  {data['voxels']:5d} vóxeles  {len(data['boxes']):4d} cajas")
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(dict(sorted(result.items())), fh, separators=(",", ":"))
    print("guardado", out_path)


if __name__ == "__main__":
    main()
