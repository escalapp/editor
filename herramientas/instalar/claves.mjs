// C1-C4 · Claves opcionales del cliente. NUNCA pasan por el chat y esta herramienta NUNCA imprime un valor.
// Uso:
//   node herramientas/instalar/claves.mjs abrir [--no-abrir]  → crea/completa ~/EscalappEditor/.env y lo abre
//                                                              en el editor de texto del sistema
//   node herramientas/instalar/claves.mjs estado              → JSON: cada clave sí/no
//   node herramientas/instalar/claves.mjs probar [NOMBRE]     → JSON: cada clave ok / mala / falta / sin_conexion
// Si una clave sale «mala», el editor sigue por el camino gratis (C4).
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { TRABAJO, ENV, tieneClave, clave } from '../comun/rutas.mjs';
import { ES_WIN, ES_MAC, ocultarRuta, esPrincipal } from './entorno.mjs';

export const INFO_CLAVES = [
  {
    nombre: 'ELEVENLABS_API_KEY',
    servicio: 'ElevenLabs',
    para: 'mejor transcripción y música (de pago; tiene un plan gratis pequeño)',
    donde: 'elevenlabs.io → entra en tu cuenta → abajo a la izquierda, tu perfil → «API Keys» → «Create API Key»',
  },
  {
    nombre: 'PEXELS_API_KEY',
    servicio: 'Pexels',
    para: 'vídeos de recurso (b-roll) gratis',
    donde: 'pexels.com/api → crea una cuenta gratis → «Your API Key»',
  },
  {
    nombre: 'PIXABAY_API_KEY',
    servicio: 'Pixabay',
    para: 'vídeos de recurso (b-roll) gratis',
    donde: 'pixabay.com/api/docs → entra con tu cuenta gratis → tu clave sale en el apartado «Parameters» (key)',
  },
  {
    nombre: 'MUAPI_API_KEY',
    servicio: 'MuAPI',
    para: 'vídeo hecho con IA (pago por uso; Claude te dice el coste antes de gastar nada)',
    donde: 'muapi.ai → entra en tu cuenta → «API Keys» → crea una clave',
  },
];

const CABECERA = [
  '# Claves del Editor de Escalapp. TODAS son opcionales: sin ninguna, el editor funciona gratis.',
  '# Pega cada clave justo después del signo =, sin espacios ni comillas. Guarda (Ctrl+S o Cmd+S) y cierra.',
  '# Este archivo se queda en tu ordenador: Claude nunca lo lee ni lo enseña; solo comprueba si cada clave está.',
  '',
];

function plantilla() {
  const lineas = [...CABECERA];
  for (const c of INFO_CLAVES) {
    lineas.push(`# ${c.servicio}: ${c.para}.`);
    lineas.push(`# Dónde se consigue: ${c.donde}`);
    lineas.push(`${c.nombre}=`);
    lineas.push('');
  }
  return lineas.join(ES_WIN ? '\r\n' : '\n');
}

// Crea el .env si no existe; si existe, añade solo las líneas que falten (no toca lo que ya hay).
export function prepararEnv() {
  mkdirSync(TRABAJO, { recursive: true });
  if (!existsSync(ENV)) {
    writeFileSync(ENV, plantilla(), 'utf8');
    return 'creado';
  }
  const texto = readFileSync(ENV, 'utf8');
  const faltan = INFO_CLAVES.filter((c) => !new RegExp(`^\\s*${c.nombre}\\s*=`, 'm').test(texto));
  if (!faltan.length) return 'ya_estaba';
  const salto = ES_WIN ? '\r\n' : '\n';
  const extra = faltan.flatMap((c) => [`# ${c.servicio}: ${c.para}.`, `# Dónde se consigue: ${c.donde}`, `${c.nombre}=`, '']);
  writeFileSync(ENV, `${texto.replace(/\s*$/, '')}${salto}${salto}${extra.join(salto)}`, 'utf8');
  return 'completado';
}

