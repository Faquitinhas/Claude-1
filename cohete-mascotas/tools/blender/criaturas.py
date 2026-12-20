"""Cohete, huevos y los 28 animales de Cohetes y Mascotas, modelados en Blender.

Medidas y colores siguen a los modelos de piezas del juego
(tools/builders/Animals.luau y Props.luau) para que reemplacen a esos sin
cambiar tamaños: los animales tienen las patas en y = 0 y miran hacia -Z; el
cohete apoya en y = 0; los huevos tienen el pivote en el centro (3,2 de alto).
"""

import math
import random

from kit import (
    I4,
    A,
    Asset,
    T,
    V,
    frame,
    outline,
    rad,
    surf_dir,
    surf_front,
    surf_top,
)
from mathutils import Vector

WHITE = (255, 255, 255)
EYE = (32, 28, 44)
NOSE = (52, 38, 44)
MOUTH = (70, 40, 50)
PINK = (255, 160, 180)
BLUSH = (255, 150, 175)
EAR_INNER = (255, 175, 190)


def egg_deform(k):
    """Elipsoide unitario un poco más ancho abajo (formas más blanditas)."""

    def f(v):
        s = 1 - k * v.y
        return Vector((v.x * s, v.y, v.z * s))

    return f


def taper_back(k):
    """Se afina hacia atrás (+Z): cuerpos de focas, peces y colas."""

    def f(v):
        s = 1 - k * max(v.z, 0) ** 1.4
        return Vector((v.x * s, v.y * (1 - k * 0.6 * max(v.z, 0) ** 1.4), v.z))

    return f


# ---------------------------------------------------------------------------
# Cara
# ---------------------------------------------------------------------------
def eyes(a, Mh, hs, spec=None):
    spec = spec or {}
    d = spec.get("size", 0.22) * hs[0] * 1.12
    sx = spec.get("spread", 0.26) * 2
    sy = spec.get("up", 0.08) * 2
    color = spec.get("color", EYE)
    material = spec.get("material", "")
    for side in (-1, 1):
        p, n = surf_front(hs, side * sx, sy, inset=0.93)
        F = Mh @ frame(p, n)
        if spec.get("ring"):
            a.ell((d * 1.8, d * 1.8, d * 0.5), F @ T(0, 0, -0.03 * d), spec["ring"])
        a.ell((d * 0.82, d * 1.06, d * 0.52), F, color, material)
        a.ball(d * 0.3, F @ T(0.17 * d, 0.25 * d, 0.2 * d), WHITE, "Neon", seg=14, rings=8)
        a.ball(d * 0.13, F @ T(-0.15 * d, -0.22 * d, 0.21 * d), WHITE, "Neon", seg=10, rings=6)
    if spec.get("blush", True):
        for side in (-1, 1):
            p, n = surf_front(hs, side * min(sx * 1.5, 0.78), sy - 0.36, inset=0.97)
            a.ell((d * 1.05, d * 0.55, d * 0.2), Mh @ frame(p, n), spec.get("blushColor", BLUSH))


def smile(a, M, width, color=MOUTH):
    r = width * 0.05
    for side in (-1, 1):
        pts = [V(0, 0.0, 0), V(side * width * 0.2, -width * 0.13, 0), V(side * width * 0.4, -width * 0.01, 0)]
        a.tube(pts, [r], color, seg=8, M=M)


def snout(a, Mh, hs, spec):
    if not spec:
        return
    size = spec.get("size", (0.45, 0.3, 0.35))
    w, h, d = size[0] * hs[0], size[1] * hs[1], size[2] * hs[2]
    p, n = surf_front(hs, 0, -0.28 + spec.get("up", 0) * 2, inset=0.95)
    center = p + n * d * (spec.get("out", 0.4) - 0.22)
    Ms = Mh @ frame(center, n)
    if spec.get("pig"):
        a.ell((w, h, d * 0.8), Ms, spec["color"])
        for side in (-1, 1):
            a.ell((w * 0.17, h * 0.3, d * 0.2), Ms @ T(side * w * 0.17, 0, d * 0.36), spec.get("nose", (200, 100, 125)))
        smile(a, Ms @ T(0, -h * 0.55, d * 0.1) @ A(rad(25), 0, 0), w * 0.6)
        return
    a.ell((w, h, d), Ms, spec["color"])
    ns = spec.get("noseSize", 0.3)
    nose_m = Ms @ T(0, h * 0.2, d * 0.4)
    a.ell((ns * w * 0.95, ns * w * 0.68, ns * w * 0.6), nose_m, spec.get("nose", NOSE))
    a.ball(ns * w * 0.2, nose_m @ T(ns * w * 0.15, ns * w * 0.16, ns * w * 0.2), WHITE, "Neon", seg=10, rings=6)
    if spec.get("smile", True):
        smile(a, Ms @ T(0, -h * 0.1, d * 0.47) @ A(rad(-10), 0, 0), w * 0.36)


def ears(a, Mh, hs, spec):
    if not spec or spec.get("type") == "none":
        return
    t = spec["type"]
    color = spec["color"]
    inner = spec.get("inner", EAR_INNER)
    for side in (-1, 1):
        if t in ("pointy", "tufts"):
            w = spec.get("width", 0.36) * hs[0] * (0.7 if t == "tufts" else 1)
            h = spec.get("height", 0.5) * hs[1] * (0.8 if t == "tufts" else 1.1)
            p, _ = surf_top(hs, side * 0.52, 0.08, inset=0.86)
            base = Mh @ T(*p) @ A(rad(-6), 0, -side * rad(spec.get("tilt", 14) + (18 if t == "tufts" else 0)))
            a.capsule(V(0, -h * 0.15, 0), V(0, h, 0), w * 0.5, w * 0.07, color, flat=0.42, M=base)
            if t == "pointy":
                a.capsule(V(0, 0, -w * 0.15), V(0, h * 0.78, -w * 0.15), w * 0.3, w * 0.05, inner, flat=0.3, M=base)
        elif t == "long":
            L = spec.get("length", 1.0) * hs[1] * 1.15
            p, _ = surf_top(hs, side * 0.3, 0.12, inset=0.85)
            base = Mh @ T(*p) @ A(rad(-12), 0, -side * rad(spec.get("tilt", 10)))
            r0, r1 = hs[0] * 0.1, hs[0] * 0.135
            a.capsule(V(0, 0, 0), V(0, L, 0), r0, r1, color, flat=0.5, M=base)
            a.capsule(V(0, L * 0.12, -r1 * 0.32), V(0, L * 0.85, -r1 * 0.32), r0 * 0.55, r1 * 0.55, inner, flat=0.35, M=base)
            if spec.get("tip"):
                a.capsule(V(0, L * 0.72, 0), V(0, L, 0), r1 * 1.04, r1 * 1.04, spec["tip"], flat=0.55, M=base)
        elif t == "floppy":
            L = spec.get("length", 0.45) * hs[1] * 1.6
            p, _ = surf_dir(hs, V(side * 0.85, 0.45, 0.05), inset=0.9)
            base = Mh @ T(*p) @ A(0, side * rad(90), 0) @ A(0, 0, side * rad(spec.get("tilt", 30)))
            r = hs[0] * 0.13
            a.capsule(V(0, 0, 0), V(0, -L, 0), r, r * 1.35, color, flat=0.4, M=base)
        elif t == "round":
            D = spec.get("size", 0.24) * hs[0] * 1.9
            p, _ = surf_top(hs, side * 0.6, 0.05, inset=0.85)
            base = Mh @ T(*p) @ A(rad(-8), 0, -side * rad(12))
            a.ell((D, D, D * 0.45), base, color)
            a.ell((D * 0.58, D * 0.58, D * 0.22), base @ T(0, -D * 0.05, -D * 0.17), inner)


