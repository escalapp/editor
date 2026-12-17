// Rutas comunes del editor. TODAS las herramientas sacan de aquí dónde está cada cosa.
// · Carpeta de trabajo del cliente: ESCALAPP_EDITOR_DIR o ~/EscalappEditor (visible, sin espacios en su nombre).
// · Binarios: primero ~/EscalappEditor/.bin (portables que instala `empezar`), luego el PATH del sistema.
// Nunca rutas fijas de nadie: todo sale de os.homedir() o de variables de entorno.
import os from 'node:os';
import path from 'node:path';
import { existsSync, readFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RAIZ_PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const REQUISITOS = JSON.parse(readFileSync(path.join(RAIZ_PLUGIN, 'herramientas', 'comun', 'requisitos.json'), 'utf8'));

export const TRABAJO = process.env.ESCALAPP_EDITOR_DIR
  ? path.resolve(process.env.ESCALAPP_EDITOR_DIR)
  : path.join(os.homedir(), 'EscalappEditor');

export const CARPETAS = {
  misVideos: path.join(TRABAJO, 'mis-videos'),
  referencias: path.join(TRABAJO, 'referencias'),
  listos: path.join(TRABAJO, 'listos'),
  marca: path.join(TRABAJO, 'marca'),
  trabajo: path.join(TRABAJO, 'trabajo'),
  bin: path.join(TRABAJO, '.bin'),
};

export const ENV = path.join(TRABAJO, '.env');
export const MARCA_JSON = path.join(CARPETAS.marca, 'marca.json');
export const HISTORIAL_ESTILOS = path.join(TRABAJO, 'historial-estilos.json');

export function crearCarpetas() {
  for (const c of Object.values(CARPETAS)) mkdirSync(c, { recursive: true });
}

const EXE = process.platform === 'win32' ? '.exe' : '';

// Devuelve la ruta del binario (ffmpeg, ffprobe, yt-dlp, gallery-dl…) o null si no está.
export function binario(nombre) {
  const local = path.join(CARPETAS.bin, nombre + EXE);
  if (existsSync(local)) return local;
  const buscar = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(buscar, [nombre], { encoding: 'utf8' });
  if (r.status === 0) {
    const primera = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (primera) return primera;
  }
  return null;
}

// Lee las claves del .env SIN devolver nunca sus valores fuera de este módulo:
// tieneClave() solo dice sí/no; clave() se usa dentro de las herramientas para llamar a la API.
function leerEnv() {
  if (!existsSync(ENV)) return {};
  const out = {};
  for (const l of readFileSync(ENV, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && m[2] && !m[2].startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
export function tieneClave(nombre) {
  return Boolean(process.env[nombre] || leerEnv()[nombre]);
}
export function clave(nombre) {
  return process.env[nombre] || leerEnv()[nombre] || null;
}

// npx-cli.js del mismo Node que está corriendo: así se lanza npx SIN shell y cada argumento
// llega entero aunque lleve espacios o tildes (en Windows, npx.cmd obliga a usar shell y rompe las comillas).
function npxCli() {
  const dir = path.dirname(process.execPath);
  const candidatos = [
    path.join(dir, 'node_modules', 'npm', 'bin', 'npx-cli.js'), // Windows y Node portable de Windows
    path.join(dir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npx-cli.js'), // Mac/Linux (portable y brew)
  ];
  return candidatos.find((c) => existsSync(c)) || null;
}

// HyperFrames siempre con la versión fija de requisitos.json (nunca "latest").
export function hyperframes(args, opciones = {}) {
  const base = ['-y', `hyperframes@${REQUISITOS.hyperframes}`, ...args];
  const cli = npxCli();
  if (cli) {
    return spawnSync(process.execPath, [cli, ...base], { encoding: 'utf8', maxBuffer: 1 << 28, ...opciones });
  }
  // Último recurso: npx del PATH. En Windows necesita shell, así que se entrecomilla cada argumento.
  const win = process.platform === 'win32';
  const citar = (a) => (win && /[\s"&|<>^]/.test(a) ? `"${String(a).replace(/"/g, '\\"')}"` : a);
  return spawnSync(win ? 'npx.cmd' : 'npx', win ? base.map(citar) : base, {
    encoding: 'utf8',
    shell: win,
    maxBuffer: 1 << 28,
    ...opciones,
  });
}
