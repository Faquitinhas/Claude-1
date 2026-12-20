---
tags:
  - gdd
  - técnica
  - arte
---

# Modelos 3D (Blender)

El cohete, los 4 huevos y los 28 [[Animales]] tienen una versión en mallas suaves hecha con Blender. Se generan por código con `tools/blender/modelos.py`, así que para cambiar un color o una oreja se edita el script y se vuelve a correr.

![[cohete_y_huevos.png]]

## Las zonas

![[zona_pradera.png]]
![[zona_bosque.png]]
![[zona_nieve.png]]
![[zona_luna.png]]

## Cómo se generan

```bash
pip install bpy        # Blender como módulo de Python (o abrir el script desde Blender)
python tools/blender/modelos.py                     # todo: .blend, FBX y renders
python tools/blender/modelos.py --solo pet_zorro    # uno solo, para probar
python tools/blender/modelos.py --sin-render        # sólo exportar
```

| Archivo | Qué es |
|---|---|
| `assets/blender/CoheteMascotas_Modelos.fbx` | Los 33 modelos en un solo FBX (el que se importa en Studio) |
| `assets/blender/fbx/*.fbx` | Los mismos, separados: cohete y huevos, y un archivo por zona |
| `assets/blender/CoheteMascotas_Modelos.blend` | Escena de Blender para retocar a mano |
| `docs/GDD/img/blender/` | Renders de cada zona e íconos de 512 px con fondo transparente |

- `kit.py`: formas básicas (esferas, cápsulas, tubos, tornos, piezas planas con bisel) y materiales.
- `criaturas.py`: los planos de cuerpo (cuadrúpedo, ave, foca, gota), las caras (ojos con brillo, cachetes, boca) y los 28 animales con los mismos colores y tamaños que los modelos de piezas.
- Cada modelo tiene un presupuesto de triángulos (mascota 9.000, huevo 6.000, cohete 14.000): las mallas grandes se reducen y las piezas chicas (ojos, brillos) quedan intactas.

## Cómo entran al juego

1. En Studio: *Archivo → Importar 3D* y elegir `CoheteMascotas_Modelos.fbx`. Dejar las opciones como vienen, sin unir las mallas en una sola.
2. Mover lo importado a **ServerStorage** y llamarlo `BlenderModels` (también sirve el nombre del archivo, `CoheteMascotas_Modelos`).
3. Play. En la salida aparece `[Blender] 33 modelos 3D reemplazaron a los de piezas`.

Al arrancar el servidor, `src/server/Services/BlenderModels.luau` arma cada modelo nuevo y lo pone en lugar del de piezas en `ReplicatedStorage.Assets`. La estatua del lobby también cambia. Si no hay nada importado, el juego sigue con los modelos de piezas.

> [!info] Nombres y marcadores
> Cada malla se llama `<id>__<n>__<RRGGBB>[__<Material>]`, por ejemplo `pet_zorro__3__F08232`. El color y el material salen del nombre, así no dependen de cómo traduzca los materiales el importador.
> Cada modelo trae 3 cubitos marcadores: `<id>__Root` (pivote), `<id>__Up` (1 stud arriba) y `<id>__Front` (1 stud adelante). Con ellos se recupera la orientación y la escala aunque el importador gire o escale todo.
> Lo que el código usa de los modelos viejos (el `Attachment` del escape del cohete, la luz del huevo lunar, los atributos `DisplayName` y `Height`) pasa a piezas invisibles con el mismo nombre.

Relacionado: [[Técnica]], [[Animales]], [[Pendientes]].
