# Cómo funciona el editor (motor de montaje)

Para Claude y para quien mantenga el kit. Las rutas de ejemplo usan `<usuario>`. La carpeta de trabajo es `~/EscalappEditor/` (`ESCALAPP_EDITOR_DIR` la cambia).

## Piezas

| Pieza | Qué hace |
|---|---|
| `herramientas/montaje/montar.mjs` | El montaje entero, de los vídeos a `listos/`. Guarda el estado y se puede retomar. |
| `herramientas/montaje/reencuadre.mjs` | HDR → SDR (E2) y encuadre 9:16 (E4). `mirar` saca las fotos con rejilla para decidir `--x` y `--cara`. |
| `herramientas/montaje/transcribir.mjs` | Voz → `[{word,start,end}]`. Gratis en local (HyperFrames: Parakeet o Whisper) o ElevenLabs Scribe si hay clave. |
| `herramientas/montaje/cortar.mjs` | Silencios de más de 0,35 s y tomas repetidas, con fundidos de 30 ms (E3). |
| `herramientas/montaje/plan.mjs` | El plan (`montaje.json`): subtítulos sin tapar la cara, zooms, transiciones, rótulos, SFX y retención (E5, E6). |
| `herramientas/montaje/ensamblar.mjs` | Composición HyperFrames con un solo vídeo, render, mezcla de audio y codificación final. |
| `herramientas/montaje/capas.mjs` | Capas visuales (F3b): tramos de cara, recurso, pantalla partida y tarjeta (de la receta, de `--capas` o repartidos solos), reparto de recursos (D7) y `base-capas.mp4` compuesto con ffmpeg antes de HyperFrames. |
| `herramientas/montaje/stock.mjs` · `video-ia.mjs` | Stock de Pexels/Pixabay (solo con clave) y vídeo IA de MuAPI (solo con clave y `--ia`, el «sí» del cliente al coste). Bajan a `trabajo/<pieza>/recursos/`. |
| `herramientas/montaje/voz-limpia.mjs` · `sfx.mjs` · `musica.mjs` | Limpieza ligera de la voz (afftdn, o arnndn si hay modelo), efectos CC0 a 0,3-0,5 de la voz, cama con ducking solo si hay archivo. |
| `herramientas/montaje/marca.mjs` | Lee `marca/marca.json` (formato de `empezar`) y saca colores con contraste, letra, CTA, tono, idioma y logo. |
| `herramientas/montaje/receta.schema.json` · `receta.ejemplo.json` | La receta de «hazme uno como este» que obedece `montar.mjs --receta` (y un ejemplo). Si el vídeo es muy corto, la regla de retención manda sobre el ritmo de la receta. |
| `herramientas/referencia/descomponer.mjs` | «Hazme uno como este» (D1-D3): baja el reel (gallery-dl y luego yt-dlp, sin sesión) o toma el archivo, y deja en `referencias/<fecha>-<nombre>/` las partes, `contact-sheet.jpg`, `ritmo.jpg`, `estilo.jpg`, la voz por partes y el pie del post. |
| `herramientas/referencia/receta.mjs` | `medir` (lo medible de la receta), `validar` (esquema + completa + sin copia literal) y `comparar` (el montado frente a la receta). |
| `herramientas/referencia/analisis.mjs` | El detector de cortes (el mismo para el original y el montado) y las hojas para mirar. |
| `herramientas/montaje/util.mjs` | ffmpeg/ffprobe con rutas seguras, sondeo, JSON atómico, HyperFrames sin shell. |
| `herramientas/revisar/qa.mjs` | La QA de Q1 y la hoja de contactos. Sale con código 1 si hay FAIL. |
| `herramientas/revisar/slideshow-risk.mjs` | Riesgo de «solo letras» del plan. |
| `herramientas/revisar/historial-estilos.mjs` | Anti-clon (E9): `historial-estilos.json`, empieza vacío. |
| `herramientas/portada/build-thumbnail.mjs` | Portada 9:16 con un fotograma y un titular con la marca (G1). |
| `plantillas/` | `estilos.mjs` (la familia de 8 estilos), `subtitulos.mjs`, `rotulos.mjs` (también el gancho grande), `tarjetas.mjs` (frase, número que cuenta, lista), `fuentes.mjs`, `marca.ejemplo.json`. Todo lee la marca: no hay colores ni textos fijos. |
| `playbooks/*.md` | Un playbook por tipo de vídeo. |
| `recursos/` | Fuentes OFL, efectos CC0 y muestras de dominio público, cada uno con su `LICENCIAS.md`. |