# ---------------------------------------------------------------------------
# Cuerpo
# ---------------------------------------------------------------------------
def legs(a, bs, spec, body_y):
    length, d = spec["length"], spec["d"]
    color = spec.get("color")
    hoof = spec.get("hoof")
    for sx in (-1, 1):
        for sz in (-1, 1):
            x = sx * bs[0] * 0.27
            z = sz * bs[2] * 0.27
            top = V(x, body_y - bs[1] * 0.1, z)
            foot = V(x, d * 0.45, z - d * 0.06)
            if top.y > foot.y + 0.05:
                a.capsule(foot, top, d * 0.5, d * 0.44, color)
            a.ell((d * 1.1, d * 0.66, d * 1.22), T(x, d * 0.31, z - d * 0.14), hoof or color)
    _ = length


def tail_curve(points, radii, u0, u1, steps=18):
    """Parte de una curva (para pintar la punta de otro color)."""
    from kit import _interp, catmull

    pts = catmull(points, 10)
    out_p, out_r = [], []
    for i in range(steps + 1):
        u = u0 + (u1 - u0) * i / steps
        x = u * (len(pts) - 1)
        k = min(int(x), len(pts) - 2)
        f = x - k
        out_p.append(pts[k].lerp(pts[k + 1], f))
        out_r.append(_interp(radii, u))
    return out_p, out_r


def tail(a, Mb, bs, spec):
    if not spec:
        return
    t = spec["type"]
    color = spec["color"]
    size = spec.get("size", 1.0)
    back = V(0, bs[1] * 0.05, bs[2] * 0.44)
    if t == "puff":
        p, n = surf_dir(bs, V(0, 0.15, 1), inset=0.95)
        a.ball(size * 1.7, Mb @ T(*(p + n * size * 0.4)), color, spec.get("material", ""))
    elif t in ("bushy",):
        s = size
        pts = [back, back + V(0, 0.35 * s, 0.55 * s), back + V(0, 1.15 * s, 0.95 * s), back + V(0, 1.9 * s, 0.75 * s), back + V(0, 2.25 * s, 0.35 * s)]
        radii = [0.16 * s, 0.4 * s, 0.52 * s, 0.46 * s, 0.14 * s]
        a.tube(pts, radii, color, seg=18, M=Mb)
        if spec.get("tip"):
            tp, tr = tail_curve(pts, [r * 1.05 for r in radii], 0.68, 1.0)
            from kit import tube

            a.add(tube(tp, tr, seg=18, sub=1), Mb, spec["tip"])
        if spec.get("rings"):
            from kit import tube

            for u0, u1 in ((0.3, 0.42), (0.55, 0.67), (0.8, 1.0)):
                tp, tr = tail_curve(pts, [r * 1.05 for r in radii], u0, u1, 8)
                a.add(tube(tp, tr, seg=18, sub=1), Mb, spec["rings"])
    elif t == "curly":
        pts = []
        for i in range(14):
            ang = i / 13 * math.pi * 3
            r = 0.22 * (1 - i / 22)
            pts.append(back + V(math.cos(ang) * r, 0.2 + math.sin(ang) * r + i * 0.015, 0.1 + i * 0.03))
        a.tube(pts, [0.09, 0.08, 0.06], color, seg=10, M=Mb)
    elif t == "thin":
        L = spec.get("length", 1.2)
        ang = rad(spec.get("angle", -50))
        w = spec.get("width", 0.16)
        end = back + V(0, math.sin(ang) * L, math.cos(ang) * L * 0.75)
        mid = back.lerp(end, 0.5) + V(0, 0.18, 0.2)
        a.tube([back, mid, end], [w * 0.7, w * 0.55, w * 0.45], color, seg=10, M=Mb)
        if spec.get("tip"):
            a.ell((w * 2.2, w * 3.2, w * 2.2), Mb @ T(*end) @ A(ang, 0, 0), spec["tip"])
    elif t == "hair":
        for i, dx in enumerate((-0.12, 0.0, 0.12)):
            pts = [back + V(dx, 0.25, -0.1), back + V(dx * 1.6, 0.25, 0.45), back + V(dx * 2.2, -0.45, 0.75), back + V(dx * 1.6, -1.25, 0.7 + i * 0.05)]
            a.tube(pts, [0.16, 0.24, 0.2, 0.05], color, seg=12, M=Mb)
    elif t == "long":
        L = spec.get("length", 2.4)
        w = spec.get("width", 0.8)
        ang = rad(spec.get("angle", 0))
        pts = [back + V(0, 0, -0.3), back + V(0, 0.15 + math.sin(ang) * L * 0.3, L * 0.35), back + V(0, 0.35 + math.sin(ang) * L * 0.7, L * 0.7), back + V(0, 0.75 + math.sin(ang) * L, L)]
        a.tube(pts, [w * 0.45, w * 0.36, w * 0.22, w * 0.07], color, seg=16, flat=spec.get("flat", 1.0), M=Mb)
        if spec.get("tip"):
            tip_m = Mb @ T(*pts[-1]) @ A(rad(-75), 0, 0)
            spade = [(0, 0.55 * w), (0.35 * w, 0.0), (0.12 * w, -0.1 * w), (0, -0.32 * w), (-0.12 * w, -0.1 * w), (-0.35 * w, 0.0)]
            a.flat(spade, 0.12 * w, tip_m @ A(rad(90), 0, 0), spec["tip"], bevel=0.04)


def head_matrix(bs, body_y, hs, p):
    hp = p.get("headPos", (0, 0.55, -0.42))
    y = body_y + bs[1] * hp[1] + hs[1] * 0.22
    z = bs[2] * hp[2] - hs[2] * 0.12
    M = T(0, y, z)
    if p.get("headTilt"):
        M = M @ A(rad(p["headTilt"]), 0, 0)
    return M


def quad(asset_id, p):
    a = Asset(asset_id)
    bs = p["body"]
    body_y = p["legs"]["length"] + bs[1] * 0.42
    Mb = T(0, body_y, 0) @ (A(rad(p["bodyTilt"]), 0, 0) if p.get("bodyTilt") else I4)
    material = p.get("material", "")
    if p.get("bodyShape") == "block":
        a.rbox(bs, min(bs) * 0.28, Mb, p["color"], material)
    else:
        a.ell(bs, Mb, p["color"], material, deform=egg_deform(0.07))
    if p.get("belly"):
        a.ell((bs[0] * 0.78, bs[1] * 0.7, bs[2] * 0.76), Mb @ T(0, -bs[1] * 0.15, -bs[2] * 0.07), p["belly"], material)
    legs(a, bs, p["legs"], body_y)

    hs = tuple(x * 1.1 for x in p.get("head", (2, 2, 2)))
    Mh = head_matrix(bs, body_y, hs, p)
    hcolor = p.get("headColor", p["color"])
    if p.get("headShape") == "block":
        a.rbox(hs, min(hs) * 0.3, Mh, hcolor, material)
    else:
        a.ell(hs, Mh, hcolor, material, deform=egg_deform(0.05))
    if p.get("face"):
        a.ell((hs[0] * 0.8, hs[1] * 0.6, hs[2] * 0.42), Mh @ T(0, -hs[1] * 0.14, -hs[2] * 0.3), p["face"])
    eyes(a, Mh, hs, p.get("eyes"))
    ears(a, Mh, hs, p.get("ears"))
    snout(a, Mh, hs, p.get("snout"))
    tail(a, Mb, bs, p.get("tail"))
    ctx = dict(a=a, Mb=Mb, bs=bs, Mh=Mh, hs=hs, body_y=body_y)
    if p.get("extra"):
        p["extra"](ctx)
    return a


