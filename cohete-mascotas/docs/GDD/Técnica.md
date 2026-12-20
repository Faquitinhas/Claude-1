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
| `src/server/` | ServerScriptService.Server | Datos guardados, lanzamientos, mascotas, parcelas, mejoras |
| `src/client/` | StarterPlayerScripts.Client | HUD, paneles, barra de timing, cámara, efectos |
| `assets/Map.rbxm` | Workspace.Map | Lobby, plataformas, parcelas y cañón (generado) |
| `assets/Assets.rbxm` | ReplicatedStorage.Assets | Cohete, 4 huevos y 28 animales (generado) |

## Servicios del servidor

- **DataService**: DataStore con bloqueo de sesión, autoguardado cada 90 s y al cerrar, leaderstats.
- **LaunchService**: plataformas, cuerda, lanzamiento, huevo por etapas, nacimiento.
- **PetService**: sorteo (rareza, tamaño, variante), inventario, colocar/vender.
- **PlotService**: asigna parcelas, muestra los animales y cobra el ingreso cada segundo.
- **UpgradeService**: compra de mejoras (panel y carteles).

Toda la comunicación usa RemoteEvents en `ReplicatedStorage.Remotes` (ver `src/shared/Net.luau`). El servidor valida todo y limita la frecuencia de cada pedido.

## Herramientas

- [Rojo](https://rojo.space) arma el `.rbxl` desde las carpetas: `rojo build -o build/CoheteMascotas.rbxl`.
- [Lune](https://lune-org.github.io/docs) genera los modelos y corre los tests.
- [selene](https://kampfkarren.github.io/selene/) para el lint.

## Verificación

```bash
lune run tools/build-assets      # genera assets/*.rbxm
lune run tools/tests/run         # tests de fórmulas y datos
lune run tools/tests/api_check   # propiedades, enums y servicios contra la API de Roblox
lune run tools/tests/balance     # simulación de progreso
selene src                       # lint
rojo build -o build/CoheteMascotas.rbxl
```

`tools/preview/` tiene un visor 3D web (three.js) que muestra el mapa y los modelos sin abrir Studio.

Relacionado: [[Pendientes]].
