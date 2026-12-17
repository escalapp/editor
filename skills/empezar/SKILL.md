---
name: empezar
description: Prepara el editor de vídeo de Escalapp en este ordenador (instala lo que falte, guarda la marca del cliente, claves opcionales, una prueba y las actualizaciones automáticas). Úsala la primera vez, con «empezar» o «instala el editor», para cambiar la marca («cambia mi color / mi logo / mi CTA») o si falta una herramienta al editar.
---

# Empezar

Hablas con un cliente de Escalapp que NO es técnico.

- Frases cortas y sin jerga. No digas «PATH», «binario», «winget» ni «npm»: di «programas» o «herramientas».
- Una pregunta cada vez, con un ejemplo. Si tienes el panel de opciones, úsalo.
- El cliente nunca escribe comandos: los lanzas tú.
- **Nunca** uses `sudo`, nunca pidas la contraseña del ordenador y nunca instales Homebrew.
- **Nunca** pidas una clave en el chat. Nunca leas, muestres ni copies el archivo `.env`.
- Si sale un aviso de Windows o del Mac, dile qué botón pulsar.

## Rutas y cómo llamar a las herramientas

- Herramientas: `${CLAUDE_PLUGIN_ROOT}/herramientas/instalar/`.
- Carpeta de trabajo (TRABAJO): `~/EscalappEditor` (en Windows, `%USERPROFILE%\EscalappEditor`). Si existe la variable `ESCALAPP_EDITOR_DIR`, manda esa.
- **Pon siempre las rutas entre comillas.** La carpeta del usuario puede tener espacios, tildes o ñ.
- En Windows tu terminal puede ser PowerShell (sin Git Bash). Usa la sintaxis de la terminal que tengas. En PowerShell, para lanzar una ruta entre comillas pon `&` delante.
- Las herramientas hablan en JSON. Léelo tú y cuéntale al cliente solo lo que le importa.

**NODE** es el programa con el que lanzas todo. Prueba en este orden y quédate con el primero que dé una versión igual o mayor que `22.19.0`:

1. El Node portable del editor:
   - Windows: `"<TRABAJO>\.bin\node\node.exe" --version`
   - Mac: `"<TRABAJO>/.bin/node/bin/node" --version`
2. `node --version`

Cuando `comprobar.mjs` o `instalar.mjs` devuelvan `node.llamar` o `node_llamar`, usa esa ruta como NODE (`~` es la carpeta del usuario). Las habilidades `editar` y `como-este` usan el mismo NODE.

Ejemplo: `NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/instalar/comprobar.mjs"`

## 1 · Mirar el ordenador (sin instalar nada)

1. Busca NODE como se explica arriba.
2. Si hay NODE, lanza `comprobar.mjs` y después `instalar.mjs` sin `--si` (no instala nada: solo dice qué haría).
3. Mira estos campos del JSON:
   - `falta` y `listo`;
   - `disco.libre_gb`: si es menor de 5, avisa **antes** de instalar: «Te queda poco espacio en el disco. Libera unos 5 GB y seguimos.»;
   - `sistema.memoria_gb` menor de 8 o `sistema.nucleos` de 4 o menos: «Tu ordenador es algo justo: los vídeos tardarán un poco más en salir.»;
   - `carpeta_trabajo.marca` y `claves`;
   - `transcripcion`: qué motores pasan la voz a texto. `gratis` lista los gratis (`whisper`, `parakeet`); si está vacío, `instalar.mjs --si` pone uno;
   - `avisos`: cuéntalos en una línea cada uno.
4. Si `listo` es `true` y la marca ya está guardada, es una repetición. Di «Ya estaba todo listo.» y salta al paso 5 (prueba). Así acaba en menos de 2 minutos.

## 2 · Permiso (una sola vez) e instalación

Si falta algo, explícalo en 3 líneas como mucho y pide permiso **una vez**. Por ejemplo:

> Voy a instalar las herramientas para editar vídeo: ffmpeg (corta y une), yt-dlp (baja reels de ejemplo), el motor que pone rótulos y subtítulos y el que pasa tu voz a texto.
> Todo va a tu carpeta EscalappEditor. Es gratis y no te pide la contraseña.
> Tarda unos 10-20 minutos, casi todo descargando. ¿Empiezo?

