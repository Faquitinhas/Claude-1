"""Diseño de los 28 animales (formas, colores y detalles) sobre bichos.py.

Estilo: chibi redondito, cabeza grande, ojos brillantes, patas cortas con
deditos, colores con bordes suaves. Todos miran hacia -Z con las patas en y=0.
Cada uno se diseña a su tamaño natural y al final se escala a HEIGHTS (el alto
de los modelos de piezas que usa el juego, para que nada cambie de tamaño).

Plantillas: quad (cuadrúpedos), bird (aves), seal (focas), y a mano el slime,
el perro robot y el ajolote.
"""

import numpy as np

import sdf
from bichos import (
    Creature,
    add_eyes,
    add_nose_mouth,
    above_y,
    below_y,
    blush,
    ear_pointy,
    four_legs,
    inside,
    leg,
    rgb,
)
from sdf import Prim, Solid, bezier, capsule, ellipsoid, frame, rbox, rot, round_cone, slab, sphere, torus, tube, vec

# alto final de cada animal en studs (igual que los modelos de piezas)
HEIGHTS = {
    "pollito": 2.4, "conejo": 3.1, "cerdito": 3.6, "oveja": 3.8, "vaca": 4.0, "caballo": 5.0, "unicornio": 5.0,
    "ardilla": 2.9, "erizo": 2.0, "mapache": 3.2, "zorro": 3.4, "buho": 2.7, "oso": 4.4, "ciervo_mistico": 4.8,
    "pinguino": 4.0, "foca": 2.5, "liebre": 3.1, "zorro_artico": 3.4, "morsa": 3.3, "oso_polar": 4.3, "mamut": 5.1,
    "conejo_lunar": 3.1, "gatonauta": 3.2, "slime": 2.0, "perro_robot": 3.2, "ajolote": 2.0, "fenix": 3.5, "dragon": 4.1,
}

LEGS = {"FL", "FR", "BL", "BR"}


def _norm(v):
    v = vec(v)
    return v / np.linalg.norm(v)


def _tilt(a, b, forward=(0, 0, -1)):
    """Rotación que lleva el eje Y local a la dirección a→b."""
    y = _norm(vec(b) - vec(a))
    z = vec(forward)
    x = np.cross(y, z)
    if np.linalg.norm(x) < 1e-4:
        x = vec(1, 0, 0)
    x = x / np.linalg.norm(x)
    z = np.cross(x, y)
    return np.stack([x, y, z], axis=1).astype(np.float32)


def mirror(solid):
    return Prim(solid, *solid.bounds()).mirrored()


def union(prims, k=0.0):
    s = Solid(prims[0])
    for p in prims[1:]:
        s.add(p, k)
    return s


def mix(a, b, t):
    a, b = rgb(a), rgb(b)
    t = np.clip(t, 0, 1)[:, None]
    return a[None, :] * (1 - t) + b[None, :] * t


def gradient_y(c0, c1, y0, y1):
    return lambda P: mix(c0, c1, (P[:, 1] - y0) / (y1 - y0))


def gradient_along(c0, c1, a, b):
    a, b = vec(a), vec(b)
    d = b - a
    return lambda P: mix(c0, c1, ((P - a) @ d) / float(d @ d))


def surface_points(solid, center, n, seed, keep=None, inset=0.0):
    """n puntos al azar sobre la superficie de solid (con su normal)."""
    rng = np.random.default_rng(seed)
    out = []
    tries = 0
    while len(out) < n and tries < n * 40:
        tries += 1
        d = rng.normal(size=3)
        d = d / np.linalg.norm(d)
        if keep is not None and not keep(d):
            continue
        p, nrm = solid.surface(center, d)
        out.append((p - nrm * inset, nrm))
    return out


def any_of(fns):
    return lambda P: np.max([f(P) for f in fns], axis=0)


# ---------------------------------------------------------------------------
# Capas de pintura reutilizables (devuelven (fn(info), color, fuerza, piezas))
# ---------------------------------------------------------------------------
def p_belly(color, scale=(0.75, 0.8, 0.85), dy=-0.25, dz=-0.1, only=("body",)):
    def f(info):
        c = info["body_c"]
        r = info["body_r"]
        return inside(ellipsoid(c + vec(0, r[1] * dy, r[2] * dz), (r[0] * scale[0], r[1] * scale[1], r[2] * scale[2])), 0.08 * info["s"])

    return (f, color, 1.0, set(only))


def p_muzzle(color, grow=1.25, cheeks=True, dy=0.0):
    def f(info):
        c = info["muzzle_c"] + vec(0, dy, 0)
        m = info["muzzle"]
        vol = ellipsoid(c, (m[0] * grow, m[1] * grow, m[2] * grow))
        if cheeks:
            hc = info["head_c"]
            hr = info["head_r"]
            low = ellipsoid(hc + vec(0, -hr[1] * 0.5, -hr[2] * 0.45), (hr[0] * 0.78, hr[1] * 0.38, hr[2] * 0.6))
            return any_of([inside(vol, 0.05 * info["s"]), inside(low, 0.07 * info["s"])])
        return inside(vol, 0.05 * info["s"])

    return (f, color, 1.0, {"body"})


def p_chest(color, r=0.42, dy=0.1, dz=-0.82):
    def f(info):
        c = info["body_c"]
        br = info["body_r"]
        return inside(sphere(c + vec(0, br[1] * dy, br[2] * dz), r * info["s"]), 0.08 * info["s"])

    return (f, color, 1.0, {"body"})


def p_socks(color, h=0.32, soft=0.05):
    return (lambda info: below_y(h * info["s"], soft * info["s"]), color, 1.0, LEGS)


def p_top(color, dy=0.3, soft=0.15, only=("body",)):
    """Lomo más oscuro (arriba de body_c + dy)."""
    return (lambda info: above_y(info["body_c"][1] + info["body_r"][1] * dy, soft), color, 1.0, set(only))


def p_spots(color, n, r, seed, keep=None, only=("body",), squash=0.55):
    def f(info):
        solid = info["body_solid"]
        pts = surface_points(solid, info["body_c"], n, seed, keep)
        rng = np.random.default_rng(seed + 1)
        fns = []
        for p, nrm in pts:
            rr = r * (0.7 + 0.6 * rng.random())
            R = frame(nrm)
            fns.append(inside(ellipsoid(p, (rr, rr * (0.75 + 0.5 * rng.random()), rr * squash), R), rr * 0.18))
        return any_of(fns)

    return (f, color, 1.0, set(only))


# ---------------------------------------------------------------------------
# Plantilla de cuadrúpedo
# ---------------------------------------------------------------------------
def quad(cid, base, s=1.0, **o):
    """Cuadrúpedo chibi. o cambia medidas y agrega detalles.

    leg      alto de la pata hasta la panza
    body     radios del cuerpo (x, y, z); body_z corre el cuerpo hacia atrás
    head     radios de la cabeza; head_at = (alto, z) del centro
    muzzle   radios del hocico; muzzle_at = (dy, dz) relativos a la cabeza
    ears     pointy | round | long | flap | floppy | small | none
    """
    cr = Creature(cid, base)
    cr.height = HEIGHTS.get(cid)
    L = o.get("leg", 0.72) * s
    bx, by, bz = (v * s for v in o.get("body", (0.78, 0.66, 0.98)))
    body_c = vec(0, L + by * 0.82, o.get("body_z", 0.12) * s)
    hx, hy, hz = (v * s for v in o.get("head", (0.98, 0.86, 0.86)))
    hy0, hz0 = o.get("head_at", (2.3, -0.82))
    head_c = vec(0, hy0 * s, hz0 * s)

    body = Solid(ellipsoid(body_c, (bx, by, bz)))
    # pecho y anca para que no sea un huevo
    body.add(sphere(body_c + vec(0, by * 0.12, -bz * 0.55), by * 0.88), 0.35 * s)
    body.add(sphere(body_c + vec(0, by * 0.05, bz * 0.62), by * 0.86), 0.3 * s)
    haunch = o.get("haunch")
    if haunch:
        r, dx, dy, dz = haunch
        body.add(ellipsoid(body_c + vec(dx * s, dy * s, dz * s), (r * 0.8 * s, r * s, r * 1.1 * s)).mirrored(), 0.25 * s)
    # cuello
    neck_top = head_c + vec(0, -hy * 0.3, hz * 0.2)
    body.add(capsule(body_c + vec(0, by * 0.4, -bz * 0.45), neck_top, o.get("neck", 0.46) * s), 0.32 * s)
    head = Solid(ellipsoid(head_c, (hx, hy, hz)))
    cheek = o.get("cheeks", 0.42)
    if cheek:
        ch = sphere(head_c + vec(hx * 0.52, -hy * 0.42, -hz * 0.38), cheek * s)
        head.add(ch.mirrored(), 0.3 * s)
    mx, my, mz = (v * s for v in o.get("muzzle", (0.42, 0.3, 0.34)))
    mdy, mdz = o.get("muzzle_at", (-0.36, -0.78))
    muzzle_c = head_c + vec(0, mdy * hy, mdz * hz)
    head.add(ellipsoid(muzzle_c, (mx, my, mz)), o.get("muzzle_k", 0.2) * s)
    cr.info.update(
        head_c=head_c, head_r=(hx, hy, hz), muzzle_c=muzzle_c, muzzle=(mx, my, mz), body_c=body_c, body_r=(bx, by, bz), s=s, L=L, neck_top=neck_top
    )

    # orejas
    ears = o.get("ears", "pointy")
    inner = None
    ear_k = o.get("ear_k", 0.14) * s
    if ears in ("pointy", "small"):
        w, tall, out = o.get("ear", (0.3, 0.75, 0.35) if ears == "pointy" else (0.26, 0.42, 0.3))
        ex, ey = o.get("ear_at", (0.5, 0.62))
        base_p = head_c + vec(hx * ex, hy * ey, hz * 0.05)
        tip = base_p + vec(out * s, tall * s, o.get("ear_back", 0.05) * s)
        inner = ear_pointy(head, base_p, tip, w * s, o.get("ear_tip", 0.07) * s, o.get("ear_thick", 0.15) * s, cup=True, k=ear_k)
    elif ears == "round":
        r = o.get("ear", 0.3) * s
        ex, ey = o.get("ear_at", (0.62, 0.74))
        ec = head_c + vec(hx * ex, hy * ey, hz * 0.08)
        head.add(ellipsoid(ec, (r, r, r * 0.62)).mirrored(), 0.12 * s)
        head.sub(ellipsoid(ec + vec(0, 0, -r * 0.55), (r * 0.6, r * 0.6, r * 0.28)).mirrored(), 0.05 * s)
        inner = ellipsoid(ec + vec(0, 0, -r * 0.42), (r * 0.72, r * 0.72, r * 0.3)).mirrored()
    elif ears == "long":
        w, tall, out = o.get("ear", (0.24, 1.25, 0.18))
        a = head_c + vec(hx * o.get("ear_x", 0.32), hy * 0.7, hz * 0.1)
        b = a + vec(out * s, tall * s, o.get("ear_back", 0.12) * s)
        Rm = _tilt(a, b)
        mid = (a + b) / 2
        ear = Solid(ellipsoid(mid, (w * s, tall * s * 0.55, w * s * 0.5), Rm))
        head.add(mirror(ear), 0.12 * s)
        fwd = Rm[:, 2]
        head.sub(ellipsoid(mid + vec(0, 0.05 * s, 0) - fwd * w * s * 0.42, (w * s * 0.55, tall * s * 0.45, w * s * 0.22), Rm).mirrored(), 0.04 * s)
        inner = ellipsoid(mid + vec(0, 0.05 * s, 0) - fwd * w * s * 0.35, (w * s * 0.64, tall * s * 0.47, w * s * 0.34), Rm).mirrored()
        cr.info["ear_tip"] = b
    elif ears in ("flap", "floppy"):
        # orejas planas caídas: flap hacia adelante (cerdo), floppy al costado (oveja, vaca)
        w0, w1, length = o.get("ear", (0.16, 0.24, 0.6))
        ex, ey, ez = o.get("ear_at", (0.55, 0.7, 0.05) if ears == "flap" else (0.82, 0.3, 0.05))
        d = vec(*o.get("ear_dir", (0.45, 0.2, -0.75) if ears == "flap" else (1.0, -0.35, -0.1)))
        base_p = head_c + vec(hx * ex, hy * ey, hz * ez)
        tip = base_p + _norm(d) * length * s
        inner = ear_pointy(
            head, base_p, tip, w0 * s, w1 * s, o.get("ear_thick", 0.14) * s, cup=True, k=0.08 * s, face=o.get("ear_face", (0.3, -0.5, -1.0) if ears == "flap" else (0.0, 0.25, -1.0))
        )
    body.add(head, o.get("head_k", 0.25) * s)

    extra_body = o.get("extra_body")
    if extra_body:
        extra_body(cr, body, head)
    cr.info["body_solid"] = body
    cr.info["head_solid"] = head
    cr.piece("body", body, tris=o.get("tris", 5600), colors=o.get("body_colors"))

    # cara
    eye = o.get("eye", (0.22, 0.27, 0.12))
    add_eyes(
        cr,
        head,
        head_c + vec(0, 0, -hz * 0.3),
        spread=o.get("eye_spread", 0.42),
        up=o.get("eye_up", 0.1),
        size=tuple(v * s for v in eye),
        iris=o.get("iris", (120, 72, 40)),
        tilt=o.get("eye_tilt", 0.0),
        white=o.get("eye_white"),
        brow=o.get("brow"),
    )
    nose = o.get("nose", (0.14, 0.095, 0.09))
    if nose:
        cr.info["nose_p"] = add_nose_mouth(
            cr,
            head,
            muzzle_c + vec(0, my * o.get("nose_up", 0.25), 0),
            nose=tuple(v * s for v in nose),
            color=o.get("nose_color", (55, 38, 42)),
            mouth=o.get("mouth", False),
            mouth_w=o.get("mouth_w", 0.15) * s,
            line=0.022 * s,
            smile=o.get("smile", False),
        )
    if o.get("blush", True):
        blush(cr, head, head_c + vec(0, 0, -hz * 0.2), size=0.2 * s, color=o.get("blush_color", (255, 140, 160)), strength=o.get("blush_strength", 0.5))
    if inner is not None and o.get("inner_ear") is not False:
        cr.paint(inside(inner, 0.04 * s), o.get("inner_ear", (255, 175, 190)), 1.0, only={"body"})

    # patas
    fx, fz, bxl, bzl = o.get("legs", (0.4, -0.48, 0.44, 0.62))
    hip = L + by * 0.55
    r_top, r_low = o.get("leg_r", (0.29, 0.22))
    four_legs(
        cr,
        fx * s,
        body_c[2] + fz * s,
        bxl * s,
        body_c[2] + bzl * s,
        hip,
        r_top * s,
        r_low * s,
        paw=tuple(v * s for v in o.get("paw", (0.26, 0.19, 0.31))),
        back_paw=tuple(v * s for v in o["back_paw"]) if o.get("back_paw") else None,
        back_hip=hip + o.get("back_hip", 0.0) * s,
        toes=o.get("toes", True),
        hoof=o.get("hoof", False),
        thigh=o.get("thigh", 0.0) * s,
        knee=o.get("knee", 0.06) * s,
        tris=o.get("leg_tris", 420),
    )

    # cola
    tail = o.get("tail")
    if tail:
        tail(cr, body_c + vec(0, by * o.get("tail_up", 0.25), bz * 0.95), s)

    cr.info["height"] = head_c[1] + hy
    for fn, color, strength, only in o.get("paints", []):
        cr.paint(fn(cr.info), color, strength, only)
    extra = o.get("extra")
    if extra:
        extra(cr, head)
    return cr


