// Utilidades del motor de montaje: ffmpeg/ffprobe con rutas seguras, sondeo de vídeo, JSON, argumentos y estado.
// Todo pasa los argumentos como lista (nunca una línea de shell): así funcionan las rutas con espacios, tildes y ñ.
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { binario, CARPETAS, RAIZ_PLUGIN, REQUISITOS } from '../comun/rutas.mjs';

export { RAIZ_PLUGIN, REQUISITOS };
export const ANCHO = 1080;
export const ALTO = 1920;
export const FPS = 30;
export const r3 = (n) => Math.round(Number(n) * 1000) / 1000;
export const r2 = (n) => Math.round(Number(n) * 100) / 100;

let _ff = null;
let _fp = null;
export function ffmpegBin() {
  if (!_ff) _ff = binario('ffmpeg');
  if (!_ff) throw new Error('FALTA_FFMPEG: no encuentro ffmpeg. Lanza la habilidad «empezar» para instalarlo.');
  return _ff;
}
export function ffprobeBin() {
  if (!_fp) _fp = binario('ffprobe');
  if (!_fp) throw new Error('FALTA_FFPROBE: no encuentro ffprobe. Lanza la habilidad «empezar» para instalarlo.');
  return _fp;
}

// Opción para leer el grafo de filtros desde un fichero. ffmpeg 9 quitó «-filter_complex_script»;
// desde ffmpeg 7 vale «-/filter_complex <fichero>». Las compilaciones nocturnas (N-…) son recientes.
let _optScript = null;
export function argFiltroScript() {
  if (_optScript) return _optScript;
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-version'], { encoding: 'utf8' });
  const m = (r.stdout || '').match(/ffmpeg version (?:n)?(\d+)\./i);
  _optScript = m && Number(m[1]) < 7 ? '-filter_complex_script' : '-/filter_complex';
  return _optScript;
}

// ffmpeg síncrono. Lanza un error con la cola de stderr si falla.
export function ffmpeg(args, { silencioso = true } = {}) {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', ...(silencioso ? ['-loglevel', 'error'] : []), '-y', ...args], {
    encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true,
  });
  if (r.status !== 0) throw new Error(`ffmpeg falló (código ${r.status}): ${(r.stderr || '').trim().split(/\r?\n/).slice(-6).join(' | ')}`);
  return r;
}

