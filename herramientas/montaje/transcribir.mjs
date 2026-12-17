import '../comun/arranque.mjs';
// transcribir.mjs — voz → palabras con tiempo: [{word, start, end}] (segundos). Requisito T6.
//   · Gratis (por defecto): `hyperframes transcribe` en local (Parakeet si está instalado y cubre el idioma; si no, Whisper
//     con --model small). Los vídeos no salen del ordenador.
//   · De pago, solo si hay clave ELEVENLABS_API_KEY: ElevenLabs Scribe (el audio va a su API). Si la clave falla → gratis (C4).
// Uso:  node herramientas/montaje/transcribir.mjs <audio|vídeo> [salida.json] [--idioma es] [--motor auto|gratis|scribe]
// Desde código:  const r = await transcribir('voz.wav', { idioma: 'es' })  →  { palabras, motor, segundos, aviso? }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tieneClave, clave, REQUISITOS } from '../comun/rutas.mjs';
import { whisperParaTranscribir, infoParakeet } from '../instalar/entorno.mjs';
import { ffmpeg, duracion, hf, argumentos, escribirJson } from './util.mjs';

// V8 (16-dic-2026): la documentación de ElevenLabs usa «scribe_v2» en sus ejemplos. Se puede cambiar sin tocar código.
export const MODELO_SCRIBE = process.env.ESCALAPP_SCRIBE_MODELO || 'scribe_v2';

// Palabras limpias, en orden y con tiempos válidos.
export function normalizarPalabras(lista) {
  return (lista ?? [])
    .map((w) => ({ word: String(w.word ?? w.text ?? '').trim(), start: Number(w.start), end: Number(w.end) }))
    .filter((w) => w.word && Number.isFinite(w.start) && Number.isFinite(w.end))
    .map((w) => ({ word: w.word, start: +w.start.toFixed(3), end: +Math.max(w.end, w.start + 0.02).toFixed(3) }))
    .sort((a, b) => a.start - b.start);
}

// Audio mono 16 kHz: lo que mejor entienden los motores y lo más ligero de subir.
function extraerAudio(entrada, salida) {
  ffmpeg(['-i', entrada, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', salida]);
}

// Parakeet (motor local de HyperFrames, sin compilar nada: runtime sherpa-onnx de npm + modelo de ~640 MB).
// Entiende estos idiomas (y detecta cuál es); para otros (euskera, catalán, gallego…) hace falta whisper-cli.
export const IDIOMAS_PARAKEET = ['bg', 'hr', 'cs', 'da', 'nl', 'en', 'et', 'fi', 'fr', 'de', 'el', 'hu', 'it', 'lv', 'lt', 'mt', 'pl', 'pt', 'ro', 'sk', 'sl', 'es', 'sv', 'ru', 'uk'];
// Descarga única (lo lanza Claude tras avisar al cliente): node herramientas/montaje/transcribir.mjs --instalar-motor
export function instalarParakeet() {
  const r = hf(['models', 'install', 'parakeet']);
  if (r.status !== 0) throw new Error(`No pude instalar Parakeet: ${(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' | ')}`);
  return true;
}

async function transcribirGratis(wav, { idioma }) {
  const w = whisperParaTranscribir();
  const idioma2 = String(idioma || 'es').slice(0, 2).toLowerCase();
  // Windows con tildes o ñ en las rutas: si Parakeet ya está y entiende el idioma, se usa tal cual; si no, whisper-cli
  // trabaja en la carpeta sin tildes (modelo, audio y temporal allí) y se borra lo copiado al acabar.
  const enAscii = Boolean(w?.ascii) && !(IDIOMAS_PARAKEET.includes(idioma2) && infoParakeet().ok);
  let dir = path.dirname(wav);
  let nombre = path.basename(wav);
  let env = w && !w.ascii ? { HYPERFRAMES_WHISPER_PATH: w.exe } : {};
  let trabajo = null;
  if (enAscii) {
    const tmpAscii = path.join(w.ascii, 'tmp');
    trabajo = fs.mkdtempSync(path.join(tmpAscii, 't-'));
    fs.copyFileSync(wav, path.join(trabajo, 'audio.wav'));
    dir = trabajo;
    nombre = 'audio.wav';
    env = { HYPERFRAMES_WHISPER_PATH: w.exe, HYPERFRAMES_CACHE_DIR: path.join(w.ascii, 'cache'), TEMP: tmpAscii, TMP: tmpAscii };
  }
  try {
    return transcribirConHyperframes({ dir, nombre, env, idioma });
  } finally {
    if (trabajo) fs.rmSync(trabajo, { recursive: true, force: true });
  }
}

function transcribirConHyperframes({ dir, nombre, env, idioma }) {
  const args = ['transcribe', nombre, '--dir', '.', '--model', REQUISITOS.whisper_modelo || 'small', '--json'];
  if (idioma) args.push('--language', idioma);
  const r = hf(args, { cwd: dir, env });
  const lineas = (r.stdout || '').trim().split(/\r?\n/).filter((l) => l.trim().startsWith('{'));
  let fin = null;
  for (const l of lineas) { try { const j = JSON.parse(l); if ('ok' in j) fin = j; } catch { /* línea de progreso */ } }
  if (!fin?.ok) {
    const sinParakeet = !IDIOMAS_PARAKEET.includes(String(idioma || 'es').slice(0, 2));
    const motivo = fin?.reason === 'whisper_unavailable'
      ? (sinParakeet
        ? `no hay whisper-cli y el idioma «${idioma}» no lo entiende Parakeet. Opciones: lanzar «empezar» para instalar whisper-cli, o poner una clave de ElevenLabs (transcribe en la nube).`
        : 'no hay motor de transcripción local. Instala Parakeet (descarga única de ~660 MB, sin compilar nada): node herramientas/montaje/transcribir.mjs --instalar-motor — o lanza «empezar».')
      : `hyperframes transcribe no terminó bien: ${fin?.error?.message || fin?.message || (r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-3).join(' | ')}`;
    throw new Error(`TRANSCRIPCION_FALLA: ${motivo}`);
  }
  const ruta = fin.transcriptPath && fs.existsSync(fin.transcriptPath) ? fin.transcriptPath : path.join(dir, 'transcript.json');
  const crudo = JSON.parse(fs.readFileSync(ruta, 'utf8'));
  const lista = Array.isArray(crudo) ? crudo : crudo.words ?? [];
  return { palabras: normalizarPalabras(lista), motor: `local:${fin.engine ?? 'whisper'}${fin.model ? `/${fin.model}` : ''}`, idiomaDetectado: fin.detectedLanguage ?? null };
}

async function transcribirScribe(wav, { idioma }) {
  const fd = new FormData();
  fd.append('model_id', MODELO_SCRIBE);
  fd.append('timestamps_granularity', 'word');
  if (idioma) fd.append('language_code', idioma);
  fd.append('file', new Blob([fs.readFileSync(wav)]), 'audio.wav');
  const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
    method: 'POST', headers: { 'xi-api-key': clave('ELEVENLABS_API_KEY') }, body: fd, signal: AbortSignal.timeout(900000),
  });
  if (!r.ok) {
    const e = new Error(`SCRIBE_${r.status}`);
    e.clave = r.status === 401 || r.status === 403;
    throw e;
  }
  const j = await r.json();
  const palabras = normalizarPalabras((j.words ?? []).filter((w) => w.type === 'word').map((w) => ({ word: w.text, start: w.start, end: w.end })));
  return { palabras, motor: `elevenlabs:${MODELO_SCRIBE}`, idiomaDetectado: j.language_code ?? null };
}

