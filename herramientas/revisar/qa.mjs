import '../comun/arranque.mjs';
// qa.mjs — QA antes de entregar (Q1). Si da FAIL, no se entrega: se arregla y se repite.
// Uso:  node herramientas/revisar/qa.mjs <video.mp4 | carpeta-de-la-pieza> [--montaje montaje.json] [--json]
// Escribe junto al vídeo: qa.json (resultado y cada comprobación) y contactos.jpg (1 fotograma cada 2 s, para MIRARLO).
// Sale con código 1 si hay algún FAIL (0 = PASS, 2 = uso incorrecto).
// Umbrales (Q1, exactos; también en docs/COMO-FUNCIONA.md):
//   1 1080×1920, H.264 perfil Main, «faststart» (moov antes que mdat)
//   2 sin HDR: nada bt2020 / HLG / PQ y 8 bits
//   3 −14 LUFS ±1 y pico real ≤ −1 dBTP
//   4 nada de negro ≥ 0,5 s, congelado ≥ 2 s ni silencio ≥ 1,2 s (salvo si llega hasta el final del vídeo)
//   5 subtítulos: desfase medio ≤ 0,15 s respecto a la voz (inicio de cada frase hablada vs. su palabra en pantalla;
//     la voz se mide en cortado.mp4 si está —misma línea de tiempo, sin efectos— o en el vídeo final sin los efectos)
//   6 slideshow-risk distinto de FALLA
// Además, con montaje.json: 7 retención (E6) y 8 zonas seguras sin pisar la cara (E5). Con capas (F3b), cada texto se
// mira contra la cara que se ve EN SU MOMENTO (la de la persona, la de la pantalla partida o ninguna en un recurso o
// una tarjeta); el gancho grande, contra los ojos (puede pisar la barbilla, nunca los ojos).
// Un check que no se puede ejecutar es FAIL, nunca un PASS falso.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffprobeJson, ffmpeg, ffmpegAnalisis, duracion, leerJson, escribirJson, argumentos, rutaFiltro, RECURSOS, r3 } from '../montaje/util.mjs';
import { umbralSilencio } from '../montaje/cortar.mjs';
import { riesgoSlideshow } from './slideshow-risk.mjs';

export const UMBRALES = {
  ancho: 1080, alto: 1920, perfil: 'Main',
  lufs: -14, lufsMargen: 1, picoMax: -1,
  negroMin: 0.5, congeladoMin: 2, silencioMin: 1.2, silencioDb: -50,
  desfaseMedioMax: 0.15,
  retencionPrimer: 0.5, retencionHueco: 1.5,
  zonas: { y_min: 220, y_max: 1500, x_min: 120, x_max: 960 },
};

const num = (n, d = 2) => String(+Number(n).toFixed(d)).replace('.', ',');

// ¿El átomo moov va antes que mdat? (faststart). Se leen solo las cabeceras de los átomos.
export function faststart(archivo) {
  const fd = fs.openSync(archivo, 'r');
  try {
    const tam = fs.fstatSync(fd).size;
    let pos = 0;
    const b = Buffer.alloc(16);
    while (pos + 8 <= tam) {
      fs.readSync(fd, b, 0, 16, pos);
      let largo = b.readUInt32BE(0);
      const tipo = b.toString('latin1', 4, 8);
      if (largo === 1) largo = Number(b.readBigUInt64BE(8));
      if (tipo === 'moov') return true;
      if (tipo === 'mdat') return false;
      if (largo < 8) return false;
      pos += largo;
    }
    return false;
  } finally { fs.closeSync(fd); }
}

function eventos(txt, ini, fin) {
  const a = [...txt.matchAll(new RegExp(`${ini}:\\s*(-?[\\d.]+)`, 'g'))].map((m) => Number(m[1]));
  const b = [...txt.matchAll(new RegExp(`${fin}:\\s*(-?[\\d.]+)`, 'g'))].map((m) => Number(m[1]));
  return a.map((s, i) => [s, b[i] ?? null]);
}

// Inicios de habla (fin de cada pausa). Se mide sobre la voz sin efectos (cortado.mp4, misma línea de tiempo que el
// vídeo final) si está; si no, sobre el vídeo final quitando los momentos en que suena un efecto (un «whoosh» en una
// pausa parecería el inicio de una frase).
function iniciosDeHabla(archivo, efectos = []) {
  const u = umbralSilencio(archivo);
  const txt = ffmpegAnalisis(['-i', archivo, '-vn', '-af', `silencedetect=noise=${u.db}dB:d=0.1`, '-f', 'null', '-']);
  const ev = eventos(txt, 'silence_start', 'silence_end');
  const fin = duracion(archivo);
  const out = ev.filter(([, e]) => e != null && e < fin - 0.05).map(([, e]) => e); // el fin del archivo no es un inicio
  if (!ev.length || ev[0][0] > 0.05) out.unshift(0); // empieza hablando
  return out.filter((t) => !efectos.some((e) => t >= e.t - 0.15 && t <= e.t + (e.sfx === 'riser' ? 3.2 : 0.6)));
}

