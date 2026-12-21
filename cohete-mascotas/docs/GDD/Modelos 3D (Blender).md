---
tags:
  - gdd
  - técnica
  - arte
---

# Modelos 3D (Blender)

El cohete, los 4 huevos y los 28 [[Animales]] tienen una versión en mallas suaves hecha con Blender. Se generan por código con `tools/blender/modelos.py`, así que para cambiar un color o una oreja se edita el script y se vuelve a correr.

## Animales de bloques (vienen en el juego)

Los mismos 28 diseños de Blender se convierten en **bloques de plástico con studs** que ya vienen dentro de `Assets.rbxm` y del `.rbxl`: no hay que importar nada en Studio.

![[animales-bloques.jpg]]

- `tools/blender/voxeles.py` toma las formas de `animales.py` (las mismas que usa Blender), las llena con una grilla de vóxeles de unos 15 de alto (entre 0,16 y 0,3 studs) y pinta cada vóxel con la pintura del animal. Los colores se reducen a una paleta corta (como mucho 12, juntando los que casi no se distinguen).
- Los vóxeles de adentro que no se ven son relleno libre, así los bloques de la superficie se juntan en cajas grandes. Se prueban los seis órdenes de ejes y queda el que da menos cajas: entre 54 y 197 por animal, 3.206 piezas en total.
- Las patas, alas y colas son grupos aparte (atributo `Limb`), y los ojos, la nariz y los accesorios dorados llevan `Fixed`, como en los modelos de piezas. El casco de burbuja del gatonauta va con bloques del doble de grandes y casi transparente.
- `tools/builders/Voxels.luau` arma cada animal con esos datos (`tools/builders/data/voxel_pets.json`): plástico con studs arriba en las caras de 0,6 × 0,6 o más, neón sólo en los brillos, una variación de tono de ±2,5 % por bloque y una pieza invisible `Root` como pivote.

```bash
python tools/blender/voxeles.py                 # los 28 (con el Python que tiene bpy)
python tools/blender/voxeles.py --solo zorro    # uno solo
lune run tools/build-assets                     # vuelve a armar Assets.rbxm
```

> [!info] Corrales con cientos de bloques
> Cada cliente suelda los bloques de cada animal (sólo en su copia): el cuerpo a `Root` y cada pata a una articulación invisible. Por cuadro se mueven sólo esas piezas, unas 7 por animal en vez de 110. Si en el primer cuadro los bloques no siguieron a `Root`, el corral lo avisa en la salida y vuelve a mover pieza por pieza. Ver [[Técnica]].

## Mallas suaves (opcional, se importan a mano)

Los animales tienen un estilo de **mosaico de ladrillos con contorno negro**, como los juegos de mascotas actuales de Roblox:

- Cada animal se esculpe primero como una forma orgánica (cabeza, cuello, orejas y cuerpo fundidos como arcilla) y después se rehace en una grilla de baldosas en relieve, algunas de 2×1 como ladrillos. Cada baldosa tiene su propio tono, con una ranura oscura entre baldosas, así que el animal se ve "armado con bloques" aunque sea una malla suave.
- El contorno es negro y grueso, hecho con la técnica del casco invertido: una copia inflada con las caras dadas vuelta. Roblox dibuja una sola cara de cada triángulo, así que la copia sólo se ve por detrás, como un borde.
- Los ojos son chicos, negros y con un solo brillo, sin rubor ni boquita, así se ven menos infantiles. La oveja y otros animales oscuros llevan el blanco del ojo.
- Los animales **épicos** llevan un collar dorado con una gema violeta y los **legendarios** una corona dorada con una gema roja.

Las piezas del mismo material se juntan en una sola malla (máximo 20.000 triángulos por malla en Roblox).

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
- `bichos.py`: las piezas comunes (ojos chicos con brillo y cejas opcionales, nariz, orejas con hueco, patas con rodilla y deditos o pezuña), la pintura por capas y la construcción en Blender: malla, escala al alto del modelo de piezas, baldosas, oclusión ambiental por rayos, degradé, contorno y unión de mallas.
- `estilo.py`: el paso a baldosas. Primero un *voxel remesh* con el tamaño de baldosa (0,08 × alto^0,8, mínimo 0,16 studs), que reintenta más chico si una pieza fina se pierde. Después saca las migas sueltas, relaja la malla sobre la forma original y junta pares de baldosas en ladrillos. Por último hunde la ranura de cada baldosa, le da su propio color (capas nítidas, oclusión y una variación de ±2,5 %) y agrega el contorno de casco invertido.
- `animales.py`: las plantillas (cuadrúpedo, ave, foca), los 28 diseños y los accesorios por rareza (collar y corona con gema). Los diseños usan los mismos colores y altos que los modelos de piezas.
- `kit.py` y `criaturas.py`: el cohete y los huevos (formas básicas con bisel).
- Presupuesto: cada animal tiene entre 9.500 y 24.000 triángulos repartidos en 4 a 11 mallas (cuerpo, patas, cola, alas, ojos, accesorios); ninguna malla pasa de 20.000. El cohete tiene 14.000 triángulos y cada huevo 6.000.

> [!tip] Piezas que se mueven
> Las patas, alas, aletas y colas son mallas separadas y su nombre termina en `__Limb<parte>` (`FL`, `FR`, `BL`, `BR` patas; `L`, `R` patitas de ave; `WL`, `WR` alas o aletas; `T` cola). El corral (ver [[Mapa y lobby]]) las mueve al caminar, saltar o aletear.

## Cómo entran al juego

1. En Studio: *Archivo → Importar 3D* y elegir `CoheteMascotas_Modelos.fbx`. Dejar las opciones como vienen, sin unir las mallas en una sola y **sin** marcar *Ignore Vertex Colors* (los colores de los animales vienen en los vértices).
2. Mover lo importado a **ServerStorage** y llamarlo `BlenderModels` (también sirve el nombre del archivo, `CoheteMascotas_Modelos`).
3. Play. En la salida aparece `[Blender] 33 modelos 3D reemplazaron a los de piezas`.

Al arrancar el servidor, `src/server/Services/BlenderModels.luau` arma cada modelo nuevo y lo pone en lugar del de bloques en `ReplicatedStorage.Assets`. La estatua del lobby también cambia. Si no hay nada importado, el juego sigue con los animales de bloques.

> [!info] Nombres y marcadores
> Cada malla se llama `<id>__<n>__<RRGGBB>[__<Material>][__Limb<parte>][__Fixed]`, por ejemplo `rocket__3__F08232` o `pet_zorro__4__FFFFFF__LimbFL`. El color y el material salen del nombre, así no dependen de cómo traduzca los materiales el importador. Los animales usan `FFFFFF` (la pieza queda blanca y se ven los colores de los vértices; las variantes dorada y arcoíris la tiñen). `Fixed` marca los ojos, la nariz y los accesorios dorados, que no se tiñen. `Bubble` es vidrio muy transparente (el casco del gatonauta).
> Cada modelo trae 3 cubitos marcadores: `<id>__Root` (pivote), `<id>__Up` (1 stud arriba) y `<id>__Front` (1 stud adelante). Con ellos se recupera la orientación y la escala aunque el importador gire o escale todo.
> Lo que el código usa de los modelos viejos (el `Attachment` del escape del cohete, la luz del huevo lunar, los atributos `DisplayName` y `Height`) pasa a piezas invisibles con el mismo nombre.

Relacionado: [[Técnica]], [[Animales]], [[Pendientes]].