function abrirEnEditor(ruta) {
  let cmd;
  let args;
  if (ES_WIN) { cmd = 'notepad.exe'; args = [ruta]; }
  else if (ES_MAC) { cmd = 'open'; args = ['-e', ruta]; }
  else { cmd = 'xdg-open'; args = [ruta]; }
  const hijo = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: false });
  hijo.on('error', () => {});
  hijo.unref();
}

export function estado() {
  return Object.fromEntries(INFO_CLAVES.map((c) => [c.nombre, tieneClave(c.nombre)]));
}

// Llamadas mínimas y gratis para saber si una clave vale. Nunca se imprime ni la clave ni la URL con ella.
const PRUEBAS = {
  ELEVENLABS_API_KEY: async (k) => {
    const r = await fetch('https://api.elevenlabs.io/v1/user', { headers: { 'xi-api-key': k }, signal: AbortSignal.timeout(20000) });
    if (r.ok) return 'ok';
    const t = await r.text().catch(() => '');
    // Una clave con permisos recortados no puede leer el usuario, pero es válida.
    if (r.status === 401 && /missing_permissions/i.test(t)) return 'ok';
    return r.status === 401 || r.status === 403 ? 'mala' : `no_comprobada (${r.status})`;
  },
  PEXELS_API_KEY: async (k) => {
    const r = await fetch('https://api.pexels.com/v1/search?query=gym&per_page=1', { headers: { Authorization: k }, signal: AbortSignal.timeout(20000) });
    if (r.ok) return 'ok';
    return r.status === 401 || r.status === 403 ? 'mala' : `no_comprobada (${r.status})`;
  },
  PIXABAY_API_KEY: async (k) => {
    const r = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(k)}&q=gym&per_page=3`, { signal: AbortSignal.timeout(20000) });
    if (r.ok) return 'ok';
    return r.status === 400 || r.status === 401 || r.status === 403 ? 'mala' : `no_comprobada (${r.status})`;
  },
  MUAPI_API_KEY: async (k) => {
    const r = await fetch('https://api.muapi.ai/api/v1/account/balance', { headers: { 'x-api-key': k }, signal: AbortSignal.timeout(20000) });
    if (r.ok) return 'ok';
    return r.status === 401 || r.status === 403 ? 'mala' : `no_comprobada (${r.status})`;
  },
};

export async function probar(solo) {
  const out = {};
  for (const c of INFO_CLAVES) {
    if (solo && c.nombre !== solo) continue;
    const k = clave(c.nombre);
    if (!k) { out[c.nombre] = 'falta'; continue; }
    try {
      out[c.nombre] = await PRUEBAS[c.nombre](k.trim());
    } catch {
      out[c.nombre] = 'sin_conexion';
    }
  }
  const malas = Object.entries(out).filter(([, v]) => v === 'mala').map(([n]) => INFO_CLAVES.find((c) => c.nombre === n).servicio);
  return {
    claves: out,
    mensaje: malas.length
      ? `La clave de ${malas.join(' y ')} no funciona (mal copiada o caducada). Sigo por el camino gratis hasta que la cambies.`
      : 'Las claves que hay funcionan.',
  };
}

async function principal() {
  const [orden, ...resto] = process.argv.slice(2);
  if (orden === 'abrir') {
    const accion = prepararEnv();
    if (!resto.includes('--no-abrir')) abrirEnEditor(ENV);
    return { ok: true, env: accion, ruta: ocultarRuta(ENV), abierto: !resto.includes('--no-abrir') };
  }
  if (orden === 'estado') return { ok: true, claves: estado() };
  if (orden === 'probar') return { ok: true, ...(await probar(resto.find((a) => !a.startsWith('--')))) };
  return { ok: false, mensaje: 'Uso: claves.mjs abrir [--no-abrir] | estado | probar [NOMBRE]' };
}

if (esPrincipal(import.meta.url)) {
  principal().then((r) => {
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.ok ? 0 : 1);
  });
}
