# Lo Raro ⛏️

Trivia diaria con temática de mina: **7 preguntas abiertas por día, 20 segundos cada una**.
Cualquier respuesta correcta suma, pero **cuanta menos gente haya dicho lo mismo, más hondo cavás**: lo obvio da
10 puntos y lo rarísimo 100. Cada punto son 10 metros. El máximo es 700 puntos: 7.000 metros, siete «¡Lo Raro!»
seguidos. En la mina, en cambio, la diferencia se exagera a propósito: lo obvio apenas mueve el taladro y un
«¡Lo Raro!» es una **caída libre** de pantalla y media.

Si lo que escribís no está en la lista, te avisa y **podés seguir probando** hasta que se apague la mecha, pero
**cada error te quema 3 segundos**. Si le erraste por poco, pregunta **«¿Quisiste decir…?»** (eso no quema). Y tiene
sonido, que se apaga con el parlante del encabezado.

- Una excavación por día y por persona. Todos juegan las mismas preguntas, que cambian a las 00:00 de Montevideo.
- Se juega sin login: un id anónimo firmado, guardado en una cookie y en `localStorage`.
- **Cuentas y rankings** (`/cuenta`, `/ranking`): cuenta opcional con nombre y contraseña (sin mail) para aparecer en
  los rankings del día, de la semana, histórico y de rachas (sección 10). Necesitan base de datos.
- La validación y el puntaje se calculan **siempre en el servidor**. Las respuestas válidas nunca viajan al navegador antes de jugar.
- Extras: racha de días seguidos, modo práctica con días anteriores, efectos de sonido (sintetizados con Web Audio,
  sin archivos) y un panel `/admin` para cargar preguntas.
- **Modo ilimitado** (`/ilimitado`): partidas sin límite con preguntas al azar de todo el banco. Se prueba gratis 2 días
  y se desbloquea para siempre con un **pago único de US$ 2 por PayPal** (sección 9). Las partidas ilimitadas se
  juegan en el servidor y **suman a los rankings** de la semana y el histórico, y tienen su propio ranking.

> El nombre es provisorio. Se cambia en un solo lugar: `GAME.name` en [`src/config.ts`](src/config.ts).

---

## Índice

