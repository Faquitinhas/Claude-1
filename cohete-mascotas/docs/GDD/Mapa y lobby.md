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
- **8 corrales** (4 por lado de la avenida), como en el video: cerco de ladrillos de colores con postes blancos, pasto a cuadros, portón con el cartel "Corral de <nombre>", tablero con el ingreso por segundo y otro con cuántos animales hay (🐾 3/6). Adentro: bebedero, fardos de pasto, árboles y flores.
- 4 **carteles de mejoras** con botón para comprar.
- Estatua de cohete, cartel del título, faroles y flores. Punto de aparición al fondo.

![[corrales.jpg]]

## Corrales

Los animales que colocás **se sueltan en tu corral y pasean**: eligen un lugar, caminan hasta ahí, miran alrededor, se esquivan entre ellos y a los jugadores, y cada tanto pegan un saltito. Cada uno camina a su manera: los conejos, el pollito, el búho y el slime saltan; el pingüino y el ajolote se bambolean; la foca y la morsa se deslizan; el fénix y el dragón aletean flotando; los demás caminan moviendo las patas y la cola. Cuando llega uno nuevo cae desde arriba con un "pop" de estrellitas.

La simulación corre en cada cliente (`src/client/Controllers/Corrals.luau`), así que no gasta red ni servidor; los lejanos o fuera de cámara se actualizan menos seguido. La mejora Corral agrega lugares (6 al empezar).

## Cañón

Sale recto desde la línea de largada (eje −Z) hasta 760 studs, con las 4 [[Zonas]] una detrás de otra.

## Cómo se construye

El mapa no está hecho a mano: lo genera `tools/builders/Map.luau` con Lune (≈4.400 piezas) y queda en `assets/Map.rbxm`. Para cambiar algo (cantidad de plataformas, colores, largo del cañón) se edita el script y se vuelve a generar. Ver [[Técnica]].