def bird(asset_id, p):
    a = Asset(asset_id)
    bs = p["body"]
    feet_h = 0.25
    body_y = feet_h + bs[1] * 0.5
    Mb = T(0, body_y, 0)
    a.ell(bs, Mb, p["color"], deform=egg_deform(0.12))
    if p.get("belly"):
        # panza: elipsoide aplastado que asoma por el frente del cuerpo
        a.ell((bs[0] * 0.72, bs[1] * 0.68, bs[2] * 0.5), Mb @ T(0, -bs[1] * 0.06, -bs[2] * 0.31), p["belly"])
    if p.get("mergedHead"):
        hs = bs
        Mh = Mb @ T(0, bs[1] * 0.06, 0)
        eye_spec = dict(p.get("eyes", {}))
        eye_spec.setdefault("up", 0.13)
    else:
        d = p.get("headSize", 1.5) * 1.08
        hs = (d, d * 0.95, d)
        Mh = Mb @ T(0, bs[1] * 0.42 + d * 0.22, -bs[2] * 0.05)
        a.ell(hs, Mh, p.get("headColor", p["color"]), deform=egg_deform(0.05))
        eye_spec = p.get("eyes", {})
    if p.get("face"):
        a.ell((hs[0] * 0.78, hs[1] * 0.7, hs[2] * 0.4), Mh @ T(0, -hs[1] * 0.02, -hs[2] * 0.3), p["face"])
    eyes(a, Mh, hs, eye_spec)
    # pico
    bp, bn = surf_front(hs, 0, (eye_spec.get("up", 0.08) * 2) - 0.32, inset=0.92)
    beak = p.get("beak", (255, 170, 50))
    # pico corto y ancho (más tierno que uno largo en punta)
    L = p.get("beakLength", 0.4) * hs[0] * 0.48
    Mk = Mh @ frame(bp, bn)
    a.capsule(V(0, 0.03 * L, 0), V(0, -0.05 * L, L), L * 0.7, L * 0.16, beak, flat=0.7, M=Mk)
    a.capsule(V(0, -0.16 * L, -0.02), V(0, -0.26 * L, L * 0.62), L * 0.5, L * 0.12, beak, flat=0.65, M=Mk)
    ears(a, Mh, hs, p.get("ears"))
    # alas
    wing = p.get("wingColor", p.get("wings", p["color"]))
    wing_mat = p.get("wingMaterial", "")
    for side in (-1, 1):
        wp, wn = surf_dir(bs, V(side, 0.05, 0.1), inset=0.9)
        Mw = Mb @ T(*wp) @ A(rad(8), 0, side * rad(18))
        a.capsule(V(0, bs[1] * 0.18, 0), V(0, -bs[1] * 0.32, 0.12), bs[0] * 0.2, bs[0] * 0.08, wing, wing_mat, flat=0.4, M=Mw @ A(0, side * rad(90), 0))
    # patitas
    feet = p.get("feet", (255, 170, 50))
    for side in (-1, 1):
        a.ell((0.55, 0.28, 0.75), T(side * bs[0] * 0.2, 0.14, -bs[2] * 0.12), feet)
        a.capsule(V(side * bs[0] * 0.2, 0.1, 0), V(side * bs[0] * 0.2, body_y - bs[1] * 0.3, 0), 0.1, 0.1, feet)
    # cola
    if p.get("tail"):
        ts = p["tail"]
        L = ts.get("length", 1.0)
        for i in (-1, 0, 1):
            base = V(i * 0.22, body_y - bs[1] * 0.12, bs[2] * 0.4)
            end = base + V(i * 0.35, math.sin(rad(ts.get("angle", 15))) * L + abs(i) * -0.1, L)
            a.capsule(base, end, 0.24, 0.1, ts["color"], ts.get("material", ""), flat=0.4)
    ctx = dict(a=a, Mb=Mb, bs=bs, Mh=Mh, hs=hs, body_y=body_y)
    if p.get("extra"):
        p["extra"](ctx)
    return a


def seal(asset_id, p):
    a = Asset(asset_id)
    bs = p["body"]
    body_y = bs[1] * 0.45
    Mb = T(0, body_y, 0)
    a.ell(bs, Mb, p["color"], deform=taper_back(0.55))
    if p.get("belly"):
        a.ell((bs[0] * 0.75, bs[1] * 0.55, bs[2] * 0.78), Mb @ T(0, -bs[1] * 0.2, -bs[2] * 0.08), p["belly"], deform=taper_back(0.5))
    d = p.get("headSize", 1.7) * 1.08
    hs = (d, d * 0.95, d * 0.98)
    Mh = T(0, body_y + bs[1] * 0.42, -bs[2] * 0.36)
    a.ell(hs, Mh, p["color"], deform=egg_deform(0.05))
    eyes(a, Mh, hs, dict(p.get("eyes", {}), up=0.12, spread=0.24))
    muzzle = p.get("muzzle", (230, 235, 242))
    for side in (-1, 1):
        mp, mn = surf_front(hs, side * 0.2, -0.35, inset=0.9)
        a.ell((hs[0] * 0.3, hs[1] * 0.24, hs[2] * 0.26), Mh @ frame(mp, mn), muzzle)
    np_, nn = surf_front(hs, 0, -0.16, inset=0.98)
    a.ell((hs[0] * 0.17, hs[1] * 0.11, hs[2] * 0.12), Mh @ frame(np_, nn), NOSE)
    smile(a, Mh @ frame(*surf_front(hs, 0, -0.48, inset=0.99)), hs[0] * 0.18)
    # aletas
    for side in (-1, 1):
        base = V(side * bs[0] * 0.38, body_y - bs[1] * 0.25, -bs[2] * 0.12)
        a.capsule(base, base + V(side * 0.75, -0.3, 0.45), 0.32, 0.22, p["color"], flat=0.35)
        tail_base = V(side * 0.12, body_y - bs[1] * 0.2, bs[2] * 0.46)
        a.capsule(tail_base, tail_base + V(side * 0.55, -0.15, 0.6), 0.22, 0.28, p["color"], flat=0.3)
    ctx = dict(a=a, Mb=Mb, bs=bs, Mh=Mh, hs=hs, body_y=body_y)
    if p.get("extra"):
        p["extra"](ctx)
    return a


def blob(asset_id, p):
    a = Asset(asset_id)
    w, h = p["body"][0] / 2, p["body"][1]
    prof = [(0, 0), (w * 0.8, 0.0), (w * 0.97, 0.12 * h), (w, 0.3 * h), (w * 0.93, 0.55 * h), (w * 0.72, 0.8 * h), (w * 0.4, 0.96 * h), (0, h)]
    a.lathe(prof, I4, p["color"], "Glass", seg=40)
    a.ball(w * 0.9, T(0, h * 0.42, 0), p.get("core", (255, 250, 150)), "Neon")
    hs = (w * 2, h * 1.15, w * 2)
    Mh = T(0, h * 0.5, 0)
    eyes(a, Mh, hs, dict(size=0.16, spread=0.2, up=0.06))
    a.ell((w * 0.5, w * 0.22, w * 0.15), T(-w * 0.45, h * 0.78, -w * 0.45) @ A(rad(-35), rad(35), rad(20)), WHITE, "Neon")
    ctx = dict(a=a, Mb=T(0, h * 0.5, 0), bs=(w * 2, h, w * 2), Mh=Mh, hs=hs, body_y=h * 0.5)
    if p.get("extra"):
        p["extra"](ctx)
    return a


