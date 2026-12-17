---
name: como-este
description: «Hazme uno como este»: el cliente pasa un reel que le gusta (enlace o archivo) y sus vídeos, y monta uno con ese formato y su marca. Úsala con «hazme uno como este», «quiero algo así» o al pasar un reel de referencia.
---

# Hazme uno como este

El cliente te pasa un reel que le gusta y sus vídeos. Tú copias el **formato** (ritmo, estructura, estilo de subtítulos, zooms, rótulos, tipo de gancho y de llamada a la acción) **y sus capas visuales** (texto gigante al principio, planos de recurso, pantalla partida, tarjetas) y lo montas con **sus** vídeos y **su** marca.

Sin las capas, el resultado sale como «solo cara con subtítulos» aunque el ritmo sea el mismo: las capas son lo que más se nota.

**Nunca se copia el contenido:** ni los textos literales, ni la voz, ni la imagen, ni la música del reel ajeno. Los rótulos se escriben con lo que dice el cliente.

Habla como en `editar`: frases cortas, sin jerga, una pregunta cada vez. El cliente no escribe comandos: los lanzas tú.

## Rutas

- NODE: el mismo que usa `empezar` (el portable de `<TRABAJO>/.bin/node` o `node`, versión 22.19 o más).
- Herramientas: `${CLAUDE_PLUGIN_ROOT}/herramientas/`. TRABAJO = `~/EscalappEditor` (o `ESCALAPP_EDITOR_DIR`).
- **Rutas siempre entre comillas.** En PowerShell, `&` delante de una ruta entre comillas.
- Si falta ffmpeg, yt-dlp o HyperFrames, lanza la habilidad `empezar`.

## 1 · Qué necesitas

1. **El reel de referencia:** un enlace de Instagram, TikTok o YouTube, o un archivo o una carpeta.
2. **Sus vídeos:** en `mis-videos/`, en Descargas o en la carpeta que diga.
3. **Sus recursos (opcional):** otros clips, fotos o capturas de pantalla para los planos de recurso y la pantalla partida. Van en `mis-videos/recursos/` (se usan solos) o en la carpeta que diga (`--recursos`).

Si falta uno de los dos primeros, pide solo ese. Los recursos pídelos **una vez** y solo si el reel los usa (lo ves en el paso 3): «Este formato mete planos de apoyo. Si tienes clips o capturas de lo que cuentas, ponlos en mis-videos/recursos. Si no, uso tarjetas con tu marca.»

## 2 · Descomponer el reel

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/referencia/descomponer.mjs" "<enlace o archivo>" --nombre <de-que-va>
```

Tarda 1-3 minutos (baja el reel, busca los cortes y transcribe la voz). Devuelve un JSON:

- **`"codigo": "NO_DESCARGA"`** → dile exactamente: **«Este no baja: guárdalo en el móvil y pásamelo»**. Si trae `nota`, añádela en una línea. Cuando te pase el archivo, vuelve a lanzar la orden con el archivo.
  - **Nunca** pidas su usuario, su contraseña ni sus cookies de Instagram. La herramienta descarga siempre sin sesión.
- **`"tipo": "carrusel"`** → di en una línea el `mensaje` (los carruseles llegan pronto) y para.
- **`"ok": true`** → sigue. Lee los `avisos`. Por ejemplo, TikTok lleva marca de agua: solo se estudia.

En la carpeta de la referencia (`referencias/<fecha>-<nombre>/`) quedan:

- `contact-sheet.jpg`: un fotograma por parte, con su número y sus tiempos.
- `ritmo.jpg`: fotogramas a paso fijo.
- `estilo.jpg`: 6 fotogramas grandes mientras se habla, para leer los subtítulos.
- `partes.json`: cortes, cortes por segundo y lo que se dice en cada parte.
- `texto-del-post.txt`: el pie del post, si lo hay.

## 3 · Mirar

Haz `Read` de `contact-sheet.jpg`, `ritmo.jpg` y `estilo.jpg`. Lee `partes.json` y `texto-del-post.txt`. Si un momento no se ve bien, abre su fotograma en `partes/NN.jpg`, `ritmo/NNN.jpg` o `estilo/NN.jpg`.

Fíjate en:

- **El gancho (0-2 s):** qué se ve, qué se dice y si hay un texto grande.
- **La estructura:** gancho, desarrollo y llamada a la acción.
- **Los subtítulos:** dónde van, su tamaño, si van en mayúsculas, cuántas palabras salen a la vez y cómo se marca la palabra que suena.
- **El ritmo:** si hay golpes de zoom, flashes o barridos, y si mete planos que no son la cara (pantalla, producto, b-roll).
- **Las capas de cada parte** (los números de `contact-sheet.jpg`):

| Capa | Cómo se reconoce en la hoja |
|---|---|
| `cara` | la persona ocupa el plano (con o sin subtítulos encima) |
| `recurso` | un plano a pantalla completa SIN la persona (b-roll, producto, captura, gráfico grabado) mientras sigue la voz |
| `pantalla-partida` | arriba una captura o un vídeo, abajo la persona; suele durar mucho y los subtítulos van cerca de la línea de corte |
| `tarjeta` | fondo liso o casi con una frase grande, una cifra que cuenta o una lista corta |

- **El gancho grande:** si en la parte 1 hay un texto **gigante** (ocupa media pantalla) en el primer segundo.

## 4 · La receta

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/referencia/receta.mjs" medir "<carpeta de la referencia>"
```

