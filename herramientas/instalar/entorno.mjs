// Entorno común de las herramientas de instalación (y de cualquier herramienta que llame a HyperFrames).
// · prepararEntorno(): pone delante en el PATH los portables de ~/EscalappEditor/.bin (Node incluido) y le dice a
//   HyperFrames qué ffmpeg/ffprobe/whisper-cli usar, sin telemetría. Así funciona aunque la terminal de Claude
//   no vea todavía lo que se acaba de instalar (PATH viejo tras winget/brew).
// · Componentes: qué se busca, cómo se detecta y cómo se instala (los datos fijos viven en comun/requisitos.json).
// · ocultarRuta()/limpiarTexto(): nunca sacar la carpeta personal ni el nombre del usuario en informes.
// · apuntarError(): guarda el último fallo (ya limpio) para el parte de diagnostico.mjs.
// Solo módulos integrados de Node.
import os from 'node:os';
import path from 'node:path';
import {
  existsSync, readdirSync, statSync, statfsSync, writeFileSync, mkdirSync, realpathSync, readFileSync, copyFileSync, rmSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TRABAJO, CARPETAS, REQUISITOS, binario } from '../comun/rutas.mjs';

// PATH con el que se lanzó la herramienta (el de la terminal de Claude), antes de añadirle nada.
export const PATH_ORIGINAL = process.env.PATH || '';
export const ES_WIN = process.platform === 'win32';
export const ES_MAC = process.platform === 'darwin';
export const EXE = ES_WIN ? '.exe' : '';
export const PLATAFORMA = `${process.platform}-${process.arch}`; // win32-x64, darwin-arm64…

// Carpeta del Node portable y de whisper-cli portable dentro de .bin
export const DIR_NODE = path.join(CARPETAS.bin, 'node');
export const NODE_PORTABLE = ES_WIN ? path.join(DIR_NODE, 'node.exe') : path.join(DIR_NODE, 'bin', 'node');
export const DIR_WHISPER = path.join(CARPETAS.bin, 'whisper');
export const ULTIMO_ERROR = path.join(TRABAJO, '.ultimo-error.json');
// Si HyperFrames no pudo bajar su Chrome, instalar.mjs apunta aquí el Chrome del sistema como plan B.
export const NAVEGADOR_TXT = path.join(CARPETAS.bin, 'navegador.txt');