## Flujo de `montar.mjs` (pasos y estado)

`trabajo/<pieza>/estado.json` guarda cada paso con una huella (sus parámetros + cuándo se hicieron los pasos anteriores). Si se corta (límite del plan, ordenador apagado), la misma orden sigue donde iba; si cambia un parámetro, solo se rehace desde el paso afectado.

1. **preparar** → `clips/NN.mp4` y `normalizado.mp4`: 1080×1920, 30 fps, SDR bt709 8 bits, audio 48 kHz. Varios clips se unen por nombre y fecha.
2. **transcribir** → `palabras.json`, `transcripcion.txt`. Después deja `mirar/encuadre.jpg`.
3. **cortar** → `cortes.json` (trozos, silencios, tomas repetidas), `cortado.mp4`, `palabras-final.json` (tiempos ya en el vídeo cortado).
4. **recursos** → `recursos.json`: los clips, fotos y capturas del cliente (`--recursos` o `mis-videos/recursos`, sin los vídeos que se montan; con `--prueba`, solo `--recursos`), más stock e IA si toca (en `recursos/`).
5. **plan** → `montaje.json` (con `capas` y `tarjetas` si las hay).
6. **capas** → `base-capas.mp4`: recursos a pantalla completa y pantalla partida compuestos con ffmpeg sobre la línea de tiempo del vídeo cortado (mismo número de fotogramas). Sin recursos ni pantalla partida no hace nada.
7. **render** → `composicion/` + `render.mp4` (sin audio). HyperFrames espera si ya hay otro render: nunca dos a la vez (E10).
8. **audio** → `audio.wav`: voz limpia + SFX (+ música) a −14 LUFS, pico −2 dBTP (tras el AAC queda ≈ −1,5).
9. **final** → `video.mp4`: H.264 Main, faststart, bt709.
10. **qa** → `qa.json`, `contactos.jpg`. Si falla, para y no entrega.
11. **portada** → `portada.jpg`.
12. **entrega** → `listos/<fecha>-<pieza>/` con `video.mp4`, `portada.jpg`, `texto-para-publicar.txt` (plantilla que rellena Claude) y `recibo.json` (qué se hizo, herramientas, coste, QA, avisos). Apunta el estilo en el historial.

`--solo-preparar` para tras el paso 2 (transcribir). `--prueba` (prueba de instalación) para tras la QA sin entregar ni apuntar en el historial. `--rehacer <paso>` fuerza un paso y los siguientes.

## Órdenes

