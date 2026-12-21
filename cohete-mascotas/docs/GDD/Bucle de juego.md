---
tags:
  - gdd
  - diseño
---

# Bucle de juego

1. **Plataforma**: el jugador se para en una de las 8 plataformas del lobby (tecla `E`).
2. **Tirar**: mantiene apretado `CLICK` / `ESPACIO` (o el botón grande en celular). La barra sube y baja cada vez más rápido. Ver [[Lanzamiento]].
3. **Soltar**: cuanto más arriba está la barra, más lejos vuela el cohete. Arriba del 90 % es ==¡PERFECTO!== (más suerte y más chance de que el huevo crezca).
4. **Vuelo**: la cámara sigue al cohete por el cañón hasta que cae en una [[Zonas|zona]].
5. **Huevo**: donde cae aparece un huevo de la zona. Cada 1,5 s intenta crecer: GRANDE → ENORME → GIGANTE → COLOSAL. Ver [[Huevos y tamaños]].
6. **Sale el animal**: tarjeta con nombre, rareza, tamaño, variante y "1 en N". Opción de **vender** al instante o quedárselo.
7. **Corral**: el animal se suelta en tu corral si hay lugar (o reemplaza al peor) y se pone a pasear. Cada animal genera monedas por segundo. Ver [[Animales]].
8. **Mejoras**: con las monedas se compran [[Mejoras y economía|mejoras]]: Cuerda (más alcance → zonas nuevas), Suerte, Huevo Fértil y Corral.
9. Volver al paso 2, cada vez más lejos.

> [!tip] Por qué engancha
> Cada tiro tiene dos momentos de tensión (soltar a tiempo y ver si el huevo crece) y la recompensa siempre suma algo: monedas al toque, un animal nuevo para el [[Interfaz#Paneles|índice]] o uno mejor para el corral.

```mermaid
graph LR
    A[Plataforma] --> B[Tirar de la cuerda]
    B --> C[Soltar en la barra]
    C --> D[Vuelo del cohete]
    D --> E[Huevo crece]
    E --> F[Sale el animal]
    F --> G[Corral: monedas/s]
    G --> H[Mejoras]
    H --> B
```
