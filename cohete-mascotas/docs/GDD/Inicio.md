---
title: Cohetes y Mascotas — Documento de diseño
tags:
  - gdd
  - roblox
aliases:
  - GDD
fecha: 2026-12-20
---

# 🚀 Cohetes y Mascotas

Juego de Roblox: tirás de la cuerda de un mini cohete con una barra de timing, el cohete cae en una zona del cañón, aparece un **huevo que puede crecer** y sale un **animal aleatorio de esa zona**. Los animales pasean por tu corral y generan monedas para comprar mejoras y llegar más lejos.

![[desde-arriba.jpg]]

> [!abstract] Resumen en una línea
> ==Tirá, cae, crece, sale un animal, cobrá, mejorá, tirá más lejos.==

## Notas

- [[Bucle de juego]] — el ciclo completo (también en el lienzo [[Bucle de juego.canvas|Bucle de juego (canvas)]])
- [[Lanzamiento]] — cuerda y barra de timing
- [[Huevos y tamaños]] — cómo crece el huevo y las probabilidades
- [[Zonas]] — las 4 zonas del cañón
- [[Animales]] — los 28 animales, rarezas y variantes
- [[Mejoras y economía]] — precios, ingresos y la simulación de balance
- [[Mapa y lobby]] — cómo está armado el mundo
- [[Interfaz]] — pantallas y botones
- [[Sonidos]] — efectos de SFXMint
- [[Modelos 3D (Blender)]] — las mallas del cohete, los huevos y los animales
- [[Técnica]] — código, herramientas y cómo compilar
- [[Pendientes]] — lo que falta probar o hacer

## Inspiración

El lobby y el ritmo se inspiran en el video de referencia (lobby verde a cuadros con colinas de bloques, corrales con animales que pasean y dan plata por segundo, un cañón recto con zonas cada vez mejores y un huevo que crece por etapas con "1 en N"). En vez de un arma, acá hay un **cohete que se arranca tirando de una cuerda**. Los nombres, modelos, textos e interfaz son propios.
