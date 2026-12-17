import '../comun/arranque.mjs';
// stock.mjs — planos de stock de Pexels y Pixabay para las capas (D7, paso 2), SOLO si el cliente tiene su clave
// (PEXELS_API_KEY o PIXABAY_API_KEY en su .env; las dos son gratis). Descarga a la carpeta de la pieza
// (trabajo/<pieza>/recursos/stock), nunca dentro del plugin. Las licencias de Pexels y de Pixabay dejan usar esos
// vídeos gratis y sin atribución. Las claves nunca se imprimen (C3) y una clave mala vuelve al camino gratis (C4).
// Uso suelto: node herramientas/montaje/stock.mjs "<búsqueda en inglés>" <carpeta> [--n 3] [--horizontal]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tieneClave, clave } from '../comun/rutas.mjs';
import { argumentos, slug } from './util.mjs';

export const hayStock = () => tieneClave('PEXELS_API_KEY') || tieneClave('PIXABAY_API_KEY');

async function bajar(url, destino) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`descarga ${r.status}`);
  const tmp = `${destino}.tmp`;
  fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
  fs.renameSync(tmp, destino);
}

async function pexels(busqueda, n, vertical) {
  const k = clave('PEXELS_API_KEY');
  if (!k) return { picks: [] };
  const u = `https://api.pexels.com/videos/search?query=${encodeURIComponent(busqueda)}&orientation=${vertical ? 'portrait' : 'landscape'}&per_page=${n}&size=medium`;
  let r;
  try { r = await fetch(u, { headers: { Authorization: k }, signal: AbortSignal.timeout(30000) }); } catch { return { picks: [], aviso: 'Pexels no responde (¿sin conexión?): sigo sin su stock.' }; }
  if (r.status === 401 || r.status === 403) return { picks: [], aviso: 'La clave de Pexels no vale o ha caducado: sigo sin su stock.' };
  if (!r.ok) return { picks: [], aviso: `Pexels devolvió un error (${r.status}): sigo sin su stock.` };
  const j = await r.json();
  const picks = [];
  for (const v of j.videos ?? []) {
    const files = (v.video_files ?? []).filter((f) => (vertical ? f.height >= f.width : f.width >= f.height));
    const f = files.filter((x) => x.width <= 1920).sort((x, y) => y.width - x.width)[0] ?? files[0];
    if (f?.link) picks.push({ url: f.link, id: `pexels-${v.id}` });
  }
  return { picks };
}

async function pixabay(busqueda, n, vertical) {
  const k = clave('PIXABAY_API_KEY');
  if (!k) return { picks: [] };
  // la clave de Pixabay va en la dirección: nunca se escribe ni se enseña la dirección
  const u = `https://pixabay.com/api/videos/?key=${encodeURIComponent(k)}&q=${encodeURIComponent(busqueda)}&orientation=${vertical ? 'vertical' : 'horizontal'}&per_page=${Math.max(3, n)}`;
  let r;
  try { r = await fetch(u, { signal: AbortSignal.timeout(30000) }); } catch { return { picks: [], aviso: 'Pixabay no responde (¿sin conexión?): sigo sin su stock.' }; }
  if (r.status === 400 || r.status === 401 || r.status === 403) return { picks: [], aviso: 'La clave de Pixabay no vale o ha caducado: sigo sin su stock.' };
  if (!r.ok) return { picks: [], aviso: `Pixabay devolvió un error (${r.status}): sigo sin su stock.` };
  const j = await r.json();
  const picks = [];
  for (const h of (j.hits ?? []).slice(0, n)) {
    const v = h.videos ?? {};
    const f = v.large?.url || v.medium?.url || v.small?.url;
    if (f) picks.push({ url: f, id: `pixabay-${h.id}` });
  }
  return { picks };
}

// Hasta `n` clips para una búsqueda (Pexels primero, luego Pixabay). Los ya bajados no se vuelven a bajar.
export async function buscarStock(busqueda, carpeta, { n = 3, vertical = true } = {}) {
  const avisos = [];
  if (!hayStock()) return { archivos: [], avisos: ['Sin clave de Pexels ni de Pixabay: no hay stock (se usan tarjetas con la marca).'] };
  const destino = path.join(carpeta, slug(busqueda));
  fs.mkdirSync(destino, { recursive: true });
  const ya = fs.readdirSync(destino).filter((f) => f.endsWith('.mp4')).map((f) => path.join(destino, f));
  if (ya.length >= n) return { archivos: ya.slice(0, n), avisos };
  const picks = [];
  for (const fuente of [pexels, pixabay]) {
    if (picks.length >= n) break;
    const r = await fuente(busqueda, n, vertical);
    if (r.aviso) avisos.push(r.aviso);
    picks.push(...r.picks);
  }
  const archivos = [...ya];
  for (const p of picks) {
    if (archivos.length >= n) break;
    const f = path.join(destino, `${p.id}.mp4`);
    if (fs.existsSync(f)) { if (!archivos.includes(f)) archivos.push(f); continue; }
    try { await bajar(p.url, f); archivos.push(f); } catch { avisos.push(`No pude bajar un clip de stock (${p.id}).`); }
  }
  if (!archivos.length) avisos.push(`Sin resultados de stock para «${busqueda}».`);
  return { archivos, avisos };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['n']);
  const [busqueda, carpeta] = sueltos;
  if (!busqueda || !carpeta) { console.error('uso: node stock.mjs "<búsqueda>" <carpeta> [--n 3] [--horizontal]'); process.exit(2); }
  const r = await buscarStock(busqueda, path.resolve(carpeta), { n: Number(opciones.n ?? 3), vertical: !opciones.horizontal });
  console.log(JSON.stringify({ archivos: r.archivos, avisos: r.avisos }, null, 2));
  process.exit(r.archivos.length ? 0 : 1);
}
