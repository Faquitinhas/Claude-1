"""Los animales de Cohetes y Mascotas, esculpidos con formas fundidas (SDF).

Cada animal es un conjunto de piezas: el cuerpo (cabeza, cuello, orejas y
mejillas fundidos en una sola malla orgánica), las patas, la cola y las alas
por separado (el corral las mueve al caminar) y piezas chicas duras: ojos con
brillos, nariz, boca, cuernos.

Los colores van pintados en los vértices: capas de color con bordes suaves
(panza, hocico, medias, puntas), rubor en las mejillas, un degradé de arriba
hacia abajo y oclusión ambiental calculada con rayos, para que se vean con
volumen aun con la luz plana de Roblox. El importador 3D de Roblox lee los
colores por vértice del FBX.

Nombres que lee el juego (src/server/Services/BlenderModels.luau):
    pet_<id>__<n>__FFFFFF[__<Material>][__Limb<FL|FR|BL|BR|L|R|WL|WR|T>]
y los marcadores pet_<id>__Root / __Up / __Front.

Coordenadas del juego: Y arriba, el animal mira hacia -Z, patas en y = 0.
"""

import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import sdf
from kit import rbox as kit_rbox
from kit import to_blender
from sdf import (
    Solid,
    above,
    ellipsoid,
    frame,
    rot,
    round_cone,
    slab,
    smoothstep,
    sphere,
    tube,
    vec,
)


