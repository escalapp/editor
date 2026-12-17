import '../comun/arranque.mjs';
// slideshow-risk.mjs — ¿va a parecer «solo letras» o una plantilla quieta? Puntúa el plan de montaje (montaje.json).
// Cada eje de 0 a 5 (más alto = peor). Veredicto por la media: < 2 FUERTE · < 3 ACEPTABLE · < 4 REVISAR · ≥ 4 FALLA.
// La QA (Q1) exige que no sea FALLA.
// Uso: node herramientas/revisar/slideshow-risk.mjs <montaje.json> [--json]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { leerJson } from '../montaje/util.mjs';

export function riesgoSlideshow(m) {
  const D = Math.max(1, m.duracion ?? 1);
  const ejes = [];
  const eje = (nombre, nota, por) => ejes.push({ eje: nombre, nota: Math.max(0, Math.min(5, Math.round(nota))), por });
  const cambios = (m.cambios ?? []).length;
  const porDiez = (cambios / D) * 10;
  eje('estatico', porDiez >= 4 ? 0 : porDiez >= 2.5 ? 1 : porDiez >= 1.5 ? 3 : 5, `${cambios} cambios visuales (${porDiez.toFixed(1)} cada 10 s)`);
  const gancho = (m.rotulos ?? []).some((r) => r.tipo === 'gancho' || r.tipo === 'gancho-grande') || (m.retencion?.primer_cambio ?? 9) <= 0.5;
  eje('sin_gancho', gancho ? 0 : 4, gancho ? 'pasa algo en el primer medio segundo' : 'el primer segundo no tiene ningún cambio');
  const soloTexto = !m.subtitulos?.activos && (m.rotulos ?? []).length > 0 && (m.zooms ?? []).length === 0 && (m.cortes ?? []).length === 0;
  eje('exceso_tipografia', soloTexto ? 4 : m.subtitulos?.activos ? 1 : 2, soloTexto ? 'solo texto sobre una imagen quieta' : 'imagen real con texto encima');
  const cta = (m.rotulos ?? []).some((r) => r.tipo === 'cta');
  eje('sin_cta', cta ? 0 : 2, cta ? 'llamada a la acción en pantalla' : 'sin llamada a la acción en pantalla');
  eje('sin_estilo', m.estilo?.id ? 0 : 3, m.estilo?.id ? `estilo ${m.estilo.id}` : 'sin estilo elegido (riesgo de plantilla)');
  const media = ejes.reduce((s, e) => s + e.nota, 0) / ejes.length;
  const veredicto = media < 2 ? 'FUERTE' : media < 3 ? 'ACEPTABLE' : media < 4 ? 'REVISAR' : 'FALLA';
  return { media: +media.toFixed(2), veredicto, ejes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const archivo = process.argv[2];
  if (!archivo) { console.error('uso: node slideshow-risk.mjs <montaje.json> [--json]'); process.exit(2); }
  const r = riesgoSlideshow(leerJson(archivo));
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else { for (const e of r.ejes) console.log(`  ${e.nota}/5 ${e.eje} — ${e.por}`); console.log(`→ ${r.veredicto} (media ${r.media})`); }
  process.exit(r.veredicto === 'FALLA' ? 1 : 0);
}
