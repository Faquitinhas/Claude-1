"""Arma en Blender todos los modelos del juego, los exporta y los renderiza.

Uso (Blender 4.2 o más nuevo):
    blender -b -P tools/blender/modelos.py -- [opciones]
o con el módulo de Python de Blender (pip install bpy):
    python tools/blender/modelos.py [opciones]

Opciones:
    --solo rocket,pet_zorro   sólo esos modelos (para probar)
    --sin-render              no renderiza las imágenes
    --sin-export              no escribe .fbx ni .blend
    --muestras 64             muestras de Cycles

Salida:
    assets/blender/CoheteMascotas_Modelos.fbx   todo junto (para importar en Studio)
    assets/blender/fbx/<grupo>.fbx              por grupos, por si Studio se queja del tamaño
    assets/blender/CoheteMascotas_Modelos.blend archivo de Blender para seguir editando
    docs/GDD/img/blender/                       renders de cada modelo y de cada zona
"""

import math
import os
import sys
import time

import bpy  # noqa: I001  (bpy primero: addon_utils viene con Blender)
import addon_utils
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import animales  # noqa: E402
import bichos  # noqa: E402
import criaturas  # noqa: E402
from kit import build_objects, to_blender  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT = os.path.join(REPO, "assets", "blender")
IMG = os.path.join(REPO, "docs", "GDD", "img", "blender")

ZONES = {
    "pradera": ["pollito", "conejo", "cerdito", "oveja", "vaca", "caballo", "unicornio"],
    "bosque": ["ardilla", "erizo", "mapache", "zorro", "buho", "oso", "ciervo_mistico"],
    "nieve": ["pinguino", "foca", "liebre", "zorro_artico", "morsa", "oso_polar", "mamut"],
    "luna": ["conejo_lunar", "gatonauta", "slime", "perro_robot", "ajolote", "fenix", "dragon"],
}
ZONE_BG = {
    "pradera": ((0.55, 0.85, 0.45), (0.62, 0.82, 1.0)),
    "bosque": ((0.32, 0.6, 0.3), (0.55, 0.78, 0.95)),
    "nieve": ((0.86, 0.93, 1.0), (0.7, 0.85, 1.0)),
    "luna": ((0.42, 0.38, 0.55), (0.1, 0.08, 0.25)),
}


def args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else argv[1:]
    opts = {"solo": None, "render": True, "export": True, "samples": 64}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--solo":
            opts["solo"] = set(argv[i + 1].split(","))
            i += 1
        elif a == "--sin-render":
            opts["render"] = False
        elif a == "--sin-export":
            opts["export"] = False
        elif a == "--muestras":
            opts["samples"] = int(argv[i + 1])
            i += 1
        i += 1
    return opts


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("cycles", default_set=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def build(assets):
    """Crea todos los modelos en una grilla (cada uno en su colección)."""
    root = bpy.data.collections.new("Modelos")
    bpy.context.scene.collection.children.link(root)
    groups = {}
    col_x = 0.0
    row_z = 0.0
    width_max = 0.0
    per_row = 8
    for i, asset in enumerate(assets):
        if i and i % per_row == 0:
            row_z += 10.0
            col_x = 0.0
        col = bpy.data.collections.new(asset.id)
        root.children.link(col)
        if isinstance(asset, bichos.Creature):
            # animales esculpidos: se mallan en el origen y después se corren a su lugar
            t = time.time()
            objects, (lo, hi) = bichos.build_creature(asset, col)
            offset = Vector((col_x - lo.x, 0, row_z))
            bichos.shift(objects, offset)
            print(f"  {asset.id}: {len(objects)} piezas, alto {hi.y:.2f} ({time.time() - t:.1f}s)")
        else:
            lo, hi = asset.bounds()
            offset = Vector((col_x - lo.x, 0, row_z))
            objects = build_objects(asset, offset, col)
        groups[asset.id] = (col, objects, offset, (lo, hi))
        width_max = max(width_max, hi.x - lo.x)
        col_x += (hi.x - lo.x) + 2.5
    return groups


# ---------------------------------------------------------------------------
# Exportación
# ---------------------------------------------------------------------------
def select_only(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.hide_set(False)
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def export_fbx(path, objects):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    select_only(objects)
    bpy.ops.export_scene.fbx(
        filepath=path,
        use_selection=True,
        object_types={"MESH"},
        use_mesh_modifiers=True,
        mesh_smooth_type="FACE",
        axis_forward="-Z",
        axis_up="Y",
        apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_NONE",
        add_leaf_bones=False,
        path_mode="STRIP",
        embed_textures=False,
        colors_type="SRGB",
    )


def export_all(groups):
    every = [ob for col, obs, _, _ in groups.values() for ob in obs]
    export_fbx(os.path.join(OUT, "CoheteMascotas_Modelos.fbx"), every)
    sets = {"cohete_y_huevos": ["rocket"] + [f"egg_{z}" for z in ZONES]}
    for zone, pets in ZONES.items():
        sets[f"animales_{zone}"] = [f"pet_{p}" for p in pets]
    for name, ids in sets.items():
        objs = [ob for i in ids if i in groups for ob in groups[i][1]]
        if objs:
            export_fbx(os.path.join(OUT, "fbx", f"{name}.fbx"), objs)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "CoheteMascotas_Modelos.blend"), compress=True)