Si NODE falta, añade «y Node, el programa que las hace funcionar». Con su «sí» ya no vuelvas a pedir permiso para instalar.

### 2a · Si NODE falta: el arranque

Va **antes** de lanzar ningún `.mjs`. Instala un Node portable en `<TRABAJO>/.bin/node`, bajado de nodejs.org y comprobado con su suma oficial. La versión tiene que coincidir con `node_portable.version` de `herramientas/comun/requisitos.json`.

**Windows (PowerShell).** Lanza este bloque tal cual. Si tu terminal es Bash, guárdalo como `arranque.ps1` en la carpeta de trabajo y lánzalo con `powershell -NoProfile -ExecutionPolicy Bypass -File "<ruta de arranque.ps1>"`.

<!-- arranque:windows -->
```powershell
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$V = '24.24.0'
$D = if ($env:ESCALAPP_EDITOR_DIR) { $env:ESCALAPP_EDITOR_DIR } else { Join-Path $HOME 'EscalappEditor' }
$A = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
$F = "node-v$V-win-$A.zip"; $T = Join-Path $D '.bin\descarga-node'
New-Item -ItemType Directory -Force -Path $T | Out-Null
Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$V/$F" -OutFile (Join-Path $T $F)
Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$V/SHASUMS256.txt" -OutFile (Join-Path $T 'SHASUMS256.txt')
$linea = Get-Content (Join-Path $T 'SHASUMS256.txt') | Where-Object { $_ -match (' ' + [regex]::Escape($F) + '$') } | Select-Object -First 1
if (-not $linea) { throw 'No encuentro la suma oficial de Node.' }
if ((Get-FileHash -Algorithm SHA256 (Join-Path $T $F)).Hash -ne $linea.Split(' ')[0]) { throw 'La descarga de Node no coincide con su suma oficial: no se usa.' }
Expand-Archive -LiteralPath (Join-Path $T $F) -DestinationPath $T -Force
$N = Join-Path $D '.bin\node'; if (Test-Path $N) { Remove-Item -Recurse -Force $N }
Move-Item (Join-Path $T "node-v$V-win-$A") $N; Remove-Item -Recurse -Force $T
& (Join-Path $N 'node.exe') --version
```

En Windows no se usa winget para Node: su paquete solo trae un instalador que pide administrador.

**Mac.** Si ya hay Homebrew (`command -v brew` responde), lanza `brew install node`; NODE será `"$(brew --prefix)/bin/node"`. Si no hay Homebrew, lanza este bloque tal cual:

<!-- arranque:mac -->
```bash
(
set -e
v=24.24.0
d="${ESCALAPP_EDITOR_DIR:-$HOME/EscalappEditor}"
a=$(uname -m); [ "$a" = "x86_64" ] && a=x64
f="node-v$v-darwin-$a.tar.gz"; t="$d/.bin/descarga-node"
mkdir -p "$t"; cd "$t"
curl -fsSL -o "$f" "https://nodejs.org/dist/v$v/$f"
curl -fsSL -o SHASUMS256.txt "https://nodejs.org/dist/v$v/SHASUMS256.txt"
grep " $f\$" SHASUMS256.txt | shasum -a 256 -c -
rm -rf "$d/.bin/node"; mkdir -p "$d/.bin/node"
tar -xzf "$f" -C "$d/.bin/node" --strip-components 1
cd "$d"; rm -rf "$t"
"$d/.bin/node/bin/node" --version
)
```

Después vuelve al paso 1 para lanzar `comprobar.mjs` con el NODE nuevo.

### 2b · Instalar lo que falta

Lanza `NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/instalar/instalar.mjs" --si`.

- Puede tardar más de 10 minutos. Lánzalo en segundo plano y espera a que acabe. Si se corta, vuelve a lanzarlo: sigue donde iba y no repite lo hecho.
- Mientras espera, dile al cliente una frase: «Esto tarda un rato. Si quieres, ve pensando el nombre de tu negocio y tu logo.»
- Al acabar, usa `node_llamar` como NODE.
- `avisos`: cuéntalos en una línea cada uno.
- `fallos` con `requerido: true`: sigue «Si algo falla», más abajo.
- Transcripción: siempre queda un motor gratis. whisper-cli si se puede (Windows, también con tildes o ñ en la carpeta del usuario; Mac con Homebrew) y, si no, Parakeet (descarga única de unos 640 MB). Parakeet no entiende euskera, catalán ni gallego.

