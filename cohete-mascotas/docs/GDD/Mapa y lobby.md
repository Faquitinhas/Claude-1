---
tags:
  - gdd
  - mundo
---

# Mapa y lobby

![[lobby.jpg]]

## Lobby

Mismo estilo que el video de referencia (plaza de juego de mascotas), con diseño propio:

- **Plaza** de baldosas verde brillante con juntas, rodeada de **colinas de cubos a cuadros** (tapas de pasto en dos verdes, costados de tierra en dos marrones) y una cerca de madera. Arriba de las colinas hay pinos decorados con esferas que brillan y estrellas.
- **Calle de ladrillos amarillos** con bordes blancos que brillan: sale del spawn (plaza circular), da la vuelta a la **rotonda con la fuente del cohete gigante** y llega a la **explanada de lanzamiento**, también de ladrillos, frente al cañón.
- **8 zonas de lanzamiento** en fila sobre la explanada. Están vacías hasta que entrás: ahí aparece el cohete (ver [[Lanzamiento]]).
- **Portal de la tienda** a la izquierda de la explanada: un aro dorado sobre una base azul con escalones y un remolino que gira. Al tocarlo, o con su botón, se abren las mejoras.
- **Puesto de venta** a la derecha, con toldo rojo y amarillo y pilas de monedas. Abre el panel de animales para venderlos.
- **4 puestos de mejoras** a los costados de la avenida, cada uno con toldo a rayas, el objeto de la mejora en el mostrador y el cartel de nivel y precio arriba. Se compran con el botón del mostrador.
- **Estatuas gigantes** de un Dragón Nebular y un Unicornio dorado sobre pedestales. Usan el mismo modelo que las mascotas, así que con los modelos de Blender importados se ven con el estilo de mosaico.
- Árbol de fiesta gigante con regalos, escultura de hielo de un cohete, faroles, flores y el cartel del título sobre las colinas del fondo.
- **8 corrales** (4 por lado de la avenida): cerco de ladrillos de colores con postes blancos, pasto a cuadros, portón con el cartel "Corral de <nombre>", tablero con el ingreso por segundo y otro con cuántos animales hay (🐾 3/6). Adentro hay bebedero, fardos de pasto, árboles y flores.

![[desde-arriba.jpg]]
![[tienda.jpg]]
![[plataformas.jpg]]

![[corrales.jpg]]

## Corrales

Los animales que colocás **se sueltan en tu corral y pasean**: eligen un lugar, caminan hasta ahí, miran alrededor, se esquivan entre ellos y a los jugadores, y cada tanto pegan un saltito. Cada uno camina a su manera: los conejos, el pollito, el búho y el slime saltan; el pingüino y el ajolote se bambolean; la foca y la morsa se deslizan; el fénix y el dragón aletean flotando; los demás caminan moviendo las patas y la cola. Cuando llega uno nuevo cae desde arriba con un "pop" de estrellitas.

La simulación corre en cada cliente (`src/client/Controllers/Corrals.luau`), así que no gasta red ni servidor; los lejanos o fuera de cámara se actualizan menos seguido. La mejora Corral agrega lugares (6 al empezar).

## Cañón

Sale recto desde la explanada de lanzamiento (eje −Z) hasta 760 studs, con las 4 [[Zonas]] una detrás de otra. Las paredes son las mismas colinas de cubos a cuadros, con los colores de cada zona, y tienen túneles con marco celeste en arco.

![[canon.jpg]]

## Cómo se construye

El mapa no está hecho a mano: lo generan `tools/builders/Map.luau` y `tools/builders/Lobby.luau` con Lune (≈12.200 piezas) y queda en `assets/Map.rbxm`. Para cambiar algo (cantidad de plataformas, colores, largo del cañón) se edita el script y se vuelve a generar. Ver [[Técnica]].
