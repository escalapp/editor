import '../comun/arranque.mjs';
// video-ia.mjs — un plano generado con vídeo IA por MuAPI (D7, paso 4). SOLO con la clave del cliente
// (MUAPI_API_KEY en su .env) y después de que el cliente haya dicho «sí» al coste: montar.mjs solo lo usa con --ia.
// Cuesta créditos de SU cuenta de MuAPI según el modelo (el precio está en la página del modelo en muapi.ai).
// Patrón de la API: POST /api/v1/<modelo> → request_id → GET /api/v1/predictions/<id>/result hasta «completed» → bajar.
// La clave nunca se imprime (C3); una clave mala da un mensaje claro y el montaje sigue sin IA (C4).
// Uso suelto: node herramientas/montaje/video-ia.mjs "<descripción del plano>" <salida.mp4> [--modelo <slug>] [--duracion 5]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tieneClave, clave } from '../comun/rutas.mjs';
import { argumentos } from './util.mjs';

const BASE = 'https://api.muapi.ai/api/v1';
export const MODELO_IA = process.env.ESCALAPP_IA_MODELO || 'veo3-text-to-video';
export const hayIa = () => tieneClave('MUAPI_API_KEY');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export async function generarVideoIa(descripcion, salida, { modelo = MODELO_IA, aspecto = '9:16', duracion = null, maxMinutos = 10 } = {}) {
  const k = clave('MUAPI_API_KEY');
  if (!k) throw new Error('SIN_CLAVE_IA: no hay clave de MuAPI. El plano va con una tarjeta de la marca.');
  const cab = { 'x-api-key': k, 'Content-Type': 'application/json' };
  const cuerpo = { prompt: descripcion, aspect_ratio: aspecto, ...(duracion ? { duration: Number(duracion) } : {}) };
  const sub = await fetch(`${BASE}/${modelo}`, { method: 'POST', headers: cab, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60000) });
  const sj = await sub.json().catch(() => ({}));
  if (sub.status === 401 || sub.status === 403) throw new Error('CLAVE_IA_MALA: la clave de MuAPI no vale o ha caducado. El plano va con una tarjeta de la marca.');
  if (!sub.ok) throw new Error(`IA_FALLA: MuAPI no aceptó el encargo (${sub.status}).`);
  const id = sj.request_id || sj.id;
  if (!id) throw new Error('IA_FALLA: MuAPI no devolvió número de encargo.');
  let res = {};
  for (let i = 0; i < maxMinutos * 12; i++) {
    await espera(5000);
    const r = await fetch(`${BASE}/predictions/${id}/result`, { headers: cab, signal: AbortSignal.timeout(30000) }).catch(() => null);
    res = (await r?.json().catch(() => ({}))) ?? {};
    const st = res.status || res.state;
    if (st === 'completed' || st === 'succeeded') break;
    if (st === 'failed' || st === 'error') throw new Error('IA_FALLA: MuAPI no pudo generar el plano.');
  }
  const outs = res.outputs || res.output || [];
  const url = Array.isArray(outs) ? outs[0] : typeof outs === 'string' ? outs : outs?.url;
  if (!url) throw new Error(`IA_FALLA: el plano no llegó en ${maxMinutos} minutos.`);
  const d = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!d.ok) throw new Error(`IA_FALLA: no pude bajar el plano (${d.status}).`);
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(`${salida}.tmp`, Buffer.from(await d.arrayBuffer()));
  fs.renameSync(`${salida}.tmp`, salida);
  return { archivo: salida, modelo, coste: sj.cost ?? null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['modelo', 'duracion']);
  const [desc, salida] = sueltos;
  if (!desc || !salida) { console.error('uso: node video-ia.mjs "<descripción>" <salida.mp4> [--modelo <slug>] [--duracion 5]'); process.exit(2); }
  try {
    const r = await generarVideoIa(desc, path.resolve(salida), { modelo: opciones.modelo ?? MODELO_IA, duracion: opciones.duracion ?? null });
    console.log(JSON.stringify(r, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
