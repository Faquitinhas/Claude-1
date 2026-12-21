"""Acabado "ladrillitos" de los animales: facetas, mosaico en relieve y contorno.

Toma la malla lisa de cada pieza (ya escalada a studs) y la convierte en:

  1. una grilla de baldosas: remallado por vóxeles del tamaño de una baldosa,
     algunas baldosas vecinas se juntan en ladrillos de 2x1 (filas horizontales
     en los costados, como un muro);
  2. relieve: cada baldosa se sube un poco con un bisel (inset con altura), así
     la luz de Roblox marca las juntas sin texturas;
  3. color por baldosa: el color de la pintura en el centro de cada baldosa
     (bordes nítidos, como un mosaico), con un poco de variación entre baldosas
     y las juntas más oscuras;
  4. contorno negro: una copia simplificada e inflada con las caras al revés
     (inverted hull). Roblox no dibuja las caras traseras, así que solo se ve el
     borde que sobresale alrededor del animal.

Todo queda en la misma malla de la pieza, con un solo material, para que el
juego la siga moviendo igual (patas, cola, alas).
"""

import bmesh
import bpy
import numpy as np
from mathutils import Vector

OUTLINE = (0.03, 0.025, 0.04)


def tile_size(height):
    """Lado de una baldosa (studs) según el alto del animal."""
    return max(0.16, 0.08 * max(height, 1.0) ** 0.8)


