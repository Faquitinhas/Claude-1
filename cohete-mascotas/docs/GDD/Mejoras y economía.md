---
tags:
  - gdd
  - balance
---

# Mejoras y economía

## Mejoras

| Mejora | Qué hace | Base | Por nivel | Niveles | Precio inicial | Crecimiento del precio |
|---|---|---|---|---|---|---|
| 🪢 Cuerda | Alcance máximo del cohete | 140 m | +58 m | 10 | 150 | ×7,5 |
| 🍀 Suerte | Animales raros y variantes | ×1 | +0,15 | 10 | 300 | ×5,5 |
| 🥚 Huevo Fértil | Chance de que el huevo crezca | ×1 | +0,1 | 10 | 400 | ×5,5 |
| 🐾 Parcela | Lugares para animales | 6 | +2 | 7 | 1.000 | ×9 |

`precio(nivel) = precio inicial × crecimiento ^ nivel`

Se compran en el panel ⬆️ **Mejoras** o en los carteles del lobby (que se ponen verdes cuando te alcanza).

## Otras fuentes de monedas

- Al abrir el huevo cobrás **15 s** del ingreso del animal nuevo.
- Vender un animal paga **60 s** de su ingreso.

## Simulación de balance

`tools/tests/balance.luau` simula un jugador que tira sin parar, coloca a los mejores animales y compra mejoras. Resultado con los valores actuales (4 semillas):

| | Pradera | Bosque | Nieve | Cráter Lunar |
|---|---|---|---|---|
| Primera vez en la zona | inmediato | < 1 min | 7 – 9 min | 57 – 69 min |

Después de 3 h de juego sin parar el bot todavía no tiene todo al máximo (Cuerda 8, Suerte/Huevo 8–9, Parcela 6).

> [!warning] Primera versión del balance
> El bot juega perfecto y sin pausas; una persona real va más lento. Hay que ajustar con datos reales de jugadores. Todos los números están en `src/shared/Config/` y se pueden cambiar sin tocar el resto del código. Después de cambiarlos, correr `lune run tools/tests/balance`.

> [!bug] Lo que encontró la simulación
> Con los primeros valores se llegaba a la Luna en **4 minutos** y se maximizaba todo en 5. Por eso se bajaron los multiplicadores de zona (8× → 5× por zona), los de tamaño (COLOSAL ×40 → ×16) y se encarecieron las mejoras.