# ---------------------------------------------------------------------------
# Detalles
# ---------------------------------------------------------------------------
def star_outline(r_out, r_in, points=5):
    pts = []
    for i in range(points * 2):
        r = r_out if i % 2 == 0 else r_in
        ang = math.pi / 2 + i * math.pi / points
        pts.append((math.cos(ang) * r, math.sin(ang) * r))
    return pts


def on_body(ctx, direction, inset=0.96):
    p, n = surf_dir(ctx["bs"], direction, inset)
    return ctx["Mb"] @ frame(p, n)


def spots(ctx, color, count, seed, scale=1.0, material=""):
    rng = random.Random(seed)
    for _ in range(count):
        d = V(rng.uniform(-1, 1), rng.uniform(-0.1, 1), rng.uniform(-0.6, 1))
        size = rng.uniform(0.5, 0.85) * scale
        ctx["a"].ell((size, size * rng.uniform(0.7, 1), size * 0.18), on_body(ctx, d, 0.985), color, material)


def mane(ctx, colors):
    a, Mh, hs, Mb, bs = ctx["a"], ctx["Mh"], ctx["hs"], ctx["Mb"], ctx["bs"]
    head_top = (Mh @ V(0, hs[1] * 0.45, hs[2] * 0.05).to_4d()).to_3d()
    neck = (Mb @ V(0, bs[1] * 0.42, -bs[2] * 0.2).to_4d()).to_3d()
    for i, color in enumerate(colors):
        f = i / max(len(colors) - 1, 1)
        off = V((f - 0.5) * 0.5, 0, 0)
        pts = [head_top + off + V(0, 0.05, -0.25), head_top.lerp(neck, 0.5) + off + V(0, 0.32, 0.05), neck + off + V(0, 0.15, 0.25)]
        a.tube(pts, [0.24, 0.3, 0.2], color, seg=12)


def unicorn_horn(ctx, color):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    p, n = surf_dir(hs, V(0, 0.75, -0.55), inset=0.9)
    M = Mh @ T(*p) @ A(rad(-28), 0, 0)
    L = 1.25
    a.lathe([(0.24, 0), (0.21, 0.3), (0.15, 0.7), (0.08, 1.05), (0.02, L), (0, L + 0.02)], M, color, seg=24)
    pts = [V(math.cos(t * 7) * (0.22 - t * 0.17), t * L * 0.95, math.sin(t * 7) * (0.22 - t * 0.17)) for t in [i / 16 for i in range(17)]]
    a.tube(pts, [0.045, 0.02], color, seg=8, M=M)


def horns(ctx, color, spread, length, outward):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    for side in (-1, 1):
        p, _ = surf_top(hs, side * spread * 2.2, 0.1, inset=0.85)
        base = (Mh @ p.to_4d()).to_3d()
        out = rad(outward)
        tip = base + V(side * math.sin(out) * length, math.cos(out) * length, length * 0.25)
        mid = base.lerp(tip, 0.5) + V(side * 0.12, 0.08, 0)
        a.tube([base, mid, tip], [0.16, 0.12, 0.03], color, seg=12)


def antlers(ctx, color, material):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    for side in (-1, 1):
        p, _ = surf_top(hs, side * 0.35, 0.1, inset=0.88)
        b = (Mh @ p.to_4d()).to_3d()
        main = [b, b + V(side * 0.35, 0.6, 0.1), b + V(side * 0.8, 1.25, 0.15), b + V(side * 1.0, 1.85, 0.05)]
        a.tube(main, [0.09, 0.075, 0.05], color, material, seg=10)
        for k, (u, d) in enumerate(((0.35, V(-side * 0.1, 0.5, -0.25)), (0.65, V(side * 0.35, 0.45, -0.2)), (0.85, V(-side * 0.25, 0.4, 0.1)))):
            from kit import catmull

            pts = catmull(main, 6)
            s = pts[int(u * (len(pts) - 1))]
            a.tube([s, s + d * 0.5 + V(0, 0.05, 0), s + d], [0.06, 0.04, 0.03], color, material, seg=8)
        a.ball(0.16, T(*main[-1]), color, material)


def wings_flat(ctx, color, material, size, shape="bat"):
    a, Mb, bs = ctx["a"], ctx["Mb"], ctx["bs"]
    if shape == "bat":
        poly = [(0, 0), (0.4, 0.55), (1.1, 1.05), (1.75, 1.15), (1.55, 0.7), (1.35, 0.35), (1.05, 0.45), (0.85, 0.05), (0.55, 0.2), (0.35, -0.25)]
    else:  # pluma / llama
        poly = [(0, 0), (0.3, 0.45), (0.8, 0.95), (1.45, 1.3), (1.25, 0.85), (1.6, 0.75), (1.2, 0.45), (1.45, 0.2), (0.95, 0.12), (0.6, -0.2)]
    poly = [(x * size, y * size) for x, y in poly]
    for side in (-1, 1):
        root = (Mb @ V(side * bs[0] * 0.32, bs[1] * 0.32, -bs[2] * 0.05).to_4d()).to_3d()
        M = T(*root) @ A(0, side * rad(-20), 0) @ A(0, 0, side * rad(28)) @ A(rad(90), 0, 0)
        mirror = (lambda pts: [(-x, y) for x, y in reversed(pts)]) if side < 0 else (lambda pts: pts)
        a.flat(mirror(poly), 0.14, M, color, material, bevel=0.05)


def spikes(ctx, color, rows, cols, length=0.55):
    a = ctx["a"]
    for i in range(rows):
        for j in range(cols * 2 + 1):
            ang = -math.pi * 0.42 + math.pi * 0.84 * j / (cols * 2)
            el = 0.25 + 0.6 * i / max(rows - 1, 1)
            d = V(math.sin(ang) * math.cos(el * 1.2), math.cos(ang) * 0.9 + 0.15, -0.35 + el * 1.1)
            M = on_body(ctx, d, 0.9)
            a.capsule(V(0, 0, 0), V(0, 0, length), 0.17, 0.025, color, M=M)


def back_spikes(ctx, color, count):
    a, Mb, bs = ctx["a"], ctx["Mb"], ctx["bs"]
    for i in range(count):
        z = -bs[2] * 0.3 + i * bs[2] * 0.6 / max(count - 1, 1)
        p, n = surf_dir(bs, V(0, 1, z / (bs[2] / 2)), inset=0.9)
        M = Mb @ frame(p, n, up=Vector((0, 0, 1)))
        a.capsule(V(0, 0, 0), V(0, 0, 0.6 - i * 0.05), 0.28, 0.03, color, flat=0.45, M=M)


# ---------------------------------------------------------------------------
# Animales (colores y medidas de Animals.luau)
# ---------------------------------------------------------------------------
def _pollito(ctx):
    for i in (-1, 0, 1):
        ctx["a"].capsule(V(0, 0, 0), V(0, 0.55, 0), 0.12, 0.06, (255, 200, 40), flat=0.5, M=ctx["Mh"] @ T(i * 0.16, ctx["hs"][1] * 0.47, 0.05) @ A(rad(-10), 0, i * rad(-22)))