def _bm_from(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    return bm


def voxel_remesh(ob, size):
    mod = ob.modifiers.new("Baldosas", "REMESH")
    mod.mode = "VOXEL"
    mod.voxel_size = size
    mod.adaptivity = 0.0
    with bpy.context.temp_override(object=ob, active_object=ob):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def _lost(ref_co, ob, size):
    """Parte de la forma original que el remallado se comió (orejas finas, etc.)."""
    from mathutils.bvhtree import BVHTree

    bm = _bm_from(ob.data)
    if not bm.faces:
        bm.free()
        return 1.0
    bvh = BVHTree.FromBMesh(bm)
    bm.free()
    far = 0
    step = max(1, len(ref_co) // 4000)
    total = 0
    for co in ref_co[::step]:
        hit = bvh.find_nearest(Vector(co))
        total += 1
        if hit[0] is None or hit[3] > size * 0.55:
            far += 1
    return far / max(total, 1)


def relax(bm, ref_bvh, rounds=2):
    """Empareja el tamaño de las baldosas sin cambiar la forma: suaviza y vuelve
    a pegar cada vértice sobre la superficie original."""
    for _ in range(rounds):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for v in bm.verts:
            hit = ref_bvh.find_nearest(v.co)
            if hit[0] is not None:
                v.co = hit[0]
    bm.normal_update()


def _square(f):
    """True si la cara es un cuadrilátero de ángulos casi rectos."""
    if len(f.verts) != 4:
        return False
    for loop in f.loops:
        if abs(loop.calc_angle() - 1.5708) > 0.42:
            return False
    return True


def drop_crumbs(bm, keep=0.04):
    """Borra islas sueltas chiquitas que deja el remallado (puntas de orejas finas)."""
    seen = set()
    islands = []
    for v in bm.verts:
        if v in seen:
            continue
        stack = [v]
        seen.add(v)
        group = []
        while stack:
            x = stack.pop()
            group.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y not in seen:
                    seen.add(y)
                    stack.append(y)
        islands.append(group)
    if len(islands) < 2:
        return 0
    biggest = max(len(g) for g in islands)
    crumbs = [v for g in islands if len(g) < biggest * keep for v in g]
    if crumbs:
        bmesh.ops.delete(bm, geom=crumbs, context="VERTS")
    return len(crumbs)


def bricks(bm, rng, chance=0.35):
    """Junta pares de baldosas vecinas en ladrillos de 2x1."""
    bm.faces.ensure_lookup_table()
    faces = list(bm.faces)
    used = set()
    dissolve = []
    for idx in rng.permutation(len(faces)):
        f = faces[idx]
        if f in used or not _square(f) or rng.random() > chance:
            continue
        n = f.normal
        side = abs(n.z) < 0.65  # Blender: Z arriba
        options = []
        for e in f.edges:
            if len(e.link_faces) != 2:
                continue
            g = e.link_faces[0] if e.link_faces[1] == f else e.link_faces[1]
            if g in used or not _square(g) or g.normal.dot(n) < 0.9:
                continue
            d = (e.verts[1].co - e.verts[0].co).normalized()
            if side and abs(d.z) < 0.55:
                continue  # en los costados: junta vertical -> ladrillo acostado
            options.append((e, g))
        if not options:
            continue
        e, g = options[int(rng.integers(len(options)))]
        used.add(f)
        used.add(g)
        dissolve.append(e)
    if dissolve:
        bmesh.ops.dissolve_edges(bm, edges=dissolve, use_verts=False, use_face_split=False)


def tiles(ob, size, rng, color_at, occlusion_at, groove=0.8, jitter=0.025):
    """Convierte la malla de ob en baldosas en relieve y la pinta.

    color_at(P, N) -> colores (n, 3) en coordenadas de Blender, P en studs.
    occlusion_at(P, N) -> factor 0..1 por baldosa (1 = sin sombra).
    Devuelve los colores por vértice (en el orden de la malla)."""
    bm = _bm_from(ob.data)
    bricks(bm, rng)
    bm.faces.ensure_lookup_table()
    tops = list(bm.faces)
    bmesh.ops.inset_individual(
        bm,
        faces=tops,
        thickness=size * 0.15,
        depth=size * 0.1,
        use_even_offset=False,
        use_interpolate=False,
        use_relative_offset=False,
    )
    # seguro: una baldosa deforme no puede tirar vértices lejos de su centro
    for f in tops:
        c = f.calc_center_median()
        for v in f.verts:
            if (v.co - c).length > size * 2.2:
                v.co = c + (v.co - c).normalized() * size * 0.5
    # un poco de desnivel entre baldosas (más artesanal)
    for f in tops:
        d = f.normal * float(rng.normal(0.0, size * 0.025))
        for v in f.verts:
            v.co += d
    bm.verts.index_update()
    centers = np.array([f.calc_center_median()[:] for f in tops], dtype=np.float32)
    normals = np.array([f.normal[:] for f in tops], dtype=np.float32)
    base = color_at(centers, normals)
    ao = occlusion_at(centers, normals)
    shade = (1.0 + rng.normal(0.0, jitter, size=len(tops))).astype(np.float32)
    tile_col = np.clip(base * (0.7 + 0.3 * ao)[:, None] * shade[:, None], 0, 1)

    n = len(bm.verts)
    col = np.zeros((n, 3), dtype=np.float32)
    acc = np.zeros((n, 3), dtype=np.float32)
    cnt = np.zeros(n, dtype=np.float32)
    inner = np.zeros(n, dtype=bool)
    for i, f in enumerate(tops):
        for v in f.verts:
            col[v.index] = tile_col[i]
            inner[v.index] = True
    # juntas: promedio de las baldosas que las tocan, más oscuro
    for i, f in enumerate(tops):
        for e in f.edges:
            for lf in e.link_faces:
                if lf is f:
                    continue
                for v in lf.verts:
                    if not inner[v.index]:
                        acc[v.index] += tile_col[i]
                        cnt[v.index] += 1
    rest = ~inner
    with np.errstate(invalid="ignore"):
        avg = acc[rest] / np.maximum(cnt[rest], 1)[:, None]
    col[rest] = np.clip(avg * groove, 0, 1)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return col


def hull(me_smooth, thickness, budget):
    """Contorno: copia simplificada, inflada y con las caras al revés. Devuelve una malla nueva."""
    me = me_smooth.copy()
    tmp = bpy.data.objects.new("_contorno", me)
    bpy.context.scene.collection.objects.link(tmp)
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    if tris > budget:
        mod = tmp.modifiers.new("Decimar", "DECIMATE")
        mod.ratio = max(budget / tris, 0.002)
        mod.use_collapse_triangulate = True
        with bpy.context.temp_override(object=tmp, active_object=tmp):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    me.shade_smooth()
    bm = _bm_from(me)
    bm.normal_update()
    offs = [(v, v.normal.copy()) for v in bm.verts]
    for v, n in offs:
        v.co += n * thickness
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    bpy.data.objects.remove(tmp)
    return me


def append_hull(ob, hull_me):
    """Suma el contorno a la malla de ob. Devuelve cuántos vértices tenía ob antes."""
    bm = _bm_from(ob.data)
    before = len(bm.verts)
    bm.from_mesh(hull_me)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    bpy.data.meshes.remove(hull_me)
    return before


def mark_hull(me, first):
    """Atributo 'hull' (1 en el contorno): solo lo usa el material de los renders."""
    attr = me.attributes.get("hull") or me.attributes.new("hull", "FLOAT", "POINT")
    vals = np.zeros(len(me.vertices), dtype=np.float32)
    vals[first:] = 1.0
    attr.data.foreach_set("value", vals)