```
node herramientas/montaje/montar.mjs "<vídeo|carpeta>" --tipo <tipo> [--x 0-1] [--modo recorte|fondo] [--cara x0,y0,x1,y1]
     [--estilo <id>] [--receta receta.json] [--gancho "…"] [--cta "…"|--sin-cta] [--textos textos.json] [--titular "…"]
     [--musica archivo] [--nombre …] [--idioma es] [--motor auto|gratis|scribe] [--desde s --hasta s]
     [--sin-cortes] [--sin-repes] [--sin-subtitulos] [--umbral 0.35] [--solo-preparar] [--prueba] [--rehacer paso]
     [--recursos carpeta | --sin-recursos] [--capas capas.json] [--gancho-grande "…"] [--ia]
node herramientas/montaje/reencuadre.mjs mirar "<vídeo>" [carpeta] [--x 0.5] [--modo fondo]
node herramientas/montaje/transcribir.mjs "<vídeo>" [salida.json] [--idioma es] [--motor gratis]
node herramientas/montaje/transcribir.mjs --instalar-motor          (Parakeet, ~660 MB, una vez, sin compilar)
node herramientas/montaje/cortar.mjs "<normalizado.mp4>" palabras.json salida.mp4 [--sin-repes]
node herramientas/revisar/qa.mjs "<video.mp4|carpeta>" [--montaje montaje.json] [--json]
node herramientas/referencia/descomponer.mjs "<enlace|archivo|carpeta>" [--nombre slug] [--umbral 0.3] [--sin-voz] [--idioma es]
node herramientas/referencia/receta.mjs medir "<carpeta de la referencia>" [--salida receta.json]
node herramientas/referencia/receta.mjs capas "<receta.json>" "1:cara 2:recurso 12-41:partida 42:tarjeta *:cara"
node herramientas/referencia/receta.mjs validar "<receta.json>" [--parcial]
node herramientas/referencia/receta.mjs comparar "<receta.json>" "<trabajo/<pieza>|video.mp4>"
node herramientas/montaje/stock.mjs "<búsqueda en inglés>" <carpeta> [--n 3] [--horizontal]      (con clave de Pexels o Pixabay)
node herramientas/montaje/video-ia.mjs "<descripción>" <salida.mp4> [--modelo <slug>]            (con clave de MuAPI; cuesta)
node herramientas/revisar/historial-estilos.mjs
node herramientas/portada/build-thumbnail.mjs "<vídeo>" portada.jpg --titular "Texto con *acento*" [--montaje montaje.json]
```

Tipos: `hablando`, `lista`, `historia`, `varios-clips`, `motivacional`, `demo-app`.
Estilos: `golpe-pop`, `karaoke-limpio`, `caja-marca`, `barra-acento`, `subrayado-fino`, `una-palabra`, `suave-elegante`, `contorno-energia`.

## Umbrales

### Cortes (E3)
- Se quitan los silencios de **más de 0,35 s** (`historia`: 0,5 s; ajustable con `--umbral` o `ritmo.silencio_max` de la receta). Quedan 0,06 s antes de hablar y 0,12 s después.
- Umbral de silencio adaptado a cada grabación: fondo (percentil 15 del RMS en ventanas de 50 ms) + 40 % hasta la voz (percentil 85), entre −55 y −25 dB.
- **Toma repetida:** 4 o más palabras seguidas iguales o casi iguales (distancia de edición ≤ 25 % en palabras de 4+ letras) que vuelven a aparecer en menos de 30 s → se borra desde la primera copia hasta la última y se queda la última. Los bordes se ajustan a la pausa más cercana.
- Fundido de audio de 30 ms en cada corte; bordes en la rejilla de 30 fps.

### Encuadre y color (E2, E4)
- HDR (HLG/PQ/bt2020, Dolby Vision del iPhone) → `zscale` + `tonemap=hable` a bt709. Sin zscale: aproximación con `colorspace` y aviso. Los ffmpeg que pone `empezar` (Gyan essentials en Windows, Martin Riedl en Mac) traen zscale; el de Homebrew no, así que en Mac ffmpeg va siempre portable y un ffmpeg sin zscale se cambia por el portable. `comprobar.mjs` lo dice en `ffmpeg.zscale`.
- Horizontal con `--x`: recorte 9:16 centrado en x. Sin `--x` o `--modo fondo`: vídeo entero sobre fondo desenfocado.

### Plan (E5, E6)
- Zonas seguras: nada de texto en los **220 px de arriba, 420 de abajo ni 120 de la derecha**. Texto entre x 120 y 960, y 220 y 1500.
- La caja de la cara se reserva con el tamaño del zoom más fuerte (+28 px). Primer plano (cara de más del 30 % del alto): zooms de 1,10 como mucho.
- Retención: primer cambio ≤ **0,5 s**; en los primeros **5 s**, un cambio cada ≤ **1,5 s** (cortes, zooms o rótulos). Con receta, los cambios por segundo apuntan a los del original (±20 %, `montaje.json` → `ritmo`).
- SFX a **0,3-0,5** del volumen de la voz (RMS de la voz al hablar frente al pico del efecto).

