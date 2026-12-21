---
tags:
  - gdd
  - técnica
---

# Técnica

## Estructura

| Carpeta | Va a | Qué tiene |
|---|---|---|
| `src/shared/` | ReplicatedStorage.Shared | Configuración (zonas, animales, rarezas, mejoras, economía, sonidos) y utilidades |
| `src/server/` | ServerScriptService.Server | Datos guardados, lanzamientos, mascotas, corrales, mejoras |
| `src/client/` | StarterPlayerScripts.Client | HUD, paneles, barra de timing, cámara, efectos |
| `assets/Map.rbxm` | Workspace.Map | Lobby, plataformas, corrales y cañón (generado) |
| `assets/Assets.rbxm` | ReplicatedStorage.Assets | Cohete, 4 huevos y 28 animales de bloques (generado; los animales salen de `tools/builders/data/voxel_pets.json`) |
| `assets/blender/` | se importa a mano en Studio | Los mismos modelos en mallas de Blender (FBX y .blend). Ver [[Modelos 3D (Blender)]] |

## Servicios del servidor

- **BlenderModels**: si hay modelos de Blender importados, reemplaza las plantillas de bloques antes de que arranque el resto.
- **DataService**: DataStore con bloqueo de sesión, autoguardado cada 90 s y al cerrar, leaderstats.
- **LaunchService**: zonas de lanzamiento, aparición del cohete, cuerda, lanzamiento, huevo por etapas, nacimiento.
- **PetService**: sorteo (rareza, tamaño, variante), inventario, colocar/vender.
- **PlotService**: asigna corrales, suelta los animales en un lugar al azar y cobra el ingreso cada segundo.
- **Corrals** (cliente): hace pasear a los animales de todos los corrales (caminar, saltar, aletear, deslizarse). En su copia suelda los bloques de cada animal a `Root` y a una articulación por pata, y por cuadro mueve sólo esas piezas con `workspace:BulkMoveTo`; si los bloques no las siguen, vuelve a mover pieza por pieza. Anima en cada cuadro hasta 50 studs, 30 veces por segundo hasta 110, 20 hasta 200 (y también los quietos), 8 más lejos y nada después de 360.
- **UpgradeService**: compra de mejoras (panel y puestos del lobby).
- **LobbyService**: pone las estatuas gigantes de mascotas en sus pedestales.
- **Effects** (cliente): efectos de partículas por capas (despegue, estela, caída, huevo que crece, nacimiento). Ver [[Lanzamiento#Efectos]].
- **Lobby** (cliente): hace girar el remolino del portal de la tienda y abre las mejoras o el panel de animales desde el portal y el puesto de venta.

Toda la comunicación usa RemoteEvents en `ReplicatedStorage.Remotes` (ver `src/shared/Net.luau`). El servidor valida todo y limita la frecuencia de cada pedido.

## Herramientas

- [Rojo](https://rojo.space) arma el `.rbxl` desde las carpetas: `rojo build -o build/CoheteMascotas.rbxl`.
- [Lune](https://lune-org.github.io/docs) genera los modelos y corre los tests.
- [selene](https://kampfkarren.github.io/selene/) para el lint.
- [Blender](https://www.blender.org) (como módulo de Python, `bpy`) genera las mallas: `python tools/blender/modelos.py`.

## Verificación

```bash
lune run tools/build-assets      # genera assets/*.rbxm
lune run tools/tests/run         # tests de fórmulas, datos y del cargador de Blender
lune run tools/tests/api_check   # propiedades, enums y servicios contra la API de Roblox
lune run tools/tests/balance     # simulación de progreso
selene src                       # lint
rojo build -o build/CoheteMascotas.rbxl
```

`tools/preview/` tiene un visor 3D web (three.js) que muestra el mapa y los modelos sin abrir Studio.

Relacionado: [[Pendientes]].