def rgb(c):
    if isinstance(c, str):
        c = c.lstrip("#")
        return np.array([int(c[i : i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)
    c = np.asarray(c, dtype=np.float32)
    return c / 255 if c.max() > 1.0 else c


def inside(prim, soft=0.05):
    """Peso 1 adentro de prim y 0 afuera, con borde suave de ancho 2*soft."""

    def f(P):
        return smoothstep(soft, -soft, prim(P))

    return f


def below_y(y, soft=0.05):
    def f(P):
        return smoothstep(y + soft, y - soft, P[:, 1])

    return f


def above_y(y, soft=0.05):
    def f(P):
        return smoothstep(y - soft, y + soft, P[:, 1])

    return f


# ---------------------------------------------------------------------------
# Criatura: piezas + capas de pintura
# ---------------------------------------------------------------------------
class Piece:
    def __init__(self, name, solid, material="", limb=None, tris=500, colors=None, ao=True, h=None, fixed=False):
        self.name = name
        self.fixed = fixed
        self.solid = solid
        self.material = material
        self.limb = limb
        self.tris = tris
        self.colors = colors
        self.ao = ao
        self.h = h


class Creature:
    def __init__(self, cid, base):
        self.cid = cid
        self.id = "pet_" + cid
        self.base = rgb(base)
        self.pieces = []
        self.layers = []
        self.info = {}
        self.height = None  # alto final en studs (se escala al terminar)

    def piece(self, name, solid, **kw):
        p = Piece(name, solid, **kw)
        self.pieces.append(p)
        return p

    def paint(self, fn, color, strength=1.0, only=None):
        """Capa de color. only: nombres de piezas o miembros a los que se aplica."""
        self.layers.append((fn, rgb(color), strength, set(only) if only else None))

    def colorize(self, piece, P):
        if piece.colors is not None:
            if callable(piece.colors):
                return piece.colors(P)
            return np.tile(rgb(piece.colors), (len(P), 1))
        col = np.tile(self.base, (len(P), 1))
        for fn, c, s, only in self.layers:
            if only and piece.name not in only and (piece.limb or "") not in only:
                continue
            w = np.clip(fn(P) * s, 0, 1)[:, None]
            col = col * (1 - w) + c * w
        return col

    def bounds(self):
        lo = np.min([p.solid.bounds()[0] for p in self.pieces], axis=0)
        hi = np.max([p.solid.bounds()[1] for p in self.pieces], axis=0)
        return Vector(lo.tolist()), Vector(hi.tolist())


# ---------------------------------------------------------------------------
# Piezas comunes de la cara
# ---------------------------------------------------------------------------
EYE_DARK = rgb((26, 20, 30))
WHITE = rgb((255, 255, 255))


def eye_colors(iris, Rm, c, ry):
    """Ojo brillante: arriba casi negro, abajo el color del iris."""
    iris = rgb(iris)

    def f(P):
        local = (P - c) @ Rm
        t = smoothstep(0.1, -0.85, local[:, 1] / ry)
        col = EYE_DARK[None, :] * (1 - t[:, None]) + iris[None, :] * t[:, None]
        return col

    return f


def add_eyes(cr, head, center, spread=0.42, up=0.1, size=(0.2, 0.25, 0.11), iris=(110, 70, 45), lid=None, tilt=0.0):
    """Dos ojos sobre la superficie de head, mirando hacia adelante (-Z)."""
    rx, ry, rz = size
    out = []
    for side in (-1, 1):
        direction = vec(side * spread, up, -1.0)
        p, n = head.surface(center, direction)
        # un poco hacia adelante para que no queden bizcos
        n = n * 0.6 + vec(0, 0, -1) * 0.4
        n = n / np.linalg.norm(n)
        Rm = frame(n) @ rot(0, 0, -side * tilt)
        c = p - n * rz * 0.35
        cr.piece(
            f"eye{side}",
            Solid(ellipsoid(c, (rx, ry, rz), Rm)),
            tris=280,
            colors=eye_colors(iris, Rm, c, ry),
            ao=False,
            fixed=True,
        )
        x, y, z = Rm[:, 0], Rm[:, 1], Rm[:, 2]
        big = c + x * (side * -0.32 * rx) + y * (0.38 * ry) + z * (0.78 * rz)
        small = c + x * (side * 0.3 * rx) + y * (-0.42 * ry) + z * (0.82 * rz)
        cr.piece(f"shine{side}a", Solid(sphere(big, 0.36 * rx)), material="Neon", tris=60, colors=WHITE, ao=False, h=0.012, fixed=True)
        cr.piece(f"shine{side}b", Solid(sphere(small, 0.17 * rx)), material="Neon", tris=40, colors=WHITE, ao=False, h=0.01, fixed=True)
        out.append((p, n))
    return out


def add_nose_mouth(cr, head, origin, nose=(0.15, 0.1, 0.09), color=(60, 40, 45), mouth=True, mouth_w=0.16, line=0.022, smile=False, up=0.0):
    """Nariz en la punta del hocico y boquita en forma de w debajo."""
    p, n = head.surface(origin, vec(0, up, -1))
    Rm = frame(n)
    c = p + n * nose[2] * 0.2
    cr.piece("nose", Solid(ellipsoid(c, nose, Rm)), tris=160, colors=color, ao=False, fixed=True)
    if not mouth:
        return p
    y0 = p[1] - nose[1] * 1.25
    w = mouth_w
    if smile:
        pts2 = [(-w, 0.02), (-w * 0.5, -0.05), (0, -0.07), (w * 0.5, -0.05), (w, 0.02)]
    else:
        pts2 = [(-w, 0.01), (-w * 0.5, -0.06), (0, -0.01), (w * 0.5, -0.06), (w, 0.01)]
    pts = []
    for x, dy in pts2:
        q, qn = head.surface(vec(origin[0] + x, y0 + dy, origin[2]), vec(0, 0, -1))
        pts.append(q - qn * line * 0.3)
    cr.piece("mouth", Solid(tube(pts, line)), tris=180, colors=(70, 40, 45), ao=False, h=0.008, fixed=True)
    return p


def blush(cr, head, center, spread=0.62, up=-0.22, size=0.22, color=(255, 150, 165), strength=0.55):
    for side in (-1, 1):
        p, _ = head.surface(center, vec(side * spread, up, -0.8))
        cr.paint(inside(sphere(p, size), size * 0.6), color, strength, only={"body"})


# ---------------------------------------------------------------------------
# Orejas
# ---------------------------------------------------------------------------
def ear_pointy(body, base, tip, r0, r1, thick, cup=None, k=0.12, face=(0.25, 0.0, -1.0)):
    """Oreja en punta aplanada (gato, zorro). Agrega la oreja (en espejo) a body
    con un hueco poco profundo adelante; devuelve el volumen del interior para pintarlo."""
    base, tip = vec(base), vec(tip)
    axis = tip - base
    side = np.sign(base[0]) or 1.0
    # normal de la cara de la oreja: hacia adelante, un poco hacia afuera
    n = vec(side * face[0], face[1], face[2])
    n = n - axis * (n @ axis) / (axis @ axis)
    n = n / np.linalg.norm(n)
    mid = (base + tip) / 2
    ear = Solid(round_cone(base, tip, r0, r1)).cut(slab(mid, n, thick), 0.05)
    body.add(_mirror(ear), k)
    a = base + axis * 0.22
    b = tip - axis * 0.16
    inner = Solid(round_cone(a, b, r0 * 0.62, r1 * 0.6)).cut(sdf.halfspace(mid + n * thick * 0.45, n))
    if cup:
        body.sub(_mirror(inner), 0.035)
    return _mirror_prim(round_cone(a + n * thick, b + n * thick, r0 * 0.68, r1 * 0.8))


def _mirror(solid):
    return sdf.Prim(solid, *solid.bounds()).mirrored()


def _mirror_prim(prim):
    return prim.mirrored()


# ---------------------------------------------------------------------------
# Patas
# ---------------------------------------------------------------------------
def leg(cr, limb, x, z, hip_y, r_top, r_low, paw=(0.27, 0.2, 0.33), toes=True, hoof=False, thigh=0.0, tris=480, lean=0.0, knee=0.0, colors=None):
    """Pata con rodilla, pie y deditos; la planta queda plana en y = 0.
    knee > 0 lleva la rodilla hacia atrás (patas traseras), < 0 hacia adelante."""
    top = vec(x, hip_y, z + lean)
    ankle = vec(x, paw[1] + 0.06, z)
    mid = top * 0.45 + ankle * 0.55 + vec(0, 0, knee)
    r_mid = r_low + (r_top - r_low) * 0.42
    s = Solid(round_cone(top, mid, r_top, r_mid))
    s.add(round_cone(mid, ankle, r_mid, r_low), 0.12 * r_top)
    if thigh > 0:
        th = vec(x * 1.04, hip_y - thigh * 0.55, z + lean * 0.6 + thigh * 0.15)
        s.add(ellipsoid(th, (thigh * 0.85, thigh * 1.05, thigh)), 0.25 * thigh)
    if hoof:
        s.add(round_cone(vec(x, paw[1] * 1.6, z), vec(x, 0.05, z), paw[0] * 0.95, paw[0] * 1.05), 0.06)
    else:
        s.add(ellipsoid(vec(x, paw[1] * 0.85, z - paw[2] * 0.2), paw), 0.12)
        if toes:
            for i in (-1, 0, 1):
                s.add(sphere(vec(x + i * paw[0] * 0.5, paw[1] * 0.55, z - paw[2] * 1.0), paw[0] * 0.36), 0.05)
    s.cut(above(0.0), 0.03)
    cr.piece(f"leg{limb}", s, limb=limb, tris=tris, colors=colors)
    return s


def four_legs(cr, front_x, front_z, back_x, back_z, hip_y, r_top, r_low, **kw):
    thigh = kw.pop("thigh", 0.0)
    knee = kw.pop("knee", 0.0)
    back_paw = kw.pop("back_paw", None)
    back_hip = kw.pop("back_hip", hip_y)
    for limb, x, z in (("FL", -front_x, front_z), ("FR", front_x, front_z), ("BL", -back_x, back_z), ("BR", back_x, back_z)):
        hind = limb[0] == "B"
        args = dict(kw)
        if hind and back_paw:
            args["paw"] = back_paw
        leg(cr, limb, x, z, back_hip if hind else hip_y, r_top, r_low, thigh=thigh if hind else 0.0, knee=knee if hind else -knee * 0.3, **args)


# ---------------------------------------------------------------------------
# Construcción en Blender
# ---------------------------------------------------------------------------
LOOK = {
    "": dict(rough=0.42),
    "Neon": dict(rough=0.4, emit=3.0),
    "Glass": dict(rough=0.04, alpha=0.5, trans=0.6),
    "Bubble": dict(rough=0.03, alpha=0.22),
    "Metal": dict(rough=0.3, metal=0.75),
    "Fabric": dict(rough=0.85, sheen=0.5),
    "Ice": dict(rough=0.1, trans=0.35),
}


def vc_material(kind):
    name = "VC_" + (kind or "Plastic")
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    tree = mat.node_tree
    bsdf = tree.nodes.get("Principled BSDF")
    attr = tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    look = LOOK.get(kind, LOOK[""])
    bsdf.inputs["Roughness"].default_value = look.get("rough", 0.4)
    bsdf.inputs["Coat Weight"].default_value = 0.15
    if "metal" in look:
        bsdf.inputs["Metallic"].default_value = look["metal"]
    if "emit" in look:
        tree.links.new(attr.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = look["emit"]
    if "trans" in look:
        bsdf.inputs["Transmission Weight"].default_value = look["trans"]
    if "alpha" in look:
        bsdf.inputs["Alpha"].default_value = look["alpha"]
    if "sheen" in look:
        bsdf.inputs["Sheen Weight"].default_value = look["sheen"]
    return mat


def _decimate(ob, target):
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris <= target:
        return
    mod = ob.modifiers.new("Decimar", "DECIMATE")
    mod.ratio = max(target / tris, 0.002)
    mod.use_collapse_triangulate = True
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def _hemisphere(n=24):
    """Direcciones repartidas en la esfera (se usan las del lado de la normal)."""
    dirs = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n * 2):
        y = 1 - (i + 0.5) / (n * 2) * 2
        r = math.sqrt(max(0.0, 1 - y * y))
        a = golden * i
        dirs.append(Vector((math.cos(a) * r, y, math.sin(a) * r)))
    return dirs


DIRS = _hemisphere(16)


def _occlusion(ob, bvh, reach):
    me = ob.data
    out = np.ones(len(me.vertices), dtype=np.float32)
    mw = ob.matrix_world
    for i, v in enumerate(me.vertices):
        p = mw @ v.co
        n = (mw.to_3x3() @ v.normal).normalized()
        origin = p + n * 0.004
        hit, total = 0.0, 0.0
        for d in DIRS:
            c = d.dot(n)
            if c <= 0.05:
                continue
            total += c
            loc, _, _, dist = bvh.ray_cast(origin, d, reach)
            if loc is not None:
                hit += c * (1.0 - dist / reach) ** 0.5
        if total > 0:
            out[i] = 1.0 - hit / total
    return out


def _set_colors(me, col):
    attr = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((len(col), 1), dtype=np.float32)], axis=1)
    attr.data.foreach_set("color_srgb", rgba.ravel())
    try:
        me.color_attributes.active_color = attr
        me.attributes.default_color_name = "Col"
    except Exception:
        pass


def build_creature(cr, collection):
    """Malla cada pieza, la reduce, la pinta y agrega los marcadores. Devuelve (objetos, (lo, hi))."""
    objects = []
    pieces = []
    for n, piece in enumerate(cr.pieces):
        lo, hi = piece.solid.bounds()
        ext = float((hi - lo).max())
        h = piece.h or min(max(ext / 120, 0.008), 0.04)
        verts, faces = sdf.mesh(piece.solid, h)
        if len(faces) == 0:
            print("  (vacía)", cr.id, piece.name)
            continue
        name = f"{cr.id}__{n + 1}__FFFFFF" + (f"__{piece.material}" if piece.material else "")
        if piece.limb:
            name += f"__Limb{piece.limb}"
        if piece.fixed:
            name += "__Fixed"
        me = bpy.data.meshes.new(name)
        me.from_pydata([to_blender(Vector(v)) for v in verts.tolist()], [], faces.tolist())
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        ob["asset"] = cr.id
        collection.objects.link(ob)
        _decimate(ob, piece.tris)
        me.shade_smooth()
        me.materials.append(vc_material(piece.material))
        objects.append(ob)
        pieces.append(piece)

    # oclusión ambiental contra todo el animal (las patas oscurecen la panza, etc.)
    bm = bmesh.new()
    for ob in objects:
        if ob.data.materials[0].name == "VC_Neon":
            continue
        bm.from_mesh(ob.data)
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    all_lo = np.array([1e9, 1e9, 1e9])
    all_hi = -all_lo
    for ob, piece in zip(objects, pieces):
        me = ob.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        # Blender (x, y, z) -> juego (x, z, -y)
        P = np.stack([co[:, 0], co[:, 2], -co[:, 1]], axis=1)
        all_lo = np.minimum(all_lo, P.min(axis=0))
        all_hi = np.maximum(all_hi, P.max(axis=0))
        col = cr.colorize(piece, P)
        if piece.ao:
            ao = _occlusion(ob, bvh, reach=0.55)
            col = col * (0.5 + 0.5 * ao[:, None])
        _set_colors(me, col)
    height = cr.info.get("height", all_hi[1])
    # degradé suave: un poco más oscuro abajo (se lee el volumen con luz plana)
    for ob, piece in zip(objects, pieces):
        if piece.material == "Neon" or not piece.ao:
            continue
        me = ob.data
        attr = me.color_attributes["Col"]
        rgba = np.empty(len(me.vertices) * 4, dtype=np.float32)
        attr.data.foreach_get("color_srgb", rgba)
        rgba = rgba.reshape(-1, 4)
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        y = co.reshape(-1, 3)[:, 2]
        g = 0.86 + 0.16 * np.clip(y / max(height, 0.1), 0, 1)
        rgba[:, :3] = np.clip(rgba[:, :3] * g[:, None], 0, 1)
        attr.data.foreach_set("color_srgb", rgba.ravel())

    # alto final: se escala todo desde el piso (las patas siguen en y = 0)
    if cr.height and all_hi[1] > 0:
        f = cr.height / float(all_hi[1])
        m = Matrix.Scale(f, 4)
        for ob in objects:
            ob.data.transform(m)
            ob.data.update()
        all_lo = all_lo * f
        all_hi = all_hi * f
        cr.info["scale"] = f

    for label, local in (("Root", Vector((0, 0, 0))), ("Up", Vector((0, 1, 0))), ("Front", Vector((0, 0, -1)))):
        verts, faces = kit_rbox(0.08, 0.08, 0.08, 0.01, 1)
        me = bpy.data.meshes.new(f"{cr.id}__{label}")
        me.from_pydata([to_blender(v + local) for v in verts], [], faces)
        ob = bpy.data.objects.new(f"{cr.id}__{label}", me)
        ob["asset"] = cr.id
        ob["marker"] = True
        collection.objects.link(ob)
        objects.append(ob)
    lo = Vector((float(all_lo[0]), float(all_lo[1]), float(all_lo[2])))
    hi = Vector((float(all_hi[0]), float(all_hi[1]), float(all_hi[2])))
    return objects, (lo, hi)


def shift(objects, offset):
    """Mueve las mallas (no los objetos) para dejar el modelo en su lugar de la grilla."""
    m = Matrix.Translation(to_blender(offset))
    for ob in objects:
        ob.data.transform(m)
        ob.data.update()