### QA (Q1, en `herramientas/revisar/qa.mjs`)
| # | Comprobación | Umbral |
|---|---|---|
| 1 | formato | 1080×1920, H.264 perfil Main, faststart (moov antes que mdat) |
| 2 | sin HDR | nada bt2020 / HLG / PQ; 8 bits (yuv420p) |
| 3 | sonido | **−14 LUFS ±1**, pico real **≤ −1 dBTP** |
| 4 | huecos | sin negro **≥ 0,5 s**, congelado **≥ 2 s** ni silencio (−50 dB) **≥ 1,2 s**, salvo si llegan hasta el final |
| 5 | subtítulos | desfase medio **≤ 0,15 s**: cada inicio de frase hablada (fin de pausa en la voz: `cortado.mp4`, misma línea de tiempo y sin efectos; si no está, el audio final sin los momentos con efectos) frente a la palabra en pantalla más cercana |
| 6 | slideshow-risk | distinto de **FALLA** (media de 5 ejes 0-5: < 2 FUERTE, < 3 ACEPTABLE, < 4 REVISAR, ≥ 4 FALLA) |
| 7 | retención | la de E6, leída de `montaje.json` |
| 8 | zonas y cara | todos los textos dentro de las zonas seguras y fuera de la caja de la cara |

Hoja de contactos: un fotograma cada 2 s (`contactos.jpg`). Un check que no se puede ejecutar es FAIL.

### Referencia («como este», D)
- **Descarga:** gallery-dl con `--config-ignore`; si no baja, yt-dlp con `--ignore-config --no-cookies` y el JavaScript de YouTube resuelto por el mismo Node (`--no-js-runtimes --js-runtimes node:<ruta>`, sin Deno). Nunca sesión ni cookies. Si no baja: código 3, `NO_DESCARGA` y «Este no baja: guárdalo en el móvil y pásamelo».
- **Cortes** (una pasada de `scene` de ffmpeg a 360 px): *plano* = puntuación > 0,3 (si sale menos de 1 cada 4 s, > 0,18); *salto* = pico de un fotograma ≥ 0,03 y ≥ 4 × la mediana de los 16 de alrededor (jump cut o golpe de zoom). 4 o más picos a menos de 0,45 s y a intervalos casi iguales = gráfico animado: cuentan la entrada y la salida. Dos cortes a menos de 0,25 s = uno.
- **Cortes por segundo** = cortes / duración. `comparar` mide el montado con el mismo detector y el mismo umbral que el original: tiene que quedar a ±20 %.
- **Receta medida:** gancho = fin de la primera frase si llega antes de 4 s (si no, el primer plano; entre 1 y 4 s). CTA = primera frase con pinta de llamada a la acción (comenta, sígueme, enlace, te lo mando…) en el último 40 %. `silencio_max` = percentil 90 de las pausas entre palabras (0,25-0,8 s); si el original tiene menos de 0,5 cortes/s, al menos 0,6 s (si no, las pausas del cliente meten más cortes que el original).
- **Montaje con receta:** el plan cuenta como ritmo solo los cortes que se ven (saltos de la persona que no tapa un recurso o una tarjeta + cambios de capa y de plano + latidos de tarjeta + golpes de zoom) y añade golpes de zoom en el hueco más largo hasta llegar a los cortes/s del original. Si pasa del original, junta planos de recurso o de pantalla partida (los que caen más cerca de otro corte primero); si aun así pasa, lo avisa (sube `--umbral`).