Escribe `receta.json` en la carpeta de la referencia con lo que se puede medir:

- la duración, las partes, los cortes por segundo y el silencio máximo;
- qué pasa en 0-2 s;
- la estructura por tiempos y lo que se dice en cada tramo.

Devuelve `completar`: la lista de lo visual que falta, con dónde mirarlo. Edita `receta.json` y rellénalo:

| Campo | Cómo decidirlo |
|---|---|
| `subtitulos.posicion` | `estilo.jpg`: arriba (tercio de arriba), centro o abajo |
| `subtitulos.tamano` | `pequeno` 64 · `mediano` 80 · `grande` 100 · `enorme` 132 (px a 1080 de ancho), o un número |
| `subtitulos.mayusculas` | `true` si va todo en mayúsculas |
| `subtitulos.palabras_por_golpe` | las palabras que salen a la vez como mucho |
| `subtitulos.palabra_activa` | `color` (cambia de color) · `fondo` (pastilla detrás) · `subrayado` · `escala` (crece) · `ninguna` |
| `subtitulos.color` | `acento` (el de su marca) salvo que el formato pida otro. Con `ninguna`, es el color de todo el texto |
| `gancho.descripcion` | qué hace el original en 0-2 s, en una frase |
| `gancho.texto_pantalla` | si el original pone un texto grande: el del **cliente**, 3-6 palabras, una entre `*asteriscos*`. Si no lo pone: `null` |
| `zooms` | `activos` y `intensidad` (`suave`, `media` o `fuerte`) |
| `transiciones.tipo` | `corte`, `flash`, `barrido` o `zoom-golpe` |
| `texto_pantalla` | rótulos del cliente, cada uno con `palabra` (sale cuando la dice) o `t`. Si el original no tiene rótulos: `[]` |
| `broll` | qué planos mete el original que no son la cara (`tipo`, `descripcion`, `porcentaje`) |
| `sfx` | `{ "volumen": 0.4 }` y, si se oyen, `eventos` |
| `musica.ambiente` | solo el ambiente en palabras: la música nunca se copia |
| `cta` | `texto`: la de su marca o la que dice en su vídeo. `descripcion`: cómo la pide el original |
| `partes[].capa` | la capa de cada parte (tabla del paso 3). Usa el atajo de abajo |
| `gancho_grande` | si hay texto gigante en 0-1,5 s: `{ "texto": "…", "segundos": 1.2 }` con 2-6 palabras **del cliente**, una entre `*asteriscos*`. Si no: `false` |
| `partes[N].tarjeta` | en la primera parte de cada tarjeta: `{ "tipo": "frase", "texto": "No es *magia*" }`, `{ "tipo": "numero", "valor": 5, "etiqueta": "cosas que *hago*" }` o `{ "tipo": "lista", "items": ["…", "…"] }`. Palabras del **cliente** y de lo que dice en ese momento |
| `partes[N].recurso` | (opcional) el archivo de su carpeta de recursos para esa parte. Si no lo pones, se reparten solos |
| `partes[N].tarjeta` en un recurso | si no tiene recursos ni clave de stock, escribe también la tarjeta de cada parte de recurso: es lo que saldrá ahí. Si no la escribes, sale una frase corta sacada sola de lo que dice (más pobre) |
| `partes[N].busqueda` | (opcional) palabras en inglés para buscar stock, solo si tiene clave de Pexels o Pixabay y no tiene recurso propio |
| `pantalla_partida.proporcion` | alto de la parte de arriba (0,25-0,6; 0,4 si no lo pones) |

