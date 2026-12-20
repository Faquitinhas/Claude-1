"""Kit de modelado para Blender: primitivas suaves y armado de modelos del juego.

Todo se escribe en coordenadas "del juego" (como Roblox: X derecha, Y arriba,
el frente del modelo mira hacia -Z) y se pasa a Blender (Z arriba) al final.

Cada modelo (Asset) junta sus piezas por color/material: cada grupo termina
siendo un objeto de Blender (y en Roblox, una MeshPart) llamado
    <id>__<n>__<RRGGBB>[__<Material>]
y se agregan tres marcadores chiquitos para que el juego sepa dónde está el
pivote, hacia dónde es arriba y hacia dónde mira:
    <id>__Root   (pivote)   <id>__Up   (1 unidad arriba)   <id>__Front (1 unidad adelante)
Una unidad de Blender = 1 stud de Roblox.
"""

import math

import bmesh
import bpy
from mathutils import Matrix, Vector

I4 = Matrix.Identity(4)
rad = math.radians


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def A(rx=0.0, ry=0.0, rz=0.0):
    """Como CFrame.Angles(rx, ry, rz) de Roblox (radianes)."""
    return Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rz, 4, "Z")


def Sc(x, y=None, z=None):
    y = x if y is None else y
    z = x if z is None else z
    return Matrix.Diagonal((x, y, z, 1.0))


def V(x, y, z):
    return Vector((x, y, z))


def hexcolor(c):
    return "%02X%02X%02X" % (int(c[0]), int(c[1]), int(c[2]))


def align_y(direction):
    """Matriz de rotación que lleva el eje +Y hacia direction."""
    d = Vector(direction).normalized()
    return Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4()


def frame(pos, normal, up=Vector((0, 1, 0))):
    """Marco local con +Z = normal (hacia afuera de la superficie)."""
    z = Vector(normal).normalized()
    x = up.cross(z)
    if x.length < 1e-5:
        x = Vector((1, 0, 0)).cross(z)
    x.normalize()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = pos
    return m


# ---------------------------------------------------------------------------
# Primitivas: devuelven (vértices, caras) en espacio local
# ---------------------------------------------------------------------------
def sphere(seg=32, rings=16):
    verts = [Vector((0, -1, 0))]
    for i in range(1, rings):
        phi = -math.pi / 2 + math.pi * i / rings
        y, r = math.sin(phi), math.cos(phi)
        for j in range(seg):
            th = 2 * math.pi * j / seg
            verts.append(Vector((r * math.cos(th), y, r * math.sin(th))))
    verts.append(Vector((0, 1, 0)))
    faces = [(0, 1 + (j + 1) % seg, 1 + j) for j in range(seg)]
    for i in range(rings - 2):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        for j in range(seg):
            j2 = (j + 1) % seg
            faces.append((a + j, a + j2, b + j2, b + j))
    top = len(verts) - 1
    a = 1 + (rings - 2) * seg
    faces += [(a + j, a + (j + 1) % seg, top) for j in range(seg)]
    return verts, faces


def lathe(profile, seg=32):
    """Superficie de revolución alrededor de Y. profile: [(radio, y)] de abajo hacia arriba."""
    verts, faces, rings = [], [], []
    for r, y in profile:
        if r < 1e-6:
            verts.append(Vector((0, y, 0)))
            rings.append(("pole", len(verts) - 1))
        else:
            start = len(verts)
            for j in range(seg):
                th = 2 * math.pi * j / seg
                verts.append(Vector((r * math.cos(th), y, r * math.sin(th))))
            rings.append(("ring", start))
    for k in range(len(rings) - 1):
        (ta, a), (tb, b) = rings[k], rings[k + 1]
        for j in range(seg):
            j2 = (j + 1) % seg
            if ta == "ring" and tb == "ring":
                faces.append((a + j, a + j2, b + j2, b + j))
            elif ta == "pole" and tb == "ring":
                faces.append((a, b + j2, b + j))
            elif ta == "ring" and tb == "pole":
                faces.append((a + j, a + j2, b))
    if rings[0][0] == "ring":
        faces.append(tuple(rings[0][1] + j for j in reversed(range(seg))))
    if rings[-1][0] == "ring":
        faces.append(tuple(rings[-1][1] + j for j in range(seg)))
    return verts, faces


