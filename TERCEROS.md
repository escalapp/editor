# Herramientas de terceros

El editor no copia dentro del repositorio el código de estas herramientas: se instalan desde su origen oficial en el ordenador del cliente. Cada una mantiene su propia licencia.

| Herramienta | Para qué | Licencia | Origen |
|---|---|---|---|
| ffmpeg / ffprobe | Cortar, unir, convertir y medir vídeo y audio | LGPL/GPL (según la compilación) | https://ffmpeg.org |
| Node.js | Ejecutar las herramientas del editor | MIT | https://nodejs.org |
| HyperFrames | Subtítulos, rótulos y gráficos (HTML a vídeo) y transcripción local | Apache-2.0 | https://github.com/heygen-com/hyperframes |
| yt-dlp | Descargar el reel de referencia | Unlicense | https://github.com/yt-dlp/yt-dlp |
| gallery-dl | Descargar el reel de referencia (opcional) | GPL-2.0 | https://github.com/mikf/gallery-dl |
| whisper.cpp (whisper-cli) | Transcripción local palabra a palabra (la usa HyperFrames) | MIT | https://github.com/ggml-org/whisper.cpp |
| Parakeet TDT 0.6B v3 (NVIDIA) | Modelo de transcripción local cuando no hay whisper-cli. Lo baja HyperFrames (`hyperframes models install parakeet`) en versión int8 para sherpa-onnx, con su suma SHA-256 | CC-BY-4.0 (© NVIDIA) | https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3 (conversión: https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8) |
| sherpa-onnx (`sherpa-onnx-node` 1.13.8) | Motor que ejecuta Parakeet en el ordenador. Lo baja HyperFrames desde npm (trae ONNX Runtime, MIT) | Apache-2.0 | https://github.com/k2-fsa/sherpa-onnx |
| GSAP 3.15.0 | Animación de subtítulos y rótulos dentro de HyperFrames. Se baja de jsDelivr (`cdn.jsdelivr.net/npm/gsap@3.15.0`) y se guarda en `~/EscalappEditor/.bin` | Licencia estándar «No Charge» de GSAP | https://gsap.com/standard-license |
| Chrome headless shell | Render de HyperFrames (lo baja HyperFrames, versión fija) | BSD (Chromium) | https://developer.chrome.com/blog/chrome-headless-shell |

Servicios opcionales, solo si el cliente pone su propia clave (se usan al montar; lo que bajan va a `trabajo/<pieza>/recursos/` y nunca entra al repositorio):

| Servicio | Para qué | Condiciones | Origen |
|---|---|---|---|
| Pexels API | Planos de recurso de stock | Gratis, sin atribución obligatoria (licencia de Pexels) | https://www.pexels.com/license/ |
| Pixabay API | Planos de recurso de stock | Gratis (licencia de contenido de Pixabay) | https://pixabay.com/service/license-summary/ |
| ElevenLabs (Scribe) | Transcripción más precisa | De pago, con la cuenta del cliente | https://elevenlabs.io |
| MuAPI | Vídeo generado con IA | Pago por uso, con la cuenta del cliente; Claude avisa del coste antes | https://muapi.ai |

Binarios portables (cuando no hay winget ni Homebrew), descargados de estas fuentes y comprobados con su suma SHA-256:

- Node.js: https://nodejs.org/dist (SHASUMS256 oficial).
- ffmpeg para Windows: compilaciones de Gyan Doshi, https://www.gyan.dev/ffmpeg/builds (publicadas en https://github.com/GyanD/codexffmpeg).
- ffmpeg para Mac (arm64 e Intel): compilaciones de Martin Riedl, https://ffmpeg.martin-riedl.de.
- Las dos compilaciones de ffmpeg (Gyan essentials 9.1 y Martin Riedl 9.1) traen el filtro `zscale` (zimg), que usa el paso de HDR a SDR. El ffmpeg de Homebrew no lo trae: por eso en Mac ffmpeg va siempre portable. Comprobado el 17-dic-2026; `comprobar.mjs` lo vuelve a mirar en cada ordenador (`ffmpeg.zscale`).
- yt-dlp: https://github.com/yt-dlp/yt-dlp/releases. gallery-dl: https://codeberg.org/mikf/gallery-dl/releases. whisper.cpp: https://github.com/ggml-org/whisper.cpp/releases.

Recursos incluidos en el repositorio (sonidos, tipos de letra, muestras de prueba): cada carpeta de `recursos/` lleva su `LICENCIAS.md`.

Ideas de diseño tomadas (sin copiar código): flujo de trabajo de [video-use](https://github.com/browser-use/video-use) (MIT) y el «recibo» por render de [Kinocut](https://github.com/KyaniteLabs/kinocut) (Apache-2.0).
