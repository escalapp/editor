import '../comun/arranque.mjs';
// historial-estilos.mjs — anti-clon (E9). Guarda en ~/EscalappEditor/historial-estilos.json el estilo de cada vídeo.
// Dos vídeos seguidos no salen con el mismo estilo, salvo que el cliente lo pida (--estilo) o que «como este» lo fije
// (--receta). Empieza vacío.
// Uso: node herramientas/revisar/historial-estilos.mjs            → muestra los últimos
//      node herramientas/revisar/historial-estilos.mjs registrar <estilo> <pieza> [--fijado]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HISTORIAL_ESTILOS } from '../comun/rutas.mjs';
import { leerJson, escribirJson } from '../montaje/util.mjs';

export const GUARDAR = 30;

export function leerHistorial(ruta = HISTORIAL_ESTILOS) {
  const h = leerJson(ruta, { videos: [] });
  return Array.isArray(h.videos) ? h : { videos: [] };
}

// Ids de los últimos `n` estilos (el más reciente al final).
export function ultimosEstilos(n = 3, ruta = HISTORIAL_ESTILOS) {
  return leerHistorial(ruta).videos.slice(-n).map((v) => String(v.estilo).replace(/\+receta$/, ''));
}

export function registrarEstilo({ estilo, pieza, fijado = false }, ruta = HISTORIAL_ESTILOS) {
  const h = leerHistorial(ruta);
  const ultimo = h.videos.at(-1);
  if (ultimo && ultimo.pieza === pieza) h.videos.pop(); // rehacer la misma pieza no cuenta como otro vídeo
  h.videos.push({ fecha: new Date().toISOString(), pieza, estilo, fijado: !!fijado });
  h.videos = h.videos.slice(-GUARDAR);
  escribirJson(ruta, h);
  return h;
}

// ¿Este estilo repite el del vídeo anterior? (para avisar si no estaba fijado)
export function repiteAnterior(estilo, pieza, ruta = HISTORIAL_ESTILOS) {
  const previos = leerHistorial(ruta).videos.filter((v) => v.pieza !== pieza);
  return previos.length > 0 && String(previos.at(-1).estilo).replace(/\+receta$/, '') === String(estilo).replace(/\+receta$/, '');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [orden, estilo, pieza] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (orden === 'registrar') {
    if (!estilo || !pieza) { console.error('uso: node historial-estilos.mjs registrar <estilo> <pieza> [--fijado]'); process.exit(2); }
    registrarEstilo({ estilo, pieza, fijado: process.argv.includes('--fijado') });
    console.log(`apuntado: ${pieza} → ${estilo}`);
  } else {
    const h = leerHistorial();
    if (!h.videos.length) console.log(`historial vacío (${fs.existsSync(HISTORIAL_ESTILOS) ? HISTORIAL_ESTILOS : 'aún no existe'})`);
    for (const v of h.videos.slice(-10)) console.log(`${v.fecha.slice(0, 10)} · ${v.pieza} · ${v.estilo}${v.fijado ? ' (fijado)' : ''}`);
  }
}