def _oveja(ctx):
    a = ctx["a"]
    rng = random.Random(5)
    wool = (252, 252, 246)
    for _ in range(26):
        d = V(rng.uniform(-1, 1), rng.uniform(-0.25, 1), rng.uniform(-1, 1))
        p, n = surf_dir(ctx["bs"], d, 0.82)
        a.ball(rng.uniform(0.85, 1.2), ctx["Mb"] @ T(*p), wool, "Fabric", seg=20, rings=10)
    for k in range(5):
        ang = k / 5 * math.pi * 2
        a.ball(0.62, ctx["Mh"] @ T(math.cos(ang) * 0.38, ctx["hs"][1] * 0.42, math.sin(ang) * 0.3 + 0.12), wool, "Fabric", seg=18, rings=9)


def _vaca(ctx):
    spots(ctx, (38, 36, 44), 8, 3)
    horns(ctx, (245, 225, 180), 0.32, 0.55, 55)
    p, n = surf_front(ctx["hs"], 0.35, 0.3, inset=0.985)
    ctx["a"].ell((0.75, 0.62, 0.12), ctx["Mh"] @ frame(p, n), (38, 36, 44))


def _caballo(ctx):
    mane(ctx, [(90, 56, 34), (80, 50, 30), (70, 44, 26)])


def _unicornio(ctx):
    mane(ctx, [(255, 110, 140), (255, 200, 90), (120, 220, 140), (110, 180, 255), (190, 120, 255)])
    unicorn_horn(ctx, (255, 215, 90))


def _erizo(ctx):
    spikes(ctx, (92, 62, 46), 4, 4)


def _ciervo(ctx):
    antlers(ctx, (120, 230, 255), "Neon")
    spots(ctx, (160, 236, 255), 7, 9, 0.6, "Neon")


def _foca(ctx):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    for side in (-1, 1):
        for i in (-1, 0, 1):
            p, n = surf_front(hs, side * 0.32, -0.35 + i * 0.06, inset=0.98)
            b = (Mh @ p.to_4d()).to_3d()
            a.tube([b, b + V(side * 0.45, i * 0.08, -0.1), b + V(side * 0.85, i * 0.16 - 0.05, -0.05)], [0.025, 0.015], WHITE, seg=6)


def _morsa(ctx):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    for side in (-1, 1):
        p, n = surf_front(hs, side * 0.2, -0.5, inset=0.88)
        b = (Mh @ p.to_4d()).to_3d()
        a.tube([b, b + V(side * 0.05, -0.55, -0.12), b + V(side * 0.02, -1.15, 0.05)], [0.15, 0.11, 0.03], (255, 250, 235), seg=12)


def _mamut(ctx):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    fur = (130, 84, 52)
    p, n = surf_front(hs, 0, -0.1, inset=0.8)
    b = (Mh @ p.to_4d()).to_3d()
    a.tube([b, b + V(0, -0.5, -0.45), b + V(0, -1.35, -0.55), b + V(0, -1.85, -0.25), b + V(0, -1.75, -0.05)], [0.5, 0.42, 0.32, 0.25, 0.22], fur, "Fabric", seg=16)
    for side in (-1, 1):
        tp, tn = surf_front(hs, side * 0.42, -0.45, inset=0.85)
        t0 = (Mh @ tp.to_4d()).to_3d()
        a.tube([t0, t0 + V(side * 0.25, -0.65, -0.5), t0 + V(side * 0.35, -0.75, -1.3), t0 + V(side * 0.15, -0.25, -1.75)], [0.2, 0.17, 0.12, 0.04], (255, 250, 235), seg=12)
    a.ell((1.7, 0.85, 1.6), Mh @ T(0, hs[1] * 0.45, 0.12), (110, 70, 45), "Fabric")


def _conejo_lunar(ctx):
    p, n = surf_front(ctx["hs"], 0, 0.55, inset=0.99)
    moon = [(math.cos(t) * 0.32, math.sin(t) * 0.32) for t in [math.pi * 0.25 + i / 20 * math.pi * 1.5 for i in range(21)]]
    moon += [(math.cos(t) * 0.24 + 0.1, math.sin(t) * 0.24 + 0.04) for t in [math.pi * 1.75 - i / 16 * math.pi * 1.5 for i in range(17)]]
    ctx["a"].flat(moon, 0.08, ctx["Mh"] @ frame(p, n), (255, 240, 120), "Neon", bevel=0.03)


def _gatonauta(ctx):
    a, Mh, hs, Mb, bs = ctx["a"], ctx["Mh"], ctx["hs"], ctx["Mb"], ctx["bs"]
    a.ball(max(hs) * 1.42, Mh @ T(0, 0.12, 0), (190, 230, 255), "Glass", seg=40, rings=20)
    collar = (Mh @ V(0, -hs[1] * 0.52, 0.05).to_4d()).to_3d()
    a.torus(hs[0] * 0.62, 0.13, T(*collar) @ A(rad(-8), 0, 0), (210, 215, 228), "Metal")
    a.capsule(V(0, 0, 0), V(0, 0.7, 0), 0.06, 0.05, (200, 200, 210), "Metal", M=Mh @ T(0.42, hs[1] * 0.62, 0))
    a.ball(0.34, Mh @ T(0.42, hs[1] * 0.62 + 0.8, 0), (255, 80, 80), "Neon")
    a.rbox((1.1, 1.15, 0.6), 0.16, Mb @ T(0, bs[1] * 0.3, bs[2] * 0.38), (200, 205, 215), "Metal")
    for side in (-1, 1):
        a.ball(0.22, Mb @ T(side * 0.3, bs[1] * 0.42, bs[2] * 0.38 + 0.3), (90, 220, 255), "Neon")
    a.ell((0.9, 0.55, 0.12), on_body(ctx, V(0, 0.15, -1), 0.99), (255, 120, 90))


def _slime(ctx):
    a = ctx["a"]
    star = star_outline(0.45, 0.2)
    a.flat(star, 0.18, T(0, ctx["bs"][1] * 0.98, 0) @ A(rad(-15), 0, 0), (255, 240, 120), "Neon", bevel=0.05)


def _robot(ctx):
    a, Mb, bs, Mh, hs = ctx["a"], ctx["Mb"], ctx["bs"], ctx["Mh"], ctx["hs"]
    a.rbox((bs[0] + 0.06, 0.26, bs[2] * 0.62), 0.1, Mb, (60, 230, 255), "Neon")
    a.rbox((hs[0] * 0.75, 0.16, 0.1), 0.05, Mh @ T(0, -hs[1] * 0.28, -hs[2] * 0.5), (60, 230, 255), "Neon")
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.ball(0.16, Mb @ T(sx * bs[0] * 0.38, bs[1] * 0.3, sz * bs[2] * 0.36), (90, 95, 110), "Metal")
    a.capsule(V(0, 0, 0), V(0, 0.55, 0), 0.05, 0.05, (90, 95, 110), "Metal", M=Mh @ T(0, hs[1] * 0.5, 0))
    a.ball(0.25, Mh @ T(0, hs[1] * 0.5 + 0.6, 0), (255, 80, 80), "Neon")


def _ajolote(ctx):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    for side in (-1, 1):
        for i in (-1, 0, 1):
            p, n = surf_dir(hs, V(side * 0.9, 0.2 + i * 0.32, 0.1), inset=0.85)
            base = (Mh @ p.to_4d()).to_3d()
            d = V(side * 0.75, 0.25 + i * 0.35, 0.25)
            pts = [base, base + d * 0.5 + V(0, 0.1, 0), base + d]
            a.tube(pts, [0.12, 0.14, 0.06], (240, 60, 160), "Neon", seg=10)
            for k in range(3):
                q = base + d * (0.35 + k * 0.25)
                a.capsule(q, q + V(0, 0.18, 0.1), 0.06, 0.03, (255, 110, 190), "Neon", seg=8)