# ---------------------------------------------------------------------------
# Renders
# ---------------------------------------------------------------------------
def setup_render(scene, w, h, samples, transparent, exposure=0.0):
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = exposure


def world(scene, color=(0.78, 0.86, 1.0), strength=0.9):
    w = bpy.data.worlds.get("Cielo") or bpy.data.worlds.new("Cielo")
    w.use_nodes = True
    bg = w.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (*color, 1)
    bg.inputs["Strength"].default_value = strength
    scene.world = w


def add_light(name, kind, energy, location, target, size=1.0, color=(1, 1, 1)):
    data = bpy.data.lights.get(name) or bpy.data.lights.new(name, kind)
    data.energy = energy
    data.color = color
    if kind == "AREA":
        data.size = size
    if kind == "SUN":
        data.angle = math.radians(8)
    ob = bpy.data.objects.get(name) or bpy.data.objects.new(name, data)
    if ob.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(ob)
    ob.location = location
    direction = Vector(target) - Vector(location)
    ob.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return ob


def camera(location, target, lens=50):
    data = bpy.data.cameras.get("Camara") or bpy.data.cameras.new("Camara")
    data.lens = lens
    data.clip_end = 500
    ob = bpy.data.objects.get("Camara") or bpy.data.objects.new("Camara", data)
    if ob.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(ob)
    ob.location = location
    ob.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = ob
    return ob


def show_only(groups, ids):
    for aid, (col, obs, _, _) in groups.items():
        for ob in obs:
            ob.hide_render = aid not in ids or ob.get("marker", False)


