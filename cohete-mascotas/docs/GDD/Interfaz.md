---
tags:
  - gdd
  - ui
---

# Interfaz

Estilo: letra redondeada (Fredoka One), bordes gruesos oscuros, esquinas redondeadas y botones con degradé que rebotan al tocarlos. Todo está armado por código en `src/client/` (sin assets de imagen).

## En el lobby

- **Monedas** abajo a la izquierda (con animación al subir) y el ingreso **+$X/s** debajo.
- **Botones laterales** a la izquierda: 🐾 Animales, ⬆️ Mejoras, 📖 Índice, 🏠 Mi parcela, 🚀 Lanzar (te lleva a las plataformas).
- Botón de sonido arriba a la derecha.
- **Avisos** (toasts) arriba al centro: compras, errores, animales raros de otros jugadores.

## Paneles

- **Animales**: lista con vista 3D de cada animal, ingreso, tamaño y variante; botones Colocar/Quitar, Vender (con confirmación) y "⭐ COLOCAR LOS MEJORES".
- **Mejoras**: las 4 mejoras con nivel, valor actual → siguiente y precio.
- **Índice**: los 28 animales por zona; los que todavía no salieron aparecen como silueta.

## Modo lanzamiento

- Barra de **FUERZA** vertical con franjas de zonas, franja PERFECTO y marcador con "Zona · metros".
- Texto de ayuda abajo, botón **SALIR (Q)** y botón grande **TIRAR 🪢** para celular.
- Durante el huevo: zona y distancia arriba, "[1 en N]" y el nombre del tamaño grande y en color.
- Tarjeta final: nombre (color de la rareza), rareza y zona, "1 en N", tamaño, ingreso, bonus, ¡NUEVO! si es la primera vez, y botones **VENDER $X** / **¡GENIAL!** (o click en cualquier lado).

> [!info] Maqueta
> Maqueta de estas pantallas en Figma (5 pantallas + componentes con la paleta del juego): <https://www.figma.com/design/lhTCQy6g8OrZc82moqXCNA>

Relacionado: [[Lanzamiento]], [[Huevos y tamaños]].