def _fenix(ctx):
    a, Mh, hs = ctx["a"], ctx["Mh"], ctx["hs"]
    for i in (-1, 0, 1):
        a.capsule(V(0, 0, 0), V(0, 0.85, 0.15), 0.14, 0.05, (255, 230, 90), "Neon", flat=0.5, M=Mh @ T(i * 0.2, hs[1] * 0.45, 0.1) @ A(rad(-20), 0, i * rad(-18)))
    wings_flat(ctx, (255, 150, 40), "Neon", 0.95, shape="feather")


def _dragon(ctx):
    horns(ctx, (255, 230, 160), 0.26, 0.85, 20)
    wings_flat(ctx, (255, 120, 230), "Neon", 1.15, shape="bat")
    back_spikes(ctx, (120, 230, 255), 4)


ANIMALS = {
    # Pradera
    "pollito": ("bird", dict(body=(2.1, 2.0, 2.0), color=(255, 222, 70), mergedHead=True, beakLength=0.5, eyes=dict(size=0.17, spread=0.2, up=0.1), wings=(255, 205, 50), extra=_pollito)),
    "conejo": ("quad", dict(body=(1.8, 1.6, 2.2), color=(240, 236, 230), belly=(255, 255, 255), legs=dict(length=0.45, d=0.6, color=(240, 236, 230)), head=(1.7, 1.6, 1.6), ears=dict(type="long", color=(240, 236, 230), length=1.0), snout=dict(color=(255, 255, 255), size=(0.45, 0.3, 0.3), nose=PINK, noseSize=0.3), tail=dict(type="puff", color=WHITE, size=0.45))),
    "cerdito": ("quad", dict(body=(2.2, 1.9, 2.6), color=(255, 170, 190), legs=dict(length=0.55, d=0.6, color=(255, 160, 180), hoof=(210, 120, 140)), head=(1.9, 1.7, 1.7), ears=dict(type="pointy", color=(255, 150, 175), inner=(230, 120, 150), width=0.32, height=0.35, tilt=30), snout=dict(color=(255, 140, 165), size=(0.48, 0.38, 0.3), pig=True, up=0.02, out=0.45), tail=dict(type="curly", color=(255, 150, 175)), eyes=dict(blushColor=(255, 120, 150)))),
    "oveja": ("quad", dict(body=(2.4, 2.0, 2.7), color=(250, 250, 245), material="Fabric", legs=dict(length=0.8, d=0.45, color=(60, 55, 60)), head=(1.4, 1.5, 1.5), headColor=(70, 60, 70), ears=dict(type="floppy", color=(70, 60, 70), length=0.45), eyes=dict(blush=False), snout=dict(color=(90, 78, 90), size=(0.5, 0.32, 0.3), nose=(40, 32, 40), noseSize=0.25), tail=dict(type="puff", color=(250, 250, 245), size=0.35, material="Fabric"), extra=_oveja)),
    "vaca": ("quad", dict(body=(2.4, 2.0, 3.2), color=(250, 250, 250), legs=dict(length=0.9, d=0.55, color=(250, 250, 250), hoof=(60, 50, 50)), head=(1.7, 1.6, 1.7), ears=dict(type="floppy", color=(250, 250, 250), length=0.35, tilt=70), snout=dict(color=(255, 180, 190), size=(0.75, 0.42, 0.38), nose=(200, 110, 130), noseSize=0.2, out=0.4), tail=dict(type="thin", color=(250, 250, 250), angle=-60, length=1.4, tip=(40, 40, 40)), eyes=dict(blush=False), extra=_vaca)),
    "caballo": ("quad", dict(body=(2.2, 2.1, 3.4), color=(170, 110, 70), legs=dict(length=1.5, d=0.55, color=(170, 110, 70), hoof=(60, 40, 30)), head=(1.3, 1.5, 2.1), headPos=(0, 0.75, -0.42), headTilt=15, ears=dict(type="pointy", color=(170, 110, 70), width=0.4, height=0.35), snout=dict(color=(200, 150, 115), size=(0.85, 0.55, 0.4), nose=(90, 60, 40), noseSize=0.18, out=0.4), tail=dict(type="hair", color=(80, 50, 30)), eyes=dict(blush=False, spread=0.3), extra=_caballo)),
    "unicornio": ("quad", dict(body=(2.2, 2.1, 3.4), color=(255, 255, 255), legs=dict(length=1.5, d=0.55, color=(255, 255, 255), hoof=(255, 210, 90)), head=(1.3, 1.5, 2.1), headPos=(0, 0.75, -0.42), headTilt=15, ears=dict(type="pointy", color=WHITE, width=0.4, height=0.35), snout=dict(color=(255, 230, 240), size=(0.85, 0.55, 0.4), nose=PINK, noseSize=0.18, out=0.4), tail=dict(type="hair", color=(190, 120, 255)), eyes=dict(spread=0.3), extra=_unicornio)),
    # Bosque
    "ardilla": ("quad", dict(body=(1.5, 1.5, 1.9), color=(200, 120, 60), belly=(250, 220, 180), legs=dict(length=0.4, d=0.45, color=(190, 110, 55)), head=(1.5, 1.45, 1.45), ears=dict(type="pointy", color=(200, 120, 60), width=0.3, height=0.38), snout=dict(color=(250, 220, 180), size=(0.42, 0.28, 0.3), noseSize=0.3), tail=dict(type="bushy", color=(210, 130, 65), size=1.35, tip=(240, 180, 120)))),
    "erizo": ("quad", dict(body=(2.0, 1.5, 2.3), color=(120, 85, 60), legs=dict(length=0.3, d=0.4, color=(230, 200, 170)), head=(1.4, 1.2, 1.4), headColor=(235, 205, 170), headPos=(0, 0.15, -0.45), ears=dict(type="round", color=(235, 205, 170), size=0.25), snout=dict(color=(235, 205, 170), size=(0.35, 0.3, 0.5), noseSize=0.45, out=0.48), extra=_erizo)),
    "mapache": ("quad", dict(body=(1.9, 1.7, 2.4), color=(140, 140, 150), belly=(200, 200, 205), legs=dict(length=0.5, d=0.5, color=(60, 60, 65)), head=(1.8, 1.5, 1.6), ears=dict(type="pointy", color=(140, 140, 150), inner=(60, 60, 65), width=0.32, height=0.35), snout=dict(color=(235, 235, 240), size=(0.45, 0.3, 0.35), noseSize=0.3), tail=dict(type="bushy", color=(140, 140, 150), rings=(50, 50, 55), size=1.05), eyes=dict(ring=(40, 40, 45), blush=False))),
    "zorro": ("quad", dict(body=(1.8, 1.7, 2.6), color=(240, 120, 40), belly=(255, 245, 235), legs=dict(length=0.7, d=0.45, color=(60, 40, 35)), head=(1.8, 1.55, 1.6), face=(255, 245, 235), ears=dict(type="pointy", color=(240, 120, 40), inner=(60, 40, 35), width=0.4, height=0.55), snout=dict(color=(255, 245, 235), size=(0.4, 0.3, 0.45), noseSize=0.35, out=0.45), tail=dict(type="bushy", color=(240, 120, 40), tip=(255, 250, 245), size=1.2))),
    "buho": ("bird", dict(body=(2.1, 2.3, 1.9), color=(150, 105, 70), belly=(230, 205, 165), mergedHead=True, beak=(240, 180, 60), beakLength=0.32, feet=(240, 180, 60), ears=dict(type="tufts", color=(120, 80, 55), width=0.36, height=0.42), eyes=dict(size=0.24, spread=0.22, ring=(250, 235, 200), color=(30, 20, 10), blush=False))),
    "oso": ("quad", dict(body=(2.6, 2.3, 3.0), color=(125, 80, 50), belly=(180, 130, 90), legs=dict(length=0.8, d=0.85, color=(115, 72, 45)), head=(2.1, 1.9, 1.9), ears=dict(type="round", color=(125, 80, 50), inner=(180, 130, 90)), snout=dict(color=(200, 155, 110), size=(0.48, 0.36, 0.4), noseSize=0.35), tail=dict(type="puff", color=(125, 80, 50), size=0.25))),
    "ciervo_mistico": ("quad", dict(body=(2.0, 2.0, 3.0), color=(230, 240, 255), belly=(255, 255, 255), legs=dict(length=1.4, d=0.45, color=(220, 235, 255), hoof=(120, 230, 255)), head=(1.5, 1.5, 1.8), headPos=(0, 0.75, -0.42), ears=dict(type="pointy", color=(230, 240, 255), inner=(150, 230, 255), width=0.45, height=0.35, tilt=50), snout=dict(color=WHITE, size=(0.5, 0.35, 0.35), nose=(80, 200, 255), noseSize=0.3), tail=dict(type="puff", color=WHITE, size=0.3), eyes=dict(color=(30, 120, 200)), extra=_ciervo)),
    # Nieve
    "pinguino": ("bird", dict(body=(2.0, 2.6, 1.8), color=(40, 45, 60), belly=(255, 255, 255), headSize=1.6, face=(255, 255, 255), beakLength=0.4, eyes=dict(size=0.2, spread=0.22, up=0.06), wings=(40, 45, 60))),
    "foca": ("seal", dict(body=(2.0, 1.5, 3.2), color=(170, 180, 195), belly=(220, 225, 235), headSize=1.7, extra=_foca)),
    "liebre": ("quad", dict(body=(1.7, 1.6, 2.2), color=(250, 252, 255), legs=dict(length=0.5, d=0.55, color=(250, 252, 255)), head=(1.6, 1.55, 1.55), ears=dict(type="long", color=(250, 252, 255), length=1.15, tip=(60, 60, 70), tilt=16), snout=dict(color=WHITE, size=(0.45, 0.3, 0.3), nose=PINK, noseSize=0.3), tail=dict(type="puff", color=WHITE, size=0.4), eyes=dict(color=(40, 80, 160)))),
    "zorro_artico": ("quad", dict(body=(1.8, 1.7, 2.6), color=(245, 248, 255), legs=dict(length=0.7, d=0.45, color=(230, 235, 245)), head=(1.8, 1.55, 1.6), ears=dict(type="pointy", color=(245, 248, 255), inner=(180, 210, 240), width=0.4, height=0.5), snout=dict(color=WHITE, size=(0.4, 0.3, 0.45), noseSize=0.35, out=0.45), tail=dict(type="bushy", color=(245, 248, 255), tip=(190, 220, 255), size=1.3), eyes=dict(color=(50, 110, 190)))),
    "morsa": ("seal", dict(body=(2.8, 2.2, 3.6), color=(150, 100, 75), belly=(185, 135, 105), headSize=2.1, muzzle=(210, 165, 135), extra=_morsa)),
    "oso_polar": ("quad", dict(body=(2.6, 2.3, 3.2), color=(250, 250, 245), legs=dict(length=0.8, d=0.9, color=(245, 245, 240)), head=(2.0, 1.8, 1.9), ears=dict(type="round", color=(250, 250, 245), inner=(220, 225, 230), size=0.26), snout=dict(color=(255, 255, 255), size=(0.5, 0.38, 0.45), noseSize=0.35), tail=dict(type="puff", color=(250, 250, 245), size=0.25))),
    "mamut": ("quad", dict(body=(3.0, 2.8, 3.6), color=(140, 90, 55), material="Fabric", legs=dict(length=1.2, d=1.0, color=(120, 78, 48), hoof=(230, 220, 200)), head=(2.4, 2.3, 2.2), headPos=(0, 0.4, -0.42), ears=dict(type="round", color=(120, 78, 48), inner=(160, 110, 75), size=0.3), tail=dict(type="thin", color=(120, 78, 48), angle=-55, length=1.2, tip=(90, 55, 35)), eyes=dict(blush=False, up=0.15), extra=_mamut)),
    # Luna
    "conejo_lunar": ("quad", dict(body=(1.8, 1.6, 2.2), color=(215, 200, 255), belly=(245, 240, 255), legs=dict(length=0.45, d=0.6, color=(215, 200, 255)), head=(1.7, 1.6, 1.6), ears=dict(type="long", color=(215, 200, 255), inner=(255, 140, 230), length=1.05), snout=dict(color=(245, 240, 255), size=(0.45, 0.3, 0.3), nose=(255, 120, 220), noseSize=0.3), tail=dict(type="puff", color=(255, 160, 240), size=0.45), eyes=dict(color=(90, 40, 160)), extra=_conejo_lunar)),
    "gatonauta": ("quad", dict(body=(1.7, 1.7, 2.3), color=(255, 255, 255), legs=dict(length=0.5, d=0.5, color=(240, 240, 245)), head=(1.7, 1.55, 1.6), headColor=(255, 170, 80), ears=dict(type="pointy", color=(255, 170, 80), width=0.36, height=0.42), snout=dict(color=(255, 230, 200), size=(0.4, 0.26, 0.28), nose=PINK, noseSize=0.3), tail=dict(type="thin", color=(255, 170, 80), angle=55, length=1.6, width=0.3), extra=_gatonauta)),
    "slime": ("blob", dict(body=(2.6, 2.1, 2.6), color=(100, 230, 255), core=(255, 250, 150), extra=_slime)),
    "perro_robot": ("quad", dict(body=(1.9, 1.5, 2.6), bodyShape="block", headShape="block", color=(170, 180, 195), material="Metal", legs=dict(length=0.8, d=0.45, color=(90, 95, 110), hoof=(60, 230, 255)), head=(1.5, 1.3, 1.5), ears=dict(type="pointy", color=(90, 95, 110), inner=(60, 230, 255), width=0.32, height=0.4), snout=dict(color=(120, 125, 140), size=(0.5, 0.35, 0.4), nose=(255, 80, 80), noseSize=0.3, smile=False), tail=dict(type="thin", color=(90, 95, 110), angle=50, length=1.0, tip=(60, 230, 255)), eyes=dict(color=(60, 230, 255), material="Neon", blush=False), extra=_robot)),
    "ajolote": ("quad", dict(body=(1.7, 1.2, 2.8), color=(255, 170, 210), belly=(255, 210, 230), legs=dict(length=0.35, d=0.4, color=(255, 150, 200)), head=(2.1, 1.3, 1.6), headPos=(0, 0.2, -0.45), tail=dict(type="long", color=(255, 160, 205), length=2.4, width=0.8, flat=0.4, angle=0), eyes=dict(spread=0.3, size=0.16), snout=dict(color=(255, 190, 220), size=(0.5, 0.25, 0.2), nose=(230, 110, 160), noseSize=0.2), extra=_ajolote)),
    "fenix": ("bird", dict(body=(1.9, 2.1, 2.2), color=(255, 90, 40), belly=(255, 200, 80), headSize=1.5, headColor=(255, 110, 50), beak=(255, 220, 90), wings=(255, 170, 40), wingMaterial="Neon", feet=(255, 220, 90), tail=dict(color=(255, 200, 60), length=2.2, angle=15, material="Neon"), eyes=dict(size=0.2, color=(60, 20, 10)), extra=_fenix)),
    "dragon": ("quad", dict(body=(2.2, 2.0, 3.2), color=(120, 70, 220), belly=(255, 170, 240), legs=dict(length=0.8, d=0.65, color=(105, 60, 200)), head=(1.9, 1.6, 2.0), headPos=(0, 0.65, -0.45), snout=dict(color=(135, 85, 230), size=(0.65, 0.45, 0.45), nose=(255, 120, 230), noseSize=0.22, out=0.4), tail=dict(type="long", color=(120, 70, 220), length=3.0, width=0.8, angle=10, tip=(255, 120, 230)), eyes=dict(color=(255, 230, 90), material="Neon"), extra=_dragon)),
}