# ---------------------------------------------------------------------------
# Colas
# ---------------------------------------------------------------------------
def tail_bushy(color_tip=None, size=1.0, curl=1.0, tip_size=0.35, fat=1.0, rings=None):
    def make(cr, root, s):
        k = size * s
        pts = bezier(root + vec(0, -0.05, -0.1) * s, root + vec(0, 0.35 * curl, 0.75) * k, root + vec(0, 1.05 * curl, 0.95) * k, 7)
        radii = [r * k * fat for r in (0.2, 0.32, 0.42, 0.46, 0.43, 0.33, 0.12)]
        cr.piece("tail", Solid(tube(pts, radii, 0.15 * k)), limb="T", tris=900)
        if color_tip:
            cr.paint(inside(sphere(pts[-1], tip_size * k), 0.08 * k), color_tip, 1.0, only={"tail"})
        if rings:
            bands = []
            for i in (2, 4):
                d = pts[i + 1] - pts[i - 1]
                bands.append(inside(Solid(sphere(pts[i], 0.7 * k)).cut(slab(pts[i], d, 0.09 * k)), 0.03 * k))
            cr.paint(any_of(bands), rings, 1.0, only={"tail"})
        cr.info["tail_pts"] = pts

    return make


def tail_puff(size=0.36, color=None):
    def make(cr, root, s):
        t = Solid(sphere(root + vec(0, 0.05, 0.12) * s, size * s))
        t.add(sphere(root + vec(0.12, 0.12, 0.2) * s, size * 0.7 * s), 0.1 * s)
        t.add(sphere(root + vec(-0.12, 0.1, 0.22) * s, size * 0.7 * s), 0.1 * s)
        cr.piece("tail", t, limb="T", tris=500, colors=color)

    return make


def tail_curly(r=0.07):
    def make(cr, root, s):
        pts = []
        for i in range(14):
            a = i / 13 * 5.2
            rr = (0.22 - i * 0.008) * s
            pts.append(root + vec(np.sin(a) * rr, 0.05 * s + np.cos(a) * rr * 0.9 + i * 0.012 * s, 0.12 * s + i * 0.022 * s))
        cr.piece("tail", Solid(tube(pts, r * s, 0.02 * s)), limb="T", tris=500)

    return make


def tail_thin(length=1.2, up=0.6, r0=0.12, r1=0.06, tuft=None, tuft_color=None, side=0.0):
    def make(cr, root, s):
        pts = bezier(root, root + vec(side * 0.5, up * 0.2, length * 0.6) * s, root + vec(side, up, length) * s, 6)
        t = Solid(tube(pts, list(np.linspace(r0 * s, r1 * s, 6)), 0.05 * s))
        if tuft:
            t.add(ellipsoid(pts[-1] + vec(0, -0.1, 0.05) * s, (tuft * s, tuft * 1.4 * s, tuft * s), _tilt(pts[-2], pts[-1])), 0.1 * s)
            if tuft_color:
                cr.paint(inside(sphere(pts[-1], tuft * 1.6 * s), 0.05 * s), tuft_color, 1.0, only={"tail"})
        cr.piece("tail", t, limb="T", tris=600)

    return make


def tail_hair(color, length=1.6, colors=None):
    """Cola de caballo: mechones que caen."""

    def make(cr, root, s):
        t = None
        rng = np.random.default_rng(7)
        for i in range(5):
            dx = (i - 2) * 0.07 * s
            a = root + vec(dx, 0.0, 0.0)
            b = root + vec(dx * 1.8, -length * 0.35 * s, (0.55 + 0.05 * rng.random()) * s)
            c = root + vec(dx * 2.2 + (rng.random() - 0.5) * 0.15 * s, -length * (0.82 + 0.1 * rng.random()) * s, (0.5 + 0.15 * rng.random()) * s)
            strand = tube(bezier(a, b, c, 6), [0.16 * s, 0.18 * s, 0.17 * s, 0.14 * s, 0.1 * s, 0.04 * s], 0.06 * s)
            t = Solid(strand) if t is None else t.add(strand, 0.08 * s)
        cr.piece("tail", t, limb="T", tris=900, colors=colors or color)

    return make


# ---------------------------------------------------------------------------
# Detalles
# ---------------------------------------------------------------------------
def mane(cr, color, n=7, size=0.3, forelock=True, colors=None):
    """Crin a lo largo del cuello (caballo, unicornio)."""
    i = cr.info
    hc, hr, bc, br = i["head_c"], i["head_r"], i["body_c"], i["body_r"]
    a = hc + vec(0, hr[1] * 0.85, hr[2] * 0.25)
    b = bc + vec(0, br[1] * 0.95, -br[2] * 0.35)
    mid = (a + b) / 2 + vec(0, 0.25, 0.25)
    pts = bezier(a, mid, b, n)
    m = None
    for k, p in enumerate(pts):
        t = k / (n - 1)
        r = size * (1.1 - 0.4 * t) * i["s"]
        side = 0.08 * (1 if k % 2 else -1) * i["s"]
        q = ellipsoid(p + vec(side, r * 0.25, r * 0.4), (r * 0.6, r * 1.1, r), rot(-35, 0, side * 60))
        m = Solid(q) if m is None else m.add(q, 0.1 * i["s"])
    if forelock:
        f = hc + vec(0, hr[1] * 0.92, -hr[2] * 0.25)
        m.add(ellipsoid(f + vec(0, 0, -0.1), (0.24 * i["s"], 0.3 * i["s"], 0.2 * i["s"]), rot(40, 0, 0)), 0.1 * i["s"])
    cr.piece("mane", m, tris=1500, colors=colors or color)


def horn_spiral(base, tip, r0, turns=3.0):
    base, tip = vec(base), vec(tip)
    axis = tip - base
    Rm = _tilt(base, tip)
    x, z = Rm[:, 0], Rm[:, 2]
    s = Solid(round_cone(base, tip, r0, r0 * 0.14))
    pts = []
    n = 24
    for k in range(n):
        t = k / (n - 1) * 0.92
        a = t * turns * 2 * np.pi
        rr = r0 * (1 - t * 0.86)
        pts.append(base + axis * t + (x * np.cos(a) + z * np.sin(a)) * rr)
    s.add(tube(pts, list(np.linspace(r0 * 0.3, r0 * 0.08, n))), 0.02)
    return s


def horn_curved(base, mid, tip, r0, r1=0.03, n=6):
    pts = bezier(base, mid, tip, n)
    return Solid(tube(pts, list(np.linspace(r0, r1, n)), 0.02))


def star_shape(c, normal, r, points=5, thick=0.06, up=(0, 1, 0)):
    """Estrella plana de 5 puntas apoyada en una superficie."""
    R = frame(normal, up)
    x, y = R[:, 0], R[:, 1]
    cones = []
    for k in range(points):
        a = np.pi / 2 + k * 2 * np.pi / points
        d = x * np.cos(a) + y * np.sin(a)
        cones.append(round_cone(c, c + d * r, r * 0.42, r * 0.08))
    s = union(cones, 0.02)
    s.cut(slab(c, normal, thick), 0.02)
    return s


