# 🚀 Cohetes y Mascotas (Roblox)

Tirás de la cuerda de un mini cohete con una **barra de timing**: cuanto más arriba la soltás, más lejos vuela. Donde cae aparece un **huevo que puede crecer** (GRANDE, ENORME, GIGANTE, COLOSAL) y de ahí sale un **animal de esa zona**. Los animales van a tu parcela y generan monedas para comprar mejoras y llegar a zonas mejores.

![Lobby](docs/GDD/img/plataformas.jpg)

## Probarlo ya

1. Abrí **`build/CoheteMascotas.rbxl`** con Roblox Studio (doble click o *File → Open*).
2. Apretá **Play** (F5).
3. Caminá hasta una plataforma (franja amarilla, frente al cañón) y apretá **E**.
4. Mantené apretado **click** o **espacio**, soltá cuando la barra esté arriba.

Para probar con varios jugadores: pestaña **Test → Clients and Servers** con 2 jugadores.

### Para que se guarde el progreso

En Studio sin publicar, el juego anda pero **no guarda** (avisa con un cartel). Para guardar:

1. *File → Publish to Roblox*.
2. *Game Settings → Security → Enable Studio Access to API Services* (para probar el guardado en Studio).
3. *Game Settings → Places → Max Players = 8* (hay 8 plataformas y 8 parcelas).

## Qué hay

| | |
|---|---|
| **Lobby** | Piso a cuadros con colinas de bloques, 8 plataformas de lanzamiento, 8 parcelas, carteles de mejoras |
| **Cañón** | 4 zonas en línea recta: Pradera, Bosque, Nieve y Cráter Lunar |
| **Animales** | 28 (7 por zona), 4 rarezas, 5 tamaños, variantes Dorado y Arcoíris |
| **Mejoras** | Cuerda (alcance), Suerte, Huevo Fértil, Parcela |
| **Interfaz** | Monedas, paneles de Animales / Mejoras / Índice, modo lanzamiento, tarjeta del animal |
| **Datos** | Guardado con DataStore, bloqueo de sesión y autoguardado |

El diseño completo está en **`docs/GDD/`** (abrí esa carpeta como *vault* en Obsidian; empezá por `Inicio.md`).

## Herramientas que se usaron

| Herramienta | Qué se hizo |
|---|---|
| **Roblox Studio** | Desde esta sesión en la nube no hay conexión a tu Studio, así que el juego se armó como proyecto [Rojo](https://rojo.space) y se compiló a `build/CoheteMascotas.rbxl` para abrirlo directo. |
| **Obsidian** | Documento de diseño en `docs/GDD/`: 12 notas enlazadas, un lienzo (`Bucle de juego.canvas`) y capturas. |
| **Figma** | Maqueta de la interfaz (lobby, barra de fuerza, huevo, tarjeta del animal, mejoras) con componentes y la paleta del juego: <https://www.figma.com/design/lhTCQy6g8OrZc82moqXCNA> |
| **SFXMint** | Página para escuchar y elegir los 15 efectos de sonido. Ver [`SOUNDS.md`](SOUNDS.md). |
| **Blender** | No estaba conectado. Los modelos (cohete, huevos, 28 animales, decoración) se generan con piezas de Roblox por código (`tools/builders/`), así se pueden editar sin Blender. Si más adelante querés mallas de Blender, se reemplazan en `ReplicatedStorage.Assets` con el mismo nombre. |

## Desarrollo

Herramientas: [Rojo](https://rojo.space) 7, [Lune](https://lune-org.github.io/docs) 0.11 y [selene](https://kampfkarren.github.io/selene/) (opcional).

```bash
lune run tools/build-assets             # genera assets/Map.rbxm y assets/Assets.rbxm
rojo build -o build/CoheteMascotas.rbxl # arma el place
```

Para editar con Studio abierto: `rojo serve` y conectá el plugin de Rojo en Studio.

### Verificación

```bash
lune run tools/tests/run          # 14 tests de fórmulas y datos
lune run tools/tests/api_check    # chequea propiedades, enums y servicios contra la API de Roblox
lune run tools/tests/balance      # simula una partida y muestra cuándo se llega a cada zona
selene src                        # lint
```

`tools/preview/` es un visor 3D web del mapa y los modelos: `lune run tools/preview/export` y después serví la carpeta `tools/preview` con cualquier servidor estático (por ejemplo `npx serve tools/preview`).

### Estructura

```
src/shared/Config/   zonas, animales, rarezas, mejoras, economía, sonidos (todo el balance está acá)
src/server/          DataService, LaunchService, PetService, PlotService, UpgradeService
src/client/          HUD, paneles, barra de timing y cámara (Controllers/Launch.luau), efectos
tools/builders/      generadores del mapa y los modelos (Lune)
assets/              modelos generados (.rbxm)
docs/GDD/            documento de diseño (Obsidian)
```

## Estado

- ✅ Compila, pasa el lint, los tests y el chequeo contra la API de Roblox.
- ⚠️ **Todavía no se probó dentro de Roblox Studio** (no hay Studio en este entorno). Puede haber detalles de cámara, tamaños o tiempos para ajustar en la primera prueba. La lista está en `docs/GDD/Pendientes.md`.
- 🔊 Los sonidos son provisorios (los que trae Roblox) hasta que elijas los de SFXMint.

Inspirado en el género de juegos de "lanzar, abrir huevos y coleccionar". Nombres, modelos, textos e interfaz son propios.
