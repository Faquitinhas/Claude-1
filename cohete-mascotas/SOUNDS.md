# Sonidos

Los efectos de sonido salen de [SFXMint](https://sfxmint.com), una biblioteca gratuita con licencia **CC0** (dominio público: se pueden usar en juegos comerciales sin atribución).

> **Aviso:** los sonidos de SFXMint están **generados con IA**. Si publicás el juego en una tienda que pide declararlo (por ejemplo Steam o itch.io), indicalo: <https://sfxmint.com/guides/steam-ai-disclosure-sound-effects>. Roblox no lo pide hoy, pero conviene saberlo.

## Elegir los sonidos

Página para escuchar y elegir (vale 24 horas desde el 20/12/2026):
**<https://sfxmint.com/listen/9e46830c53>**

Hay 2 o 3 opciones por evento; la primera es la que recomiendo. Elegí una por evento, apretá **Done** y después **Copy reply for AI** y pegame la respuesta para que actualice el juego. Si la página ya venció, los enlaces de abajo siguen sirviendo.

| Evento en el juego | Clave en `Sounds.luau` | Recomendado | Otras opciones |
|---|---|---|---|
| Tirar de la cuerda | `rope_pull` | [Rope Pull](https://sfxmint.com/sounds/rope-pull) | [parachute-08](https://sfxmint.com/sounds/parachute-08), [telephone-handset-02](https://sfxmint.com/sounds/telephone-handset-02) |
| Despegue | `launch` | [magic-scifi-rocket-17](https://sfxmint.com/sounds/magic-scifi-rocket-17) | [rocket-13](https://sfxmint.com/sounds/magic-scifi-rocket-13), [rocket-14](https://sfxmint.com/sounds/magic-scifi-rocket-14) |
| Motor en vuelo (loop) | `flight` | [jet-engine-02](https://sfxmint.com/sounds/jet-engine-02) | [scifi-engine-hum-01](https://sfxmint.com/sounds/scifi-engine-hum-01), [car-revving-11](https://sfxmint.com/sounds/car-revving-11) |
| El cohete cae | `land` | [artillery-04](https://sfxmint.com/sounds/artillery-04) | [arrow-impact-04](https://sfxmint.com/sounds/arrow-impact-04), [spear-throw-03](https://sfxmint.com/sounds/spear-throw-03) |
| ¡Tirada perfecta! | `perfect` | [feedback-level-up-79](https://sfxmint.com/sounds/feedback-level-up-79) | [feedback-success-48](https://sfxmint.com/sounds/feedback-success-48), [casino-jackpot-chime-06](https://sfxmint.com/sounds/casino-jackpot-chime-06) |
| El huevo tiembla | `egg_tap` | [cartoon-bonk-57](https://sfxmint.com/sounds/cartoon-bonk-57) | [sonar-ping-04](https://sfxmint.com/sounds/sonar-ping-04) |
| El huevo crece | `egg_max` | [magic-buff-04](https://sfxmint.com/sounds/magic-buff-04) | — |
| El huevo se rompe | `egg_crack` | [egg-crack-04](https://sfxmint.com/sounds/egg-crack-04) | [egg-crack-01](https://sfxmint.com/sounds/egg-crack-01), [egg-crack-02](https://sfxmint.com/sounds/egg-crack-02) |
| Sale el animal | `hatch` | [magic-sparkle-11](https://sfxmint.com/sounds/magic-sparkle-11) | [magic-sparkle-10](https://sfxmint.com/sounds/magic-sparkle-10), [magic-sparkle-12](https://sfxmint.com/sounds/magic-sparkle-12) |
| Animal raro / zona nueva | `rare`, `unlock` | [trumpet-fanfare-04](https://sfxmint.com/sounds/trumpet-fanfare-04) | [feedback-level-up-71](https://sfxmint.com/sounds/feedback-level-up-71), [feedback-success-03](https://sfxmint.com/sounds/feedback-success-03) |
| Monedas | `coins` | [retro-game-coin-52](https://sfxmint.com/sounds/retro-game-coin-52) | [ready-coin-04](https://sfxmint.com/sounds/ready-coin-04), [coin-dropped-on-wooden-table-01](https://sfxmint.com/sounds/coin-dropped-on-wooden-table-01) |
| Comprar mejora | `purchase` | [feedback-success-76](https://sfxmint.com/sounds/feedback-success-76) | [ui-chime-96](https://sfxmint.com/sounds/ui-chime-96), [ready-success-04](https://sfxmint.com/sounds/ready-success-04) |
| No alcanza la plata | `error` | [game-save-03](https://sfxmint.com/sounds/game-save-03) | [ui-pop-74](https://sfxmint.com/sounds/ui-pop-74) |
| Click de botón | `ui_click` | [ui-pop-75](https://sfxmint.com/sounds/ui-pop-75) | [ready-pop-01](https://sfxmint.com/sounds/ready-pop-01), [ui-element-appear-02](https://sfxmint.com/sounds/ui-element-appear-02) |
| Abrir panel | `ui_open` | [ui-element-appear-04](https://sfxmint.com/sounds/ui-element-appear-04) | [game-pause-07](https://sfxmint.com/sounds/game-pause-07), [ui-modal-31](https://sfxmint.com/sounds/ui-modal-31) |
| Música del lobby | `music_lobby` | *pendiente* | La búsqueda no encontró una pista en loop que encaje; se puede buscar otra o dejarla vacía. |

## Ponerlos en Roblox

Roblox no reproduce archivos de una web: cada sonido tiene que estar subido a tu cuenta.

1. Descargá el archivo elegido (botón *Download* en la página del sonido; sin cuenta hay un límite diario).
2. Guardalo en `assets/sounds/` con el nombre de la clave (por ejemplo `assets/sounds/launch.mp3`).
3. En Roblox Studio: **Ventana → Asset Manager → Bulk Import** (o Creator Hub → Development Items → Audio) y subí los archivos.
4. Copiá el id de cada audio y pegalo en `src/shared/Config/Sounds.luau`, por ejemplo `launch = { id = "rbxassetid://1234567890", volume = 0.8 }`.

Mientras tanto el juego usa sonidos que vienen con Roblox (`rbxasset://sounds/...`) para que no quede mudo.
