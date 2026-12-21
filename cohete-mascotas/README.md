# 🚀 Cohetes y Mascotas (Roblox)

Tirás de la cuerda de un mini cohete con una **barra de timing**: cuanto más arriba la soltás, más lejos vuela. Donde cae aparece un **huevo que puede crecer** (GRANDE, ENORME, GIGANTE, COLOSAL) y de ahí sale un **animal de esa zona**. Los animales pasean por tu corral y generan monedas para comprar mejoras y llegar a zonas mejores.

![Lobby](docs/GDD/img/plataformas.jpg)

## Probarlo ya

1. Abrí **`build/CoheteMascotas.rbxl`** con Roblox Studio (doble click o *File → Open*).
2. Apretá **Play** (F5).
3. Caminá hasta un círculo dorado de la franja amarilla, frente al cañón, y entrá: aparece tu cohete y te quedás con la cuerda en la mano.
4. Mantené apretado **click** o **espacio**, soltá cuando la barra esté arriba.

Para probar con varios jugadores: pestaña **Test → Clients and Servers** con 2 jugadores.

### Para que se guarde el progreso

En Studio sin publicar, el juego anda pero **no guarda** (avisa con un cartel). Para guardar:

1. *File → Publish to Roblox*.
2. *Game Settings → Security → Enable Studio Access to API Services* (para probar el guardado en Studio).
3. *Game Settings → Places → Max Players = 8* (hay 8 plataformas y 8 corrales).

## Qué hay

| | |
|---|---|
| **Lobby** | Piso a cuadros con colinas de bloques, 8 plataformas de lanzamiento, 8 corrales con cerco de colores donde los animales pasean, carteles de mejoras |
| **Cañón** | 4 zonas en línea recta: Pradera, Bosque, Nieve y Cráter Lunar |
| **Lanzamiento** | Zonas vacías: al entrar aparece el cohete con animación y lo tirás con la cuerda |
| **Animales** | 28 (7 por zona), 4 rarezas, 5 tamaños, variantes Dorado y Arcoíris. Versión en piezas y versión en mallas de Blender |
| **Mejoras** | Cuerda (alcance), Suerte, Huevo Fértil, Corral |
| **Interfaz** | Estilo 3D: botones con canto y brillo, íconos 3D de los modelos (moneda, cohete, animales, huevos). Monedas, paneles de Animales / Mejoras / Índice, modo lanzamiento, tarjeta del animal |
| **Datos** | Guardado con DataStore, bloqueo de sesión y autoguardado |

El diseño completo está en **`docs/GDD/`** (abrí esa carpeta como *vault* en Obsidian; empezá por `Inicio.md`).

## Herramientas que se usaron