**Atajo para las capas** (con los números de `contact-sheet.jpg`):

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/referencia/receta.mjs" capas "<receta.json>" "1:cara 2:recurso 3-4:cara 6-8:tarjeta 12-41:partida *:cara"
```

`*:cara` pone `cara` en las que falten. Devuelve cuántas partes hay de cada capa y qué tarjetas siguen sin texto.

- Si el original pide algo al final solo con la imagen (una tarjeta, «comenta…») y `medir` no lo vio en la voz, añade el tramo `cta` a `estructura` desde esa parte.
- Si el original no pide nada, no hay tramo `cta`: monta con `--sin-cta` o dile en una línea que pones la suya.
- Volver a lanzar `medir` conserva lo que ya rellenaste.

## 5 · Preparar sus vídeos

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/montaje/montar.mjs" "<vídeo o carpeta>" --tipo <tipo> --nombre <pieza> --solo-preparar
```

- **Tipo:** el que pida el formato (`hablando`, `lista` si cuenta puntos, `historia`…). Mira la tabla de `editar`.
- **Mira** `trabajo/<pieza>/mirar/encuadre.jpg` y lee `transcripcion.txt`:
  - `--cara x0,y0,x1,y1`: la caja de la cara, **de la frente a la barbilla, sin el pelo**. Si la pones demasiado grande, no cabrán los rótulos.
  - Escribe `gancho.texto_pantalla` y `texto_pantalla` con **sus** palabras, anclados a palabras que **él** dice.
- **Tarjetas y gancho grande:** lee `transcripcion.txt` y escribe sus textos con lo que **él** dice en ese momento de su vídeo (la receta se escala a su duración: la parte que en el original va al 20 % va al 20 % del suyo).
- **Duración:** compara lo que dura su voz con `duracion_total` de la receta.
  - Si su material es más del doble de largo, propón un trozo con `--desde` y `--hasta`.
  - Si es mucho más corto, avisa de que saldrá más corto.
  - La estructura se escala sola a su duración, y el montaje lo avisa.

Después valida la receta:

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/referencia/receta.mjs" validar "<receta.json>"
```

Corrige hasta que dé `"ok": true`. También rechaza los rótulos que copian 4 palabras seguidas del reel ajeno.

## 6 · Plan y permiso

Enséñale un plan de **5 líneas o menos** y la hoja de contactos del reel: pon la ruta de `contact-sheet.jpg` como enlace para que la abra. Por ejemplo:

> 1. Gancho: tu frase «…» en grande arriba durante 1,5 s, como él.
> 2. Ritmo: unos 0,7 cortes por segundo (cortes de pausas + golpes de zoom).
> 3. Subtítulos abajo, en mayúsculas, 3 palabras, la que suena en tu color.
> 4. Un rótulo por cada punto de tu lista.
> 5. Planos: tus capturas arriba y tú abajo en la parte central, 3 planos de tus clips y 3 tarjetas con tu marca. Al final, «Comenta X».

Pregunta: **«¿Lo monto así?»** y espera su «sí» o sus cambios.

## 7 · Montar

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/montaje/montar.mjs" "<vídeo o carpeta>" --tipo <tipo> --nombre <pieza> --receta "<receta.json>" --cara x0,y0,x1,y1 [--recursos "<carpeta>"]
```