# ---------------------------------------------------------------------------
# Aves
# ---------------------------------------------------------------------------
def bird(cid, base, **o):
    """Ave redonda parada: cuerpo y cabeza fundidos, pico, alas (WL/WR), patitas (L/R) y cola (T)."""
    cr = Creature(cid, base)
    cr.height = HEIGHTS.get(cid)
    s = 1.0
    L = o.get("leg", 0.3)
    bx, by, bz = o.get("body", (0.82, 0.9, 0.8))
    body_c = vec(0, L + by * 0.92, o.get("body_z", 0.05))
    body = Solid(ellipsoid(body_c, (bx, by, bz)))
    body.add(sphere(body_c + vec(0, -by * 0.28, -bz * 0.12), min(bx, bz) * 0.94), 0.3)
    hx, hy, hz = o.get("head", (0.72, 0.68, 0.68))
    head_c = body_c + vec(0, by * o.get("head_up", 0.9), o.get("head_z", -0.12))
    head = Solid(ellipsoid(head_c, (hx, hy, hz)))
    cheek = o.get("cheeks", 0.3)
    if cheek:
        head.add(sphere(head_c + vec(hx * 0.45, -hy * 0.35, -hz * 0.35), cheek).mirrored(), 0.25)
    cr.info.update(head_c=head_c, head_r=(hx, hy, hz), body_c=body_c, body_r=(bx, by, bz), s=s, L=L)
    if o.get("extra_head"):
        o["extra_head"](cr, head)
    body.add(head, o.get("head_k", 0.5))
    cr.info["body_solid"] = body
    cr.info["head_solid"] = head
    cr.piece("body", body, tris=o.get("tris", 5200))

    eye = o.get("eye", (0.2, 0.25, 0.11))
    add_eyes(cr, head, head_c + vec(0, 0, -hz * 0.3), spread=o.get("eye_spread", 0.4), up=o.get("eye_up", 0.12), size=eye, iris=o.get("iris", (90, 60, 40)))

    # pico: dos conos (arriba y abajo) que salen de la cara
    bl, bw = o.get("beak", (0.32, 0.17))
    p, n = head.surface(head_c + vec(0, -hy * 0.05, 0), vec(0, o.get("beak_dir", -0.15), -1))
    d = _norm(vec(0, o.get("beak_tip", -0.35), -1))
    upper = Solid(round_cone(p - n * 0.12, p + d * bl, bw, 0.03))
    lower = Solid(round_cone(p - n * 0.1 + vec(0, -bw * 0.35, 0), p + d * bl * 0.62 + vec(0, -bw * 0.45, 0), bw * 0.7, 0.03))
    beak_col = o.get("beak_color", (255, 165, 40))
    cr.piece("beak", union([upper, lower], 0.03), tris=300, colors=beak_col, fixed=True)

    # alas
    wy, wz = o.get("wing", (0.55, 0.45))
    wt = o.get("wing_thick", 0.15)
    for side, limb in ((-1, "WL"), (1, "WR")):
        c = body_c + vec(side * bx * 0.9, by * o.get("wing_up", 0.05), o.get("wing_z", 0.08))
        R = rot(o.get("wing_pitch", 18), 0, side * o.get("wing_roll", 12))
        w = Solid(ellipsoid(c, (wt, wy, wz), R))
        # puntas de plumas atrás
        w.add(ellipsoid(c + R @ vec(0, -wy * 0.45, wz * 0.55), (wt * 0.8, wy * 0.45, wz * 0.5), R), 0.08)
        cr.piece(f"wing{limb}", w, limb=limb, tris=600, colors=o.get("wing_colors"))

    # patitas con tres dedos
    fx = o.get("foot_x", 0.32)
    foot_col = o.get("foot_color", beak_col)
    for side, limb in ((-1, "L"), (1, "R")):
        x = side * fx
        f = Solid(capsule(vec(x, L + by * 0.35, 0.02), vec(x, 0.1, 0.0), o.get("shin", 0.09)))
        for i in (-1, 0, 1):
            f.add(round_cone(vec(x, 0.08, 0.0), vec(x + i * 0.17, 0.06, -0.3), 0.085, 0.06), 0.04)
        f.add(round_cone(vec(x, 0.08, 0.0), vec(x, 0.06, 0.15), 0.075, 0.055), 0.03)
        f.cut(sdf.above(0.0), 0.02)
        cr.piece(f"foot{limb}", f, limb=limb, tris=360, colors=foot_col)

    # cola: abanico de plumas atrás
    tail = o.get("tail", "fan")
    if tail == "fan":
        root = body_c + vec(0, -by * 0.25, bz * 0.85)
        t = None
        for i in (-1, 0, 1):
            tip = root + vec(i * 0.22, 0.25 - abs(i) * 0.08, 0.45)
            q = round_cone(root, tip, 0.14, 0.11)
            t = Solid(q) if t is None else t.add(q, 0.05)
        t.cut(slab(root, vec(0, 1, -0.3), 0.07), 0.03)
        cr.piece("tail", t, limb="T", tris=360, colors=o.get("tail_colors"))
    elif callable(tail):
        tail(cr, body_c + vec(0, -by * 0.25, bz * 0.85))

    cr.info["height"] = head_c[1] + hy
    for fn, color, strength, only in o.get("paints", []):
        cr.paint(fn(cr.info), color, strength, only)
    if o.get("blush", True):
        blush(cr, head, head_c + vec(0, 0, -hz * 0.2), spread=0.75, up=-0.3, size=0.17, color=o.get("blush_color", (255, 140, 160)), strength=0.5)
    if o.get("extra"):
        o["extra"](cr, head)
    return cr


