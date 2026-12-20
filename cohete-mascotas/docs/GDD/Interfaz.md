---
tags:
  - gdd
  - ui
---

# Interfaz

Estilo 3D de juguete: letra redondeada (Fredoka One), bordes gruesos oscuros y esquinas redondeadas. Todo está armado por código en `src/client/` (sin imágenes subidas).

- **Botones con profundidad** (`UI.slab` y `UI.button`): una cara con degradé de claro a oscuro, un brillo arriba y un canto del color oscuro que asoma abajo. Al apretar, la cara baja hasta el canto, como un botón de verdad. Al pasar el mouse crece un poco.
- **Íconos 3D**: en vez de emojis, los botones muestran modelos 3D en un `ViewportFrame` (`Viewport.icon`): el cohete, un animal, un huevo, y 7 íconos hechos con piezas en `ReplicatedStorage.Assets.Icons` (moneda, flecha, libro, casa, trébol, candado, cuerda). Si importaste los [[Modelos 3D (Blender)]], los botones usan esos.

![[iconos-ui.png]]

## En el lobby

- **Monedas** abajo a la izquierda: moneda 3D sobre una pastilla azul oscuro, el total (con animación al subir) y el ingreso **+$X/s** debajo.
- **Botones laterales** a la izquierda, cuadrados en 2 columnas, con el ícono 3D saliendo por arriba: Animales (zorro), Mejoras (flecha), Índice (libro), Parcela (casa) y Lanzar (cohete, te lleva a las zonas de lanzamiento).
- Botón de sonido arriba a la derecha.
- **Avisos** (toasts) arriba al centro: compras, errores, animales raros de otros jugadores.

## Paneles

- **Animales**: lista con vista 3D de cada animal, ingreso, tamaño y variante; botones Colocar/Quitar, Vender (con confirmación) y "⭐ COLOCAR LOS MEJORES".
- **Mejoras**: las 4 mejoras en filas con profundidad, cada una con su ícono 3D (cuerda, trébol, huevo, casa), nivel, valor actual → siguiente y precio.
- **Índice**: los 28 animales por zona; los que todavía no salieron aparecen como silueta.

## Modo lanzamiento

- Barra de **FUERZA** vertical con franjas de zonas, franja PERFECTO y marcador con "Zona · metros".
- Texto de ayuda abajo, botón **SALIR (Q)** y botón grande **TIRAR 🪢** para celular.
- Durante el huevo: zona y distancia arriba, "[1 en N]" y el nombre del tamaño grande y en color.
- Tarjeta final: nombre (color de la rareza), rareza y zona, "1 en N", tamaño, ingreso, bonus, ¡NUEVO! si es la primera vez, y botones **VENDER $X** / **¡GENIAL!** (o click en cualquier lado).

> [!info] Maqueta en Figma
> <https://www.figma.com/design/lhTCQy6g8OrZc82moqXCNA>
> - Página **Versión plana (anterior)**: las 5 pantallas y componentes del primer diseño.
> - Página **Interfaz 3D**: los fondos renderizados del juego y los íconos 3D (Blender y three.js) ya subidos. Faltan los componentes y las pantallas en el estilo nuevo: el plan Starter de Figma da 20 llamadas por mes al conector y se agotaron.
> - El script `tools/figma/pantallas-3d.js` arma todo en **una sola llamada**: 11 componentes 3D (botón en 5 colores, botón lateral, botón TIRAR, contador de monedas, aviso, panel, fila de mejora, barra de fuerza, chips de tamaño, tarjetas por rareza y etiqueta) y 6 pantallas de 1280x720 (Lobby, Lanzamiento, Huevo creciendo, Animal revelado, Mejoras y Animales). Se prueba sin Figma con `node tools/figma/simulador.cjs tools/figma/pantallas-3d.js`.

Relacionado: [[Lanzamiento]], [[Huevos y tamaños]].
