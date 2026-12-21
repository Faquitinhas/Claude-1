---
tags:
  - gdd
  - mecánica
---

# Lanzamiento

![[plataformas.jpg]]

## La zona de lanzamiento

Las plataformas empiezan **vacías**: sólo hay un círculo dorado y un borde que brilla, con el cartel "🚀 ENTRÁ ACÁ".

1. Al entrar al círculo la plataforma queda tomada (el borde se pone naranja para los demás) y la cámara gira hacia el centro.
2. Sube una columna de luz dorada con chispas y el cohete cae desde arriba girando y creciendo.
3. Al apoyarse hay una onda expansiva, polvo, un rebote y un sacudón de cámara. La cuerda queda enganchada entre el cohete y la mano del personaje.
4. Recién ahí aparece la barra. Al lanzar, la cuerda se corta y el cohete sale volando. Al volver, aparece otro con la misma animación.

El servidor lleva el estado de cada plataforma (`none`, `summon`, `ready`, `launched`) en atributos del modelo, y todos los clientes animan lo mismo. No se puede lanzar mientras el cohete está apareciendo.

## La cuerda y la barra

- Con el cohete listo, la cámara se pone detrás mirando el cañón.
- Al empezar a apuntar, la cámara **vuela por encima del hombro** (1,1 s, en curva) hasta quedar arriba del jugador mirando al suelo del cañón, y se abre una **mira circular** (`src/client/Controllers/Scope.luau`): fuera del círculo todo queda negro, con borde metálico, cruz y punto rojo.
- La mira sigue a la barra: con más fuerza el zoom se cierra (de 62° a 28° de campo visual) y apunta más lejos. En el suelo se ve un **aro de neón** del color de la zona donde caería, y arriba de la mira el título y una pastilla con la zona y los metros. Mientras tirás, la mira tiembla un poco.
- Al soltar, la mira se cierra en 0,16 s y la cámara sigue al cohete.
- Mientras se mantiene apretado, la barra de **FUERZA** (a la izquierda) oscila: `fuerza = 0,5 − 0,5·cos(2π·fase)`. Cada vuelta tarda 1,45 s y se acelera hasta 0,75 s, así que esperar no es gratis.
- El personaje se inclina hacia atrás, la cuerda se tensa y el cohete tiembla más cuanto más alta está la barra.
- La barra está pintada con las **franjas de cada zona** que alcanza la cuerda actual, y la franja blanca de arriba es la de ==PERFECTO== (≥ 90 %).
- Al lado del marcador se ve en vivo a qué zona y a cuántos metros caería.

## Distancia

`distancia = mínimo + (alcance de la cuerda − mínimo) × fuerza`

- Mínimo: 18 studs (aunque sueltes enseguida, el cohete sale).
- Alcance de la cuerda: 140 + 58 por nivel → 720 al nivel 10 (final del mapa).
- Desvío lateral al azar de ±22 studs para que los huevos no caigan todos en la misma línea.

## Tirada perfecta

| Bonus | Valor |
|---|---|
| Suerte | ×1,5 |
| Chance de crecer del huevo | ×1,25 |

## Efectos

Los arma `src/client/Controllers/Effects.luau` siguiendo la skill **roblox-vfx**: cada efecto es una lista de capas de partículas (con los atributos `EmitCount`, `EmitDelay` y `EmitDuration` que usan los editores de VFX). Primero un destello de un par de cuadros, más grande que todo; a los 0,03 s el cuerpo; al final el humo y el polvo, más lentos. La intensidad sólo baja. Sólo usa texturas que vienen con Roblox, así que no hay que subir nada.

| Momento | Capas |
|---|---|
| **Despegue** (en la plataforma) | Destello, fondo oscuro, bocanadas de fuego que terminan oscuras, aro en el piso, chispas en fuente, humo que sale para los costados y tierrita; luz naranja 0,6 s |
| **Estela** (en vuelo) | Lenguas de fuego, brillo en la tobera, humo que arranca naranja y se pone gris, brasas, una línea de velocidad (Trail) y luz |
| **Caída del huevo** | Destello con línea, fondo negro, estrellas de color + gemelo negro + núcleo blanco, bolas de fuego que se hinchan y suben, aro, chispas que salen y frenan, columna y falda de polvo **del color del piso donde cae**, tierrita, brasas y 7 bloquecitos de tierra que saltan y rebotan |
| **El huevo crece** | Destello, fondo del color oscuro del tamaño, aro y estrellitas del color del tamaño |
| **Se agrieta** | 4 pedacitos de cáscara con los colores del huevo de la zona |
| **Nace** | Destello con línea, fondo del color oscuro de la rareza, estrellas y su gemelo apagado, aro en el piso, halo que gira, confites, nubecita pastel, 10 a 16 pedazos de cáscara y luz. Épico y legendario suman una columna de luz y lucecitas que suben. Todo crece con la rareza y el tamaño del huevo |

`lune run tools/tests/effects` arma cada efecto con instancias de Lune y revisa esas reglas: el destello primero y corto, el resto escalonado, nada más brillante que el destello después del golpe, algo oscuro en cada efecto, capas planas con velocidad, como mucho 300 partículas y que todo se borre antes de 3,5 s.

> [!info] Servidor manda
> El cliente sólo envía el valor de la barra (0 a 1). La distancia, la zona, el animal y el tamaño los decide el servidor (`LaunchService` y `PetService`), así no se puede hacer trampa eligiendo el resultado.

Relacionado: [[Huevos y tamaños]], [[Zonas]], [[Mejoras y economía]].