### Capas (F3b)
- **Receta:** `partes[].capa` (`cara` · `recurso` · `pantalla-partida` · `tarjeta`) y `gancho_grande` (`{texto, segundos}` o `false`). Una receta sin capas se monta entera con la cara (recetas viejas). Las partes se escalan a la duración del cliente (fracción del original) y cada límite cae en un corte cercano (≤ 0,3 s) o al empezar una palabra (≤ 0,25 s). Las partes seguidas con la misma capa forman un tramo; cada parte es un plano.
- **Planos:** en un recurso o una pantalla partida, un plano dura como mucho 4 s (y 1,4 s en los primeros 5 s, por la retención): si es más largo se parte con el siguiente recurso. Un clip usado varias veces empieza cada vez en otro punto.
- **Recursos (D7):** 1) la carpeta del cliente (vídeos primero a pantalla completa, imágenes primero arriba de la pantalla partida, el de `partes[].recurso` si lo pone) → 2) stock con clave para las partes con `busqueda` → 3) tarjeta con la marca (frase de lo que dice en ese momento) → 4) vídeo IA solo con clave de MuAPI y `--ia`. Sin ningún recurso: recurso → tarjeta, pantalla partida → cara (`montaje.capas.sustituidas` y un aviso).
- **Composición:** `base-capas.mp4` con ffmpeg, un trozo por plano (libx264, mismo formato) y `concat`. Recurso vertical: a pantalla completa; horizontal: entero sobre su copia desenfocada. Imagen: barrido lento (Ken Burns) para que no se congele; captura de móvil arriba de la pantalla partida: una franja que baja como un scroll.
- **Pantalla partida:** arriba el recurso (0,4 del alto si no se dice; 0,25-0,6) y abajo la persona recortada para que la frente quede ≥ media banda de subtítulos + 28 px por debajo de la línea de corte. Los subtítulos van centrados en la línea de corte. Si la cara no cabe ni con la parte de arriba a 0,25, esa parte va con la cara entera (aviso). Sin zoom en la pantalla partida.
- **Tarjeta:** HTML a pantalla completa en HyperFrames (no es vídeo): fondo del color oscuro de la marca (nunca negro puro), brillo del acento que se mueve, contenido en la zona segura. `frase` (sin subtítulos mientras se ve), `numero` (cuenta hasta `valor` con pasos fijos, sin callbacks) o `lista` (2-4 líneas que entran una a una); late cada ~1,3 s.
- **Gancho grande:** de 0 a `segundos` (1,5 por defecto), 210 → 96 px y hasta 4 líneas en el hueco libre más grande. Primero sin tocar la cara; si así queda de menos de 120 px, sin tapar los ojos (de la frente a debajo de la nariz, con el zoom más fuerte): puede pisar la barbilla. Mientras se ve, sin subtítulos.
- **Zooms:** solo sobre la cara o un recurso a pantalla completa; cada tramo empieza a escala 1.
- **QA (8):** cada texto se mira contra la cara que se ve en su momento (la de la persona, la de la pantalla partida o ninguna en un recurso o una tarjeta); el gancho grande, contra los ojos. `receta.mjs comparar` mira que cada parte con capa la tenga en el montado (±1 parte) y el gancho grande.

## Formatos de datos

- `marca/marca.json`: el de `empezar` (`colores: {principal, secundario, acento|null}`, `fuente`, `tono`, `cta`, `idioma`, `logo`). El acento (o el primer color con fuerza) resalta; si es muy oscuro se usa otro para que se lea sobre vídeo.
- `textos.json`: `[{ "texto": "1 · *Punto*", "palabra": "primero" | "t": 3.2, "dur": 2 }]`.
- `montaje.json`: duración, estilo, colores, caja de la cara (y su reserva con zoom), cortes, zooms (`t`, `escala`, origen), transiciones, subtítulos (banda y golpes con palabras y tiempos), rótulos (caja en px), SFX, cambios, retención, ritmo y avisos.
- `receta.json`: ver `herramientas/montaje/receta.schema.json`. `receta.mjs medir` añade datos de apoyo (`ritmo.umbral_deteccion`, `gancho.dice_0_2`, `estructura[].dice`…) que el montaje no necesita.
- `partes.json` (referencia): duración, `cortes`, `cortes_plano`, `cortes_salto`, `cortes_por_segundo`, `umbral` y cada parte (`inicio`, `fin`, `dura`, `corte`, `dice`).

## Transcripción