- No pongas `--estilo`: el formato lo fija la receta.
- `--recursos` solo si sus recursos no están en `mis-videos/recursos/` (esa carpeta se usa sola).
- La pantalla partida pone a la persona abajo con la cara **debajo** de los subtítulos. Si su cara es demasiado grande para la mitad de abajo, esa parte va con la cara entera y el montaje lo avisa.
- Sin recursos ni claves: los planos de recurso salen como tarjetas con su marca y la pantalla partida como su cara. El montaje lo avisa: díselo en una línea y ofrécele ponerlos en `mis-videos/recursos/` para rehacerlo.
- La orden sigue donde iba (no vuelve a transcribir). Pasa la QA sola y no entrega si falla.

## 8 · Comprobar que se parece

```
NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/referencia/receta.mjs" comparar "<receta.json>" "<TRABAJO>/trabajo/<pieza>"
```

Mide el vídeo montado con el mismo detector que el original:

- cortes por segundo dentro de ±20 %;
- la misma estructura (gancho y llamada a la acción en su sitio);
- el mismo estilo de subtítulos (posición, mayúsculas, palabras por golpe y palabra activa);
- las mismas capas en sus partes (±1 parte): gancho grande, recursos, pantalla partida y tarjetas;
- la QA en PASS.

Si da `FAIL`, cada fallo trae una `pista`:

- **Va más rápido:** relanza la misma orden con `--umbral 0.6` (quita menos pausas).
- **Va más lento:** sube `ritmo.cortes_por_segundo` de la receta un 10-20 % y relanza.
- **Falta el gancho o la llamada a la acción:** casi siempre la caja de `--cara` es demasiado grande.
- **Posición de los subtítulos:** si el montaje avisa de que ahí está la cara (primer plano), no se fuerza: van justo debajo de la cara. Díselo en una línea.

Antes de decir que está bien, haz `Read` de las dos hojas y compáralas a ojo: `contact-sheet.jpg` del original y `trabajo/<pieza>/contactos.jpg` del montado. Mira que:

- se vean las mismas capas en los mismos momentos (texto gigante al principio, planos de recurso, pantalla partida, tarjetas);
- los subtítulos no tapen la cara (en la pantalla partida van en la línea de corte, encima de su cabeza);
- las tarjetas se lean y pasen las 6 reglas de dirección de arte de `editar`.

## 9 · Entregar

Como en `editar`:

- Rellena `listos/<…>/texto-para-publicar.txt` en su tono. **No copies el pie del reel ajeno.**
- Entrega en 4 líneas: dónde está, qué formato copiaste, el aviso de música y cómo pasarlo al móvil.

## Si el reel usa planos que el cliente no tiene

Por ejemplo, grabaciones de pantalla, producto o b-roll. El montaje los rellena en este orden:

1. **Sus clips, fotos y capturas** (`mis-videos/recursos/` o `--recursos`). Se reparten solos: vídeos primero a pantalla completa, capturas primero arriba de la pantalla partida. Para fijar uno, pon su nombre en `partes[N].recurso`.
2. **Stock de Pexels o Pixabay**, solo si tiene su clave y pusiste `busqueda` en la parte. Se guarda en `trabajo/<pieza>/recursos/stock/`.
3. **Una tarjeta con su marca** (frase de lo que dice en ese momento, o la de `partes[N].tarjeta`). Es lo que sale si no hay nada más.
4. **Vídeo IA**, solo si tiene clave de MuAPI y acepta el coste. Pon la descripción en `partes[N].ia`, dile antes que cuesta créditos de su cuenta de MuAPI (el precio está en la página del modelo) y, con su «sí», monta con `--ia`. El recibo apunta lo gastado.