// ---------- versiones ----------
export function compararVersiones(a, b) {
  const pa = String(a).replace(/^v/, '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.\-+]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

// Ejecuta un programa (sin shell, rutas con espacios seguras) y devuelve su salida o null.
export function ejecutar(ruta, args, opciones = {}) {
  try {
    const r = spawnSync(ruta, args, { encoding: 'utf8', timeout: 20000, windowsHide: true, ...opciones });
    if (r.error) return { ok: false, salida: '', error: r.error.message, codigo: null };
    return { ok: r.status === 0, salida: `${r.stdout || ''}${r.stderr || ''}`, codigo: r.status };
  } catch (e) {
    return { ok: false, salida: '', error: e.message, codigo: null };
  }
}

// ---------- rutas sin datos personales ----------
const CASA = os.homedir();
let USUARIO = '';
try { USUARIO = os.userInfo().username || ''; } catch { USUARIO = ''; }

function escaparRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export function ocultarRuta(p) {
  if (!p) return p;
  let s = String(p);
  const variantes = new Set([CASA, CASA.replace(/\\/g, '/')]);
  for (const v of variantes) {
    if (!v) continue;
    s = s.replace(new RegExp(escaparRe(v), ES_WIN ? 'gi' : 'g'), '~');
  }
  return s;
}

// Limpia un texto de error antes de guardarlo o enseñarlo: carpeta personal → ~, usuario → <usuario>,
// y cualquier cosa con pinta de clave → <oculto>.
export function limpiarTexto(t) {
  if (t === undefined || t === null) return t;
  let s = ocultarRuta(String(t));
  if (USUARIO && USUARIO.length > 2) {
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaparRe(USUARIO)}(?![\\p{L}\\p{N}])`, 'giu'), '<usuario>');
  }
  s = s.replace(/\b((?:[A-Za-z0-9]+_)*(?:key|apikey|token|secret|password))(\s*[=:]\s*)[^\s&"',;]+/gi, '$1$2<oculto>');
  s = s.replace(/\b(?:sk|xi|re|pk|sk-ant)[-_][A-Za-z0-9_\-]{12,}\b/g, '<oculto>');
  s = s.replace(/\b[A-Za-z0-9_\-]{32,}\b/g, '<oculto>');
  return s.length > 4000 ? `${s.slice(0, 4000)}…` : s;
}

export function apuntarError(herramienta, paso, error) {
  try {
    mkdirSync(TRABAJO, { recursive: true });
    writeFileSync(ULTIMO_ERROR, JSON.stringify({
      fecha: new Date().toISOString(),
      herramienta,
      paso,
      error: limpiarTexto(error instanceof Error ? error.message : error),
    }, null, 2));
  } catch { /* si no se puede guardar, no rompemos la herramienta */ }
}

// ---------- PATH y variables para HyperFrames ----------
function delante(dir) {
  if (!dir || !existsSync(dir)) return;
  const sep = path.delimiter;
  const actual = (process.env.PATH || process.env.Path || '').split(sep).filter(Boolean);
  const igual = (a, b) => (ES_WIN ? a.toLowerCase() === b.toLowerCase() : a === b);
  const resto = actual.filter((d) => !igual(d, dir));
  const nuevo = [dir, ...resto].join(sep);
  process.env.PATH = nuevo;
  if (ES_WIN && process.env.Path !== undefined) process.env.Path = nuevo;
}

export function prepararEntorno() {
  // De menos a más prioridad: lo último que se pone delante gana.
  if (ES_MAC) {
    delante('/usr/local/bin');
    delante('/opt/homebrew/bin');
  }
  if (ES_WIN && process.env.LOCALAPPDATA) delante(path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'));
  // whisper-cli solo se le enseña a HyperFrames si puede funcionar: con tildes o ñ en las rutas (Windows) se cierra, y
  // HyperFrames lo prefiere a Parakeet para cualquier idioma que no sea inglés.
  if (!rutasQueRompenWhisper().length) delante(DIR_WHISPER);
  delante(CARPETAS.bin);
  delante(ES_WIN ? DIR_NODE : path.join(DIR_NODE, 'bin'));

  const ff = binario('ffmpeg');
  const fp = binario('ffprobe');
  const wh = rutaWhisper();
  if (ff) process.env.HYPERFRAMES_FFMPEG_PATH = ff;
  if (fp) process.env.HYPERFRAMES_FFPROBE_PATH = fp;
  if (wh && !process.env.HYPERFRAMES_WHISPER_PATH) process.env.HYPERFRAMES_WHISPER_PATH = wh;
  if (!process.env.HYPERFRAMES_BROWSER_PATH && existsSync(NAVEGADOR_TXT)) {
    try {
      const nav = readFileSync(NAVEGADOR_TXT, 'utf8').trim();
      if (nav && existsSync(nav)) process.env.HYPERFRAMES_BROWSER_PATH = nav;
    } catch { /* sin plan B */ }
  }
  // A9: el kit no manda nada a nadie.
  process.env.HYPERFRAMES_NO_TELEMETRY = '1';
  process.env.HYPERFRAMES_NO_UPDATE_CHECK = '1';
  process.env.DO_NOT_TRACK = '1';
  return process.env;
}

// ---------- detección ----------
export function buscarArchivo(dir, nombre, profundidad = 5) {
  if (!dir || !existsSync(dir) || profundidad < 0) return null;
  let entradas;
  try { entradas = readdirSync(dir, { withFileTypes: true }); } catch { return null; }
  const objetivo = ES_WIN ? nombre.toLowerCase() : nombre;
  for (const e of entradas) {
    const n = ES_WIN ? e.name.toLowerCase() : e.name;
    if ((e.isFile() || e.isSymbolicLink()) && n === objetivo) return path.join(dir, e.name);
  }
  for (const e of entradas) {
    if (e.isDirectory()) {
      const r = buscarArchivo(path.join(dir, e.name), nombre, profundidad - 1);
      if (r) return r;
    }
  }
  return null;
}

// whisper-cli que deben usar las herramientas (null si no hay o si en este Windows no puede funcionar por las rutas).
export function rutaWhisper() {
  return rutasQueRompenWhisper().length ? null : buscarWhisper();
}

// whisper-cli instalado, funcione o no aquí (para saber si ya está puesto).
export function buscarWhisper() {
  if (process.env.HYPERFRAMES_WHISPER_PATH && existsSync(process.env.HYPERFRAMES_WHISPER_PATH)) {
    return process.env.HYPERFRAMES_WHISPER_PATH;
  }
  const local = buscarArchivo(DIR_WHISPER, `whisper-cli${EXE}`, 3);
  if (local) return local;
  const enBin = path.join(CARPETAS.bin, `whisper-cli${EXE}`);
  if (existsSync(enBin)) return enBin;
  return binario('whisper-cli');
}

// Dónde deja winget un programa de un paquete portable (aunque el PATH de esta terminal aún no lo vea).
export function buscarEnWinget(idPaquete, nombreExe) {
  if (!ES_WIN || !process.env.LOCALAPPDATA) return null;
  const base = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet');
  const enlace = path.join(base, 'Links', nombreExe);
  if (existsSync(enlace)) {
    try { return realpathSync(enlace); } catch { return enlace; }
  }
  const paquetes = path.join(base, 'Packages');
  if (!idPaquete || !existsSync(paquetes)) return null;
  let dirs = [];
  try { dirs = readdirSync(paquetes).filter((d) => d.toLowerCase().startsWith(`${idPaquete.toLowerCase()}_`)); } catch { return null; }
  for (const d of dirs) {
    const r = buscarArchivo(path.join(paquetes, d), nombreExe, 4);
    if (r) return r;
  }
  return null;
}

export function gestorWinget() {
  if (!ES_WIN) return null;
  const r = spawnSync('where', ['winget'], { encoding: 'utf8', windowsHide: true });
  if (r.status === 0) {
    const p = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (p) return p;
  }
  if (process.env.LOCALAPPDATA) {
    const p = path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'winget.exe');
    if (existsSync(p)) return p;
  }
  return null;
}

export function gestorBrew() {
  if (!ES_MAC) return null;
  for (const p of ['/opt/homebrew/bin/brew', '/usr/local/bin/brew']) if (existsSync(p)) return p;
  const r = spawnSync('which', ['brew'], { encoding: 'utf8' });
  if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split('\n')[0];
  return null;
}

// Versión legible de cada programa (primera línea útil).
function primeraVersion(salida, re) {
  const m = String(salida || '').match(re);
  return m ? m[1] : null;
}

export function infoNode() {
  const minimo = REQUISITOS.node_min;
  const actual = process.version.replace(/^v/, '');
  const candidatos = [];
  if (existsSync(NODE_PORTABLE)) {
    const r = ejecutar(NODE_PORTABLE, ['--version']);
    if (r.ok) candidatos.push({ ruta: NODE_PORTABLE, version: r.salida.trim().replace(/^v/, ''), origen: 'portable' });
  }
  candidatos.push({ ruta: process.execPath, version: actual, origen: 'este' });
  const enPath = binario('node');
  if (enPath && enPath.toLowerCase() !== process.execPath.toLowerCase()) {
    const r = ejecutar(enPath, ['--version']);
    if (r.ok) candidatos.push({ ruta: enPath, version: r.salida.trim().replace(/^v/, ''), origen: 'sistema' });
  }
  const bueno = candidatos.find((c) => compararVersiones(c.version, minimo) >= 0);
  return {
    ok: Boolean(bueno),
    version: (bueno || candidatos[candidatos.length - 1]).version,
    minimo,
    ruta: ocultarRuta((bueno || candidatos[candidatos.length - 1]).ruta),
    portable: existsSync(NODE_PORTABLE),
    // Lo que Claude debe usar para llamar a las herramientas a partir de ahora.
    llamar: bueno ? ocultarRuta(bueno.ruta) : null,
  };
}

// Componentes que instala `empezar`. requerido=false → si falla, sigue (se avisa).
export const COMPONENTES = [
  { id: 'ffmpeg', exe: 'ffmpeg', requerido: true, args: ['-version'], re: /ffmpeg version (\S+)/i },
  { id: 'ffprobe', exe: 'ffprobe', requerido: true, args: ['-version'], re: /ffprobe version (\S+)/i },
  { id: 'yt-dlp', exe: 'yt-dlp', requerido: true, args: ['--version'], re: /^\s*(\S+)/ },
  { id: 'gallery-dl', exe: 'gallery-dl', requerido: false, args: ['--version'], re: /^\s*(\S+)/ },
  { id: 'whisper-cli', exe: 'whisper-cli', requerido: false, args: ['--help'], re: null },
];

export function rutaComponente(c) {
  if (c.id === 'whisper-cli') return buscarWhisper();
  const r = binario(c.exe);
  if (r) return r;
  // Instalado con winget en otra sesión pero esta terminal aún no lo ve.
  const id = REQUISITOS.winget?.[c.id];
  return buscarEnWinget(id, c.exe + EXE);
}

export function infoComponente(c) {
  const ruta = rutaComponente(c);
  if (!ruta) return { ok: false, requerido: c.requerido, version: null, ruta: null };
  const r = ejecutar(ruta, c.args, { timeout: 30000 });
  // whisper-cli --help sale con código distinto de 0 en algunas versiones: basta con que arranque.
  const arranca = r.ok || (c.id === 'whisper-cli' && /usage|whisper/i.test(r.salida));
  return {
    ok: Boolean(arranca),
    requerido: c.requerido,
    version: arranca && c.re ? primeraVersion(r.salida, c.re) : null,
    ruta: ocultarRuta(ruta),
    ...(arranca ? {} : { error: limpiarTexto((r.error || r.salida || '').slice(0, 300)) }),
  };
}

// Chrome para el render. HyperFrames trae y fija el suyo (chrome-headless-shell) en su caché;
// solo lo baja la primera vez. Aquí miramos si ya está para no esperar en la primera edición.
export function dirCacheHyperframes() {
  return process.env.HYPERFRAMES_CACHE_DIR
    ? path.resolve(process.env.HYPERFRAMES_CACHE_DIR)
    : path.join(os.homedir(), '.cache', 'hyperframes');
}

export function infoChrome() {
  const env = process.env.HYPERFRAMES_BROWSER_PATH || process.env.PRODUCER_HEADLESS_SHELL_PATH;
  if (env && existsSync(env)) return { ok: true, origen: 'variable', ruta: ocultarRuta(env) };
  const version = REQUISITOS.chrome_headless_shell;
  const base = path.join(dirCacheHyperframes(), 'chrome', 'chrome-headless-shell');
  if (existsSync(base)) {
    let dirs = [];
    try { dirs = readdirSync(base); } catch { dirs = []; }
    const fijo = dirs.find((d) => !version || d.endsWith(`-${version}`));
    if (fijo) {
      const exe = buscarArchivo(path.join(base, fijo), `chrome-headless-shell${EXE}`, 2);
      if (exe) return { ok: true, origen: 'hyperframes', version: fijo.split('-').pop(), ruta: ocultarRuta(exe) };
    }
  }
  // Chrome del sistema: HyperFrames solo lo usa si no consigue bajar el suyo.
  const sistema = chromeDelSistema();
  return { ok: false, origen: null, sistema: sistema ? ocultarRuta(sistema) : null };
}

// whisper-cli (whisper.cpp) en Windows se cierra si el modelo, el audio o la carpeta temporal llevan tildes o ñ
// (probado con whisper.cpp 1.9.5 y «María José»: sale con el código 3221226505). Parakeet sí funciona con esas rutas.
// Devuelve qué carpetas que usa whisper tienen letras fuera de ASCII (vacío si no hay problema o no es Windows).
export function rutasQueRompenWhisper() {
  if (!ES_WIN) return [];
  const rara = (p) => /[^\x20-\x7E]/.test(String(p || ''));
  return [
    ['caché de HyperFrames', dirCacheHyperframes()],
    ['carpeta de trabajo', TRABAJO],
    ['carpeta temporal', os.tmpdir()],
  ].filter(([, p]) => rara(p)).map(([n]) => n);
}

// Plan B para lo anterior: una carpeta sin tildes donde whisper-cli lee su modelo, el audio y su carpeta temporal.
// El programa puede quedarse en la carpeta con tildes (probado el 17-dic-2026 con «María José»: funciona).
// Por orden: ESCALAPP_WHISPER_ASCII, ProgramData, Public y la raíz del disco; la primera sin tildes donde se pueda escribir.
// null si no es Windows o no hay ninguna.
export function carpetaAsciiWhisper() {
  if (!ES_WIN) return null;
  const rara = (p) => /[^\x20-\x7E]/.test(String(p || ''));
  const candidatas = [
    process.env.ESCALAPP_WHISPER_ASCII && path.resolve(process.env.ESCALAPP_WHISPER_ASCII),
    process.env.ProgramData && path.join(process.env.ProgramData, 'EscalappEditor'),
    process.env.PUBLIC && path.join(process.env.PUBLIC, 'EscalappEditor'),
    path.join(`${process.env.SystemDrive || 'C:'}\\`, 'EscalappEditor'),
  ].filter((d) => d && !rara(d));
  for (const d of candidatas) {
    const prueba = path.join(d, 'tmp', `.prueba-${process.pid}`);
    try {
      mkdirSync(path.dirname(prueba), { recursive: true });
      writeFileSync(prueba, '');
      rmSync(prueba, { force: true });
      return d;
    } catch { /* sin permiso: la siguiente */ }
  }
  return null;
}

// whisper-cli para transcribir: { exe, ascii } (ascii = carpeta sin tildes donde trabajar, o null si no hace falta).
// null si no está instalado o si en este Windows no puede funcionar ni con la carpeta sin tildes.
export function whisperParaTranscribir() {
  const exe = buscarWhisper();
  if (!exe) return null;
  if (!rutasQueRompenWhisper().length) return { exe, ascii: null };
  const ascii = carpetaAsciiWhisper();
  return ascii ? { exe, ascii } : null;
}

// Parakeet (motor gratis de transcripción de HyperFrames): ¿está el modelo entero y su runtime en la caché de HyperFrames?
// Se mira en disco (sin lanzar HyperFrames) con los datos fijos de requisitos.json.
export function infoParakeet() {
  const p = REQUISITOS.parakeet || {};
  const soportado = (p.plataformas || []).includes(PLATAFORMA);
  const cache = dirCacheHyperframes();
  const dirModelo = path.join(cache, 'parakeet', p.modelo || 'parakeet');
  const modelo = Object.keys(p.archivos || {}).length > 0 && Object.entries(p.archivos).every(([nombre, bytes]) => {
    try { return statSync(path.join(dirModelo, nombre)).size === bytes; } catch { return false; }
  });
  const runtime = existsSync(path.join(
    cache, 'optional', `sherpa-onnx-node@${p.sherpa_onnx_node}-${process.platform}-${process.arch}`,
    'node_modules', 'sherpa-onnx-node', 'package.json',
  ));
  return {
    ok: soportado && modelo && runtime,
    soportado,
    modelo,
    runtime,
    ruta: ocultarRuta(dirModelo),
    ...(soportado ? {} : { motivo: `Parakeet no funciona en ${PLATAFORMA}` }),
  };
}

export function chromeDelSistema() {
  return (ES_WIN
    ? [process.env['PROGRAMFILES'], process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
      .filter(Boolean).map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'))
    : ES_MAC
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']).find((p) => existsSync(p)) || null;
}

export function discoLibreGB() {
  let dir = TRABAJO;
  while (dir && !existsSync(dir)) {
    const arriba = path.dirname(dir);
    if (arriba === dir) break;
    dir = arriba;
  }
  try {
    const s = statfsSync(dir);
    return Math.round((Number(s.bavail) * Number(s.bsize)) / 1e8) / 10;
  } catch {
    return null;
  }
}

export function existeDir(p) {
  try { return statSync(p).isDirectory(); } catch { return false; }
}

// ¿Se ha lanzado este fichero directamente (node fichero.mjs) o lo ha importado otro?
export function esPrincipal(urlModulo) {
  if (!process.argv[1]) return false;
  const norm = (p) => {
    let r = path.resolve(p);
    try { r = realpathSync(r); } catch { /* se queda como está */ }
    return ES_WIN ? r.toLowerCase() : r;
  };
  return norm(process.argv[1]) === norm(fileURLToPath(urlModulo));
}

// Copia una carpeta entera. OJO: no usar fs.cpSync: en Node 24 para Windows cierra el proceso sin avisar
// (código 127) si la ruta tiene tildes o ñ (probado con 24.12 y «María José»).
export function copiarCarpeta(origen, destino) {
  mkdirSync(destino, { recursive: true });
  for (const e of readdirSync(origen, { withFileTypes: true })) {
    const de = path.join(origen, e.name);
    const a = path.join(destino, e.name);
    if (e.isDirectory()) copiarCarpeta(de, a);
    else copyFileSync(de, a);
  }
}

// ¿Lo encuentra la terminal de Claude tal cual (sin los añadidos de prepararEntorno)?
export function enPathOriginal(nombre) {
  const r = spawnSync(ES_WIN ? 'where' : 'which', [nombre], {
    encoding: 'utf8', windowsHide: true, env: { ...process.env, PATH: PATH_ORIGINAL },
  });
  return r.status === 0 && Boolean(r.stdout.trim());
}