- Gratis: `hyperframes transcribe --model small --language <idioma>` en local. HyperFrames usa **Parakeet** si está instalado y entiende el idioma (25 idiomas europeos, también español, inglés, francés, portugués, italiano y alemán; detecta el idioma solo) y, si no, **Whisper** (`whisper-cli`, lo instala `empezar`). Parakeet no necesita compilar nada (`transcribir.mjs --instalar-motor`): es la opción para un Mac sin Homebrew. Euskera, catalán o gallego necesitan Whisper o la clave de ElevenLabs.
- `empezar` (`instalar.mjs --si`) deja siempre al menos un motor gratis: whisper-cli donde se puede (portable en Windows, Homebrew en Mac) y, si no se puede o no arranca, Parakeet. En Windows, whisper-cli (whisper.cpp 1.9.5) se cierra si el modelo, el audio o la carpeta temporal llevan tildes o ñ (código 3221226505), y necesita las librerías de Visual C++ 2015-2022. Si la carpeta del usuario lleva tildes (por ejemplo «María José»): Parakeet, si ya está y entiende el idioma; si no (euskera, catalán, gallego…), whisper-cli trabaja en una carpeta sin tildes (`carpetaAsciiWhisper()`: `ESCALAPP_WHISPER_ASCII`, `%ProgramData%\EscalappEditor`, `%PUBLIC%\EscalappEditor` o la raíz del disco), con el modelo en su `cache` y una copia del audio que se borra al acabar. El programa puede quedarse en la carpeta con tildes. `comprobar.mjs` → `transcripcion` dice qué motores hay y avisa si el idioma de la marca se queda sin motor gratis.
- De pago (solo con `ELEVENLABS_API_KEY`): ElevenLabs Scribe (`scribe_v2`, cambiable con `ESCALAPP_SCRIBE_MODELO`). Si la clave falla, se vuelve al camino gratis con un aviso (C4). El recibo apunta los segundos enviados.

## Prueba de instalación y actualizaciones

- `herramientas/instalar/prueba.mjs` (A7) monta `recursos/muestra/muestra.mp4` con `montar.mjs --tipo hablando --nombre prueba-instalacion --prueba --idioma es --motor gratis` y solo da `ok: true` si la QA da PASS. Se rehace entera cada vez.
- `herramientas/instalar/actualizaciones.mjs activar|estado` (A8): Claude Code actualiza solo un marketplace según `autoUpdate` en su entrada de `extraKnownMarketplaces` (settings.json, manda) o de `plugins/known_marketplaces.json`; para terceros viene apagado. `activar` lo enciende en `escalapp` y `escalapp-editor-pruebas` si existen, con copia `<archivo>.copia-escalapp-<fecha>`, sin crear entradas. Carpeta: `CLAUDE_CONFIG_DIR` o `~/.claude`. Las variables `DISABLE_UPDATES`, `DISABLE_AUTOUPDATER` o `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` lo apagan todo (salvo `FORCE_AUTOUPDATE_PLUGINS=1`): `estado` lo dice en `apagado_por` y no lo cambia.
- La actualización corre en segundo plano tras el primer mensaje de una sesión (hasta 10 minutos de espera) y la versión nueva se carga al abrir Claude otra vez. El plugin no fija `version`: cada commit en main es una versión nueva.

## Gotchas

- HyperFrames se cuelga con vídeos solapados: en la composición hay **un solo** vídeo; lo solapado (recursos, pantalla partida), con ffmpeg en `capas.mjs`.
- En un grafo de ffmpeg el tamaño de un fotograma no puede cambiar a mitad (`scale` con `eval=frame` rompe `overlay`): el movimiento de las imágenes se hace con `crop` o con la posición del `overlay`.
- `--format webm` de HyperFrames no da transparencia: no se usa.
- Renders de uno en uno (HyperFrames espera por defecto si hay otro).
- HyperFrames se lanza con `npx-cli.js` del mismo Node, sin shell, con rutas relativas y `cwd`: así no se rompen las rutas con espacios o tildes.
- GSAP se descarga una vez a `~/EscalappEditor/.bin/` y se copia a cada composición; sin red, se usa el CDN.
- En Windows el navegador puede tardar en soltar archivos temporales: las limpiezas reintentan y no fallan por eso.
