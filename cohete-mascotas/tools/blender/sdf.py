"""Modelado orgánico con campos de distancia (SDF) y marching cubes.

Cada forma es una función de distancia con signo (negativa adentro). Las formas
se funden con uniones suaves (como arcilla), se mallan con marching cubes
(scikit-image) y después Blender reduce la malla al presupuesto de triángulos.

Coordenadas del juego: Y arriba, el frente del animal mira hacia -Z, studs.
Todo trabaja sobre arreglos de puntos P de forma (N, 3) en float32.
"""

import math

import numpy as np

F = np.float32


def vec(*a):
    if len(a) == 1:
        return np.asarray(a[0], dtype=F)
    return np.asarray(a, dtype=F)


def rot(rx=0.0, ry=0.0, rz=0.0):
    """Matriz de rotación (grados, X luego Y luego Z). Columnas = ejes locales."""
    x, y, z = (math.radians(v) for v in (rx, ry, rz))
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=F)
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=F)
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=F)
    return Rz @ Ry @ Rx


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------------------
# Primitivas
# ---------------------------------------------------------------------------
class Prim:
    """Una función de distancia con su caja envolvente."""

    def __init__(self, f, lo, hi):
        self.f = f
        self.lo = vec(lo)
        self.hi = vec(hi)

    def __call__(self, P):
        return self.f(P)

    def mirrored(self):
        """Copia en espejo sobre X (para hacer las dos orejas, ojos, etc.)."""
        f = self.f

        def g(P):
            Q = P.copy()
            Q[:, 0] = np.abs(Q[:, 0])
            return f(Q)

        lo = self.lo.copy()
        hi = self.hi.copy()
        m = max(abs(float(lo[0])), abs(float(hi[0])))
        lo[0], hi[0] = -m, m
        return Prim(g, lo, hi)


def sphere(c, r):
    c = vec(c)

    def f(P):
        return np.linalg.norm(P - c, axis=1) - r

    return Prim(f, c - r, c + r)


def ellipsoid(c, radii, R=None):
    """Elipsoide con radios (rx, ry, rz); R rota los ejes."""
    c = vec(c)
    r = vec(radii)
    Rm = np.eye(3, dtype=F) if R is None else R

    def f(P):
        q = (P - c) @ Rm
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)

    m = float(r.max())
    return Prim(f, c - m, c + m)


def round_cone(a, b, ra, rb):
    """Cono redondeado entre dos esferas (a, ra) y (b, rb). Exacto (Íñigo Quílez)."""
    a, b = vec(a), vec(b)
    ba = b - a
    l2 = float(ba @ ba)
    rr = ra - rb
    a2 = l2 - rr * rr
    il2 = 1.0 / l2

    def f(P):
        pa = P - a
        y = pa @ ba
        z = y - l2
        w = pa * l2 - np.outer(y, ba)
        x2 = np.einsum("ij,ij->i", w, w)
        y2 = y * y * l2
        z2 = z * z * l2
        k = math.copysign(1.0, rr) * rr * rr * x2
        d1 = np.sqrt(x2 + z2) * il2 - rb
        d2 = np.sqrt(x2 + y2) * il2 - ra
        d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + y * rr) * il2 - ra
        return np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))

    m = max(ra, rb)
    return Prim(f, np.minimum(a, b) - m, np.maximum(a, b) + m)


def capsule(a, b, r):
    return round_cone(a, b, r, r)


def rbox(c, half, r, R=None):
    """Caja redondeada: half = medio tamaño (con el redondeo incluido)."""
    c = vec(c)
    h = vec(half) - r
    Rm = np.eye(3, dtype=F) if R is None else R

    def f(P):
        q = np.abs((P - c) @ Rm) - h
        outside = np.linalg.norm(np.maximum(q, 0.0), axis=1)
        inside = np.minimum(q.max(axis=1), 0.0)
        return outside + inside - r

    m = float(np.linalg.norm(vec(half)))
    return Prim(f, c - m, c + m)