Si aparece algún aviso del sistema:

- Windows, «¿Quieres permitir que esta aplicación haga cambios?»: «Pulsa **Sí**.»
- Windows, aviso del antivirus (Seguridad de Windows) sobre un programa del editor: «Pulsa **Permitir**.» Después vuelve a lanzar `instalar.mjs --si`.
- Mac, «no se puede abrir porque no se puede verificar el desarrollador»: «Abre **Ajustes del Sistema → Privacidad y seguridad** y pulsa **Abrir igualmente**.»

## 3 · La marca

Lanza `marca.mjs leer`.

- Si `existe` es `true` y `faltan` está vacío, resume en una línea: «Tu marca ya está guardada: Fit con Ana, azul y blanco, letra Montserrat.» No preguntes nada más, salvo que el cliente quiera cambiar algo.
- Si no, pregunta **solo lo que falte**, de una en una. **Guarda cada respuesta en cuanto llegue** con `marca.mjs guardar --<dato> "<valor>"`. Así, si se corta, se sigue donde iba.

Orden y preguntas:

1. **Nombre** (`--nombre`): «¿Cómo se llama tu negocio? Por ejemplo: «Fit con Ana».»
2. **Logo** (`--logo`):
   - lanza `marca.mjs carpeta`, que abre la carpeta `marca`;
   - di: «Te he abierto la carpeta "marca". Arrastra ahí tu logo (una imagen PNG o JPG) y dime «listo». Si no tienes logo, dime «sin logo».»;
   - pasa la ruta completa de la imagen que aparezca en `imagenes`, o `--logo ninguno` si no tiene logo;
   - si el cliente arrastra el logo al chat y ves su ruta, también vale.
3. **Colores** (`--colores "#principal,#secundario[,#acento]"`):
   - mira el logo (ábrelo como imagen) y propón 2 o 3 colores con nombres normales: «De tu logo saco azul oscuro, blanco y rojo. ¿Te valen?»;
   - sin logo: «Dime 2 o 3 colores de tu marca. Por ejemplo: negro, blanco y naranja.»;
   - tú los pasas a código #RRGGBB. El primero es el principal (el fondo), el segundo el del texto y el tercero el de los detalles.
4. **Letra** (`--fuente`), solo una de estas 5: «¿Qué letra te gusta? Montserrat (moderna), Inter (limpia), Anton (alta y gruesa), Bebas Neue (titulares en mayúsculas) o Poppins (redondeada).» Si duda, recomienda una según su tono.
5. **Tono** (`--tono`): «¿Cómo hablas a tu gente: cercano, serio o enérgico?»
6. **Llamada a la acción** (`--cta`): «¿Qué sueles pedir al final de tus vídeos? Por ejemplo: «Comenta PLAN».»
7. **Idioma** (`--idioma`): «¿En qué idioma hablas en tus vídeos? Español, euskera, catalán, inglés…» Guarda el código corto: es, eu, ca, en…

Para cerrar, resume la marca en una línea.

**Cambios más tarde (B3).** Con frases como «cambia mi color», «mi logo» o «mi CTA», usa `marca.mjs cambiar`:

- color: `--principal`, `--secundario`, `--acento` o `--colores`;
- logo: primero `marca.mjs carpeta`, luego `--logo "<ruta>"`;
- llamada a la acción: `--cta`.

Confírmalo en una línea. No hace falta repetir la instalación.

## 4 · Claves opcionales

Lanza `claves.mjs estado`.

- **Primera vez.** Ofrécelas así: «Hay 4 extras opcionales. Sin ellos todo funciona gratis: ElevenLabs (mejor transcripción y música, de pago), Pexels y Pixabay (vídeos de recurso gratis) y MuAPI (vídeo con IA, pago por uso). ¿Quieres poner alguno ahora? También se puede más tarde.»
- **Si dice que sí:**
  1. Lanza `claves.mjs abrir`, que abre el archivo de claves en el bloc de notas (Mac: TextEdit).
  2. Di: «Te he abierto un archivo. Pega cada clave justo después del signo =, guarda (Ctrl+S; en Mac, Cmd+S), ciérralo y dime «listo». No me pegues la clave aquí en el chat.» El archivo ya explica dónde se consigue cada clave.
  3. Con su «listo», lanza `claves.mjs probar`.
  4. Di en una línea qué clave funciona y cuál no. Si alguna sale `mala`, usa el `mensaje` del JSON: el editor sigue por el camino gratis.