def capsule_profile(length, r0, r1, steps=7):
    prof = []
    for i in range(steps + 1):
        a = -math.pi / 2 + (math.pi / 2) * i / steps
        prof.append((r0 * math.cos(a), r0 * math.sin(a)))
    for i in range(steps + 1):
        a = (math.pi / 2) * i / steps
        prof.append((r1 * math.cos(a), length + r1 * math.sin(a)))
    return prof


def torus(R, r, seg=32, tube=12):
    verts, faces = [], []
    for i in range(seg):
        u = 2 * math.pi * i / seg
        for j in range(tube):
            v = 2 * math.pi * j / tube
            rr = R + r * math.cos(v)
            verts.append(Vector((rr * math.cos(u), r * math.sin(v), rr * math.sin(u))))
    for i in range(seg):
        for j in range(tube):
            a = i * tube + j
            b = ((i + 1) % seg) * tube + j
            c = ((i + 1) % seg) * tube + (j + 1) % tube
            d = i * tube + (j + 1) % tube
            faces.append((a, b, c, d))
    return verts, faces


def rbox(sx, sy, sz, r, n=7):
    """Caja con bordes redondeados (radio r)."""
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    r = min(r, hx, hy, hz) * 0.999
    index, verts, faces = {}, [], []

    def vid(p):
        key = (round(p[0], 5), round(p[1], 5), round(p[2], 5))
        if key not in index:
            q = Vector((p[0] * hx, p[1] * hy, p[2] * hz))
            inner = Vector((max(-(hx - r), min(hx - r, q.x)), max(-(hy - r), min(hy - r, q.y)), max(-(hz - r), min(hz - r, q.z))))
            d = q - inner
            verts.append(inner + (d.normalized() * r if d.length > 1e-9 else d))
            index[key] = len(verts) - 1
        return index[key]

    axes = [(0, 1, 2), (1, 2, 0), (2, 0, 1)]
    for (a, b, c) in axes:
        for sgn in (-1, 1):
            for i in range(n):
                for j in range(n):
                    quad = []
                    for (di, dj) in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        p = [0.0, 0.0, 0.0]
                        p[a] = -1 + 2 * (i + di) / n
                        p[b] = -1 + 2 * (j + dj) / n
                        p[c] = sgn
                        quad.append(vid(p))
                    faces.append(tuple(quad) if sgn > 0 else tuple(reversed(quad)))
    return verts, faces


def catmull(points, sub=8):
    pts = [Vector(p) for p in points]
    if len(pts) == 2:
        return [pts[0].lerp(pts[1], i / sub) for i in range(sub + 1)]
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(sub):
            t = s / sub
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1])
    return out


def _interp(values, u):
    if len(values) == 1:
        return values[0]
    x = u * (len(values) - 1)
    i = min(int(x), len(values) - 2)
    f = x - i
    return values[i] * (1 - f) + values[i + 1] * f


