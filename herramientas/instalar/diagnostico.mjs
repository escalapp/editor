// H3 · Parte de error corto para mandar a Escalapp: sistema, versiones, el paso que falla y el error.
// Sin claves, sin rutas personales (la carpeta del usuario sale como ~) y sin nombres de clientes.
// Uso:
//   node herramientas/instalar/diagnostico.mjs [--paso "qué estaba haciendo"] [--error "mensaje que salió"] [--json]
// Deja una copia en ~/EscalappEditor/parte-para-escalapp.txt para que el cliente la pueda adjuntar.
import path from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { TRABAJO, RAIZ_PLUGIN, REQUISITOS } from '../comun/rutas.mjs';
import { ULTIMO_ERROR, limpiarTexto, esPrincipal } from './entorno.mjs';
import { comprobar } from './comprobar.mjs';

function leerArgs(lista) {
  const out = {};
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (a === '--json') { out.json = true; continue; }
    if (a.startsWith('--')) { out[a.slice(2)] = lista[i + 1]; i++; }
  }
  return out;
}

function versionPlugin() {
  const r = spawnSync('git', ['-C', RAIZ_PLUGIN, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? r.stdout.trim() : 'desconocida';
}

export function diagnostico({ paso, error } = {}) {
  const c = comprobar();
  let ultimo = null;
  if (existsSync(ULTIMO_ERROR)) {
    try { ultimo = JSON.parse(readFileSync(ULTIMO_ERROR, 'utf8')); } catch { ultimo = null; }
  }
  const v = (x) => (x?.ok ? (x.version || 'sí') : 'NO');
  return {
    fecha: new Date().toISOString(),
    plugin: versionPlugin(),
    sistema: `${c.sistema.nombre} ${c.sistema.version} (${c.sistema.arquitectura}), ${c.sistema.memoria_gb} GB RAM, ${c.sistema.nucleos} núcleos`,
    versiones: {
      node: `${c.node.version}${c.node.ok ? '' : ` (mínimo ${c.node.minimo})`}`,
      ffmpeg: v(c.ffmpeg),
      ffprobe: v(c.ffprobe),
      'yt-dlp': v(c['yt-dlp']),
      'gallery-dl': v(c['gallery-dl']),
      'whisper-cli': v(c['whisper-cli']),
      parakeet: c.transcripcion?.parakeet?.ok ? 'sí' : 'NO',
      'ffmpeg zscale': c.ffmpeg?.zscale === true ? 'sí' : c.ffmpeg?.zscale === false ? 'NO' : '?',
      hyperframes: REQUISITOS.hyperframes,
      chrome: c.chrome.ok ? `${c.chrome.origen}${c.chrome.version ? ` ${c.chrome.version}` : ''}` : 'NO',
    },
    gestores: c.gestores,
    disco_libre_gb: c.disco.libre_gb,
    carpeta_trabajo: c.carpeta_trabajo.existe ? 'existe' : 'NO existe',
    claves_configuradas: Object.values(c.claves).filter(Boolean).length,
    paso: limpiarTexto(paso || ultimo?.paso || 'sin indicar'),
    error: limpiarTexto(error || ultimo?.error || 'sin error guardado'),
    ultimo_error_guardado: ultimo ? { fecha: ultimo.fecha, herramienta: ultimo.herramienta } : null,
  };
}

export function comoTexto(d) {
  return [
    'PARTE PARA ESCALAPP (Editor)',
    `Fecha: ${d.fecha}`,
    `Plugin: ${d.plugin}`,
    `Sistema: ${d.sistema}`,
    `Versiones: ${Object.entries(d.versiones).map(([k, x]) => `${k} ${x}`).join(' · ')}`,
    `Gestores: winget ${d.gestores.winget ? 'sí' : 'no'} · brew ${d.gestores.brew ? 'sí' : 'no'}`,
    `Disco libre: ${d.disco_libre_gb ?? '?'} GB · Carpeta de trabajo: ${d.carpeta_trabajo} · Claves configuradas: ${d.claves_configuradas}`,
    `Paso que falla: ${d.paso}`,
    `Error: ${d.error}`,
  ].join('\n');
}

if (esPrincipal(import.meta.url)) {
  const a = leerArgs(process.argv.slice(2));
  const d = diagnostico({ paso: a.paso, error: a.error });
  const texto = comoTexto(d);
  try {
    mkdirSync(TRABAJO, { recursive: true });
    writeFileSync(path.join(TRABAJO, 'parte-para-escalapp.txt'), `${texto}\n`, 'utf8');
  } catch { /* si no se puede guardar, al menos sale por pantalla */ }
  console.log(a.json ? JSON.stringify(d, null, 2) : texto);
}