BUILDERS = {"quad": quad, "bird": bird, "seal": seal, "blob": blob}


def animal(pet_id):
    kind, spec = ANIMALS[pet_id]
    a = BUILDERS[kind]("pet_" + pet_id, spec)
    return a


# ---------------------------------------------------------------------------
# Huevos (pivote en el centro, 2,5 x 3,2 como Props.egg)
# ---------------------------------------------------------------------------
EGG_STYLES = {
    "pradera": dict(base=(255, 247, 222), spots=[(126, 211, 96), (255, 214, 92)], seed=11),
    "bosque": dict(base=(186, 140, 96), spots=[(76, 150, 70), (120, 80, 50)], seed=23, leaf=(90, 190, 80)),
    "nieve": dict(base=(210, 238, 255), spots=[(255, 255, 255), (120, 190, 255)], seed=37, material="Ice", cap=(255, 255, 255)),
    "luna": dict(base=(70, 40, 140), spots=[(255, 120, 230), (120, 230, 255), (255, 255, 160)], spot_material="Neon", spot_scale=0.6, count=16, seed=41, ring=(255, 200, 120)),
}
EGG_A, EGG_B = 1.25, 1.6


def egg_radius(t):
    return EGG_A * math.sqrt(max(0.0, 1 - t * t)) * (1 - 0.1 * t)