1. [Correrlo en tu compu](#1-correrlo-en-tu-compu)
2. [Base de datos: Neon o Supabase](#2-base-de-datos-neon-o-supabase)
3. [Variables de entorno](#3-variables-de-entorno)
4. [Publicarlo en Vercel](#4-publicarlo-en-vercel)
5. [Cómo se calcula la rareza (umbrales)](#5-cómo-se-calcula-la-rareza-umbrales)
6. [Cómo se validan las respuestas](#6-cómo-se-validan-las-respuestas)
7. [El banco de preguntas](#7-el-banco-de-preguntas)
8. [Panel admin](#8-panel-admin)
9. [Modo ilimitado y pagos con PayPal](#9-modo-ilimitado-y-pagos-con-paypal)
10. [Cuentas y rankings](#10-cuentas-y-rankings)
11. [Seguridad y anti-trampa](#11-seguridad-y-anti-trampa)
12. [Estructura del proyecto](#12-estructura-del-proyecto)

---

## 1. Correrlo en tu compu

Necesitás **Node.js 20.9 o más nuevo**.

```bash
cd lo-raro
npm install
npm run dev
```

Abrí <http://localhost:3000>. **No hace falta base de datos**: sin `DATABASE_URL`, en desarrollo se usa una base en
memoria que se borra cada vez que reiniciás el servidor. Para probar varias veces el mismo día, abrí una ventana de
incógnito (es otro jugador) o reiniciá `npm run dev`.

Para prender el panel admin en local, creá `lo-raro/.env.local` con:

```bash
ADMIN_PASSWORD=una-clave-de-prueba
```

Comandos útiles:

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Tests (normalización, fuzzy matching, niveles, banco, flujo completo del juego) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run build && npm start` | Build de producción local |
| `npm run bank:build` | Regenera el banco de preguntas desde `scripts/bank-src/` |
| `npm run db:migrate` | Crea las tablas en la base de `DATABASE_URL` |

Para correr los tests también contra Postgres, apuntá `TEST_DATABASE_URL` a una **base de prueba** (se vacía antes de
cada test):

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/loraro_test npm test
```

---

## 2. Base de datos: Neon o Supabase

El juego usa Postgres "pelado" con el driver [`postgres`](https://github.com/porsager/postgres), así que anda con
cualquier Postgres. **Las tablas se crean solas**: la primera vez que el servidor se conecta, se fija si están y, si
falta alguna, aplica [`db/schema.sql`](db/schema.sql) (con un candado, para que dos instancias no lo hagan a la vez).
No hace falta correr SQL a mano. Después se fija si los puntajes guardados están calculados con los puntos por nivel
de `src/config.ts` y, si no, los recalcula (una sola vez).

La app lee la conexión de `DATABASE_URL` y, si no está, de `POSTGRES_URL`. Así funciona directo con lo que inyectan
las integraciones de Vercel.

### Sin base: el juego igual anda

Si publicás sin base, el juego funciona en **modo sin base**:

- La partida de cada jugador viaja en una **cookie cifrada** (AES-256-GCM con una clave sacada de `APP_SECRET`). El
  jugador no la puede leer ni tocar: si la modifica, se descarta. El servidor sigue validando y puntuando todo.
- Aunque Vercel reinicie o cambie de servidor en medio de la partida, el jugador sigue donde estaba.
- La **rareza** usa la estimación de arranque (sección 5) más lo que ve cada servidor mientras está prendido: no se
  cuenta entre todos. Por eso los resultados dicen «Rareza estimada».
- Lo que no se puede: **cuentas y rankings** (no hay dónde guardarlos: se muestran como «muy pronto»), guardar días
  desde el panel admin (se perderían) y que las estadísticas sean de todos los jugadores. Para eso, conectá una base:
  el cambio es automático, sin tocar código.

### Opción A (la más corta): Neon desde Vercel

1. En el proyecto de Vercel andá a **Storage → Create Database → Neon** (Serverless Postgres).
2. Región: **São Paulo (gru1)** si aparece; si no, la más cercana. Plan gratis.
3. Conectala al proyecto marcando **Production** y **Preview**. Vercel carga solo `DATABASE_URL` (y otras más).
4. **Redeploy** del último deploy para que tome la variable. Listo.

### Opción B: Supabase

1. **Creá el proyecto.** Entrá a <https://supabase.com>, creá una cuenta y tocá **New project**.
   - *Region*: **South America (São Paulo)**.
   - *Database password*: generá una y **guardala**, la vas a necesitar en el paso 2.
2. **Copiá la cadena de conexión.** Arriba de todo tocá **Connect**, elegí **Transaction pooler** y copiá la URI.
   Es algo así:
   ```
   postgresql://postgres.abcdefghijk:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres
   ```
   Cambiá `[YOUR-PASSWORD]` por la contraseña del paso 1. Fijate que el puerto sea **6543** (el del pooler en modo
   transacción, el indicado para Vercel).
3. **Usala como `DATABASE_URL`** en Vercel (ver la sección 4) o en tu `.env.local` si querés usar Supabase en local.
   (También sirve la integración de Supabase del Marketplace de Vercel: carga `POSTGRES_URL`, que la app toma sola.)

Sobre la seguridad: las tablas tienen **Row Level Security activado y sin políticas**. La API pública de Supabase (la
*anon key*) no puede leer ni escribir nada. Solo entra el servidor del juego, con la conexión directa.
**No hace falta usar ninguna API key de Supabase.**

**Crear las tablas a mano (opcional).** Si preferís no darle ese permiso a la app, poné `DATABASE_AUTO_SCHEMA=0` y
corré el esquema vos: pegá [`db/schema.sql`](db/schema.sql) en el SQL Editor de tu base, o
`DATABASE_URL=... npm run db:migrate`. Se puede correr más de una vez sin romper nada.

---

## 3. Variables de entorno

Hay un ejemplo en [`.env.example`](.env.example).

| Variable | ¿Obligatoria? | Para qué |
| --- | --- | --- |
| `DATABASE_URL` | Sí, en producción | Conexión a Postgres. Sin base no hay cuentas ni rankings (Neon, o Supabase con el pooler en el puerto 6543). Si no está, se usa `POSTGRES_URL`. Los parámetros que Postgres no entiende (`channel_binding`, `supa`, …) se sacan solos. |
| `APP_SECRET` | Sí, en producción | Firma el id anónimo del jugador, las sesiones (de las cuentas y del admin) y hashea las IPs. Mínimo 16 caracteres al azar: `openssl rand -base64 32`. **Si la cambiás, todos los jugadores pasan a ser jugadores nuevos, se cierran todas las sesiones (las cuentas siguen: se vuelve a entrar) y los pases del modo ilimitado dejan de valer** (quien pagó lo recupera con su número de transacción o entrando a su cuenta). |
| `ADMIN_PASSWORD` | No | Contraseña de `/admin` (mínimo 8 caracteres). Sin ella, el panel está apagado. |
| `NEXT_PUBLIC_SITE_URL` | Recomendada | URL pública, por ejemplo `https://lo-raro.vercel.app`. Sale en el texto para compartir y en las imágenes para redes. |
| `DATABASE_POOL_MAX` | No | Conexiones por instancia (por defecto 5). |
| `DATABASE_AUTO_SCHEMA` | No | `0` apaga la creación automática de tablas (ver la sección 2). |
| `PAYPAL_CLIENT_ID` | Para cobrar | Client ID de la app de PayPal (ver la sección 9). Sin esta y la siguiente, no aparece el botón de pagar. |
| `PAYPAL_CLIENT_SECRET` | Para cobrar | Secret de la app de PayPal. Marcala como *Sensitive* en Vercel. |
| `PAYPAL_ENV` | No | `live` (cobra de verdad; es lo que se usa en producción si no ponés nada) o `sandbox` (pruebas). En desarrollo, `fake` usa un PayPal de mentira. |
| `CUENTAS_ILIMITADAS` | No | Nombres de cuentas con el modo ilimitado de regalo, separados por coma (por ejemplo `faquitinhas`). Ver la sección 10. |
| `ALLOW_MEMORY_STORE` | No | Solo para pruebas: `1` deja correr el build de producción con todo en memoria (sin cookie de partida) y sin `APP_SECRET`. **No usar en Vercel.** |

---

## 4. Publicarlo en Vercel

1. Subí el repo a GitHub (este proyecto vive en la carpeta `lo-raro/` del repo).
2. En <https://vercel.com> tocá **Add New… → Project** e importá el repo.
3. En la configuración del proyecto:
   - **Root Directory**: `lo-raro` (importante: en la raíz del repo hay otra app).
   - **Framework Preset**: Next.js (lo detecta solo). Build y output quedan por defecto.
4. En **Environment Variables** cargá `APP_SECRET`, `ADMIN_PASSWORD` y `NEXT_PUBLIC_SITE_URL` (ver la sección 3).
   Si usás Supabase a mano, también `DATABASE_URL`.
5. Tocá **Deploy**.
6. **Conectá la base**: **Storage → Create Database → Neon** (sección 2, opción A) y después **Redeploy**. Sin base el
   juego igual anda, en modo sin base (sección 2), con la rareza estimada.
7. Recomendado: en **Settings → Functions → Function Region** elegí **São Paulo (gru1)**, la misma zona que la base.
   Cada respuesta va a tardar menos.
8. Probalo: jugá una partida, entrá a `/admin` con tu contraseña y mirá que el calendario muestre la partida.

**Fecha de lanzamiento.** El día de `RULES.launchDate` en `src/config.ts` es la *Excavación #1* y usa el set 1 del
banco, que arranca con la pregunta de la mina. Cambiala al día en que lanzás de verdad.

Cada `git push` a la rama principal vuelve a publicar solo. Si cambiás variables de entorno, hacé **Redeploy**.

---

## 5. Cómo se calcula la rareza (umbrales)

La rareza de una respuesta es **el porcentaje de jugadores del día que dieron esa misma respuesta** para esa pregunta.

| Nivel | La dio… | Puntos | Metros | Emoji al compartir |
| --- | --- | ---: | ---: | :---: |
| Puro barro | 20 % o más | 10 | 100 m | 🟫 |
| Piedra nomás | 10 % – 20 % | 15 | 150 m | ⬜ |
| ¡Algo brilla! | 4 % – 10 % | 30 | 300 m | 🟧 |
| ¡Cristal! | 1 % – 4 % | 60 | 600 m | 🟦 |
| ¡Oro! | 0,2 % – 1 % | 85 | 850 m | 🟨 |
| ¡Lo Raro! | menos de 0,2 % | 100 | 1.000 m | 🟪 |
| Pozo seco | inválida, vacía o tarde | 0 | 0 m | ⬛ |

Los nombres son lo que grita el capataz cuando ve lo que sacaste. El último lleva el nombre del juego: si cambiás
`GAME.name`, cambia solo.

**La animación no es proporcional a los metros.** Cada nivel cae mucho más que el anterior
([`src/lib/dive.ts`](src/lib/dive.ts), `DIVE_VH`): un «Puro barro» baja la escena 2 % de la pantalla y un
«¡Lo Raro!» 150 %, aunque en metros sea solo 10 veces más. Desde «¡Algo brilla!» hay líneas de velocidad, piedras que
pasan para arriba, visión de túnel y viento; desde «¡Cristal!» la llegada es un golpe que sacude la pantalla (y el
panel), con un fogonazo del color del nivel. Por eso la regla y los carteles de los estratos no dicen metros: los
metros de verdad los cuenta el marcador.

Si cambiás los puntos por nivel, los puntajes ya guardados se recalculan solos a partir del nivel de cada respuesta
(la escala con la que están calculados queda anotada en la tabla `app_meta`), así los rankings no mezclan escalas.

Los intervalos incluyen el límite de abajo: con exactamente 10 % es Piedra nomás y con 9,9 % es ¡Algo brilla!. En
pantalla los porcentajes se **truncan**, así nunca se muestra un número que parezca de otro nivel.

**Arranque en frío.** Con pocos jugadores, contar no sirve: el primero del día tendría siempre "100 %". Por eso cada
respuesta del banco trae una **popularidad estimada** (`pop`, de 0 a 100) que se mezcla con los datos reales:

```
rareza = (veces_que_la_dieron + K × pop/100) / (jugadores + K)        K = 25
```

- `veces_que_la_dieron` y `jugadores` se cuentan **antes** de tu respuesta (solo los que ya respondieron esa pregunta).
- Con 0 jugadores manda la estimación. Con 25 jugadores pesan igual. Con 250, los datos reales pesan más del 90 %.
- **El puntaje queda fijo al responder.** Aunque más tarde mucha gente diga lo mismo, no te lo cambian.
- En los resultados se ven las dos cosas: la rareza con la que se calculó tu puntaje y cuántos la dieron hasta ahora.
- Mientras jugaron menos de K personas, el juego lo dice: «Rareza estimada: todavía jugó poca gente hoy».

**Nivel de arranque.** Así, antes de que juegue nadie, cada respuesta ya tiene un nivel. Sale de su puesto en la lista
(las listas van de la más común a la más rara), repartido **por proporción de la lista** (`START_LADDERS` en
[`src/config.ts`](src/config.ts)):

| Puesto | Arranca en | Popularidad estimada |
| --- | --- | --- |
| 1.º | Puro barro | 30 % |
| 2.º | Piedra nomás | 16 % |
| el 10 % que sigue | ¡Algo brilla! | 9,5 % a 4 % |
| hasta el 42 % del resto | ¡Cristal! | 4 % a 1 % |
| hasta el 86 % del resto | ¡Oro! | 1 % a 0,2 % |
| el 14 % del final | ¡Lo Raro! | menos de 0,2 % |

Entre ancla y ancla la popularidad baja pareja (en escala logarítmica), y el reparto es el mismo en una lista de 40 que
en una de 400: el puesto 20 de una lista larga sigue siendo «¡Algo brilla!», no «¡Lo Raro!». Así no alcanza con evitar
la respuesta obvia: **«¡Lo Raro!» es solo la punta más escondida de cada lista**. En todo el banco arrancan así:
~1 % Puro barro y Piedra nomás, ~10 % ¡Algo brilla!, ~32 % ¡Cristal!, ~43 % ¡Oro! y ~14 % ¡Lo Raro!. La popularidad
es una estimación por respuesta, no un reparto: en las listas largas la suma pasa del 100 %.

Para preguntas donde ninguna respuesta se lleva todo (colores, útiles, cosas del baño) hay una escalera `plana`, en la
que los tres primeros arrancan en Piedra nomás, y una `dispersa` para las de «cualquier cosa sirve» (un número del 1
al 100), donde nadie pasa del 10 %. Cualquier respuesta se puede fijar a mano con un número o un nivel (ver la
sección 7). Si el `total` de la pregunta es menor que 88, los primeros puestos arrancan un poco más abajo.

Todo esto (umbrales, puntos, K, escaleras, metros por punto, segundos por pregunta y los segundos que quema cada
error, `RULES.missPenaltySec`) se configura en [`src/config.ts`](src/config.ts). Si cambiás umbrales o escaleras,
corré `npm run bank:build` para recalcular el banco.

---

## 6. Cómo se validan las respuestas

Cada pregunta tiene una **lista cerrada** de respuestas válidas, cada una con sus **alias** (sinónimos, siglas,
nombres en otro idioma). Lo que escribe el jugador se compara así (ver [`src/lib/match.ts`](src/lib/match.ts)):

1. **Normalización**: minúsculas, sin tildes, sin signos y sin espacios de más. `&` → `y`, y `+` y `#` se convierten
   en palabras para que «C», «C++» y «C#» no sean lo mismo.
2. **Coincidencia exacta** con el texto o algún alias, también sin artículo inicial («El Cairo» = «Cairo») y sin
   espacios («Nueva York» = «nuevayork»).
3. **Errores de tipeo** (distancia de Damerau-Levenshtein, contando la trasposición de dos letras vecinas como un error):
   - hasta 4 letras: tiene que ser exacta;
   - de 5 a 9 letras: se perdona 1 error;
   - 10 letras o más: se perdonan 2.
4. **Sin confusiones**:
   - si la respuesta queda igual de cerca de dos opciones válidas, se rechaza;
   - los números tienen que coincidir («Apolo 13» no es «Apolo 11»);
   - cada pregunta puede tener **señuelos**: respuestas inválidas muy parecidas a una válida que nunca se aceptan
     (por ejemplo «Austria» en una pregunta donde vale «Australia»).
5. **Cualquier cosa no cuenta.** Lo que no está en la lista vale 0, y la tolerancia es para errores de tipeo, no para
   cambiar de palabra (ver [`src/lib/known-words.ts`](src/lib/known-words.ts)):
   - una **palabra real distinta** no se «corrige» hacia una respuesta: «perro» no es «Cerro» mal escrito, «tierra»
     no es «Sierra», «nada» no es «Nadal». Cuenta como palabra real cualquiera que aparezca en las ~39.700 respuestas
     de la lista principal o en una lista de palabras comunes, muletillas y nombres. Sí se aceptan el plural o singular
     («tijeras» → Tijera) y la letra doble («pero» → Perro);
   - si una palabra de la respuesta coincide tal cual, el error en la otra se perdona («puerro vallarta» → Puerto
     Vallarta);
   - partir en más palabras no es un error de tipeo («me rindo» no es «Merino»);
   - los alias que son pura palabra de relleno («la», «un») no valen solos.
6. **Las respuestas del fondo** (ver abajo) son más estrictas: hasta 9 letras tienen que estar bien escritas y desde
   10 se perdona un solo error; si empatan con una de la lista principal, gana la principal; y sin su artículo no
   valen si lo que queda es una palabra común sola («cruz» no es el pueblo La Cruz).

### Las respuestas del fondo

Además de la lista principal, armada a mano, muchas preguntas tienen un **fondo**: respuestas correctas pero muy poco
conocidas, sacadas en bloque de datos abiertos (pueblos y arroyos, especies, personas, obras). Sirven para que lo
raro de verdad no quede afuera: si alguien escribe un pueblo de 1.200 habitantes del interior de Chile o un ave de
Nueva Guinea, vale.

- Arrancan todas en **¡Lo Raro!** (popularidad estimada de 0,08 % a 0,02 %, de la más a la menos conocida) y nunca
  pasan delante de las de la lista principal.
- No cuentan como «palabras reales» para el filtro de cualquier cosa, y al final de la pregunta, en «lo que nadie
  dijo», se muestran primero las de la lista principal.
- En el JSON llevan `"fondo": true`; en el editor del admin, una cuarta columna `| fondo`.

### Qué pasa con cada intento

La pregunta no se cierra con la primera respuesta. El servidor decide en cada intento
([`src/server/game.ts`](src/server/game.ts), función `decide`):

| Lo que mandaste | Con la mecha prendida | Cuando se apaga |
| --- | --- | --- |
| Coincidencia exacta, plural o letra doble | Vale y cavás | Vale |
| Error de tipeo (1 o 2 letras) | No cierra: contesta «¿Quisiste decir «X»?» y el jugador confirma o sigue | Vale sin preguntar |
| Algo que no está en la lista | No cierra: «no está en la lista, probá con otra» | 0 |
| Vacío | No cierra | 0 |
| «Pasar» | 0 y sigue | — |

Los intentos fallidos no restan y quedan anotados como **rechazados** en las estadísticas del admin. La sugerencia
solo muestra la respuesta a la que ya te habías acercado escribiendo, nunca otras de la lista. El límite de pedidos
(`RATE_LIMITS.answer`) da para unos 90 intentos por minuto.

Los tests de [`tests/bank.test.ts`](tests/bank.test.ts) comprueban, para las 210 preguntas, que cada respuesta y cada
alias se reconocen como sí mismos, que ningún señuelo se acepta, que el texto sin sentido («asdf», «no sé», «jajaja»,
«cualquier cosa») no vale en ninguna, que ninguna palabra real se «corrige» hacia otra respuesta y que más del 98,5 %
de los errores de tipeo comunes se siguen aceptando.

---

## 7. El banco de preguntas

- **30 días × 7 preguntas = 210 preguntas** y unas 144.500 respuestas válidas: unas 39.700 de la lista principal
  (mínimo 30 por pregunta) y unas 104.800 del fondo (ver la sección 6).
- 11 categorías: Geografía, Uruguay, Deportes, Música, Cine y TV, Comida, Naturaleza, Ciencia, Historia, Cultura y
  Cosas. Nunca se repite categoría en un mismo día.
- **El banco se repite en ciclo**: el día 31 vuelve el set 1. Los días cargados desde el admin tienen prioridad.
- Las popularidades (`pop`), y con ellas el nivel de arranque, son **estimaciones** que salen del orden de las
  respuestas, de la más común a la más rara. Con jugadores reales se van corrigiendo solas (ver la sección 5).

Los JSON que usa el juego están en `src/data/bank/set-XX.json` y se generan desde fuentes en texto plano, más fáciles
de editar, en [`scripts/bank-src/`](scripts/bank-src):

```text
== Geografía                                    ← categoría de las preguntas que siguen
? paises-africa | Nombrá un país de África | total=90 | day=1
Egipto                                          ← una respuesta por línea, de la MÁS COMÚN a la MÁS RARA
Sudáfrica | Sudafrica, RSA                      ← alias separados por coma
Nigeria =9                                      ← "=9" fija la popularidad estimada en 9 %
Marruecos =piedra                               ← o fija el nivel de arranque (barro, piedra, brilla, cristal, oro, raro)
~ Australia, Austria                            ← señuelos
```

Opciones de cada pregunta: `total=` (porcentaje esperado de respuestas válidas; por defecto 88), `arranque=` (la
escalera de arranque: `normal`, `plana` o `dispersa`; ver la sección 5), `day=` (fija la pregunta en ese día), y
`strip=` / `prefix=` (agregan alias quitando o agregando prefijos como «Río», «Playa» o «Queso»).

Después de editar, corré `npm run bank:build`. El generador avisa si dos respuestas chocan, si falta alguna o si una
pregunta tiene menos de 30 respuestas, y reparte las preguntas en los 30 días.

### El fondo: `scripts/bank-src/fondo/*.txt`

Las respuestas del fondo van en archivos aparte, con el mismo formato de respuesta por línea:

```text
% nombres-oficiales                             ← (opcional) nombres oficiales: ver abajo
@ ciudades-francia                              ← a qué pregunta se suman
Fécamp                                          ← de la más conocida a la más rara
Saint-Jean-de-Luz | San Juan de Luz             ← alias, como siempre
= Ratisbona | Regensburg                        ← "=": alias nuevos para una de la lista principal
```

El generador las agrega al final de cada pregunta y descarta solo las que:

- chocan con una forma de la lista principal o con un señuelo;
- quedan a un error de tipeo de una de la lista principal (si no, «Billie Eillish», mal escrito en algún dato
  abierto, le ganaría a Billie Eilish mal tipeado). Los archivos con `% nombres-oficiales` (los de GeoNames y
  el de la NBA) se salvan de esta regla: ahí «Tustin» es un pueblo de verdad y no «Austin» mal escrito. Tampoco cuenta como parecido
  un número distinto: «Ramsés I» no es «Ramsés II» mal escrito;
- son una palabra común sola o el nombre de un lugar conocido, en las que no vienen de nombres oficiales (una banda
  llamada «Buenos Aires» no tiene que dar ¡Lo Raro! al que escribe eso);
- son lo que escribe el que tantea, vengan de donde vengan: un artículo solo («El», el dios semítico), un número
  solo, una letra repetida («XXXX») o una sigla de tres letras o menos sin vocales («RM»).

Los archivos del fondo se generaron con scripts que consultan las fuentes de abajo, eligen qué entra (por población,
por tipo de cosa, por ocupación) y ordenan de lo más conocido a lo menos conocido (por población o por en cuántas
Wikipedias hay un artículo). Esos scripts no son parte del juego: para agregar o sacar algo, se edita el `.txt` a
mano y se vuelve a correr `npm run bank:build`.

### Fuentes y licencias del fondo

| Fuente | Qué aporta | Licencia |
| --- | --- | --- |
| [GeoNames](https://www.geonames.org/) | Ciudades, pueblos y localidades; ríos, arroyos y lagunas de Uruguay | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Wikidata](https://www.wikidata.org/) | Personas (jugadores de la NBA, pilotos de F1, artistas…), especies, cosas, obras y personajes; nombres en español | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

Los datos de GeoNames se usan bajo CC BY 4.0, con la atribución que pide la licencia. Esa atribución está acá y en la
página «Cómo se juega».

Formato del JSON, por si querés armar días a mano e importarlos en el admin:

```json
{
  "id": "set-01",
  "questions": [
    {
      "id": "paises-africa",
      "prompt": "Nombrá un país de África",
      "category": "Geografía",
      "answers": [
        { "id": "egipto", "text": "Egipto", "pop": 21.5 },
        { "id": "sudafrica", "text": "Sudáfrica", "aliases": ["RSA"], "pop": 9.8 }
      ],
      "decoys": ["Australia"]
    }
  ]
}
```

---

## 8. Panel admin

En `/admin`, con la contraseña de `ADMIN_PASSWORD`:

- **Calendario**: la última semana y los próximos 30 días, con el origen de las preguntas (banco o personalizado) y
  cuántos jugaron.
- **Editor**: cargás las 7 preguntas de un día. Va una respuesta por línea, con el formato
  `Texto | alias, alias | popularidad`. La popularidad puede ser un número o un nivel (`piedra`, `oro`…); si la dejás
  vacía, sale del puesto con la escalera de arranque. Debajo de cada pregunta se ve con qué nivel arranca cada
  respuesta. Podés partir de un set del banco, importar o exportar JSON y volver al banco. Pide mínimo 10 respuestas
  por pregunta (se recomiendan 30 o más).
- **Estadísticas**: las respuestas más dadas y las **rechazadas** más comunes, para descubrir respuestas correctas que
  faltaban en la lista.
- **Cuentas**: buscar cuentas por nombre y **ocultarlas** de los rankings (nombres feos, puntajes sospechosos). Una
  cuenta oculta sigue jugando, pero no aparece en ningún ranking.

No se pueden editar días pasados, ni el día de hoy si alguien ya empezó a jugar, porque se romperían los puntajes.

---

## 9. Modo ilimitado y pagos con PayPal

En `/ilimitado` se juega todo lo que uno quiera: cada partida son 7 preguntas al azar de todo el banco, una por
categoría, con las mismas reglas (mecha, reintentos, «¿Quisiste decir…?», niveles). Nunca salen las preguntas del día,
así nadie ve antes sus respuestas, y se evitan las que el jugador vio hace poco. Como no hay «gente del día» con quien
compararse, la rareza es la **estimada** (la del arranque en frío). No cuenta para la racha ni para el juego diario.

**La partida vive en el servidor**, igual que la del día ([`src/server/unlimited.ts`](src/server/unlimited.ts), tabla
`unlimited_rounds`): `POST /api/ilimitado` la crea con sus 7 preguntas, `POST /api/ilimitado/next` entrega la
siguiente (recién ahí arranca su reloj, en el servidor) y `POST /api/ilimitado/answer` valida y suma. El navegador
nunca ve la pregunta siguiente antes de tiempo ni las respuestas válidas, y no puede tocar el puntaje ni el tiempo.
Por eso las partidas ilimitadas **cuentan para los rankings** (sección 10). El récord y la cantidad de partidas salen
de la base (y se recuerdan también en el navegador). Sin base de datos, la partida va sellada en una cookie cifrada
(`lr_round`) y no hay rankings.

**Acceso** (precio, horas de prueba y preguntas por partida en `UNLIMITED`, [`src/config.ts`](src/config.ts)):

- **Prueba gratis de 48 horas** con un botón, sin tarjeta ni datos. Una por navegador, y como mucho 3 por IP cada 30
  días (`RATE_LIMITS.trialPerIp`).
- **Pago único de US$ 2** con PayPal (cuenta PayPal o tarjeta). Desbloquea para siempre.
- El acceso es un **pase firmado** por el servidor ([`src/server/pro.ts`](src/server/pro.ts)) que se guarda en una
  cookie y en `localStorage`. Nadie puede fabricarse uno pago ni correr la fecha de la prueba.
- **Recuperar la compra** en otro celular o compu: con el **número de transacción** de PayPal (sale en pantalla al
  pagar y en el mail de PayPal). El servidor se lo pregunta a PayPal antes de desbloquear. Un mismo pago desbloquea
  hasta 6 navegadores cada 30 días (`RATE_LIMITS.unlockPerPayment`).

**Cómo se cobra** ([`src/server/paypal.ts`](src/server/paypal.ts), API REST de órdenes v2, sin SDK ni scripts de
PayPal en la página):

1. «Desbloquear» crea una orden de US$ 2 en el servidor y manda al jugador a PayPal.
2. PayPal lo devuelve a `/ilimitado?pago=ok&token=<orden>`. Recién ahí el servidor **cobra** la orden y desbloquea,
   solo si PayPal responde `COMPLETED` por US$ 2. Si el jugador cierra la pestaña antes de volver, la orden queda sin
   cobrar: nunca se cobra sin desbloquear. Reintentar no cobra dos veces (`PayPal-Request-Id` fijo por orden).
3. Si PayPal deja el pago «en revisión», no se desbloquea todavía. Cuando se acredita, el jugador desbloquea con su
   número de transacción.

### Conectar tu cuenta de PayPal (una sola vez)

Sin estas claves la prueba gratis funciona igual, pero en vez del botón de pagar dice «se habilitan muy pronto».

1. Necesitás una cuenta **PayPal Business** (se crea gratis en paypal.com, o se convierte la personal).
2. Entrá a [developer.paypal.com](https://developer.paypal.com) con esa cuenta → **Apps & Credentials** → pestaña
   **Live** → **Create App** (tipo *Merchant*). Copiá el **Client ID** y el **Secret**.
3. En Vercel: proyecto → **Settings → Environment Variables**, agregá `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`
   (marcala como *Sensitive*) y `PAYPAL_ENV` = `live`, para Production.
4. **Redeploy** del último deploy (Deployments → ⋯ → Redeploy) para que tome las variables.

Para probar sin plata de verdad: usá las claves de la pestaña **Sandbox**, `PAYPAL_ENV=sandbox`, y pagá con una de las
cuentas de prueba que te da PayPal (Testing Tools → Sandbox Accounts). En tu compu, `PAYPAL_ENV=fake npm run dev` usa
un PayPal de mentira que no necesita claves; en producción esa opción no existe.

> Ojo con `APP_SECRET`: si la cambiás, los pases dejan de valer y quien pagó tiene que recuperar la compra con su
> número de transacción (se hace en un minuto, pero mejor no cambiarla).

---

## 10. Cuentas y rankings

Jugar no pide cuenta. La cuenta es opcional y sirve para dos cosas: **aparecer en los rankings** y **jugar desde
varios dispositivos** (las partidas y el modo ilimitado siguen a la cuenta). **Necesita base de datos**: sin base, la
página de cuenta y el ranking dicen «muy pronto» y el juego anda igual.

**La cuenta** (`/cuenta`):

- Solo **nombre de minero** (3 a 16 letras, números, `_`, `.` o `-`) y **contraseña** (8 o más caracteres). Sin mail.
  El nombre no se repite sin importar mayúsculas ni tildes («Pérez» y «perez» son el mismo). Se rechazan nombres
  reservados («admin», el nombre del juego…) e insultos, también disfrazados con números (`p3l0tud0`). La lista está
  en [`src/lib/account-rules.ts`](src/lib/account-rules.ts).
- Al crearla se muestra **una sola vez** un **código de recuperación** (`ABCD-EFGH-JKMN`). Con el nombre y ese código
  se pone una contraseña nueva. Desde la cuenta se puede sacar un código nuevo, cambiar la contraseña, salir y
  borrar la cuenta.
- Si jugaste sin cuenta y después la creás o entrás, **las partidas de ese navegador pasan a la cuenta**, salvo los
  días que la cuenta ya había jugado (así nadie puede elegir la mejor de dos partidas del mismo día).
- El modo ilimitado (prueba o pago) también se guarda en la cuenta: entrás en otro celular y ya lo tenés. Al salir,
  se va de ese navegador y queda en la cuenta.
- **Modo ilimitado de regalo**: las cuentas que figuran en la variable `CUENTAS_ILIMITADAS` (nombres separados por
  coma) lo tienen desbloqueado sin pagar, en cualquier dispositivo donde entren con esa cuenta. No se guarda en ningún
  pase: si sacás el nombre de la lista (y volvés a publicar), se termina el regalo.

**Los rankings** (`/ranking`). Suman las excavaciones del día y las **partidas del modo ilimitado** (cada partida
ilimitada cuenta desde que respondiste la primera pregunta). La práctica no suma.

| Ranking | Qué cuenta | Desempate |
|---|---|---|
| Del día | Metros de la excavación de hoy (o de ayer); solo el juego del día | Terminó antes |
| De la semana | Suma de lunes a domingo (hora de Montevideo): días + partidas ilimitadas | Mejor partida |
| Histórico | Suma de todo: días + partidas ilimitadas | Mejor partida |
| Ilimitado | La mejor partida ilimitada de siempre (muestra cuántas jugaste) | Suma de todas tus partidas ilimitadas |
| Rachas | Días seguidos terminando la excavación del día; sigue viva si jugaste hoy o ayer | Mejor racha, días jugados |

Se muestran los primeros 50 (`RANKING.size` en `src/config.ts`) y, si no entrás, tu puesto aparte. Los empates
comparten puesto. Al terminar la excavación, los resultados muestran tu puesto del día o te invitan a crear la cuenta.

---

## 11. Seguridad y anti-trampa

- **Las respuestas válidas nunca salen del servidor** antes de que termines. El cliente recibe solo el enunciado.
  Los resultados, con las respuestas reveladas, se piden recién al terminar los 7. La única excepción es el
  «¿Quisiste decir…?», que muestra la respuesta a la que ya estabas a una o dos letras de distancia.
- **El reloj lo lleva el servidor**: al pedir la pregunta se guarda `served_at`. Una respuesta que llega después de
  20 s más 3 s de margen por la red vale 0. Si cerrás la pestaña, la mecha sigue corriendo. Cada intento que no está
  en la lista corre `served_at` 3 s para atrás (nunca más de lo que queda): la mecha quemada la cobra el servidor.
- **Una partida por jugador y por día**: lo garantiza la base (`unique (player_id, day)`). Reenviar una respuesta
  devuelve lo ya guardado: no se puede cambiar ni sumar dos veces.
- **En modo sin base** (sección 2) eso mismo lo cuida la cookie cifrada más la memoria del servidor: si alguien
  reenvía una cookie vieja para volver a responder, gana la copia más nueva. El único hueco es que justo le toque un
  servidor recién prendido; con base de datos no hay hueco.
- **Id anónimo firmado con HMAC**: nadie puede inventarse el id de otro jugador.
- **Rate limiting** por jugador y por IP, guardado en la base para que funcione entre instancias serverless. También
  limita las partidas nuevas por IP por hora, contra quien borra las cookies para jugar de nuevo. Los límites están en
  `RATE_LIMITS` (`src/config.ts`).
- Las IPs se guardan **hasheadas**, nunca en claro.
- **Modo ilimitado**: el pase de acceso va firmado con HMAC. Cada partida se guarda en el servidor (o sellada y
  cifrada en una cookie si no hay base) con sus preguntas, su reloj y su puntaje: el navegador no los puede cambiar.
  La partida vence a las 2 horas. Las claves de PayPal viven solo en el servidor y el desbloqueo depende de
  lo que responde la API de PayPal, nunca de lo que diga el navegador.
- **Cuentas**: la contraseña y el código de recuperación se guardan con **scrypt** (nunca en claro). La sesión es una
  cookie `httpOnly` firmada que se valida contra la base en cada pedido; cambiar la contraseña o recuperar la cuenta
  cierra las sesiones de los otros dispositivos. El id de la cuenta nunca viaja en el código anónimo del navegador.
  Hay límites de intentos por IP y por nombre de usuario (contra quien prueba contraseñas) y el login tarda lo mismo
  exista o no el usuario.

Una limitación honesta: jugar no pide cuenta, así que alguien que borre cookies y `localStorage`, o abra una ventana
de incógnito, puede volver a jugar el día (por ejemplo, para ver las respuestas antes de jugar con su cuenta) o pedir
otra prueba gratis. El límite por IP lo hace molesto, pero no imposible; para el ranking, el capataz puede ocultar
cuentas sospechosas. Lo pago, en cambio, no se puede falsificar.

---

## 12. Estructura del proyecto

```text
lo-raro/
├── db/schema.sql              Esquema de Postgres (idempotente, con RLS)
├── scripts/
│   ├── bank-src/*.txt         Fuentes del banco de preguntas
│   ├── build-bank.ts          Generador → src/data/bank/
│   └── migrate.ts             Aplica db/schema.sql (opcional: la app lo hace sola)
├── src/
│   ├── config.ts              ★ Nombre, reglas, niveles, umbrales, títulos, rate limits
│   ├── app/
│   │   ├── page.tsx           Juego del día
│   │   ├── como-se-juega/     Reglas y tabla de umbrales
│   │   ├── practica/          Modo práctica (lista y [day])
│   │   ├── ilimitado/         Modo ilimitado (prueba, pago, partidas)
│   │   ├── cuenta/            Entrar, crear cuenta, recuperar, cambiar contraseña
│   │   ├── ranking/           Rankings del día, semana, histórico, ilimitado y rachas
│   │   ├── admin/             Panel admin
│   │   └── api/               today · play/* · practice · ilimitado · pro/* (acceso y PayPal) · cuenta/* · ranking · admin/*
│   ├── components/            UI: escena de la mina, mecha, tarjetas, resultados, admin
│   ├── data/bank/             Banco generado (30 sets JSON)
│   ├── lib/                   Lógica pura: normalize, match, levels, time, share, streak
│   │   └── client/sound.ts    Efectos de sonido (Web Audio) y el interruptor que se guarda en localStorage
│   └── server/                Solo servidor: game, days, admin, player, ratelimit, store/(memory|postgres),
│                              pro (acceso), paypal (cobros), unlimited (partidas al azar),
│                              accounts (contraseñas y sesión), account-service, ranking
└── tests/                     Vitest
```

Stack: Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4, Postgres (driver `postgres`)
y Vitest. Tipografías: Bungee y Rubik, servidas localmente con Fontsource (licencia OFL).