def torus(c, R_, r, R=None):
    """Toro acostado en el plano XZ local."""
    c = vec(c)
    Rm = np.eye(3, dtype=F) if R is None else R

    def f(P):
        q = (P - c) @ Rm
        xz = np.sqrt(q[:, 0] ** 2 + q[:, 2] ** 2) - R_
        return np.sqrt(xz * xz + q[:, 1] ** 2) - r

    m = R_ + r
    return Prim(f, c - m, c + m)


def tube(points, radii, k=0.0):
    """Cadena de conos redondeados por una lista de puntos (colas, trompas, cuernos)."""
    pts = [vec(p) for p in points]
    rad = list(radii) if hasattr(radii, "__len__") else [radii] * len(pts)
    segs = [round_cone(pts[i], pts[i + 1], rad[i], rad[i + 1]) for i in range(len(pts) - 1)]

    def f(P):
        d = segs[0](P)
        for s in segs[1:]:
            d = smin(d, s(P), k)
        return d

    lo = np.min([s.lo for s in segs], axis=0)
    hi = np.max([s.hi for s in segs], axis=0)
    return Prim(f, lo, hi)


def bezier(p0, p1, p2, n=8):
    """Puntos de una curva cuadrática (para colas y cuernos curvos)."""
    p0, p1, p2 = vec(p0), vec(p1), vec(p2)
    return [(1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2 for t in np.linspace(0, 1, n)]


def above(y):
    """Todo lo que está arriba de la altura y (cortar con esto aplana las plantas)."""

    def f(P):
        return y - P[:, 1]

    return Prim(f, vec(-1e3, y, -1e3), vec(1e3, 1e3, 1e3))


def custom(f, lo, hi):
    return Prim(f, lo, hi)


# ---------------------------------------------------------------------------
# Sólidos: primitivas combinadas
# ---------------------------------------------------------------------------
class Solid:
    """Suma, resta o intersección suave de primitivas, en orden."""

    def __init__(self, first=None, k=0.0):
        self.ops = []
        if first is not None:
            self.add(first, k)

    def add(self, prim, k=0.0):
        self.ops.append(("add", prim, k))
        return self

    def sub(self, prim, k=0.0):
        self.ops.append(("sub", prim, k))
        return self

    def cut(self, prim, k=0.0):
        """Se queda sólo con lo que está dentro de prim (intersección)."""
        self.ops.append(("int", prim, k))
        return self

    def __call__(self, P):
        d = None
        for op, prim, k in self.ops:
            v = prim(P)
            if d is None:
                d = v if op == "add" else np.full(len(P), 1e3, dtype=F)
            elif op == "add":
                d = smin(d, v, k)
            elif op == "sub":
                d = smax(d, -v, k)
            else:
                d = smax(d, v, k)
        return d

    @property
    def lo(self):
        return self.bounds()[0]

    @property
    def hi(self):
        return self.bounds()[1]

    def bounds(self):
        adds = [p for op, p, _ in self.ops if op == "add"]
        lo = np.min([p.lo for p in adds], axis=0)
        hi = np.max([p.hi for p in adds], axis=0)
        for op, p, _ in self.ops:
            if op == "int":
                lo = np.maximum(lo, p.lo)
                hi = np.minimum(hi, p.hi)
        return lo, hi

    # consultas puntuales ------------------------------------------------
    def dist(self, p):
        return float(self(vec(p).reshape(1, 3))[0])

    def normal(self, p, e=1e-3):
        p = vec(p)
        g = np.zeros(3, dtype=F)
        for i in range(3):
            d = np.zeros(3, dtype=F)
            d[i] = e
            g[i] = self.dist(p + d) - self.dist(p - d)
        n = np.linalg.norm(g)
        return g / n if n > 0 else vec(0, 0, -1)

    def surface(self, origin, direction, far=8.0):
        """Primer punto de la superficie desde origin (adentro) hacia direction."""
        o = vec(origin)
        d = vec(direction)
        d = d / np.linalg.norm(d)
        lo, hi = 0.0, far
        if self.dist(o) > 0:
            return o, self.normal(o)
        for _ in range(40):
            mid = (lo + hi) / 2
            if self.dist(o + d * mid) < 0:
                lo = mid
            else:
                hi = mid
        p = o + d * hi
        return p, self.normal(p)


def mesh(solid, h, margin=None):
    """Malla (vértices, triángulos) de un sólido con celdas de tamaño h."""
    from skimage.measure import marching_cubes

    lo, hi = (v.copy() for v in solid.bounds())
    pad = margin if margin is not None else 3 * h
    lo = lo - pad
    hi = hi + pad
    # las uniones suaves hinchan la forma más allá de la caja de cada primitiva:
    # si la superficie toca un borde de la grilla, se agranda ese lado y se repite
    for _ in range(6):
        vol = _grid(solid, lo, hi, h)
        grow = False
        for axis in range(3):
            first = np.take(vol, 0, axis=axis)
            last = np.take(vol, vol.shape[axis] - 1, axis=axis)
            if first.min() < 0:
                lo[axis] -= max(0.25, 8 * h)
                grow = True
            if last.min() < 0:
                hi[axis] += max(0.25, 8 * h)
                grow = True
        if not grow:
            break
    if vol.min() >= 0:
        return np.zeros((0, 3), dtype=F), np.zeros((0, 3), dtype=int)
    verts, faces, _, _ = marching_cubes(vol, 0.0, spacing=(h, h, h))
    return verts + lo, faces


def _grid(solid, lo, hi, h):
    n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = lo[0] + np.arange(n[0], dtype=F) * h
    ys = lo[1] + np.arange(n[1], dtype=F) * h
    zs = lo[2] + np.arange(n[2], dtype=F) * h
    vol = np.empty((n[0], n[1], n[2]), dtype=F)
    # por rebanadas en X para no usar demasiada memoria
    Y, Z = np.meshgrid(ys, zs, indexing="ij")
    yz = np.stack([Y.ravel(), Z.ravel()], axis=1)
    for i, x in enumerate(xs):
        P = np.empty((len(yz), 3), dtype=F)
        P[:, 0] = x
        P[:, 1:] = yz
        vol[i] = solid(P).reshape(n[1], n[2])
    return vol


def slab(c, normal, half):
    """Losa infinita de espesor 2*half alrededor del plano que pasa por c (para aplanar orejas y alas)."""
    c = vec(c)
    n = vec(normal)
    n = n / np.linalg.norm(n)

    def f(P):
        return np.abs((P - c) @ n) - half

    return Prim(f, vec(-1e3, -1e3, -1e3), vec(1e3, 1e3, 1e3))


def frame(normal, up=(0.0, 1.0, 0.0)):
    """Matriz cuyo eje Z local apunta a normal y el Y local queda lo más arriba posible."""
    z = vec(normal)
    z = z / np.linalg.norm(z)
    u = vec(up)
    x = np.cross(u, z)
    if np.linalg.norm(x) < 1e-4:
        x = np.cross(vec(0, 0, 1), z)
    x = x / np.linalg.norm(x)
    y = np.cross(z, x)
    return np.stack([x, y, z], axis=1).astype(F)


def halfspace(c, n):
    """Semiespacio delante del plano (c, n): negativo donde (P - c)·n > 0."""
    c = vec(c)
    n = vec(n)
    n = n / np.linalg.norm(n)

    def f(P):
        return (c - P) @ n

    return Prim(f, vec(-1e3, -1e3, -1e3), vec(1e3, 1e3, 1e3))


def tufts(origin, directions, length, r):
    """Mechones de pelo: conos redondeados en abanico desde origin."""
    o = vec(origin)
    cones = []
    for d in directions:
        d = vec(d)
        d = d / np.linalg.norm(d)
        cones.append(round_cone(o, o + d * length, r, r * 0.12))

    def f(P):
        return np.min([c(P) for c in cones], axis=0)

    lo = np.min([c.lo for c in cones], axis=0)
    hi = np.max([c.hi for c in cones], axis=0)
    return Prim(f, lo, hi)