def egg_point(t, theta, inset=1.0):
    r = egg_radius(t) * inset
    p = Vector((r * math.cos(theta), t * EGG_B, r * math.sin(theta)))
    dt = 0.01
    dr = (egg_radius(min(t + dt, 0.999)) - egg_radius(max(t - dt, -0.999))) / (2 * dt * EGG_B)
    n = Vector((math.cos(theta), -dr, math.sin(theta))).normalized()
    return p, n


def egg(zone):
    style = EGG_STYLES[zone]
    a = Asset("egg_" + zone)
    prof = [(egg_radius(-1 + 2 * i / 48), (-1 + 2 * i / 48) * EGG_B) for i in range(49)]
    a.lathe(prof, I4, style["base"], style.get("material", ""), seg=48)
    rng = random.Random(style["seed"])
    for i in range(style.get("count", 11)):
        t = rng.uniform(-0.65, 0.75)
        theta = rng.uniform(0, math.pi * 2)
        p, n = egg_point(t, theta, 0.99)
        d = rng.uniform(0.5, 0.85) * style.get("spot_scale", 1.0)
        color = style["spots"][i % len(style["spots"])]
        a.ell((d, d * rng.uniform(0.75, 1.0), d * 0.22), frame(p, n), color, style.get("spot_material", ""), seg=24, rings=12)
    if style.get("leaf"):
        top = V(0, EGG_B * 0.98, 0)
        a.capsule(top, top + V(0.05, 0.4, 0), 0.07, 0.05, (110, 80, 50))
        leaf = [(math.sin(t * math.pi) * 0.32 * (1 - t * 0.3), t * 0.9) for t in [i / 16 for i in range(17)]]
        leaf += [(-x, y) for x, y in reversed(leaf[1:-1])]
        a.flat(leaf, 0.06, T(0.05, EGG_B + 0.35, 0) @ A(0, 0, rad(-55)) @ A(rad(20), 0, 0), style["leaf"], bevel=0.025)
    if style.get("cap"):
        cap = [(egg_radius(t) * 1.04, t * EGG_B) for t in [0.62 + i / 20 * 0.375 for i in range(21)]] + [(0, EGG_B * 1.005)]
        a.lathe(cap, I4, style["cap"], "", seg=48)
        for k in range(10):
            th = k / 10 * math.pi * 2
            p, n = egg_point(0.6, th, 1.0)
            a.ell((0.38, 0.5, 0.38), T(*(p - V(0, 0.12 + (k % 3) * 0.06, 0))), style["cap"])
    if style.get("ring"):
        a.torus(EGG_A * 1.28, 0.07, A(rad(14), 0, rad(-10)), style["ring"], "Neon", seg=64, tube_seg=10)
        p, n = egg_point(0.1, -math.pi / 2, 1.0)
        a.flat(_star(0.32, 0.14), 0.08, frame(p, n), (255, 255, 160), "Neon", bevel=0.03)
    return a


def _star(r_out, r_in):
    return star_outline(r_out, r_in)


# ---------------------------------------------------------------------------
# Cohete (apoya en y = 0, como Props.rocket: cuerpo de 2,2 de diámetro)
# ---------------------------------------------------------------------------
def rocket():
    a = Asset("rocket")
    white, red, dark = (245, 245, 250), (235, 64, 64), (70, 70, 82)
    # cuerpo torneado
    body = [(0, 1.0), (0.95, 1.0), (1.08, 1.12), (1.14, 1.45), (1.16, 2.4), (1.15, 3.6), (1.12, 4.45), (1.08, 4.95)]
    a.lathe(body, I4, white, seg=48)
    nose = [(1.1, 4.9), (1.0, 5.4), (0.85, 5.9), (0.62, 6.35), (0.36, 6.72), (0.12, 6.95), (0, 7.0)]
    a.lathe(nose, I4, red, seg=48)
    a.ball(0.36, T(0, 7.02, 0), red)
    for y in (1.42, 4.45):
        a.torus(1.17, 0.09, T(0, y, 0), red, seg=48)
    # ventana redonda al frente (-Z)
    win = T(0, 3.55, -1.12) @ A(rad(90), 0, 0)
    a.torus(0.42, 0.1, win, (205, 210, 222), "Metal", seg=32)
    a.ell((0.76, 0.2, 0.76), win, (90, 220, 255), "Neon", seg=28, rings=10)
    a.ball(0.16, T(0.15, 3.7, -1.22), WHITE, "Neon")
    # remaches
    for k in range(12):
        th = k / 12 * math.pi * 2
        a.ball(0.09, T(math.cos(th) * 1.17, 2.4, math.sin(th) * 1.17), (205, 210, 222), "Metal", seg=10, rings=6)
    # aletas
    fin = [(0, 0), (0, 2.1), (0.25, 2.05), (1.05, 0.9), (1.25, -0.05), (1.15, -0.3), (0.6, -0.15)]
    for k in range(4):
        ang = rad(45 + k * 90)
        M = A(0, -ang, 0) @ T(1.02, 0.55, 0)
        a.flat(fin, 0.22, M, red, bevel=0.07)
    # tobera
    nozzle = [(0.6, 1.05), (0.58, 0.85), (0.66, 0.55), (0.78, 0.38), (0.74, 0.35), (0.5, 0.52), (0.42, 0.85), (0, 0.85)]
    a.lathe(nozzle, I4, dark, "Metal", seg=40)
    a.ell((0.95, 0.18, 0.95), T(0, 0.42, 0), (255, 150, 40), "Neon", seg=28, rings=8)
    return a


def all_assets():
    out = [rocket()]
    out += [egg(z) for z in ("pradera", "bosque", "nieve", "luna")]
    out += [animal(pid) for pid in ANIMALS]
    return out
