---
tags:
  - gdd
  - técnica
  - arte
---

# Modelos 3D (Blender)

El cohete, los 4 huevos y los 28 [[Animales]] tienen una versión en mallas suaves hecha con Blender. Se generan por código con `tools/blender/modelos.py`, así que para cambiar un color o una oreja se edita el script y se vuelve a correr.

Los animales están **esculpidos**: cada uno es una sola forma orgánica (cabeza, cuello, cachetes, orejas y cuerpo fundidos como arcilla) con ojos brillantes de dos tonos, nariz, boquita, rubor y detalles propios (crin arcoíris, astas que brillan, púas, lana, manchas, casco de vidrio). Los colores van pintados en la malla con bordes suaves y sombreado de oclusión, así que se ven con volumen aun con la luz plana de Roblox.

![[vistas_pradera.jpg]]
![[vistas_bosque.jpg]]
![[vistas_nieve.jpg]]
![[vistas_luna.jpg]]

![[cohete_y_huevos.png]]

## Las zonas

![[zona_pradera.png]]
![[zona_bosque.png]]
![[zona_nieve.png]]
![[zona_luna.png]]

## Cómo se generan

```bash
pip install bpy scikit-image   # Blender como módulo de Python y marching cubes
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

- `sdf.py`: modelado con campos de distancia. Cada forma (esfera, elipsoide, cono redondeado, tubo, caja redondeada…) es una función; se suman, restan o recortan con uniones suaves y se convierten en malla con *marching cubes* (scikit-image).
- `bichos.py`: las piezas comunes (ojos con brillo, nariz y boca sobre la superficie, orejas con hueco, patas con rodilla y deditos o pezuña), la pintura por capas y la construcción en Blender: malla, reducción al presupuesto, oclusión ambiental por rayos, degradé y escala final al alto del modelo de piezas.
- `animales.py`: las plantillas (cuadrúpedo, ave, foca) y los 28 diseños. Los diseños usan los mismos colores y altos que los modelos de piezas.
- `kit.py` y `criaturas.py`: el cohete y los huevos (formas básicas con bisel).
- Presupuesto: cada animal tiene entre 6.000 y 13.000 triángulos repartidos en 13 a 21 mallas (cuerpo, patas, cola, alas, ojos, detalles); el cohete 14.000 y cada huevo 6.000.

> [!tip] Piezas que se mueven
> Las patas, alas, aletas y colas son mallas separadas y su nombre termina en `__Limb<parte>` (`FL`, `FR`, `BL`, `BR` patas; `L`, `R` patitas de ave; `WL`, `WR` alas o aletas; `T` cola). El corral (ver [[Mapa y lobby]]) las mueve al caminar, saltar o aletear.

## Cómo entran al juego

1. En Studio: *Archivo → Importar 3D* y elegir `CoheteMascotas_Modelos.fbx`. Dejar las opciones como vienen, sin unir las mallas en una sola y **sin** marcar *Ignore Vertex Colors* (los colores de los animales vienen en los vértices).
2. Mover lo importado a **ServerStorage** y llamarlo `BlenderModels` (también sirve el nombre del archivo, `CoheteMascotas_Modelos`).
3. Play. En la salida aparece `[Blender] 33 modelos 3D reemplazaron a los de piezas`.

Al arrancar el servidor, `src/server/Services/BlenderModels.luau` arma cada modelo nuevo y lo pone en lugar del de piezas en `ReplicatedStorage.Assets`. La estatua del lobby también cambia. Si no hay nada importado, el juego sigue con los modelos de piezas.

> [!info] Nombres y marcadores
> Cada malla se llama `<id>__<n>__<RRGGBB>[__<Material>][__Limb<parte>][__Fixed]`, por ejemplo `rocket__3__F08232` o `pet_zorro__4__FFFFFF__LimbFL`. El color y el material salen del nombre, así no dependen de cómo traduzca los materiales el importador. Los animales usan `FFFFFF` (la pieza queda blanca y se ven los colores de los vértices; las variantes dorada y arcoíris la tiñen). `Fixed` marca ojos, nariz y boca, que no se tiñen. `Bubble` es vidrio muy transparente (el casco del gatonauta).
> Cada modelo trae 3 cubitos marcadores: `<id>__Root` (pivote), `<id>__Up` (1 stud arriba) y `<id>__Front` (1 stud adelante). Con ellos se recupera la orientación y la escala aunque el importador gire o escale todo.
> Lo que el código usa de los modelos viejos (el `Attachment` del escape del cohete, la luz del huevo lunar, los atributos `DisplayName` y `Height`) pasa a piezas invisibles con el mismo nombre.

Relacionado: [[Técnica]], [[Animales]], [[Pendientes]].