// ffmpeg que devuelve stderr (para filtros de análisis: silencedetect, ebur128, blackdetect…). No lanza por el código.
export function ffmpegAnalisis(args) {
  const r = spawnSync(ffmpegBin(), ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  return r.stderr || '';
}

// ffmpeg asíncrono (los pasos largos): así un corte con Ctrl+C no deja el estado a medias como «hecho».
export function ffmpegAsync(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegBin(), ['-hide_banner', '-loglevel', 'error', '-y', ...args], { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-20000); });
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg falló (código ${c}): ${err.trim().split(/\r?\n/).slice(-6).join(' | ')}`))));
  });
}

export function ffprobeJson(archivo) {
  const r = spawnSync(ffprobeBin(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', archivo], {
    encoding: 'utf8', maxBuffer: 1 << 26, windowsHide: true,
  });
  if (r.status !== 0) throw new Error(`ffprobe no pudo leer ${path.basename(archivo)}: ${(r.stderr || '').trim().slice(0, 300)}`);
  return JSON.parse(r.stdout);
}

export function duracion(archivo) {
  const j = ffprobeJson(archivo);
  const d = Number(j.format?.duration);
  if (Number.isFinite(d) && d > 0) return d;
  const v = j.streams?.find((s) => s.codec_type === 'video');
  return Number(v?.duration) || 0;
}

// Qué es un vídeo: tamaño ya girado, HDR, audio, fps y duración.
export function sondear(archivo) {
  const j = ffprobeJson(archivo);
  const v = j.streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  const a = j.streams.find((s) => s.codec_type === 'audio');
  if (!v) throw new Error(`SIN_VIDEO: ${path.basename(archivo)} no tiene imagen.`);
  let rot = 0;
  for (const sd of v.side_data_list ?? []) if (sd.rotation != null) rot = Number(sd.rotation);
  if (v.tags?.rotate) rot = Number(v.tags.rotate);
  const girado = Math.abs(rot) % 180 === 90;
  const ancho = girado ? v.height : v.width;
  const alto = girado ? v.width : v.height;
  const trc = v.color_transfer ?? '';
  const hdr = /arib-std-b67|smpte2084/.test(trc) || v.color_primaries === 'bt2020' || /bt2020/.test(v.color_space ?? '')
    || (/10le|10be|12le/.test(v.pix_fmt ?? '') && /bt2020|arib|2084/.test(`${v.color_primaries}${trc}`));
  const [n, dd] = String(v.avg_frame_rate || v.r_frame_rate || '30/1').split('/').map(Number);
  return {
    archivo, ancho, alto, rotacion: rot, vertical: alto >= ancho, hdr, transferencia: trc || null,
    pix_fmt: v.pix_fmt, codec: v.codec_name, fps: dd ? n / dd : n, audio: !!a,
    duracion: Number(j.format?.duration) || Number(v.duration) || 0,
  };
}

// Filtros que tiene este ffmpeg (para elegir el camino de color si falta zscale).
let _filtros = null;
export function tieneFiltro(nombre) {
  if (!_filtros) {
    const r = spawnSync(ffmpegBin(), ['-hide_banner', '-filters'], { encoding: 'utf8', maxBuffer: 1 << 24, windowsHide: true });
    _filtros = new Set((r.stdout || '').split(/\r?\n/).map((l) => l.trim().split(/\s+/)[1]).filter(Boolean));
  }
  return _filtros.has(nombre);
}

// En la cadena de un filtro de ffmpeg, una ruta de Windows lleva «:» y «\» que hay que escapar.
export function rutaFiltro(p) {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

// ---------- JSON y estado ----------
export function leerJson(ruta, porDefecto = undefined) {
  if (!fs.existsSync(ruta)) {
    if (porDefecto !== undefined) return porDefecto;
    throw new Error(`No existe ${ruta}`);
  }
  return JSON.parse(fs.readFileSync(ruta, 'utf8').replace(/^\uFEFF/, ''));
}
export function escribirJson(ruta, datos) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const tmp = `${ruta}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(datos, null, 2)}\n`);
  fs.renameSync(tmp, ruta); // escritura atómica: un corte nunca deja un JSON a medias
}

export const huella = (obj) => crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 12);

// Huella barata de un archivo (ruta + tamaño + fecha): detecta si el cliente cambió el original.
export function huellaArchivo(p) {
  const s = fs.statSync(p);
  return `${path.basename(p)}:${s.size}:${Math.round(s.mtimeMs)}`;
}

// ---------- argumentos ----------
// --clave valor · --bandera · sueltos. Las claves con guion se quedan tal cual («--sin-cortes» → opciones['sin-cortes']).
export function argumentos(argv, conValor = []) {
  const opciones = {};
  const sueltos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) opciones[k] = v;
      else if (conValor.includes(k)) opciones[k] = argv[++i];
      else opciones[k] = true;
    } else sueltos.push(a);
  }
  return { opciones, sueltos };
}

// ---------- nombres ----------
export function slug(texto, max = 40) {
  return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max) || 'pieza';
}
export function fechaHoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const EXT_VIDEO = /\.(mov|mp4|m4v|mkv|webm|avi|3gp)$/i;

// Lista de vídeos de una carpeta, ordenados por nombre y, a igualdad, por fecha (caso límite «clips desordenados»).
export function videosDeCarpeta(dir) {
  return fs.readdirSync(dir).filter((f) => EXT_VIDEO.test(f) && !f.startsWith('.'))
    .map((f) => path.join(dir, f))
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }) || fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs);
}

// ---------- HyperFrames sin ruido ----------
// Igual que rutas.hyperframes(): npx-cli.js del mismo Node, SIN shell, así cada argumento llega entero aunque lleve
// espacios o tildes. Además las herramientas pasan rutas RELATIVAS y fijan cwd.
export const ENV_HF = { HYPERFRAMES_NO_TELEMETRY: '1', HYPERFRAMES_NO_UPDATE_CHECK: '1', HYPERFRAMES_SKIP_SKILLS: '1', DO_NOT_TRACK: '1' };
const WIN = process.platform === 'win32';
function npxCli() {
  const dir = path.dirname(process.execPath);
  return [path.join(dir, 'node_modules', 'npm', 'bin', 'npx-cli.js'), path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js')]
    .find((c) => fs.existsSync(c)) || null;
}
const citar = (a) => (WIN && /[\s"&|<>^()%!]/.test(a) ? `"${String(a).replace(/"/g, '""')}"` : a);
function orden(args) {
  const base = ['-y', `hyperframes@${REQUISITOS.hyperframes}`, ...args];
  const cli = npxCli();
  if (cli) return { cmd: process.execPath, lista: [cli, ...base], shell: false };
  // último recurso: npx del PATH (en Windows con shell y una sola línea entrecomillada)
  return WIN ? { cmd: ['npx.cmd', ...base.map(citar)].join(' '), lista: [], shell: true } : { cmd: 'npx', lista: base, shell: false };
}
export function hf(args, opciones = {}) {
  const o = orden(args);
  return spawnSync(o.cmd, o.lista, {
    encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, shell: o.shell, ...opciones,
    env: { ...process.env, ...ENV_HF, ...(opciones.env ?? {}) },
  });
}

// HyperFrames en segundo plano (render): devuelve {status, salida}.
export function hfAsync(args, { cwd } = {}) {
  return new Promise((resolve) => {
    const o = orden(args);
    const p = spawn(o.cmd, o.lista, { cwd, windowsHide: true, shell: o.shell, env: { ...process.env, ...ENV_HF } });
    let txt = '';
    const junta = (d) => { txt += d; if (txt.length > 40000) txt = txt.slice(-40000); };
    p.stdout.on('data', junta);
    p.stderr.on('data', junta);
    p.on('error', (e) => resolve({ status: -1, salida: String(e) }));
    p.on('close', (status) => resolve({ status, salida: txt }));
  });
}

export const RECURSOS = path.join(RAIZ_PLUGIN, 'recursos');
export const PLANTILLAS = path.join(RAIZ_PLUGIN, 'plantillas');
export const PLAYBOOKS = path.join(RAIZ_PLUGIN, 'playbooks');
export const BIN = CARPETAS.bin;

export function log(...t) { console.log(...t); }