def bounds_blender(obs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in obs:
        if ob.get("marker"):
            continue
        for v in ob.data.vertices:
            p = ob.matrix_world @ v.co
            lo = Vector((min(lo.x, p.x), min(lo.y, p.y), min(lo.z, p.z)))
            hi = Vector((max(hi.x, p.x), max(hi.y, p.y), max(hi.z, p.z)))
    return lo, hi


def render_icons(scene, groups, samples):
    os.makedirs(os.path.join(IMG, "iconos"), exist_ok=True)
    setup_render(scene, 512, 512, samples, True, exposure=0.55)
    world(scene, (0.85, 0.9, 1.0), 0.9)
    for aid, (col, obs, offset, _) in groups.items():
        show_only(groups, {aid})
        lo, hi = bounds_blender(obs)
        center = (lo + hi) / 2
        radius = (hi - lo).length / 2
        # vista 3/4 desde adelante (el frente del modelo mira hacia +Y de Blender)
        d = Vector((0.62, 1.0, 0.42)).normalized()
        if aid == "rocket":
            d = Vector((0.45, 1.0, 0.18)).normalized()
        # la esfera envolvente es pesimista (diagonal de la caja): achicarla llena mejor el cuadro
        dist = radius / math.sin(math.radians(13)) * 0.8
        camera(center + d * dist, center, lens=78)
        add_light("Clave", "AREA", 900 * radius, center + Vector((3, 5, 6)) * radius, center, size=4 * radius)
        add_light("Relleno", "AREA", 300 * radius, center + Vector((-6, 4, 2)) * radius, center, size=6 * radius, color=(0.85, 0.92, 1.0))
        add_light("Contra", "AREA", 700 * radius, center + Vector((-2, -6, 4)) * radius, center, size=3 * radius, color=(1.0, 0.95, 0.85))
        scene.render.filepath = os.path.join(IMG, "iconos", f"{aid}.png")
        bpy.ops.render.render(write_still=True)
        print("  icono", aid)


def ground(color, size=400):
    me = bpy.data.meshes.get("Piso") or bpy.data.meshes.new("Piso")
    if not me.vertices:
        s = size / 2
        me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.get("Piso") or bpy.data.objects.new("Piso", me)
    if ob.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(ob)
    mat = bpy.data.materials.get("Piso") or bpy.data.materials.new("Piso")
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 0.8
    if not me.materials:
        me.materials.append(mat)
    return ob


def render_lineups(scene, groups, samples):
    """Una imagen por zona con sus 7 animales en fila, y otra del cohete con los huevos."""
    os.makedirs(IMG, exist_ok=True)
    setup_render(scene, 1800, 760, samples, False, exposure=0.25)
    stash = {}
    lineups = {f"zona_{z}": [f"pet_{p}" for p in pets] for z, pets in ZONES.items()}
    lineups["cohete_y_huevos"] = ["egg_pradera", "egg_bosque", "rocket", "egg_nieve", "egg_luna"]
    for name, ids in lineups.items():
        ids = [i for i in ids if i in groups]
        if not ids:
            continue
        zone = name.replace("zona_", "") if name.startswith("zona_") else "pradera"
        floor, sky = ZONE_BG[zone]
        world(scene, sky, 0.9 if zone != "luna" else 0.6)
        piso = ground(floor)
        # mover cada modelo a su lugar en la fila (y guardar dónde estaba)
        x = 0.0
        placed = []
        for aid in ids:
            col, obs, offset, (lo, hi) = groups[aid]
            width = hi.x - lo.x
            # la cámara mira desde +Y, así que +X queda a la izquierda: armar la fila hacia -X
            target = Vector((-(x + width / 2), 0, 0))
            src = to_blender(offset + Vector(((lo.x + hi.x) / 2, 0, 0)))
            base_z = 0.0
            if aid.startswith("egg_"):
                base_z = criaturas.EGG_B  # los huevos tienen el pivote en el centro
            shift = Vector((target.x - src.x, -src.y, base_z - src.z))
            for ob in obs:
                stash.setdefault(ob.name, ob.location.copy())
                ob.location = ob.location + shift
            placed += obs
            x += width + 1.4
        bpy.context.view_layer.update()
        show_only(groups, set(ids))
        lo, hi = bounds_blender(placed)
        center = (lo + hi) / 2
        width = hi.x - lo.x
        height = hi.z - lo.z
        # distancia que entra a lo ancho y a lo alto (lente 42 mm, sensor 36 mm, cuadro 1800x760)
        half_h = math.atan(18 / 42)
        half_v = math.atan(18 * 760 / 1800 / 42)
        dist = max(width / 2 / math.tan(half_h), height / 2 / math.tan(half_v)) * 1.12 + (hi.y - lo.y) / 2
        view = Vector((0.06, 1.0, 0.26)).normalized()
        camera(center + view * dist, center, lens=42)
        sun_target = center
        add_light("Sol", "SUN", 4.0 if zone != "luna" else 2.2, center + Vector((6, 8, 12)), sun_target)
        add_light("Clave", "AREA", 60 * width, center + Vector((width * 0.3, 10, 8)), center, size=width)
        add_light("Relleno", "AREA", 25 * width, center + Vector((-width * 0.6, 6, 4)), center, size=width, color=(0.85, 0.92, 1.0))
        add_light("Contra", "AREA", 40 * width, center + Vector((0, -8, 6)), center, size=width, color=(1.0, 0.95, 0.85))
        piso.hide_render = False
        scene.render.filepath = os.path.join(IMG, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("  render", name)
        for ob in placed:
            ob.location = stash[ob.name]
        bpy.context.view_layer.update()
        piso.hide_render = True
    for name in ("Clave", "Relleno", "Contra", "Sol"):
        ob = bpy.data.objects.get(name)
        if ob:
            bpy.data.objects.remove(ob)


def main():
    opts = args()
    t0 = time.time()
    scene = reset()
    # cohete y huevos: piezas de kit.py; animales: esculpidos (animales.py)
    assets = [a for a in criaturas.all_assets() if not a.id.startswith("pet_")]
    pet_ids = [p for pets in ZONES.values() for p in pets]
    if opts["solo"]:
        assets = [a for a in assets if a.id in opts["solo"]]
        pet_ids = [p for p in pet_ids if "pet_" + p in opts["solo"]]
    assets += animales.all_creatures(pet_ids) if pet_ids else []
    groups = build(assets)
    tris = 0
    for _, obs, _, _ in groups.values():
        for ob in obs:
            tris += sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print(f"{len(groups)} modelos, {sum(len(g[1]) for g in groups.values())} objetos, {tris} triángulos ({time.time() - t0:.1f}s)")
    if opts["export"]:
        export_all(groups)
        print("exportado en", OUT)
    if opts["render"]:
        render_lineups(scene, groups, opts["samples"])
        render_icons(scene, groups, max(24, opts["samples"] // 2))
    print(f"listo en {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