def tube(points, radii, seg=14, sub=8, flat=1.0, caps=True):
    """Tubo suave por una curva (Catmull-Rom). radii: radios repartidos a lo largo."""
    pts = catmull(points, sub)
    n = len(pts)
    tangents = []
    for i in range(n):
        a = pts[max(i - 1, 0)]
        b = pts[min(i + 1, n - 1)]
        tangents.append((b - a).normalized())
    t0 = tangents[0]
    ref = Vector((0, 1, 0)) if abs(t0.y) < 0.9 else Vector((1, 0, 0))
    normal = (ref - t0 * ref.dot(t0)).normalized()
    rings = []
    for i in range(n):
        t = tangents[i]
        normal = (normal - t * normal.dot(t))
        if normal.length < 1e-6:
            normal = t.orthogonal()
        normal.normalize()
        binormal = t.cross(normal)
        r = _interp(radii, i / (n - 1))
        rings.append((pts[i], max(r, 0.002), normal, binormal, t))
    verts, faces, ids = [], [], []

    def ring(center, r, nrm, bnm):
        start = len(verts)
        for j in range(seg):
            th = 2 * math.pi * j / seg
            verts.append(center + nrm * (math.cos(th) * r) + bnm * (math.sin(th) * r * flat))
        return ("ring", start)

    def pole(p):
        verts.append(p)
        return ("pole", len(verts) - 1)

    if caps:
        c, r, nrm, bnm, t = rings[0]
        ids.append(pole(c - t * r * 0.95))
        for k in (1, 2, 3):
            a = (math.pi / 2) * (1 - k / 4)
            ids.append(ring(c - t * r * math.sin(a) * 0.95, r * math.cos(a), nrm, bnm))
    for c, r, nrm, bnm, t in rings:
        ids.append(ring(c, r, nrm, bnm))
    if caps:
        c, r, nrm, bnm, t = rings[-1]
        for k in (3, 2, 1):
            a = (math.pi / 2) * (1 - k / 4)
            ids.append(ring(c + t * r * math.sin(a) * 0.95, r * math.cos(a), nrm, bnm))
        ids.append(pole(c + t * r * 0.95))
    for k in range(len(ids) - 1):
        (ta, a), (tb, b) = ids[k], ids[k + 1]
        for j in range(seg):
            j2 = (j + 1) % seg
            if ta == "ring" and tb == "ring":
                faces.append((a + j, a + j2, b + j2, b + j))
            elif ta == "pole":
                faces.append((a, b + j2, b + j))
            else:
                faces.append((a + j, a + j2, b))
    if not caps:
        faces.append(tuple(ids[0][1] + j for j in reversed(range(seg))))
        faces.append(tuple(ids[-1][1] + j for j in range(seg)))
    return verts, faces


