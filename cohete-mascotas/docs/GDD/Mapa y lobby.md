---
tags:
  - gdd
  - mundo
---

# Mapa y lobby

![[lobby.jpg]]

## Lobby

- Piso verde a cuadros con tachas (estilo bloques de juguete) y colinas de bloques alrededor.
- **8 zonas de lanzamiento** en fila frente al cañón, sobre una franja amarilla con una línea blanca de largada. Están vacías hasta que entrás: ahí aparece el cohete (ver [[Lanzamiento]]).
- **8 parcelas** (4 por lado de la avenida) con 20 pedestales cada una (se habilitan con la mejora Parcela), cartel con el nombre del dueño y un tablero con el ingreso por segundo.
- 4 **carteles de mejoras** con botón para comprar.
- Estatua de cohete, cartel del título, faroles y flores. Punto de aparición al fondo.

![[parcela.jpg]]

## Cañón

Sale recto desde la línea de largada (eje −Z) hasta 760 studs, con las 4 [[Zonas]] una detrás de otra.

## Cómo se construye

El mapa no está hecho a mano: lo genera `tools/builders/Map.luau` con Lune (≈4.400 piezas) y queda en `assets/Map.rbxm`. Para cambiar algo (cantidad de plataformas, colores, largo del cañón) se edita el script y se vuelve a generar. Ver [[Técnica]].