def pollito():
    def tuft(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        top = hc + vec(0, hr[1] * 0.85, -0.05)
        head.add(sdf.tufts(top, [(0, 1, 0.15), (0.35, 0.9, 0.3), (-0.35, 0.9, 0.3)], 0.42, 0.1), 0.06)

    return bird(
        "pollito",
        (255, 220, 70),
        body=(0.8, 0.68, 0.78),
        head=(0.8, 0.74, 0.74),
        head_up=1.0,
        head_k=0.38,
        leg=0.22,
        extra_head=tuft,
        beak=(0.22, 0.14),
        eye=(0.23, 0.28, 0.12),
        iris=(80, 55, 40),
        wing=(0.4, 0.36),
        wing_up=-0.05,
        paints=[p_belly((255, 242, 170), scale=(0.72, 0.66, 0.7), dy=-0.3, dz=-0.5), p_top((255, 200, 40), dy=1.2, soft=0.3, only=("body", "WL", "WR"))],
        tail="fan",
    )


def pinguino():
    def face(info):
        hc, hr = info["head_c"], info["head_r"]
        eyes = [inside(ellipsoid(hc + vec(sx * hr[0] * 0.36, -hr[1] * 0.05, -hr[2] * 0.85), (hr[0] * 0.4, hr[1] * 0.5, hr[2] * 0.45)), 0.04) for sx in (-1, 1)]
        return any_of(eyes)

    def small_tail(cr, root):
        t = Solid(round_cone(root + vec(0, 0.05, -0.1), root + vec(0, -0.12, 0.32), 0.2, 0.1)).cut(slab(root, vec(0, 1, -0.2), 0.08), 0.03)
        cr.piece("tail", t, limb="T", tris=200, colors=(38, 46, 70))

    return bird(
        "pinguino",
        (38, 46, 70),
        body=(0.9, 1.05, 0.84),
        head=(0.8, 0.74, 0.74),
        head_up=1.02,
        head_z=-0.1,
        head_k=0.42,
        leg=0.1,
        cheeks=0.0,
        beak=(0.3, 0.13),
        beak_color=(255, 160, 40),
        iris=(70, 90, 140),
        eye=(0.19, 0.24, 0.1),
        eye_up=0.18,
        wing=(0.78, 0.3),
        wing_thick=0.13,
        wing_up=-0.05,
        wing_roll=16,
        foot_x=0.34,
        paints=[
            (lambda info: inside(ellipsoid(info["body_c"] + vec(0, -info["body_r"][1] * 0.2, -info["body_r"][2] * 0.5), (0.7, 0.95, 0.6)), 0.05), (250, 250, 255), 1.0, {"body"}),
            (face, (250, 250, 255), 1.0, {"body"}),
        ],
        tail=small_tail,
    )


def buho():
    def tufts(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        base_p = hc + vec(hr[0] * 0.6, hr[1] * 0.55, 0.0)
        cr.info["owl_ear"] = ear_pointy(head, base_p, base_p + vec(0.28, 0.5, 0.05), 0.2, 0.04, 0.09, cup=False, k=0.12)

    def disc(info):
        hc, hr = info["head_c"], info["head_r"]
        return any_of([inside(sphere(hc + vec(sx * hr[0] * 0.38, 0.02, -hr[2] * 0.62), 0.42), 0.05) for sx in (-1, 1)])

    def chevrons(info):
        bc, br = info["body_c"], info["body_r"]
        fns = []
        for row, y in enumerate((-0.05, -0.35, -0.62)):
            for k in (-0.5, 0.5) if row % 2 else (-1, 0, 1):
                p, nrm = info["body_solid"].surface(bc + vec(0, br[1] * y, 0), vec(k * 0.32, 0, -1))
                fns.append(inside(Solid(ellipsoid(p, (0.1, 0.05, 0.08), frame(nrm))), 0.02))
        return any_of(fns)

    return bird(
        "buho",
        (150, 105, 70),
        body=(0.92, 0.95, 0.82),
        head=(0.92, 0.74, 0.74),
        head_up=0.86,
        head_k=0.6,
        leg=0.18,
        cheeks=0.0,
        extra_head=tufts,
        eye=(0.27, 0.29, 0.13),
        eye_spread=0.44,
        eye_up=0.05,
        iris=(255, 160, 30),
        beak=(0.3, 0.14),
        beak_dir=-0.3,
        beak_tip=-1.4,
        beak_color=(250, 190, 70),
        foot_color=(250, 190, 70),
        wing=(0.62, 0.42),
        wing_colors=None,
        blush=False,
        paints=[
            p_belly((235, 210, 170), scale=(0.72, 0.7, 0.7), dy=-0.3, dz=-0.5),
            (disc, (240, 220, 185), 1.0, {"body"}),
            (chevrons, (125, 85, 58), 1.0, {"body"}),
            (lambda info: inside(info["owl_ear"], 0.03), (120, 80, 55), 1.0, {"body"}),
            p_top((125, 85, 55), dy=1.5, soft=0.25, only=("body",)),
        ],
    )


def fenix():
    flame_a, flame_b = (255, 240, 120), (255, 120, 30)

    def crest(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        top = hc + vec(0, hr[1] * 0.75, 0.05)
        dirs = [(0, 1, 0.5), (0.25, 0.9, 0.8), (-0.25, 0.9, 0.8), (0, 0.7, 1.0)]
        c = sdf.tufts(top, dirs, 0.75, 0.13)
        cr.piece("crest", Solid(c), material="Neon", tris=500, colors=gradient_y(flame_b, flame_a, top[1], top[1] + 0.7), ao=False)

    def plumes(cr, root):
        t = None
        for dx, dy in ((0, 0.1), (0.3, -0.05), (-0.3, -0.05), (0.15, 0.35), (-0.15, 0.35)):
            pts = bezier(root, root + vec(dx * 0.6, dy + 0.1, 0.7), root + vec(dx * 1.6, dy + 0.5, 1.5), 6)
            q = tube(pts, [0.13, 0.15, 0.14, 0.12, 0.1, 0.05], 0.04)
            t = Solid(q) if t is None else t.add(q, 0.05)
        cr.piece("tail", t, limb="T", material="Neon", tris=900, colors=gradient_along(flame_b, flame_a, root, root + vec(0, 0.5, 1.5)), ao=False)

    def wing_cols(P):
        return mix((235, 70, 40), (255, 210, 80), (np.abs(P[:, 0]) - 0.6) / 0.5 + (0.9 - P[:, 1]) * 0.4)

    return bird(
        "fenix",
        (240, 75, 45),
        body=(0.68, 0.74, 0.7),
        head=(0.74, 0.7, 0.68),
        head_up=1.08,
        head_k=0.32,
        leg=0.32,
        iris=(255, 190, 40),
        eye=(0.19, 0.24, 0.11),
        beak=(0.26, 0.12),
        beak_color=(255, 215, 90),
        foot_color=(255, 200, 80),
        wing=(0.72, 0.55),
        wing_pitch=30,
        wing_roll=28,
        wing_colors=wing_cols,
        extra=crest,
        tail=plumes,
        paints=[p_belly((255, 185, 80), scale=(0.7, 0.72, 0.7), dy=-0.3, dz=-0.5), p_top((255, 120, 60), dy=1.3, soft=0.3)],
    )


# ---------------------------------------------------------------------------
# Focas
# ---------------------------------------------------------------------------
def seal(cid, base, **o):
    cr = Creature(cid, base)
    cr.height = HEIGHTS.get(cid)
    s = 1.0
    k = o.get("size", 1.0)
    pts = [vec(0, 0.3, 1.55) * k, vec(0, 0.55, 0.95) * k, vec(0, 0.8, 0.2) * k, vec(0, 1.15, -0.3) * k]
    radii = [r * k * o.get("fat", 1.0) for r in (0.3, 0.6, 0.82, 0.7)]
    body = Solid(tube(pts, radii, 0.3 * k))
    hr = vec(*o.get("head", (0.78, 0.7, 0.72))) * k
    head_c = vec(0, 1.68, -0.55) * k
    head = Solid(ellipsoid(head_c, hr))
    pad = o.get("pads", 0.22) * k
    for sx in (-1, 1):
        head.add(sphere(head_c + vec(sx * 0.17 * k, -hr[1] * 0.42, -hr[2] * 0.82), pad), 0.12 * k)
    body.add(head, 0.4 * k)
    body.cut(sdf.above(0.0), 0.06)
    cr.info.update(head_c=head_c, head_r=tuple(hr), body_c=vec(0, 0.7, 0.5) * k, body_r=(0.8 * k, 0.6 * k, 1.1 * k), s=s, body_solid=body)
    if o.get("extra_body"):
        o["extra_body"](cr, body, head)
    cr.piece("body", body, tris=5400)

    add_eyes(cr, head, head_c + vec(0, 0, -hr[2] * 0.3), spread=0.48, up=0.18, size=o.get("eye", (0.2, 0.24, 0.11)), iris=o.get("iris", (60, 50, 60)))
    nose_p, _ = head.surface(head_c + vec(0, -hr[1] * 0.22, 0), vec(0, 0.05, -1))
    cr.piece("nose", Solid(ellipsoid(nose_p + vec(0, 0.04, 0.02), (0.13 * k, 0.09 * k, 0.07 * k))), tris=150, colors=(45, 35, 40), fixed=True, ao=False)
    blush(cr, head, head_c + vec(0, 0, -hr[2] * 0.2), spread=0.7, up=-0.2, size=0.17 * k, strength=0.45)
    # bigotes: puntitos en las almohadillas
    dots = []
    for sx in (-1, 1):
        for dx, dy in ((0.1, 0.05), (0.2, -0.03), (0.13, -0.1)):
            p, n = head.surface(head_c + vec(0, -hr[1] * 0.42, 0), vec(sx * (0.2 + dx), -0.42 + dy, -1))
            dots.append(inside(sphere(p, 0.03 * k), 0.012))
    cr.paint(any_of(dots), (90, 80, 85), 1.0, only={"body"})

    # aletas delanteras (WL/WR) y traseras (T)
    for side, limb in ((-1, "WL"), (1, "WR")):
        c = vec(side * 0.72, 0.28, -0.05) * k
        f = Solid(ellipsoid(c, (0.42 * k, 0.1 * k, 0.26 * k), rot(0, side * 25, side * -25)))
        f.add(sphere(vec(side * 0.5, 0.5, -0.1) * k, 0.18 * k), 0.15 * k)
        f.cut(sdf.above(0.0), 0.02)
        cr.piece(f"flipper{limb}", f, limb=limb, tris=500)
    rear = None
    for side in (-1, 1):
        q = ellipsoid(vec(side * 0.22, 0.14, 1.95) * k, (0.24 * k, 0.07 * k, 0.4 * k), rot(-10, side * 30, 0))
        rear = Solid(q) if rear is None else rear.add(q, 0.05)
    rear.add(sphere(vec(0, 0.22, 1.6) * k, 0.18 * k), 0.15 * k)
    cr.piece("tail", rear, limb="T", tris=500)

    cr.info["height"] = head_c[1] + hr[1]
    for fn, color, strength, only in o.get("paints", []):
        cr.paint(fn(cr.info), color, strength, only)
    if o.get("extra"):
        o["extra"](cr, head)
    return cr


def foca():
    return seal(
        "foca",
        (168, 182, 200),
        iris=(70, 80, 110),
        paints=[
            (lambda info: below_y(0.55, 0.25), (225, 232, 242), 1.0, {"body", "WL", "WR", "T"}),
            p_spots((130, 145, 168), 11, 0.13, seed=5, keep=lambda d: d[1] > 0.1 and d[2] > -0.2),
            (lambda info: inside(ellipsoid(info["head_c"] + vec(0, -0.32, -0.5), (0.42, 0.25, 0.35)), 0.08), (240, 244, 250), 1.0, {"body"}),
        ],
    )


def morsa():
    def tusks(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        t = None
        for sx in (-1, 1):
            q = horn_curved(hc + vec(sx * 0.2, -hr[1] * 0.55, -hr[2] * 0.75), hc + vec(sx * 0.26, -hr[1] * 1.2, -hr[2] * 0.95), hc + vec(sx * 0.22, -hr[1] * 1.75, -hr[2] * 0.8), 0.1, 0.05)
            t = q if t is None else t.add(q)
        cr.piece("tusks", t, tris=500, colors=(250, 244, 225))

    return seal(
        "morsa",
        (176, 122, 96),
        size=1.12,
        fat=1.12,
        head=(0.82, 0.68, 0.72),
        pads=0.3,
        eye=(0.15, 0.18, 0.09),
        iris=(60, 40, 35),
        extra=tusks,
        paints=[
            (lambda info: below_y(0.5, 0.25), (196, 145, 118), 1.0, {"body", "WL", "WR", "T"}),
            (lambda info: inside(ellipsoid(info["head_c"] + vec(0, -0.32, -0.6), (0.5, 0.3, 0.35)), 0.08), (215, 170, 140), 1.0, {"body"}),
            p_top((150, 100, 78), dy=0.6, soft=0.4),
        ],
    )


# ---------------------------------------------------------------------------
# Pradera
# ---------------------------------------------------------------------------
def conejo(cid="conejo", base=(250, 250, 252), **kw):
    o = dict(
        leg=0.42,
        body=(0.72, 0.72, 0.8),
        body_z=0.25,
        haunch=(0.36, 0.42, -0.05, 0.42),
        head=(1.0, 0.9, 0.88),
        head_at=(1.95, -0.48),
        muzzle=(0.34, 0.25, 0.26),
        muzzle_at=(-0.42, -0.8),
        cheeks=0.38,
        ears="long",
        ear=(0.26, 1.35, 0.2),
        nose=(0.12, 0.085, 0.08),
        nose_color=(255, 140, 165),
        iris=(140, 90, 70),
        eye=(0.23, 0.28, 0.12),
        tail=tail_puff(0.32),
        legs=(0.3, -0.62, 0.5, 0.42),
        leg_r=(0.2, 0.17),
        paw=(0.2, 0.15, 0.26),
        back_paw=(0.22, 0.15, 0.48),
        back_hip=-0.12,
        knee=0.0,
        blush_strength=0.6,
        paints=[p_belly((255, 255, 255), dy=-0.4), p_muzzle((255, 255, 255), cheeks=False)],
        inner_ear=(255, 180, 195),
    )
    o.update(kw)
    return quad(cid, base, **o)


def cerdito():
    def snout(cr, body, head):
        i = cr.info
        c = i["muzzle_c"] + vec(0, 0, -i["muzzle"][2] * 0.6)
        head.add(capsule(c + vec(0, 0, 0.1), c + vec(0, 0, -0.1), 0.3), 0.1)

    def nostrils(cr, head):
        p = cr.info["nose_p"]
        n = Solid(ellipsoid(p + vec(-0.08, 0.0, -0.06), (0.04, 0.065, 0.05))).add(ellipsoid(p + vec(0.08, 0.0, -0.06), (0.04, 0.065, 0.05)))
        cr.piece("nostrils", n, tris=120, colors=(180, 80, 110), fixed=True, ao=False)

    return quad(
        "cerdito",
        (255, 175, 192),
        leg=0.55,
        body=(0.88, 0.76, 1.0),
        head=(1.0, 0.88, 0.86),
        head_at=(2.08, -0.75),
        muzzle=(0.34, 0.27, 0.24),
        muzzle_at=(-0.32, -0.88),
        ears="flap",
        ear=(0.22, 0.34, 0.72),
        ear_at=(0.5, 0.72, 0.0),
        ear_dir=(0.55, 0.3, -0.8),
        nose=(0.26, 0.2, 0.06),
        nose_up=0.0,
        nose_color=(255, 150, 175),
        mouth_w=0.12,
        iris=(80, 50, 45),
        tail=tail_curly(),
        extra_body=snout,
        extra=nostrils,
        paw=(0.25, 0.18, 0.28),
        toes=False,
        hoof=True,
        paints=[p_socks((205, 110, 135), 0.14, 0.03), p_belly((255, 200, 212), dy=-0.5)],
        inner_ear=(240, 135, 160),
        blush_color=(255, 110, 140),
    )


def oveja():
    def wool(cr, body, head):
        i = cr.info
        bc, br = i["body_c"], i["body_r"]
        core = ellipsoid(bc, (br[0] * 1.05, br[1] * 1.05, br[2] * 1.02))
        w = Solid(core)
        for p, _ in surface_points(Solid(core), bc, 34, seed=3):
            w.add(sphere(p, 0.3), 0.08)
        hc, hr = i["head_c"], i["head_r"]
        cap = Solid(ellipsoid(hc + vec(0, hr[1] * 0.55, hr[2] * 0.2), (hr[0] * 0.78, hr[1] * 0.45, hr[2] * 0.7)))
        for p, _ in surface_points(cap, hc + vec(0, hr[1] * 0.55, hr[2] * 0.2), 10, seed=9, keep=lambda d: d[1] > 0.1):
            cap.add(sphere(p, 0.2), 0.06)
        w.add(cap, 0.1)
        cr.piece("wool", w, material="Fabric", tris=4200, colors=(250, 250, 246))

    return quad(
        "oveja",
        (245, 243, 236),
        leg=0.7,
        body=(0.85, 0.74, 1.0),
        head=(0.82, 0.82, 0.78),
        head_at=(2.35, -0.95),
        muzzle=(0.4, 0.3, 0.3),
        muzzle_at=(-0.42, -0.72),
        cheeks=0.3,
        ears="floppy",
        ear=(0.12, 0.2, 0.55),
        ear_at=(0.85, 0.2, 0.0),
        nose=(0.12, 0.08, 0.07),
        nose_color=(40, 30, 32),
        iris=(70, 55, 45),
        leg_r=(0.2, 0.16),
        paw=(0.2, 0.16, 0.24),
        toes=False,
        hoof=True,
        extra_body=wool,
        tail=tail_puff(0.3, color=(250, 250, 246)),
        paints=[
            (lambda info: inside(ellipsoid(info["head_c"], tuple(r * 1.25 for r in info["head_r"])), 0.06), (92, 74, 70), 1.0, {"body"}),
            p_socks((70, 56, 54), 0.55, 0.12),
        ],
        eye_white=True,
        inner_ear=(200, 140, 140),
    )


def vaca():
    def horns_bell(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        h = None
        for sx in (-1, 1):
            q = horn_curved(hc + vec(sx * hr[0] * 0.5, hr[1] * 0.7, hr[2] * 0.05), hc + vec(sx * hr[0] * 0.85, hr[1] * 0.95, 0.0), hc + vec(sx * hr[0] * 0.85, hr[1] * 1.3, -0.1), 0.12, 0.05)
            h = q if h is None else h.add(q)
        cr.piece("horns", h, tris=400, colors=(245, 230, 190))
        nt = cr.info["neck_top"]
        c = nt + vec(0, -0.35, -0.42)
        bell = Solid(round_cone(c + vec(0, 0.05, 0), c + vec(0, -0.22, 0), 0.1, 0.17)).add(sphere(c + vec(0, -0.28, 0), 0.05), 0.02)
        cr.piece("bell", bell, material="Metal", tris=300, colors=(250, 200, 60))
        cr.piece("collar", Solid(torus(nt + vec(0, -0.15, -0.05), 0.5, 0.06, rot(60, 0, 0))), tris=400, colors=(220, 60, 70))

    def nostrils(cr, head):
        p = cr.info["nose_p"]
        n = Solid(ellipsoid(p + vec(-0.12, 0.02, -0.02), (0.05, 0.07, 0.05))).add(ellipsoid(p + vec(0.12, 0.02, -0.02), (0.05, 0.07, 0.05)))
        cr.piece("nostrils", n, tris=120, colors=(170, 90, 110), fixed=True, ao=False)

    return quad(
        "vaca",
        (252, 252, 250),
        leg=0.78,
        body=(0.85, 0.72, 1.12),
        head=(0.88, 0.82, 0.8),
        head_at=(2.4, -1.05),
        muzzle=(0.55, 0.36, 0.36),
        muzzle_at=(-0.45, -0.75),
        muzzle_k=0.25,
        cheeks=0.25,
        ears="floppy",
        ear=(0.16, 0.26, 0.58),
        ear_at=(0.85, 0.38, 0.05),
        ear_dir=(1.0, -0.2, 0.0),
        nose=(0.05, 0.04, 0.04),
        mouth_w=0.18,
        iris=(70, 50, 40),
        leg_r=(0.25, 0.2),
        paw=(0.23, 0.18, 0.26),
        toes=False,
        hoof=True,
        tail=tail_thin(1.0, -0.6, 0.07, 0.05, tuft=0.13, tuft_color=(50, 45, 50)),
        extra=lambda cr, head: (horns_bell(cr, head), nostrils(cr, head)),
        paints=[
            p_spots((45, 42, 50), 8, 0.42, seed=11, keep=lambda d: d[1] > -0.4),
            p_muzzle((255, 190, 200), grow=1.18, cheeks=False),
            p_socks((60, 52, 55), 0.2, 0.03),
            (lambda info: inside(sphere(info["head_c"] + vec(0.45, 0.4, -0.45), 0.32), 0.05), (45, 42, 50), 1.0, {"body"}),
        ],
        inner_ear=(255, 190, 200),
        blush_strength=0.35,
    )


def caballo(cid="caballo", base=(176, 112, 70), mane_color=(85, 52, 36), **kw):
    o = dict(
        leg=1.05,
        body=(0.72, 0.62, 1.12),
        body_z=0.18,
        neck=0.42,
        head=(0.72, 0.74, 0.8),
        head_at=(3.05, -1.08),
        muzzle=(0.46, 0.4, 0.52),
        muzzle_at=(-0.45, -0.82),
        muzzle_k=0.3,
        cheeks=0.28,
        ears="pointy",
        ear=(0.17, 0.48, 0.1),
        ear_at=(0.48, 0.72),
        nose=(0.05, 0.04, 0.04),
        nose_up=0.0,
        mouth_w=0.16,
        eye=(0.2, 0.25, 0.11),
        eye_spread=0.5,
        eye_up=0.18,
        iris=(90, 55, 35),
        legs=(0.36, -0.58, 0.38, 0.66),
        leg_r=(0.23, 0.17),
        paw=(0.21, 0.2, 0.24),
        toes=False,
        hoof=True,
        knee=0.1,
        tail=tail_hair(mane_color, 1.6),
        tail_up=0.4,
        extra=lambda cr, head: mane(cr, mane_color),
        paints=[p_socks((60, 42, 35), 0.22, 0.03), p_muzzle((205, 150, 112), grow=1.12, cheeks=False)],
        inner_ear=(120, 75, 55),
        blush_strength=0.3,
    )
    o.update(kw)
    return quad(cid, base, **o)


def unicornio():
    pastel = [(255, 150, 200), (200, 150, 255), (130, 200, 255)]

    def rainbow(P):
        t = (P[:, 1] * 1.3 + P[:, 2] * 0.9) % 3.0
        a = mix(pastel[0], pastel[1], np.clip(t, 0, 1))
        b = mix(pastel[1], pastel[2], np.clip(t - 1, 0, 1))
        c = mix(pastel[2], pastel[0], np.clip(t - 2, 0, 1))
        return np.where((t < 1)[:, None], a, np.where((t < 2)[:, None], b, c))

    def horn_and_mane(cr, head):
        mane(cr, pastel[0], colors=rainbow)
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        base_p = hc + vec(0, hr[1] * 0.82, -hr[2] * 0.35)
        h = horn_spiral(base_p, base_p + vec(0, 0.75, -0.42), 0.15)
        cr.piece("horn", h, material="Neon", tris=700, colors=gradient_along((255, 215, 120), (255, 248, 200), base_p, base_p + vec(0, 0.75, -0.42)), ao=False)

    return caballo(
        "unicornio",
        (252, 250, 255),
        mane_color=pastel[1],
        tail=tail_hair(pastel[1], 1.6, colors=rainbow),
        extra=horn_and_mane,
        paints=[p_socks((255, 215, 120), 0.2, 0.03), p_muzzle((255, 232, 242), grow=1.12, cheeks=False)],
        nose=(0.05, 0.04, 0.04),
        iris=(140, 90, 200),
        inner_ear=(255, 190, 220),
        blush_strength=0.55,
    )


# ---------------------------------------------------------------------------
# Bosque
# ---------------------------------------------------------------------------
def ardilla():
    def big_tail(cr, root, s):
        pts = [root + vec(0, -0.1, 0.0), root + vec(0, 0.35, 0.55), root + vec(0, 1.1, 0.85), root + vec(0, 1.9, 0.7), root + vec(0, 2.35, 0.25), root + vec(0, 2.25, -0.2)]
        radii = [0.24, 0.42, 0.55, 0.55, 0.45, 0.25]
        cr.piece("tail", Solid(tube(pts, radii, 0.25)), limb="T", tris=1300)
        cr.paint(inside(sphere(pts[-1], 0.45), 0.15), (240, 180, 120), 1.0, only={"tail"})
        cr.paint(inside(sphere(pts[0], 0.45), 0.2), (175, 95, 45), 1.0, only={"tail"})

    def ear_tufts(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        t = None
        for sx in (-1, 1):
            q = round_cone(hc + vec(sx * hr[0] * 0.62, hr[1] * 1.25, 0.0), hc + vec(sx * hr[0] * 0.75, hr[1] * 1.62, 0.08), 0.08, 0.02)
            t = Solid(q) if t is None else t.add(q)
        cr.piece("tufts", t, tris=200, colors=(150, 80, 40))

    return quad(
        "ardilla",
        (205, 118, 58),
        leg=0.42,
        body=(0.62, 0.66, 0.72),
        body_z=0.15,
        haunch=(0.3, 0.36, -0.05, 0.32),
        head=(0.95, 0.85, 0.84),
        head_at=(1.95, -0.48),
        muzzle=(0.32, 0.24, 0.26),
        muzzle_at=(-0.42, -0.8),
        cheeks=0.45,
        ears="pointy",
        ear=(0.22, 0.5, 0.18),
        ear_at=(0.45, 0.68),
        iris=(90, 55, 35),
        eye=(0.23, 0.28, 0.12),
        legs=(0.3, -0.5, 0.42, 0.32),
        leg_r=(0.19, 0.15),
        paw=(0.19, 0.14, 0.24),
        back_paw=(0.2, 0.14, 0.38),
        back_hip=-0.1,
        tail=big_tail,
        tail_up=0.0,
        paints=[p_belly((250, 222, 180), dy=-0.35), p_muzzle((250, 225, 190)), p_chest((250, 222, 180), r=0.45)],
        inner_ear=(240, 170, 140),
    )


def erizo():
    def spines(cr, body, head):
        i = cr.info
        bc, br = i["body_c"], i["body_r"]
        shell_c = bc + vec(0, br[1] * 0.25, br[2] * 0.15)
        shell = ellipsoid(shell_c, (br[0] * 1.08, br[1] * 1.0, br[2] * 1.08))
        sp = Solid(shell)
        pts = surface_points(Solid(shell), shell_c, 70, seed=4, keep=lambda d: d[1] > -0.15 and d[2] > -0.55)
        for p, n in pts:
            d = _norm(n + vec(0, 0.25, 0.7))
            sp.add(round_cone(p - n * 0.05, p + d * 0.42, 0.11, 0.02), 0.03)
        sp.cut(sdf.halfspace(shell_c + vec(0, -br[1] * 0.35, 0), vec(0, 1, 0)), 0.05)
        i["spine_c"] = shell_c
        cr.piece("spines", sp, tris=5200, colors=lambda P: mix((95, 65, 45), (235, 215, 190), (np.linalg.norm(P - shell_c, axis=1) - 0.95) / 0.38))

    return quad(
        "erizo",
        (238, 210, 175),
        leg=0.3,
        body=(0.82, 0.62, 0.9),
        body_z=0.15,
        head=(0.82, 0.72, 0.74),
        head_at=(1.4, -0.75),
        muzzle=(0.3, 0.24, 0.42),
        muzzle_at=(-0.38, -0.82),
        muzzle_k=0.25,
        cheeks=0.32,
        ears="round",
        ear=0.17,
        ear_at=(0.62, 0.62),
        nose=(0.13, 0.1, 0.09),
        iris=(70, 45, 35),
        legs=(0.36, -0.45, 0.4, 0.45),
        leg_r=(0.16, 0.14),
        paw=(0.17, 0.13, 0.2),
        extra_body=spines,
        paints=[p_socks((205, 165, 130), 0.12, 0.03)],
        inner_ear=(220, 160, 140),
    )


def mapache():
    def mask(info):
        hc, hr = info["head_c"], info["head_r"]
        band = ellipsoid(hc + vec(0, hr[1] * 0.05, -hr[2] * 0.5), (hr[0] * 0.95, hr[1] * 0.3, hr[2] * 0.55))
        return inside(band, 0.05)

    def brows(info):
        hc, hr = info["head_c"], info["head_r"]
        return any_of([inside(ellipsoid(hc + vec(sx * hr[0] * 0.38, hr[1] * 0.42, -hr[2] * 0.72), (0.2, 0.08, 0.15)), 0.03) for sx in (-1, 1)])

    return quad(
        "mapache",
        (150, 150, 162),
        leg=0.55,
        body=(0.75, 0.66, 0.95),
        head=(1.0, 0.82, 0.84),
        head_at=(2.15, -0.8),
        muzzle=(0.32, 0.24, 0.36),
        muzzle_at=(-0.38, -0.86),
        cheeks=0.45,
        ears="pointy",
        ear=(0.26, 0.5, 0.25),
        ear_at=(0.52, 0.6),
        iris=(70, 50, 40),
        tail=tail_bushy(color_tip=(45, 45, 52), size=1.0, rings=(55, 55, 62), tip_size=0.3),
        paints=[
            (mask, (48, 48, 56), 1.0, {"body"}),
            (brows, (245, 245, 250), 1.0, {"body"}),
            p_muzzle((245, 245, 250)),
            p_belly((205, 205, 212), dy=-0.45),
            p_socks((55, 55, 62), 0.4),
        ],
        inner_ear=(60, 60, 68),
        blush=False,
    )


def zorro(cid="zorro", base=(236, 120, 48), tip=(255, 250, 240), dark=(70, 45, 40), **kw):
    o = dict(
        body=(0.72, 0.62, 0.95),
        head=(0.98, 0.84, 0.84),
        muzzle=(0.32, 0.24, 0.45),
        muzzle_at=(-0.34, -0.85),
        ears="pointy",
        ear=(0.3, 0.8, 0.32),
        iris=(150, 90, 30),
        tail=tail_bushy(color_tip=tip, size=1.05),
        paints=[
            p_muzzle((255, 248, 238)),
            p_chest((255, 248, 238)),
            p_belly((255, 244, 230), dy=-0.45),
            p_socks(dark, 0.42),
            (lambda info: above_y(info["head_c"][1] + info["head_r"][1] * 1.35, 0.12), dark, 1.0, {"body"}),
        ],
        inner_ear=(255, 236, 220),
    )
    o.update(kw)
    return quad(cid, base, **o)


def oso(cid="oso", base=(150, 96, 58), **kw):
    o = dict(
        leg=0.68,
        body=(0.92, 0.8, 1.0),
        head=(1.02, 0.9, 0.88),
        head_at=(2.25, -0.8),
        muzzle=(0.44, 0.32, 0.38),
        ears="round",
        ear=0.3,
        iris=(90, 55, 30),
        nose=(0.17, 0.11, 0.1),
        leg_r=(0.34, 0.28),
        paw=(0.31, 0.2, 0.34),
        tail=tail_puff(0.22),
        paints=[p_muzzle((232, 196, 150), cheeks=False), p_belly((205, 150, 100), dy=-0.4)],
        inner_ear=(232, 180, 140),
    )
    o.update(kw)
    return quad(cid, base, **o)


def ciervo_mistico():
    glow = (130, 235, 255)

    def antlers(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        a = None
        for sx in (-1, 1):
            b = hc + vec(sx * hr[0] * 0.42, hr[1] * 0.78, hr[2] * 0.05)
            main = [b, b + vec(sx * 0.2, 0.45, 0.08), b + vec(sx * 0.45, 0.85, 0.12), b + vec(sx * 0.52, 1.25, 0.0)]
            q = Solid(tube(main, [0.09, 0.08, 0.07, 0.04], 0.03))
            for t0, d in ((1, vec(sx * 0.05, 0.4, -0.25)), (2, vec(-sx * 0.15, 0.35, -0.12)), (2, vec(sx * 0.35, 0.2, 0.05))):
                q.add(round_cone(main[t0], main[t0] + d, 0.065, 0.03), 0.04)
            a = q if a is None else a.add(q)
        cr.piece("antlers", a, material="Neon", tris=900, colors=glow, ao=False)
        # manchas que brillan en el lomo
        sp = None
        for p, n in surface_points(cr.info["body_solid"], cr.info["body_c"], 9, seed=21, keep=lambda d: d[1] > 0.35 and d[2] > -0.3):
            q = ellipsoid(p - n * 0.02, (0.1, 0.1, 0.04), frame(n))
            sp = Solid(q) if sp is None else sp.add(q)
        cr.piece("spots", sp, material="Neon", tris=400, colors=(220, 250, 255), ao=False)

    return quad(
        "ciervo_mistico",
        (225, 236, 255),
        leg=0.95,
        body=(0.68, 0.6, 1.02),
        body_z=0.15,
        neck=0.38,
        head=(0.85, 0.78, 0.82),
        head_at=(2.75, -0.95),
        muzzle=(0.34, 0.28, 0.42),
        muzzle_at=(-0.42, -0.82),
        cheeks=0.3,
        ears="pointy",
        ear=(0.28, 0.5, 0.48),
        ear_at=(0.6, 0.45),
        ear_back=0.1,
        ear_thick=0.22,
        ear_tip=0.1,
        nose=(0.12, 0.08, 0.08),
        nose_color=(70, 160, 230),
        iris=(40, 130, 210),
        eye=(0.23, 0.28, 0.12),
        legs=(0.3, -0.52, 0.32, 0.62),
        leg_r=(0.18, 0.13),
        paw=(0.16, 0.18, 0.2),
        toes=False,
        hoof=True,
        knee=0.1,
        tail=tail_puff(0.24, color=(255, 255, 255)),
        tail_up=0.45,
        extra=antlers,
        paints=[p_belly((250, 252, 255), dy=-0.45), p_muzzle((250, 252, 255), cheeks=False), p_socks(glow, 0.2, 0.04), p_top((190, 215, 250), dy=0.55, soft=0.3)],
        inner_ear=(150, 225, 255),
    )


# ---------------------------------------------------------------------------
# Nieve
# ---------------------------------------------------------------------------
def liebre():
    def tips(info):
        t = info["ear_tip"]
        return any_of([inside(sphere(vec(sx * abs(t[0]), t[1], t[2]), 0.42), 0.08) for sx in (-1, 1)])

    return conejo(
        "liebre",
        (246, 248, 255),
        leg=0.6,
        body=(0.66, 0.66, 0.85),
        haunch=(0.36, 0.38, -0.05, 0.45),
        head=(0.92, 0.84, 0.86),
        head_at=(2.15, -0.55),
        ear=(0.24, 1.55, 0.26),
        iris=(50, 95, 170),
        legs=(0.28, -0.6, 0.46, 0.45),
        paints=[p_belly((255, 255, 255), dy=-0.4), p_top((222, 230, 244), dy=0.7, soft=0.3), (tips, (60, 62, 75), 1.0, {"body"})],
        inner_ear=(255, 200, 210),
    )


def zorro_artico():
    def fluff(cr, body, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        for sx in (-1, 1):
            head.add(sdf.tufts(hc + vec(sx * hr[0] * 0.75, -hr[1] * 0.35, -hr[2] * 0.05), [(sx, -0.4, 0.2), (sx, 0.0, 0.3)], 0.35, 0.16), 0.08)

    return zorro(
        "zorro_artico",
        (246, 249, 255),
        tip=(185, 210, 245),
        dark=(200, 215, 240),
        ear=(0.3, 0.6, 0.3),
        iris=(50, 120, 200),
        extra_body=fluff,
        tail=tail_bushy(color_tip=(185, 210, 245), size=1.1, fat=1.2),
        paints=[p_socks((205, 218, 240), 0.3), p_top((225, 232, 248), dy=0.6, soft=0.3)],
        inner_ear=(190, 210, 240),
    )


def oso_polar():
    return oso(
        "oso_polar",
        (250, 249, 244),
        body=(0.95, 0.78, 1.08),
        head=(0.96, 0.84, 0.88),
        head_at=(2.15, -0.9),
        muzzle=(0.4, 0.3, 0.48),
        muzzle_at=(-0.3, -0.82),
        ear=0.22,
        ear_at=(0.6, 0.7),
        iris=(50, 45, 55),
        paints=[p_top((235, 238, 245), dy=-0.2, soft=0.5, only=("body", "FL", "FR", "BL", "BR"))],
        inner_ear=(215, 220, 230),
    )


def mamut():
    def trunk_tusks(cr, head):
        i = cr.info
        hc, hr, mc = i["head_c"], i["head_r"], i["muzzle_c"]
        a = mc + vec(0, 0.05, -0.1)
        pts = [a, a + vec(0, -0.45, -0.28), a + vec(0, -1.0, -0.3), a + vec(0, -1.4, -0.12), a + vec(0, -1.5, 0.12)]
        cr.piece("trunk", Solid(tube(pts, [0.34, 0.27, 0.2, 0.15, 0.12], 0.08)), tris=900)
        cr.paint(inside(sphere(pts[-1], 0.18), 0.04), (120, 80, 60), 1.0, only={"trunk"})
        t = None
        for sx in (-1, 1):
            q = horn_curved(mc + vec(sx * 0.32, -0.15, 0.15), mc + vec(sx * 0.6, -1.1, -0.55), mc + vec(sx * 0.42, -0.6, -1.25), 0.13, 0.05, n=8)
            t = q if t is None else t.add(q)
        cr.piece("tusks", t, tris=700, colors=(252, 246, 228))
        # flequillo
        cr.piece("hair", Solid(sdf.tufts(hc + vec(0, hr[1] * 0.75, -hr[2] * 0.1), [(0, 1, -0.3), (0.4, 0.9, -0.2), (-0.4, 0.9, -0.2), (0.2, 1, 0.3), (-0.2, 1, 0.3)], 0.55, 0.17)), tris=500, colors=(105, 62, 40))

    def shag(cr, body, head):
        i = cr.info
        bc, br = i["body_c"], i["body_r"]
        rng = np.random.default_rng(2)
        for k in range(16):
            a = k / 16 * 2 * np.pi
            p = bc + vec(np.cos(a) * br[0] * 0.95, -br[1] * 0.55 + rng.random() * 0.1, np.sin(a) * br[2] * 0.95)
            body.add(round_cone(p, p + vec(np.cos(a) * 0.12, -0.42, np.sin(a) * 0.12), 0.27, 0.15), 0.12)

    return quad(
        "mamut",
        (150, 98, 62),
        leg=0.85,
        body=(1.0, 0.85, 1.1),
        head=(1.02, 1.0, 0.92),
        head_at=(2.85, -0.9),
        muzzle=(0.42, 0.42, 0.3),
        muzzle_at=(-0.38, -0.78),
        cheeks=0.0,
        ears="floppy",
        ear=(0.26, 0.42, 0.62),
        ear_at=(0.86, 0.05, 0.15),
        ear_dir=(0.55, -0.8, 0.25),
        ear_thick=0.18,
        nose=None,
        iris=(70, 45, 30),
        eye_up=0.2,
        eye_spread=0.48,
        leg_r=(0.38, 0.34),
        paw=(0.34, 0.18, 0.34),
        toes=False,
        hoof=True,
        knee=0.02,
        extra_body=shag,
        extra=trunk_tusks,
        tail=tail_thin(0.7, -0.5, 0.08, 0.06, tuft=0.12, tuft_color=(95, 58, 38)),
        paints=[p_top((112, 68, 42), dy=0.2, soft=0.45, only=("body",)), p_socks((235, 222, 200), 0.1, 0.02)],
        inner_ear=(185, 125, 95),
        blush_strength=0.3,
    )


# ---------------------------------------------------------------------------
# Luna
# ---------------------------------------------------------------------------
def conejo_lunar():
    def moon(cr, head):
        hc, hr = cr.info["head_c"], cr.info["head_r"]
        p, n = Solid(ellipsoid(hc, hr)).surface(hc, vec(0, 0.65, -0.75))
        R = frame(n)
        m = Solid(sphere(p, 0.2)).sub(sphere(p + R[:, 0] * 0.1 + R[:, 1] * 0.06, 0.17), 0.01).cut(slab(p, n, 0.05), 0.01)
        cr.piece("moon", m, material="Neon", tris=200, colors=(255, 235, 120), ao=False)
        st = None
        for p2, n2 in surface_points(cr.info["body_solid"], cr.info["body_c"], 4, seed=8, keep=lambda d: d[1] > 0.0 and abs(d[0]) > 0.4):
            q = star_shape(p2, n2, 0.11)
            st = q if st is None else st.add(q)
        cr.piece("stars", st, material="Neon", tris=400, colors=(255, 245, 170), ao=False)

    return conejo(
        "conejo_lunar",
        (214, 198, 255),
        iris=(120, 60, 200),
        nose_color=(255, 120, 220),
        inner_ear=(255, 150, 230),
        tail=tail_puff(0.32, color=(255, 170, 240)),
        extra=moon,
        paints=[p_belly((245, 238, 255), dy=-0.4), p_muzzle((245, 240, 255), cheeks=False), p_top((185, 165, 245), dy=0.6, soft=0.3)],
    )


def gatonauta():
    def suit(cr, head):
        i = cr.info
        hc, nt = i["head_c"], i["neck_top"]
        cr.piece("helmet", Solid(sphere(hc + vec(0, 0.28, -0.05), 1.42)), material="Bubble", tris=1600, colors=(225, 240, 255), ao=False, h=0.03)
        cr.piece("collar", Solid(torus(nt + vec(0, -0.12, 0.0), 0.62, 0.13, rot(-12, 0, 0))), material="Metal", tris=700, colors=(200, 210, 225))
        bc, br = i["body_c"], i["body_r"]
        pack = Solid(rbox(bc + vec(0, br[1] * 0.55, br[2] * 0.62), (0.42, 0.42, 0.22), 0.12))
        cr.piece("pack", pack, tris=400, colors=(235, 240, 250))
        cr.piece("light", Solid(sphere(bc + vec(0, br[1] * 0.75, br[2] * 0.62 + 0.22), 0.09)), material="Neon", tris=80, colors=(80, 230, 255), ao=False)

    def suit_paint(info):
        y = info["neck_top"][1] - 0.15
        return below_y(y, 0.06)

    def stripes(info):
        hc, hr = info["head_c"], info["head_r"]
        fns = []
        for dx in (-0.22, 0.0, 0.22):
            fns.append(inside(ellipsoid(hc + vec(dx, hr[1] * 0.75, -hr[2] * 0.45), (0.05, 0.22, 0.25), rot(-35, 0, dx * 40)), 0.02))
        return any_of(fns)

    return quad(
        "gatonauta",
        (255, 172, 85),
        leg=0.5,
        body=(0.72, 0.64, 0.88),
        head=(0.98, 0.84, 0.84),
        head_at=(2.05, -0.75),
        muzzle=(0.34, 0.24, 0.3),
        muzzle_at=(-0.36, -0.86),
        ears="pointy",
        ear=(0.27, 0.55, 0.2),
        ear_at=(0.52, 0.6),
        iris=(70, 170, 90),
        nose=(0.11, 0.08, 0.07),
        nose_color=(255, 130, 150),
        tail=tail_thin(1.0, 1.0, 0.13, 0.11, side=0.3),
        tail_up=0.2,
        extra=suit,
        paints=[
            (suit_paint, (240, 243, 250), 1.0, {"body", "FL", "FR", "BL", "BR"}),
            p_socks((120, 130, 150), 0.22, 0.03),
            (stripes, (225, 120, 40), 1.0, {"body"}),
            p_muzzle((255, 240, 225)),
        ],
        inner_ear=(255, 190, 200),
    )


def slime():
    cr = Creature("slime", (110, 225, 255))
    cr.height = HEIGHTS["slime"]
    body = Solid(sphere(vec(0, 1.0, 0), 1.0))
    body.add(sphere(vec(0, 1.75, 0.15), 0.42), 0.55)
    body.add(ellipsoid(vec(0, 0.45, 0), (1.25, 0.5, 1.2)), 0.4)
    rng = np.random.default_rng(3)
    for k in range(6):
        a = k / 6 * 2 * np.pi + 0.3
        body.add(sphere(vec(np.cos(a) * 1.15, 0.12, np.sin(a) * 1.1), 0.2 + 0.08 * rng.random()), 0.2)
    body.cut(sdf.above(0.0), 0.04)
    cr.info.update(body_c=vec(0, 0.9, 0), body_r=(1.1, 0.9, 1.1), s=1.0, body_solid=body, head_c=vec(0, 1.0, 0), head_r=(1, 1, 1))
    cr.piece("body", body, tris=4500, colors=lambda P: mix((90, 120, 255), (130, 240, 255), (P[:, 1] - 0.2) / 1.6), h=0.025)
    add_eyes(cr, body, vec(0, 1.05, 0), spread=0.36, up=0.12, size=(0.2, 0.25, 0.11), iris=(40, 60, 160))
    p, n = body.surface(vec(0, 0.75, 0), vec(0, -0.1, -1))
    pts = []
    for x, dy in ((-0.16, 0.03), (-0.08, -0.04), (0, -0.06), (0.08, -0.04), (0.16, 0.03)):
        q, qn = body.surface(vec(x, 0.75 + dy, 0), vec(0, 0, -1))
        pts.append(q - qn * 0.006)
    cr.piece("mouth", Solid(tube(pts, 0.025)), tris=150, colors=(40, 40, 90), fixed=True, ao=False, h=0.008)
    blush(cr, body, vec(0, 1.0, 0), spread=0.7, up=-0.15, size=0.18, color=(255, 140, 200), strength=0.55)
    st = None
    for p2, n2 in surface_points(body, vec(0, 1.0, 0), 5, seed=12, keep=lambda d: d[1] > 0.1 and (abs(d[0]) > 0.45 or d[2] > 0.3)):
        q = star_shape(p2 - n2 * 0.02, n2, 0.13)
        st = q if st is None else st.add(q)
    cr.piece("stars", st, material="Neon", tris=500, colors=(255, 250, 200), ao=False)
    cr.info["height"] = 2.1
    return cr


def perro_robot():
    cr = Creature("perro_robot", (210, 218, 232))
    cr.height = HEIGHTS["perro_robot"]
    blue = (70, 170, 255)
    dark = (60, 66, 82)
    body_c = vec(0, 1.3, 0.2)
    body = Solid(rbox(body_c, (0.62, 0.48, 0.88), 0.32))
    body.add(capsule(body_c + vec(0, 0.3, -0.6), vec(0, 2.0, -0.45), 0.26), 0.15)
    head_c = vec(0, 2.35, -0.55)
    head = Solid(rbox(head_c, (0.76, 0.62, 0.64), 0.34))
    head.add(rbox(head_c + vec(0, -0.22, -0.58), (0.38, 0.24, 0.26), 0.16), 0.08)
    body.add(head, 0.12)
    cr.info.update(body_c=body_c, body_r=(0.62, 0.48, 0.88), s=1.0, body_solid=body, head_c=head_c, head_r=(0.76, 0.62, 0.64))
    cr.piece("body", body, material="Metal", tris=4000)
    cr.paint(inside(rbox(body_c + vec(0, 0.05, 0), (0.7, 0.14, 0.7), 0.1), 0.02), blue, 1.0, only={"body"})
    cr.paint(below_y(1.62, 0.02), (175, 185, 205), 1.0, only={"body"})
    # visor con ojos de luz
    vis_c = head_c + vec(0, 0.12, -0.62)
    visor = Solid(rbox(vis_c, (0.6, 0.32, 0.1), 0.1))
    cr.piece("visor", visor, material="Glass", tris=300, colors=(25, 30, 50), ao=False, fixed=True)
    eyes = Solid(ellipsoid(vis_c + vec(-0.25, 0.02, -0.09), (0.12, 0.16, 0.04))).add(ellipsoid(vis_c + vec(0.25, 0.02, -0.09), (0.12, 0.16, 0.04)))
    pts = [vis_c + vec(x, -0.17 + dy, -0.1) for x, dy in ((-0.1, 0.02), (0, -0.02), (0.1, 0.02))]
    eyes.add(tube(pts, 0.025))
    cr.piece("eyes", eyes, material="Neon", tris=300, colors=(90, 235, 255), ao=False, fixed=True)
    cr.piece("nose", Solid(ellipsoid(head_c + vec(0, -0.08, -0.86), (0.12, 0.09, 0.08))), tris=120, colors=dark, fixed=True)
    # orejas de panel
    ears = None
    for sx in (-1, 1):
        q = rbox(head_c + vec(sx * 0.85, 0.05, 0.05), (0.08, 0.38, 0.22), 0.07, rot(0, 0, sx * 15))
        ears = Solid(q) if ears is None else ears.add(q)
    cr.piece("ears", ears, material="Metal", tris=300, colors=blue)
    ant = Solid(capsule(head_c + vec(0.3, 0.55, 0.1), head_c + vec(0.42, 1.05, 0.15), 0.04))
    cr.piece("antenna", ant, material="Metal", tris=120, colors=dark)
    cr.piece("bulb", Solid(sphere(head_c + vec(0.43, 1.1, 0.15), 0.11)), material="Neon", tris=100, colors=(255, 80, 90), ao=False)
    # patas con articulación
    for limb, x, z in (("FL", -0.42, -0.4), ("FR", 0.42, -0.4), ("BL", -0.42, 0.75), ("BR", 0.42, 0.75)):
        top = vec(x, 1.25, z + 0.2)
        L = Solid(capsule(top, vec(x, 0.62, z), 0.2))
        L.add(sphere(vec(x, 0.62, z), 0.22), 0.04)
        L.add(capsule(vec(x, 0.62, z), vec(x, 0.2, z), 0.17), 0.04)
        L.add(rbox(vec(x, 0.13, z - 0.06), (0.24, 0.13, 0.3), 0.1), 0.06)
        L.cut(sdf.above(0.0), 0.02)
        cr.piece(f"leg{limb}", L, limb=limb, material="Metal", tris=500, colors=lambda P: np.where((np.abs(P[:, 1] - 0.62) < 0.13)[:, None] | (P[:, 1] < 0.27)[:, None], rgb(dark)[None, :], rgb((200, 208, 225))[None, :]))
    tail = Solid(capsule(body_c + vec(0, 0.25, 0.85), body_c + vec(0, 0.85, 1.25), 0.08))
    cr.piece("tail", tail, limb="T", material="Metal", tris=200, colors=dark)
    cr.piece("tailtip", Solid(sphere(body_c + vec(0, 0.9, 1.28), 0.13)), material="Neon", tris=100, colors=(90, 235, 255), ao=False)
    cr.info["height"] = 3.0
    return cr


def ajolote():
    cr = Creature("ajolote", (255, 165, 210))
    cr.height = HEIGHTS["ajolote"]
    pts = [vec(0, 0.62, -0.35), vec(0, 0.62, 0.35), vec(0, 0.55, 0.95)]
    body = Solid(tube(pts, [0.56, 0.52, 0.4], 0.3))
    head_c = vec(0, 0.92, -0.85)
    head = Solid(ellipsoid(head_c, (0.9, 0.66, 0.72)))
    body.add(head, 0.3)
    body.cut(sdf.above(0.0), 0.05)
    cr.info.update(body_c=vec(0, 0.62, 0.2), body_r=(0.56, 0.5, 0.8), s=1.0, body_solid=body, head_c=head_c, head_r=(0.9, 0.66, 0.72))
    cr.piece("body", body, tris=4500)
    add_eyes(cr, head, head_c + vec(0, 0.05, -0.2), spread=0.62, up=0.2, size=(0.15, 0.17, 0.09), iris=(70, 40, 110))
    pts2 = []
    for x, dy in ((-0.36, 0.06), (-0.18, -0.03), (0, -0.05), (0.18, -0.03), (0.36, 0.06)):
        q, qn = head.surface(vec(x, head_c[1] - 0.18 + dy, head_c[2]), vec(0, 0, -1))
        pts2.append(q - qn * 0.006)
    cr.piece("mouth", Solid(tube(pts2, 0.026)), tris=160, colors=(140, 50, 100), fixed=True, ao=False, h=0.008)
    blush(cr, head, head_c, spread=0.85, up=-0.2, size=0.16, color=(255, 100, 170), strength=0.5)
    # branquias: tres por lado, con plumitas
    g = None
    for sx in (-1, 1):
        root = head_c + vec(sx * 0.72, 0.15, 0.25)
        for k, d in enumerate(((0.5, 0.75, 0.15), (0.8, 0.25, 0.25), (0.65, -0.3, 0.3))):
            d = _norm(vec(sx * d[0], d[1], d[2]))
            a = root + vec(0, (1 - k) * 0.12, 0)
            b = a + d * 0.62
            q = Solid(round_cone(a, b, 0.09, 0.07))
            for t in (0.35, 0.65, 0.95):
                q.add(sphere(a + (b - a) * t + vec(0, 0.06, 0.03), 0.09), 0.04)
            g = q if g is None else g.add(q, 0.03)
    cr.piece("gills", g, tris=1500, colors=lambda P: mix((240, 90, 190), (170, 110, 255), (np.abs(P[:, 0]) - 0.75) / 0.6))
    # cola con aleta
    tail_pts = [vec(0, 0.55, 0.85), vec(0, 0.55, 1.5), vec(0, 0.62, 2.1)]
    t = Solid(tube(tail_pts, [0.36, 0.22, 0.06], 0.2))
    fin = Solid(ellipsoid(vec(0, 0.62, 1.55), (0.06, 0.48, 0.8))).cut(sdf.halfspace(vec(0, 0, 1.0), vec(0, 0, 1)), 0.1)
    t.add(fin, 0.12)
    t.cut(sdf.above(0.06), 0.04)
    cr.piece("tail", t, limb="T", tris=1000)
    cr.paint(inside(Solid(ellipsoid(vec(0, 0.62, 1.6), (0.3, 0.6, 0.8))).sub(ellipsoid(vec(0, 0.62, 1.4), (0.3, 0.32, 0.9)), 0.05), 0.04), (255, 120, 200), 1.0, only={"tail"})
    for limb, x, z in (("FL", -0.48, -0.32), ("FR", 0.48, -0.32), ("BL", -0.45, 0.6), ("BR", 0.45, 0.6)):
        leg(cr, limb, x, z, 0.42, 0.14, 0.11, paw=(0.15, 0.1, 0.18), toes=True, knee=0.0, tris=300)
    cr.paint(below_y(0.38, 0.12), (255, 215, 235), 1.0, only={"body"})
    st = []
    for p2, _ in surface_points(body, vec(0, 0.7, 0), 12, seed=6, keep=lambda d: d[1] > 0.25):
        st.append(inside(sphere(p2, 0.045), 0.015))
    cr.paint(any_of(st), (255, 250, 255), 1.0, only={"body"})
    cr.info["height"] = 1.6
    return cr


def dragon():
    purple, belly, glow = (125, 80, 225), (255, 175, 235), (110, 230, 255)

    def extras(cr, head):
        i = cr.info
        hc, hr, bc, br = i["head_c"], i["head_r"], i["body_c"], i["body_r"]
        # cuernos
        h = None
        for sx in (-1, 1):
            q = horn_curved(hc + vec(sx * hr[0] * 0.45, hr[1] * 0.7, hr[2] * 0.2), hc + vec(sx * hr[0] * 0.62, hr[1] * 1.15, hr[2] * 0.55), hc + vec(sx * hr[0] * 0.6, hr[1] * 1.25, hr[2] * 1.15), 0.14, 0.03)
            h = q if h is None else h.add(q)
        cr.piece("horns", h, tris=500, colors=(255, 240, 200))
        # púas que brillan del lomo a la cola
        spine = bezier(hc + vec(0, hr[1] * 0.95, hr[2] * 0.3), bc + vec(0, br[1] * 1.25, -br[2] * 0.2), bc + vec(0, br[1] * 0.8, br[2] * 1.0), 7)
        sp = None
        for k, p in enumerate(spine[1:]):
            r = 0.15 - k * 0.012
            q = round_cone(p + vec(0, -0.12, 0), p + vec(0, 0.3 - k * 0.02, 0.18), r, 0.02)
            sp = Solid(q) if sp is None else sp.add(q)
        sp.cut(slab(vec(0, 0, 0), vec(1, 0, 0), 0.07), 0.03)
        cr.piece("spikes", sp, material="Neon", tris=500, colors=glow, ao=False)
        # alas
        for sx, limb in ((-1, "WL"), (1, "WR")):
            sh = bc + vec(sx * br[0] * 0.55, br[1] * 0.85, -br[2] * 0.25)
            wr = sh + vec(sx * 0.75, 0.75, 0.2)
            tips = [wr + vec(sx * 0.65, -0.25, 0.4), wr + vec(sx * 0.4, -0.75, 0.6), wr + vec(sx * 0.05, -0.95, 0.55)]
            n = _norm(np.cross(wr - sh, tips[1] - sh))
            if n[0] * sx < 0:
                n = -n
            w = Solid(capsule(sh, wr, 0.1))
            for t in tips:
                w.add(round_cone(wr, t, 0.07, 0.035), 0.04)
            center = (sh + wr + tips[0] + tips[1] + tips[2]) / 5
            mem = Solid(ellipsoid(center + vec(0, 0.05, 0), (0.85, 0.85, 0.85))).cut(slab(center, n, 0.035), 0.02)
            for a, b in zip(tips[:-1], tips[1:]):
                mem.sub(sphere((a + b) / 2 + _norm((a + b) / 2 - wr) * 0.35, 0.33), 0.04)
            w.add(mem, 0.03)
            cr.piece(f"wing{limb}", w, limb=limb, tris=900, colors=lambda P, wr=wr: mix((150, 105, 240), (255, 150, 230), np.linalg.norm(P - wr, axis=1) / 0.9))

    def spade_tail(cr, root, s):
        pts = bezier(root, root + vec(0.0, -0.25, 1.0), root + vec(0.5, 0.25, 1.75), 7)
        t = Solid(tube(pts, list(np.linspace(0.32, 0.08, 7)), 0.1))
        tip = pts[-1] + _norm(pts[-1] - pts[-2]) * 0.18
        t.add(Solid(rbox(tip, (0.2, 0.2, 0.05), 0.04, _tilt(pts[-2], pts[-1], (0, 1, 0)) @ rot(0, 0, 45))), 0.04)
        cr.piece("tail", t, limb="T", tris=900)
        cr.paint(inside(sphere(tip, 0.3), 0.05), glow, 1.0, only={"tail"})

    def plates(info):
        bc, br = info["body_c"], info["body_r"]
        reg = inside(ellipsoid(bc + vec(0, -br[1] * 0.35, -br[2] * 0.25), (br[0] * 0.7, br[1] * 0.78, br[2] * 0.95)), 0.05)
        return lambda P: reg(P) * (0.75 + 0.25 * (np.sin(P[:, 1] * 22) > -0.6))

    return quad(
        "dragon",
        purple,
        leg=0.62,
        body=(0.85, 0.72, 1.0),
        head=(0.92, 0.82, 0.86),
        head_at=(2.3, -0.9),
        muzzle=(0.48, 0.34, 0.5),
        muzzle_at=(-0.3, -0.82),
        muzzle_k=0.3,
        cheeks=0.3,
        ears="pointy",
        ear=(0.22, 0.4, 0.55),
        ear_at=(0.7, 0.3),
        ear_back=0.3,
        nose=(0.05, 0.04, 0.04),
        nose_up=0.2,
        iris=(255, 200, 40),
        eye=(0.23, 0.28, 0.12),
        leg_r=(0.3, 0.24),
        paw=(0.28, 0.19, 0.32),
        tail=spade_tail,
        tail_up=0.0,
        extra=extras,
        paints=[(plates, belly, 1.0, {"body"}), p_muzzle((165, 125, 240), cheeks=False), p_socks((105, 65, 200), 0.3), p_top((100, 60, 200), dy=0.5, soft=0.3)],
        inner_ear=glow,
        blush_strength=0.4,
    )


BUILDERS = {
    "pollito": pollito, "conejo": conejo, "cerdito": cerdito, "oveja": oveja, "vaca": vaca, "caballo": caballo, "unicornio": unicornio,
    "ardilla": ardilla, "erizo": erizo, "mapache": mapache, "zorro": zorro, "buho": buho, "oso": oso, "ciervo_mistico": ciervo_mistico,
    "pinguino": pinguino, "foca": foca, "liebre": liebre, "zorro_artico": zorro_artico, "morsa": morsa, "oso_polar": oso_polar, "mamut": mamut,
    "conejo_lunar": conejo_lunar, "gatonauta": gatonauta, "slime": slime, "perro_robot": perro_robot, "ajolote": ajolote, "fenix": fenix, "dragon": dragon,
}  # fmt: skip


# ---------------------------------------------------------------------------
# Accesorios por rareza: los épicos llevan collar de oro con gema y los
# legendarios además una corona (como en los juegos del género: se nota de
# lejos cuál es el animal valioso del corral)
# ---------------------------------------------------------------------------
RARITY = {
    "caballo": "epico", "oso": "epico", "oso_polar": "epico", "fenix": "epico",
    "unicornio": "legendario", "ciervo_mistico": "legendario", "mamut": "legendario", "dragon": "legendario",
}  # fmt: skip
GOLD = (255, 196, 48)
GEMS = {"epico": (170, 90, 255), "legendario": (255, 52, 92)}


def _local_y(axis):
    """Rotación cuyo eje Y local apunta a axis (para el toro del collar)."""
    f = frame(axis)
    return np.stack([f[:, 0], f[:, 2], -f[:, 1]], axis=1).astype(np.float32)


def collar(cr, gem):
    i = cr.info
    s = i.get("s", 1.0)
    if "neck_top" in i:
        bc, (bx, by, bz) = i["body_c"], i["body_r"]
        a = bc + vec(0, by * 0.4, -bz * 0.45)
        b = i["neck_top"]
        c = a * 0.55 + b * 0.45
        ax = _norm(b - a)
    else:
        hc, hr = i["head_c"], i["head_r"]
        c = hc - vec(0, hr[1] * 0.78, 0)
        ax = vec(0, 1, 0)
    solid = i["body_solid"]
    Rm = _local_y(ax)
    radii = []
    for ang in range(0, 360, 30):
        d = Rm[:, 0] * np.cos(np.radians(ang)) + Rm[:, 2] * np.sin(np.radians(ang))
        p, _ = solid.surface(c, d)
        radii.append(float(np.linalg.norm(p - c)))
    r = float(np.median(radii))
    tube_r = 0.1 * s
    ring = Solid(torus(c, r * 0.97, tube_r, Rm))
    ring.add(torus(c - ax * tube_r * 0.9, r * 0.99, tube_r * 0.75, Rm), 0.04 * s)
    cr.piece("collar", ring, tris=700, colors=GOLD, tiles=False, fixed=True, outline=True)
    front = vec(0, 0, -1) - ax * float(vec(0, 0, -1) @ ax)
    front = front / np.linalg.norm(front)
    p = c + front * (r * 0.97 + tube_r * 0.95)
    cr.piece("gem", Solid(ellipsoid(p, (0.15 * s, 0.17 * s, 0.09 * s), frame(front))), material="Neon", tris=120, colors=gem, fixed=True, outline=True)


def crown(cr, gem):
    i = cr.info
    s = i.get("s", 1.0)
    hc, hr = i["head_c"], i["head_r"]
    top, _ = i["head_solid"].surface(hc, vec(0, 1, 0.15))
    rc = hr[0] * 0.42
    h = 0.3 * s
    base = top - vec(0, 0.12 * s, 0)
    band = Solid(round_cone(base, base + vec(0, h, 0), rc, rc))
    band.sub(round_cone(base - vec(0, 0.2 * s, 0), base + vec(0, h + 0.2 * s, 0), rc * 0.8, rc * 0.8), 0.02 * s)
    for k in range(5):
        ang = 2 * np.pi * k / 5
        d = vec(np.sin(ang), 0, -np.cos(ang))
        p0 = base + vec(0, h * 0.8, 0) + d * rc * 0.9
        tip = p0 + vec(0, 0.36 * s, 0) + d * 0.06 * s
        band.add(round_cone(p0, tip, 0.12 * s, 0.035 * s), 0.03 * s)
        band.add(sphere(tip + vec(0, 0.03 * s, 0), 0.065 * s), 0.02 * s)
    cr.piece("crown", band, tris=1200, colors=GOLD, tiles=False, fixed=True, outline=True)
    p = base + vec(0, h * 0.5, 0) + vec(0, 0, -1) * rc * 1.02
    cr.piece("crowngem", Solid(ellipsoid(p, (0.11 * s, 0.13 * s, 0.07 * s), frame(vec(0, 0, -1)))), material="Neon", tris=100, colors=gem, fixed=True, outline=True)


def adorn(cr):
    rarity = RARITY.get(cr.cid)
    if not rarity:
        return cr
    gem = GEMS[rarity]
    collar(cr, gem)
    if rarity == "legendario":
        crown(cr, gem)
    return cr


def creature(pet_id):
    return adorn(BUILDERS[pet_id]())


def all_creatures(ids=None):
    return [adorn(BUILDERS[i]()) for i in (ids or BUILDERS)]