def flat_shape(poly, thickness, bevel=0.05, res=3):
    """Forma plana (polígono 2D en XY) con espesor en Z y bordes redondeados."""
    cu = bpy.data.curves.new("tmp", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    sp = cu.splines.new("POLY")
    sp.points.add(len(poly) - 1)
    for p, (x, y) in zip(sp.points, poly):
        p.co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    bevel = min(bevel, thickness / 2 * 0.95)
    cu.extrude = max(thickness / 2 - bevel, 0.0005)
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    ob = bpy.data.objects.new("tmp", cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    verts = [v.co.copy() for v in me.vertices]
    faces = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    return verts, faces


def outline(fn, n=48):
    """Contorno cerrado muestreando fn(t) con t en [0, 1)."""
    return [fn(i / n) for i in range(n)]


def teardrop_outline(w, h, n=40):
    """Gota apuntando hacia +Y, base redondeada en y=0."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = math.sin(t) * (1 - math.cos(t)) * 0.5
        y = (1 - math.cos(t)) * 0.5
        pts.append((x * w * 1.3, (1 - y) * h))
    return pts


# ---------------------------------------------------------------------------
# Superficies de elipsoides (para apoyar ojos, hocicos, manchas)
# ---------------------------------------------------------------------------
def surf_front(size, sx, sy, inset=0.97):
    """Punto sobre la cara de adelante (-Z) de un elipsoide de diámetros size.
    sx, sy: fracción de los semiejes (-1..1)."""
    a, b, c = size[0] / 2, size[1] / 2, size[2] / 2
    x, y = sx * a, sy * b
    k = max(1 - (x / a) ** 2 - (y / b) ** 2, 0.0)
    z = -c * math.sqrt(k) * inset
    n = Vector((x / a**2, y / b**2, z / c**2))
    if n.length < 1e-6:
        n = Vector((0, 0, -1))
    return Vector((x, y, z)), n.normalized()


def surf_top(size, sx, sz, inset=0.97):
    a, b, c = size[0] / 2, size[1] / 2, size[2] / 2
    x, z = sx * a, sz * c
    k = max(1 - (x / a) ** 2 - (z / c) ** 2, 0.0)
    y = b * math.sqrt(k) * inset
    n = Vector((x / a**2, y / b**2, z / c**2)).normalized()
    return Vector((x, y, z)), n


def surf_dir(size, direction, inset=0.97):
    """Punto del elipsoide en la dirección dada desde el centro."""
    d = Vector(direction).normalized()
    a, b, c = size[0] / 2, size[1] / 2, size[2] / 2
    t = 1 / math.sqrt((d.x / a) ** 2 + (d.y / b) ** 2 + (d.z / c) ** 2)
    p = d * t * inset
    n = Vector((p.x / a**2, p.y / b**2, p.z / c**2)).normalized()
    return p, n


# ---------------------------------------------------------------------------
# Modelo: piezas agrupadas por color/material
# ---------------------------------------------------------------------------
class Asset:
    def __init__(self, asset_id, label=None):
        self.id = asset_id
        self.label = label or asset_id
        self.buckets = {}

    def add(self, vf, M, color, material=""):
        verts, faces = vf
        key = (hexcolor(color), material)
        bucket = self.buckets.setdefault(key, ([], []))
        base = len(bucket[0])
        bucket[0].extend((M @ v.to_4d()).to_3d() for v in verts)
        bucket[1].extend(tuple(i + base for i in f) for f in faces)

    # atajos ---------------------------------------------------------------
    def ell(self, size, M, color, material="", seg=32, rings=16, deform=None):
        verts, faces = sphere(seg, rings)
        if deform:
            verts = [deform(v) for v in verts]
        verts = [Vector((v.x * size[0] / 2, v.y * size[1] / 2, v.z * size[2] / 2)) for v in verts]
        self.add((verts, faces), M, color, material)

    def ball(self, d, M, color, material="", seg=24, rings=12):
        self.ell((d, d, d), M, color, material, seg, rings)

    def capsule(self, p0, p1, r0, r1, color, material="", seg=20, flat=1.0, M=I4):
        p0, p1 = Vector(p0), Vector(p1)
        length = (p1 - p0).length
        verts, faces = lathe(capsule_profile(length, r0, r1), seg)
        if flat != 1.0:
            verts = [Vector((v.x, v.y, v.z * flat)) for v in verts]
        self.add((verts, faces), M @ T(*p0) @ align_y(p1 - p0), color, material)

    def tube(self, points, radii, color, material="", seg=14, flat=1.0, M=I4):
        self.add(tube(points, radii, seg=seg, flat=flat), M, color, material)

    def lathe(self, profile, M, color, material="", seg=40):
        self.add(lathe(profile, seg), M, color, material)

    def rbox(self, size, radius, M, color, material="", n=7):
        self.add(rbox(size[0], size[1], size[2], radius, n), M, color, material)

    def flat(self, poly, thickness, M, color, material="", bevel=0.05):
        self.add(flat_shape(poly, thickness, bevel), M, color, material)

    def torus(self, R, r, M, color, material="", seg=32, tube_seg=12):
        self.add(torus(R, r, seg, tube_seg), M, color, material)

    def bounds(self):
        lo = Vector((1e9, 1e9, 1e9))
        hi = Vector((-1e9, -1e9, -1e9))
        for verts, _ in self.buckets.values():
            for v in verts:
                lo = Vector((min(lo.x, v.x), min(lo.y, v.y), min(lo.z, v.z)))
                hi = Vector((max(hi.x, v.x), max(hi.y, v.y), max(hi.z, v.z)))
        return lo, hi


# ---------------------------------------------------------------------------
# Escena de Blender
# ---------------------------------------------------------------------------
def to_blender(v):
    """Juego (Y arriba, frente -Z) -> Blender (Z arriba, frente +Y)."""
    return Vector((v.x, -v.z, v.y))


MATERIAL_LOOK = {
    "": dict(rough=0.38, coat=0.55),
    "Neon": dict(rough=0.4, emit=4.0),
    "Glass": dict(rough=0.05, alpha=0.45, coat=1.0),
    "Ice": dict(rough=0.12, coat=0.8, trans=0.35),
    "Metal": dict(rough=0.28, metal=0.85),
    "Fabric": dict(rough=0.9, sheen=0.6),
}


def material_for(hexstr, material):
    name = f"M_{hexstr}_{material or 'Plastic'}"
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    color = tuple(int(hexstr[i : i + 2], 16) / 255 for i in (0, 2, 4))
    lin = tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in color) + (1.0,)
    mat.diffuse_color = lin
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    look = MATERIAL_LOOK.get(material, MATERIAL_LOOK[""])
    bsdf.inputs["Base Color"].default_value = lin
    bsdf.inputs["Roughness"].default_value = look.get("rough", 0.4)
    if "metal" in look:
        bsdf.inputs["Metallic"].default_value = look["metal"]
    if "coat" in look:
        bsdf.inputs["Coat Weight"].default_value = look["coat"]
        bsdf.inputs["Coat Roughness"].default_value = 0.15
    if "emit" in look:
        bsdf.inputs["Emission Color"].default_value = lin
        bsdf.inputs["Emission Strength"].default_value = look["emit"]
    if "sheen" in look:
        bsdf.inputs["Sheen Weight"].default_value = look["sheen"]
    if "trans" in look:
        bsdf.inputs["Transmission Weight"].default_value = look["trans"]
    if "alpha" in look:
        bsdf.inputs["Alpha"].default_value = look["alpha"]
    return mat


MAX_TRIS = 18000  # Roblox acepta hasta 20.000 triángulos por malla
# Triángulos por modelo: en una parcela puede haber muchas mascotas a la vez,
# así que se reducen las mallas grandes (cuerpos, lana, púas) hasta entrar en el
# presupuesto. Las piezas chicas (ojos, brillos, narices) quedan intactas.
BUDGET = {"rocket": 14000, "egg": 6000, "pet": 9000}
SMALL_BUCKET = 900


def budget_for(asset_id):
    if asset_id == "rocket":
        return BUDGET["rocket"]
    return BUDGET["egg"] if asset_id.startswith("egg_") else BUDGET["pet"]


def bucket_tris(faces):
    return sum(len(f) - 2 for f in faces)


def decimate(ob, ratio):
    mod = ob.modifiers.new("Decimar", "DECIMATE")
    mod.ratio = ratio
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def build_objects(asset, offset, collection):
    """Crea los objetos de Blender del modelo (uno por color) y sus marcadores."""
    objects = []
    sizes = [bucket_tris(faces) for verts, faces in asset.buckets.values()]
    small = sum(t for t in sizes if t <= SMALL_BUCKET)
    big = sum(t for t in sizes if t > SMALL_BUCKET)
    budget = budget_for(asset.id)
    ratio = 1.0 if small + big <= budget or big == 0 else max(0.3, (budget - small) / big)
    for n, ((hexstr, material), (verts, faces)) in enumerate(sorted(asset.buckets.items())):
        name = f"{asset.id}__{n + 1}__{hexstr}" + (f"__{material}" if material else "")
        me = bpy.data.meshes.new(name)
        me.from_pydata([to_blender(v + offset) for v in verts], [], faces)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        me.shade_smooth()
        me.materials.append(material_for(hexstr, material))
        ob = bpy.data.objects.new(name, me)
        ob["asset"] = asset.id
        collection.objects.link(ob)
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        r = ratio if tris > SMALL_BUCKET else 1.0
        r = min(r, MAX_TRIS / tris * 0.95) if tris > MAX_TRIS else r
        if r < 0.999:
            decimate(ob, r)
        objects.append(ob)
    for label, local in (("Root", V(0, 0, 0)), ("Up", V(0, 1, 0)), ("Front", V(0, 0, -1))):
        verts, faces = rbox(0.08, 0.08, 0.08, 0.01, 1)
        me = bpy.data.meshes.new(f"{asset.id}__{label}")
        me.from_pydata([to_blender(v + local + offset) for v in verts], [], faces)
        ob = bpy.data.objects.new(f"{asset.id}__{label}", me)
        ob["asset"] = asset.id
        ob["marker"] = True
        collection.objects.link(ob)
        objects.append(ob)
    return objects