// motor: 'auto' (Scribe si hay clave, si no gratis) · 'gratis' · 'scribe'.
export async function transcribir(entrada, { idioma = 'es', motor = 'auto', tmp = null } = {}) {
  const dir = tmp ?? fs.mkdtempSync(path.join(os.tmpdir(), 'escalapp-transcribir-'));
  fs.mkdirSync(dir, { recursive: true });
  const wav = path.join(dir, 'audio.wav');
  extraerAudio(entrada, wav);
  const segundos = +duracion(wav).toFixed(1);
  const quiereScribe = motor === 'scribe' || (motor === 'auto' && tieneClave('ELEVENLABS_API_KEY'));
  let aviso = null;
  try {
    if (quiereScribe) {
      try {
        return { ...(await transcribirScribe(wav, { idioma })), segundos, aviso, pago: { servicio: 'ElevenLabs Scribe', segundos } };
      } catch (e) {
        aviso = e.clave
          ? 'La clave de ElevenLabs no vale o ha caducado: transcribo gratis en tu ordenador.'
          : `ElevenLabs no respondió bien (${e.message}): transcribo gratis en tu ordenador.`;
      }
    }
    return { ...(await transcribirGratis(wav, { idioma })), segundos, aviso, pago: null };
  } finally {
    if (!tmp) fs.rmSync(dir, { recursive: true, force: true });
    else fs.rmSync(wav, { force: true });
  }
}

// ---------- línea de órdenes ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['idioma', 'motor']);
  const [entrada, salida] = sueltos;
  if (opciones['instalar-motor']) {
    try { instalarParakeet(); console.log('Parakeet instalado: ya se puede transcribir gratis en este ordenador.'); process.exit(0); } catch (e) { console.error(e.message); process.exit(1); }
  }
  if (!entrada || !fs.existsSync(entrada)) {
    console.error('uso: node transcribir.mjs <audio|vídeo> [salida.json] [--idioma es] [--motor auto|gratis|scribe]  ·  node transcribir.mjs --instalar-motor');
    process.exit(2);
  }
  try {
    const r = await transcribir(entrada, { idioma: opciones.idioma ?? 'es', motor: opciones.motor ?? 'auto' });
    if (r.aviso) console.error(r.aviso);
    const destino = salida ?? `${entrada.replace(/\.[^.]+$/, '')}.palabras.json`;
    escribirJson(destino, r.palabras);
    console.log(`OK ${r.palabras.length} palabras (${r.motor}, ${r.segundos} s) → ${destino}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