- **Si pega una clave en el chat de todas formas:** no la repitas ni la uses. Di: «Mejor ponla en el archivo, no aquí. Por seguridad, cuando puedas crea una nueva en esa web y borra esta.»
- **Repetición.** No ofrezcas las claves otra vez: di en una línea cuáles hay.
- **Idioma sin motor gratis.** Si el idioma es euskera, catalán o gallego, lanza `comprobar.mjs` y mira `transcripcion.aviso`. Si hay aviso, díselo en una línea y recomiéndale la clave de ElevenLabs (o vuelve a lanzar `instalar.mjs --si` si el aviso dice que whisper-cli se puede poner).

## 5 · Privacidad (una línea) y prueba

Privacidad, una línea:

- sin claves: «Tus vídeos se quedan en tu ordenador: el editor no manda nada a Escalapp ni a nadie.»;
- con claves, añade solo la que haya. Por ejemplo: «Si usas ElevenLabs, el audio va a ElevenLabs para transcribirlo.»

Prueba: lanza `NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/instalar/prueba.mjs"`. Monta de verdad un vídeo de muestra de 8 segundos (cortes, subtítulos y revisión de calidad) y no lo guarda en `listos`. Tarda 1-3 minutos; la primera vez puede tardar algo más porque baja el modelo de voz. Lánzalo en segundo plano y espera.

- `ok: true`: sigue al paso 6.
- `ok: false`: mira el `error` del paso que falla, arréglalo (normalmente, volviendo a lanzar `instalar.mjs --si`) y repite la prueba. Solo con la prueba en verde se dice «listo».

## 6 · Actualizaciones automáticas

Lanza `NODE "${CLAUDE_PLUGIN_ROOT}/herramientas/instalar/actualizaciones.mjs" activar`. Enciende las actualizaciones del editor y lo comprueba (guarda antes una copia de cada archivo que cambia).

- `ok: true`: di «Las mejoras del editor te llegarán solas: basta con cerrar y abrir Claude de vez en cuando.»
- `ok: false` con `guia_a_mano`: guía al cliente con esos pasos, uno a uno, esperando su «hecho» en cada uno. Después lanza `actualizaciones.mjs estado` y confirma.
- `ok: false` con `apagado_por`: un ajuste del ordenador apaga todas las actualizaciones de Claude. No lo cambies. Di: «En este ordenador las mejoras no llegan solas. Cuando quieras actualizar el editor, dímelo.» Para actualizar, lanza `claude plugin update editor@<nombre>` (el `nombre` de `marketplaces`) y pídele que cierre y abra Claude.

En una repetición, lanza `actualizaciones.mjs estado`: si ya está encendido, no digas nada.

## 7 · Listo

Di «¡Listo! Tu editor ya funciona.» y da estas 3 frases de ejemplo:

1. «Hazme uno como este: [pega el enlace de un reel] con los vídeos de mis-videos»
2. «Edítame el vídeo que he puesto en mis-videos, es un top 3»
3. «Cambia mi color principal a verde»

Añade una línea: «Pon tus vídeos en la carpeta EscalappEditor/mis-videos. Los terminados salen en EscalappEditor/listos.»

## Si algo falla

1. Intenta arreglarlo tú, como mucho 2 veces:
   - vuelve a lanzar `instalar.mjs --si`;
   - si falla lo mismo, lánzalo con `--si --portable` (sin winget ni brew);
   - mira la conexión y el espacio en disco.
2. Si sigue fallando, lanza `diagnostico.mjs --paso "<qué estabas haciendo>" --error "<el error, corto>"`.
3. Enseña el parte al cliente. Antes, comprueba que no lleva claves, nombres ni rutas personales: la herramienta ya los quita.
4. Di: «No he podido arreglarlo solo. Te he dejado un parte en EscalappEditor/parte-para-escalapp.txt. Mándaselo a Escalapp: no lleva claves ni datos tuyos.»
