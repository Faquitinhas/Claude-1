---
tags:
  - gdd
  - mecánica
---

# Lanzamiento

![[plataformas.jpg]]

## La cuerda y la barra

- Al subirse a la plataforma, la cuerda del arranque queda en la mano del personaje y la cámara se pone detrás, mirando el cañón.
- Mientras se mantiene apretado, la barra de **FUERZA** (a la izquierda) oscila: `fuerza = 0,5 − 0,5·cos(2π·fase)`. Cada vuelta tarda 1,45 s y se acelera hasta 0,75 s, así que esperar no es gratis.
- El personaje se inclina hacia atrás y el cohete tiembla más cuanto más alta está la barra.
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

> [!info] Servidor manda
> El cliente sólo envía el valor de la barra (0 a 1). La distancia, la zona, el animal y el tamaño los decide el servidor (`LaunchService` y `PetService`), así no se puede hacer trampa eligiendo el resultado.

Relacionado: [[Huevos y tamaños]], [[Zonas]], [[Mejoras y economía]].