| Herramienta | Qué se hizo |
|---|---|
| **Roblox Studio** | Desde esta sesión en la nube no hay conexión a tu Studio, así que el juego se armó como proyecto [Rojo](https://rojo.space) y se compiló a `build/CoheteMascotas.rbxl` para abrirlo directo. |
| **Obsidian** | Documento de diseño en `docs/GDD/`: 12 notas enlazadas, un lienzo (`Bucle de juego.canvas`) y capturas. |
| **Figma** | <https://www.figma.com/design/lhTCQy6g8OrZc82moqXCNA>. Página "Versión plana (anterior)": la primera maqueta (5 pantallas y componentes). Página "Interfaz 3D": fondos renderizados e íconos 3D subidos para el rediseño. Los componentes y las 6 pantallas nuevas están listos en `tools/figma/pantallas-3d.js` (una sola llamada), pendientes porque el plan Starter de Figma agotó sus 20 llamadas del mes. |
| **SFXMint** | Página para escuchar y elegir los 15 efectos de sonido. Ver [`SOUNDS.md`](SOUNDS.md). |
| **Blender** | Tu Blender conectado no se alcanza desde esta sesión en la nube, así que se usó Blender 5.3 como módulo de Python acá. `tools/blender/modelos.py` genera el cohete, los 4 huevos y los 28 animales (esculpidos con formas fundidas, pintados por vértice, con patas y colas separadas para que caminen) y los exporta a `assets/blender/CoheteMascotas_Modelos.fbx`. Ver [Modelos de Blender](#modelos-de-blender). |

## Desarrollo

Herramientas: [Rojo](https://rojo.space) 7, [Lune](https://lune-org.github.io/docs) 0.11 y [selene](https://kampfkarren.github.io/selene/) (opcional).

```bash
lune run tools/build-assets             # genera assets/Map.rbxm y assets/Assets.rbxm
rojo build -o build/CoheteMascotas.rbxl # arma el place
```

Para editar con Studio abierto: `rojo serve` y conectá el plugin de Rojo en Studio.

### Animales

![Los 28 animales de bloques](docs/GDD/img/animales-bloques.jpg)

Los animales vienen adentro del juego como bloques de plástico con studs: no hay que importar nada. Salen de los mismos diseños de Blender con `tools/blender/voxeles.py` (con el Python que tiene bpy), que escribe `tools/builders/data/voxel_pets.json`; después `lune run tools/build-assets` arma `Assets.rbxm`.

### Modelos de Blender (opcional)

![Animales de la pradera](docs/GDD/img/blender/zona_pradera.png)

Para usar las mallas suaves en lugar de los bloques:

1. En Studio: *Archivo → Importar 3D* → `assets/blender/CoheteMascotas_Modelos.fbx` (sin unir las mallas en una sola y sin marcar *Ignore Vertex Colors*).
2. Mové lo importado a **ServerStorage** y llamalo `BlenderModels`.
3. Play: el servidor reemplaza los animales de bloques por los de Blender (`src/server/Services/BlenderModels.luau`). Si no importás nada, quedan los de bloques.

Para regenerarlos: `pip install bpy scikit-image` y `python tools/blender/modelos.py` (opciones: `--solo pet_zorro`, `--sin-render`, `--muestras 32`). Detalles en `docs/GDD/Modelos 3D (Blender).md`.

### Verificación

```bash
lune run tools/tests/run          # 15 tests de fórmulas, datos y del cargador de Blender
lune run tools/tests/api_check    # chequea propiedades, enums y servicios contra la API de Roblox
lune run tools/tests/balance      # simula una partida y muestra cuándo se llega a cada zona
lune run tools/tests/corrals      # 160 animales paseando 40 s: que caminen, no se encimen y cuánto cuesta por cuadro
lune run tools/tests/effects      # arma los efectos de partículas y revisa destello, orden, oscuros y presupuesto
selene src                        # lint
```

`tools/preview/` es un visor 3D web del mapa y los modelos: `lune run tools/preview/export` y después serví la carpeta `tools/preview` con cualquier servidor estático (por ejemplo `npx serve tools/preview`).

### Estructura

```
src/shared/Config/   zonas, animales, rarezas, mejoras, economía, sonidos (todo el balance está acá)
src/server/          BlenderModels, DataService, LaunchService, LobbyService, PetService, PlotService, UpgradeService
src/client/          HUD, paneles, barra de timing y cámara (Controllers/Launch.luau), efectos
tools/builders/      generadores del mapa y los modelos (Lune)
assets/              modelos generados (.rbxm) y assets/blender/ (FBX y .blend)
tools/blender/       generador de las mallas de Blender (Python + bpy)
docs/GDD/            documento de diseño (Obsidian)
```

## Estado

- ✅ Compila, pasa el lint, los tests y el chequeo contra la API de Roblox.
- ⚠️ **Todavía no se probó dentro de Roblox Studio** (no hay Studio en este entorno). Puede haber detalles de cámara, tamaños o tiempos para ajustar en la primera prueba. La lista está en `docs/GDD/Pendientes.md`.
- 🔊 Los sonidos son provisorios (los que trae Roblox) hasta que elijas los de SFXMint.

Inspirado en el género de juegos de "lanzar, abrir huevos y coleccionar". Nombres, modelos, textos e interfaz son propios.