export function hojaDeContactos(video, destino) {
  const fuente = path.join(RECURSOS, 'fuentes', 'inter', 'Inter-Variable.ttf');
  const d = duracion(video);
  const n = Math.max(1, Math.floor(d / 2) + 1);
  const cols = Math.min(6, n);
  const filas = Math.ceil(n / cols);
  const texto = fs.existsSync(fuente) ? `,drawtext=fontfile='${rutaFiltro(fuente)}':text='%{eif\\:t\\:d} s':x=10:y=10:fontsize=30:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=6` : '';
  // un fotograma cada 2 s exactos (0, 2, 4…): select en vez de fps, que pierde el último
  ffmpeg(['-i', video, '-vf', `select='isnan(prev_selected_t)+gte(t-prev_selected_t\\,1.999)',scale=216:384${texto},tile=${cols}x${filas}:padding=4:color=0x222222`, '-frames:v', '1', '-q:v', '3', destino]);
  return { destino, fotogramas: n };
}

export function ejecutarQa(video, { montaje = null, carpeta = null, voz = null } = {}) {
  const dir = carpeta ?? path.dirname(video);
  const checks = [];
  const add = (nombre, f) => {
    let r;
    try { r = f(); } catch (e) { r = { ok: false, detalle: `no se pudo comprobar: ${e.message}`, cifra: 'error' }; }
    checks.push({ n: checks.length + 1, nombre, ok: !!r.ok, detalle: r.detalle, cifra: r.cifra });
  };
  if (!fs.existsSync(video)) {
    checks.push({ n: 1, nombre: 'existe el vídeo', ok: false, detalle: `no existe ${video}`, cifra: 'falta' });
    return { resultado: 'FAIL', checks };
  }
  const info = ffprobeJson(video);
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const D = Number(info.format.duration);
  const alFinal = (fin) => fin == null || fin >= D - 0.05;

  add('formato: 1080×1920, H.264 Main, faststart', () => {
    const fs1 = faststart(video);
    const ok = v && v.width === UMBRALES.ancho && v.height === UMBRALES.alto && v.codec_name === 'h264' && v.profile === UMBRALES.perfil && fs1;
    return { ok, detalle: `${v?.width}×${v?.height} ${v?.codec_name} ${v?.profile} · faststart ${fs1 ? 'sí' : 'no'}`, cifra: `${v?.width}×${v?.height}` };
  });
  add('sin HDR (ni bt2020, ni HLG/PQ, ni 10 bits)', () => {
    const malo = /10le|10be|12le/.test(v.pix_fmt) || [v.color_primaries, v.color_transfer, v.color_space].some((x) => /bt2020|arib|2084/.test(x ?? ''));
    return { ok: !malo && /^yuvj?420p$/.test(v.pix_fmt), detalle: `${v.pix_fmt} · ${v.color_primaries ?? '?'}/${v.color_transfer ?? '?'}/${v.color_space ?? '?'}`, cifra: malo ? 'HDR' : 'SDR' };
  });
  add(`sonido: ${UMBRALES.lufs} LUFS ±${UMBRALES.lufsMargen} y pico real ≤ ${UMBRALES.picoMax} dBTP`, () => {
    if (!a) return { ok: false, detalle: 'sin pista de audio', cifra: 'falta' };
    const txt = ffmpegAnalisis(['-i', video, '-vn', '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-']);
    const res = txt.slice(txt.lastIndexOf('Summary:'));
    const lufs = Number(res.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]);
    const pico = Number(res.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/)?.[1]);
    const ok = Math.abs(lufs - UMBRALES.lufs) <= UMBRALES.lufsMargen && pico <= UMBRALES.picoMax;
    return { ok, detalle: `${num(lufs, 1)} LUFS · pico real ${num(pico, 1)} dBTP`, cifra: `${num(lufs, 1)} LUFS` };
  });
  add(`sin negro ≥ ${UMBRALES.negroMin} s, congelado ≥ ${UMBRALES.congeladoMin} s ni silencio ≥ ${UMBRALES.silencioMin} s (fuera del final)`, () => {
    const tv = ffmpegAnalisis(['-i', video, '-an', '-vf', `blackdetect=d=${UMBRALES.negroMin}:pix_th=0.10,freezedetect=n=0.003:d=${UMBRALES.congeladoMin}`, '-f', 'null', '-']);
    const negros = [...tv.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]).filter(([, e]) => !alFinal(e));
    const congel = eventos(tv, 'freeze_start', 'freeze_end').filter(([, e]) => !alFinal(e));
    const ta = a ? ffmpegAnalisis(['-i', video, '-vn', '-af', `silencedetect=noise=${UMBRALES.silencioDb}dB:d=${UMBRALES.silencioMin}`, '-f', 'null', '-']) : '';
    const sil = eventos(ta, 'silence_start', 'silence_end').filter(([, e]) => !alFinal(e));
    const malos = [...negros.map(([s, e]) => `negro ${num(s, 1)}-${num(e, 1)} s`), ...congel.map(([s, e]) => `congelado ${num(s, 1)}-${num(e ?? D, 1)} s`), ...sil.map(([s, e]) => `silencio ${num(s, 1)}-${num(e ?? D, 1)} s`)];
    return { ok: !malos.length, detalle: malos.length ? malos.slice(0, 5).join(' · ') : 'ninguno', cifra: `${malos.length}` };
  });
  add(`subtítulos: desfase medio ≤ ${UMBRALES.desfaseMedioMax} s respecto a la voz`, () => {
    if (!montaje) return { ok: false, detalle: 'falta montaje.json (no sé qué subtítulos lleva)', cifra: 'falta' };
    if (!montaje.subtitulos?.activos) return { ok: true, detalle: 'no aplica: vídeo sin subtítulos (sin voz o pedido así)', cifra: 'no aplica' };
    const palabras = montaje.subtitulos.golpes.flatMap((g) => g.palabras.map((p) => Math.max(g.ini, p.t0)));
    const fuenteVoz = voz && fs.existsSync(voz) ? voz : video;
    const inicios = iniciosDeHabla(fuenteVoz, fuenteVoz === video ? (montaje.sfx ?? []) : []);
    const desfases = [];
    for (const t of inicios) {
      const cerca = palabras.reduce((m, p) => (Math.abs(p - t) < Math.abs(m - t) ? p : m), Infinity);
      if (Math.abs(cerca - t) <= 0.6) desfases.push(Math.abs(cerca - t));
    }
    if (!desfases.length) return { ok: false, detalle: 'no encontré inicios de frase que casar con los subtítulos', cifra: 'error' };
    const media = desfases.reduce((s, x) => s + x, 0) / desfases.length;
    return { ok: media <= UMBRALES.desfaseMedioMax, detalle: `${desfases.length} frases comparadas (voz de ${path.basename(fuenteVoz)}) · media ${num(media, 3)} s · peor ${num(Math.max(...desfases), 2)} s`, cifra: `${num(media, 3)} s` };
  });
  add('riesgo de «solo letras» (slideshow-risk) distinto de FALLA', () => {
    if (!montaje) return { ok: false, detalle: 'falta montaje.json', cifra: 'falta' };
    const r = riesgoSlideshow(montaje);
    return { ok: r.veredicto !== 'FALLA', detalle: `${r.veredicto} (media ${num(r.media)} de 5) · ${r.ejes.map((e) => `${e.eje} ${e.nota}`).join(', ')}`, cifra: r.veredicto };
  });
  if (montaje) {
    add(`retención: primer cambio ≤ ${UMBRALES.retencionPrimer} s y un cambio cada ≤ ${UMBRALES.retencionHueco} s en los primeros 5 s`, () => {
      const r = montaje.retencion ?? {};
      const ok = r.primer_cambio != null && r.primer_cambio <= UMBRALES.retencionPrimer && r.max_hueco_primeros_5s <= UMBRALES.retencionHueco + 1e-6;
      return { ok, detalle: `primer cambio ${num(r.primer_cambio ?? NaN)} s · hueco máximo ${num(r.max_hueco_primeros_5s ?? NaN)} s`, cifra: ok ? 'OK' : 'lenta' };
    });
    add('textos dentro de las zonas seguras y sin pisar la cara', () => {
      const z = UMBRALES.zonas;
      const cara = montaje.cara?.reserva ?? montaje.cara;
      const D = montaje.duracion ?? Infinity;
      // caras que se ven entre ini y fin (sin capas: la de siempre)
      const tramos = montaje.capas?.tramos;
      const carasEn = (ini, fin) => (!tramos ? [cara] : tramos.filter((x) => x.fin > ini + 0.01 && x.ini < fin - 0.01)
        .map((x) => (x.capa === 'cara' ? cara : x.capa === 'pantalla-partida' ? x.reserva : null)));
      const cajas = [
        ...(montaje.subtitulos?.golpes ?? []).map((g) => ({ que: `subtítulo «${g.palabras.map((p) => p.w).join(' ')}»`, x0: z.x_min, x1: z.x_max, y0: g.y0, y1: g.y1, ini: g.ini, fin: g.fin })),
        ...(montaje.rotulos ?? []).map((r) => ({ que: `${r.tipo} «${r.texto}»`, ...r.caja, ini: r.ini, fin: r.fin, ojos: r.tipo === 'gancho-grande' })),
        ...(montaje.tarjetas ?? []).map((tj) => ({ que: `tarjeta «${tj.texto ?? tj.etiqueta ?? tj.valor ?? ''}»`, ...tj.caja, ini: tj.ini, fin: tj.fin, tarjeta: true })),
      ];
      const pisa = (c, k) => k && c.x0 < k.x1 && c.x1 > k.x0 && c.y0 < k.y1 && c.y1 > k.y0;
      const malos = [];
      for (const c of cajas) {
        if (c.y0 < z.y_min - 0.5 || c.y1 > z.y_max + 0.5 || c.x0 < z.x_min - 0.5 || c.x1 > z.x_max + 0.5) malos.push(`${c.que} fuera de zona`);
        else if (c.tarjeta) continue; // la tarjeta tapa el vídeo entero: no hay cara debajo que se vea
        else if (c.ojos && montaje.cara?.ojos) { if (carasEn(c.ini ?? 0, c.fin ?? D).some(Boolean) && pisa(c, montaje.cara.ojos)) malos.push(`${c.que} sobre los ojos`); }
        else if (carasEn(c.ini ?? 0, c.fin ?? D).some((k) => pisa(c, k))) malos.push(`${c.que} sobre la cara`);
      }
      const nota = montaje.cara?.origen === 'supuesta' ? ' (cara supuesta: mira la hoja de contactos)' : '';
      return { ok: !malos.length, detalle: malos.length ? malos.slice(0, 4).join(' · ') : `${cajas.length} textos en su sitio${nota}`, cifra: `${malos.length}` };
    });
  }
  let contactos = null;
  try { contactos = hojaDeContactos(video, path.join(dir, 'contactos.jpg')).destino; } catch (e) { checks.push({ n: checks.length + 1, nombre: 'hoja de contactos', ok: false, detalle: e.message, cifra: 'error' }); }
  return { fecha: new Date().toISOString(), video: path.basename(video), duracion: r3(D), resultado: checks.every((c) => c.ok) ? 'PASS' : 'FAIL', checks, contactos, umbrales: UMBRALES };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['montaje']);
  let objetivo = sueltos[0];
  if (!objetivo || !fs.existsSync(objetivo)) {
    console.error('uso: node qa.mjs <video.mp4 | carpeta> [--montaje montaje.json] [--json]');
    process.exit(2);
  }
  let carpeta = path.dirname(objetivo);
  if (fs.statSync(objetivo).isDirectory()) { carpeta = objetivo; objetivo = path.join(objetivo, 'video.mp4'); }
  const rutaMontaje = opciones.montaje ?? path.join(carpeta, 'montaje.json');
  const montaje = fs.existsSync(rutaMontaje) ? leerJson(rutaMontaje) : null;
  const voz = path.join(carpeta, 'cortado.mp4'); // en trabajo/<pieza>/ está la voz sin efectos
  const qa = ejecutarQa(objetivo, { montaje, carpeta, voz: fs.existsSync(voz) ? voz : null });
  escribirJson(path.join(carpeta, 'qa.json'), qa);
  if (opciones.json) console.log(JSON.stringify(qa, null, 2));
  else {
    console.log(`QA · ${qa.video} (${num(qa.duracion ?? 0, 1)} s)`);
    for (const c of qa.checks) console.log(`  ${c.ok ? 'OK  ' : 'FAIL'} ${c.n}. ${c.nombre} — ${c.cifra}${c.ok ? '' : ` · ${c.detalle}`}`);
    console.log(`→ ${qa.resultado}${qa.contactos ? ` · hoja de contactos: ${qa.contactos}` : ''}`);
  }
  process.exit(qa.resultado === 'PASS' ? 0 : 1);
}
