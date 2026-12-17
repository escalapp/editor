// Importa este módulo PRIMERO en cada herramienta que se lanza directamente (montar, transcribir, qa, referencia…):
//   import '../comun/arranque.mjs';
// Pone delante en el PATH los programas portables de ~/EscalappEditor/.bin (Node, ffmpeg, whisper…)
// y define las variables que HyperFrames necesita (HYPERFRAMES_FFMPEG_PATH, HYPERFRAMES_FFPROBE_PATH,
// HYPERFRAMES_WHISPER_PATH, HYPERFRAMES_NO_TELEMETRY). Sin esto, una herramienta no ve lo que instaló `empezar`.
import { prepararEntorno } from '../instalar/entorno.mjs';

prepararEntorno();
