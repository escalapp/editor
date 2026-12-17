import '../comun/arranque.mjs';
// cortar.mjs — los cortes del montaje (E3): silencios de más de 0,35 s y tomas repetidas, con fundidos de ~30 ms.
//   · Silencios: silencedetect con un umbral que se adapta al nivel de la voz (no todos graban igual de alto).
//   · Toma repetida: 4 o más palabras seguidas iguales (o casi) que vuelven a aparecer en menos de 30 s → se queda la
//     ÚLTIMA y se borra desde donde empezó la primera. Los bordes se ajustan a la pausa más cercana (corte limpio).
//   · Aplicar: un solo paso de ffmpeg (trim + concat) con fundidos de audio en cada corte para que no chasquee.
// Uso:  node herramientas/montaje/cortar.mjs <vídeo-normalizado> <palabras.json> <salida.mp4> [--umbral 0.35] [--sin-repes]
//       (montar.mjs lo usa por dentro; esta orden sirve para probar los cortes de un vídeo suelto)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FPS, ffmpegAnalisis, ffmpegAsync, duracion, leerJson, escribirJson, argumentos, r3, argFiltroScript } from './util.mjs';

export const SILENCIO_MIN = 0.35; // E3: se quitan los silencios de MÁS de esto (ajustable en el playbook)
export const REPE_MIN_PALABRAS = 4; // E3
export const REPE_VENTANA = 30; // E3: segundos
export const FUNDIDO = 0.03; // E3: ~30 ms
const PAD_ANTES = 0.06; // aire que se deja antes de que empiece a hablar
const COLA = 0.12; // aire que se deja después de la última sílaba
const TROZO_MIN = 0.18; // un trozo más corto que esto no se queda (suele ser un golpe o una respiración)

// ---------- nivel de la voz → umbral de silencio ----------
const pct = (lista, p) => { const s = [...lista].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; };

export function umbralSilencio(archivo) {
  const txt = ffmpegAnalisis(['-i', archivo, '-vn', '-af', 'aresample=16000,asetnsamples=800,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']);
  const niveles = [...txt.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)].map((m) => (m[1] === '-inf' ? -100 : Number(m[1]))).filter(Number.isFinite);
  if (niveles.length < 20) return { db: -35, fondo: null, voz: null, metodo: 'fijo' };
  const fondo = pct(niveles, 0.15);
  const voz = pct(niveles, 0.85);
  if (voz - fondo < 8) return { db: -35, fondo: r3(fondo), voz: r3(voz), metodo: 'fijo (poca diferencia voz/fondo)' };
  const db = Math.min(-25, Math.max(-55, fondo + 0.4 * (voz - fondo)));
  return { db: Math.round(db), fondo: Math.round(fondo), voz: Math.round(voz), metodo: 'adaptado' };
}

export function silencios(archivo, { db = -35, minimo = SILENCIO_MIN } = {}) {
  const txt = ffmpegAnalisis(['-i', archivo, '-vn', '-af', `silencedetect=noise=${db}dB:d=${minimo}`, '-f', 'null', '-']);
  const out = [];
  let ini = null;
  for (const m of txt.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (m[1] === 'start') ini = Math.max(0, Number(m[2]));
    else if (ini != null) { out.push([ini, Number(m[2])]); ini = null; }
  }
  if (ini != null) out.push([ini, duracion(archivo)]);
  return out;
}

// ---------- tomas repetidas ----------
export const normal = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]/g, '');

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length; const n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
// «Casi igual»: misma palabra salvo una letra o dos en palabras largas (la transcripción no siempre escribe igual).
export function casiIgual(a, b) {
  const x = normal(a); const y = normal(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const largo = Math.max(x.length, y.length);
  return largo >= 4 && levenshtein(x, y) / largo <= 0.25;
}

// Devuelve [{desde, hasta, i, j, k, texto}] en segundos del vídeo de entrada: lo que se borra (de la 1.ª copia a la última).
export function tomasRepetidas(palabras, { minimo = REPE_MIN_PALABRAS, ventana = REPE_VENTANA, maximo = 14 } = {}) {
  const W = palabras.filter((w) => normal(w.word));
  const repes = [];
  let i = 0;
  while (i < W.length) {
    let hallado = null;
    for (let k = Math.min(maximo, Math.floor((W.length - i) / 2)); k >= minimo && !hallado; k--) {
      // la copia siguiente más cercana que empieza después de esta (sin solaparse) y dentro de la ventana
      for (let j = i + k; j + k <= W.length && W[j].start - W[i].start < ventana; j++) {
        let ok = true;
        for (let x = 0; x < k && ok; x++) ok = casiIgual(W[i + x].word, W[j + x].word);
        if (ok) { hallado = { k, j }; break; }
      }
    }
    if (!hallado) { i++; continue; }
    // ¿hay una tercera copia? se sigue encadenando: siempre se queda la última
    let { j } = hallado; const { k } = hallado;
    for (;;) {
      let sig = null;
      for (let jj = j + k; jj + k <= W.length && W[jj].start - W[i].start < ventana; jj++) {
        let ok = true;
        for (let x = 0; x < k && ok; x++) ok = casiIgual(W[i + x].word, W[jj + x].word);
        if (ok) { sig = jj; break; }
      }
      if (sig == null) break;
      j = sig;
    }
    repes.push({ desde: W[i].start, hasta: W[j].start, i, j, k, texto: W.slice(i, i + k).map((w) => w.word).join(' ') });
    i = j; // se sigue desde la copia que se queda
  }
  return repes;
}

// Ajusta un borde «empieza a hablar» a la pausa fina más cercana (más fiable que el tiempo de la transcripción).
function ajustarAPausa(t, pausas, margen = 0.35) {
  let mejor = null;
  for (const [s, e] of pausas) {
    if (t >= s - margen && t <= e + margen) {
      const d = Math.abs(e - t);
      if (!mejor || d < mejor.d) mejor = { d, t: Math.max(s, e - PAD_ANTES) };
    }
  }
  return mejor ? mejor.t : Math.max(0, t - PAD_ANTES);
}

const restar = (trozos, quitar) => {
  let partes = trozos;
  for (const [a, b] of quitar) {
    const sig = [];
    for (const [s, e] of partes) {
      if (b <= s || a >= e) { sig.push([s, e]); continue; }
      if (a > s) sig.push([s, a]);
      if (b < e) sig.push([b, e]);
    }
    partes = sig;
  }
  return partes;
};
const alFotograma = (t) => Math.round(t * FPS) / FPS; // bordes en la rejilla de 30 fps: audio e imagen no se desfasan

// Plan de cortes sobre el vídeo normalizado. Devuelve {trozos:[[ini,fin]], silencios, repes, umbral, duracion}.
export function planCortes(archivo, palabras, { silencioMin = SILENCIO_MIN, quitarSilencios = true, quitarRepes = true, repeMin = REPE_MIN_PALABRAS, repeVentana = REPE_VENTANA } = {}) {
  const dur = duracion(archivo);
  const umbral = umbralSilencio(archivo);
  const sil = quitarSilencios ? silencios(archivo, { db: umbral.db, minimo: silencioMin }) : [];
  let habla = [];
  let cursor = 0;
  for (const [s, e] of sil) {
    if (s > cursor) habla.push([cursor, Math.min(dur, s + COLA)]);
    cursor = e;
  }
  if (cursor < dur) habla.push([cursor, dur]);
  habla = habla.map(([s, e], i) => [i === 0 && s === 0 ? 0 : Math.max(0, s - PAD_ANTES), e]);
  // si no hay habla detectable (vídeo solo música/ruido) se queda entero
  if (!habla.length) habla = [[0, dur]];

  let repes = [];
  if (quitarRepes && palabras?.length) {
    const finas = silencios(archivo, { db: umbral.db, minimo: 0.08 });
    repes = tomasRepetidas(palabras, { minimo: repeMin, ventana: repeVentana }).map((r) => {
      const desde = ajustarAPausa(r.desde, finas);
      const hasta = ajustarAPausa(r.hasta, finas);
      return { ...r, desde: r3(desde), hasta: r3(Math.max(desde, hasta)) };
    }).filter((r) => r.hasta - r.desde > 0.2);
  }
  const trozos = restar(habla, repes.map((r) => [r.desde, r.hasta]))
    .map(([s, e]) => [alFotograma(s), alFotograma(Math.min(dur, e))])
    .filter(([s, e]) => e - s >= TROZO_MIN);
  return { duracion: r3(dur), trozos: trozos.map(([s, e]) => [r3(s), r3(e)]), silencios: sil.map(([s, e]) => [r3(s), r3(e)]), repes, umbral };
}

// Pasa los tiempos de las palabras del vídeo normalizado al vídeo ya cortado. Las palabras cortadas desaparecen.
export function mapearPalabras(palabras, trozos) {
  const out = [];
  let base = 0;
  const tramos = trozos.map(([s, e]) => { const t = { s, e, base }; base += e - s; return t; });
  for (const w of palabras) {
    // el trozo que más se solapa con la palabra (la transcripción a veces adelanta ~0,1-0,2 s la palabra tras una pausa)
    let t = null; let mejor = 0;
    for (const x of tramos) {
      const solape = Math.min(w.end, x.e) - Math.max(w.start, x.s);
      if (solape > mejor) { mejor = solape; t = x; }
    }
    let ini = w.start; let fin = w.end;
    if (!t || mejor < 0.02) {
      // palabra justo antes del inicio de un trozo (adelantada): se pega al inicio del trozo
      t = tramos.find((x) => x.s >= w.end - 0.02 && x.s - w.end <= 0.25);
      if (!t) continue; // de verdad estaba en lo cortado (p. ej. la toma repetida)
      ini = t.s; fin = t.s + (w.end - w.start);
    }
    const start = t.base + Math.max(0, ini - t.s);
    const end = t.base + Math.min(t.e - t.s, fin - t.s);
    out.push({ word: w.word, start: r3(start), end: r3(Math.max(start + 0.02, end)) });
  }
  // orden y sin solapes (dos palabras pegadas al mismo inicio de trozo)
  out.sort((a, b) => a.start - b.start);
  for (let i = 1; i < out.length; i++) if (out[i].start < out[i - 1].start + 0.02) out[i].start = r3(out[i - 1].start + 0.02);
  return out;
}

// Ajusta el inicio de cada frase (primera palabra tras una pausa) al momento en que de verdad vuelve la voz en el audio
// (fin de la pausa detectada). La transcripción local se desvía ±0,1-0,3 s; así el subtítulo entra cuando se habla.
export function alinearConPausas(palabras, archivo, { ventana = 0.35 } = {}) {
  if (!palabras.length) return palabras;
  const u = umbralSilencio(archivo);
  const fin = duracion(archivo);
  const inicios = silencios(archivo, { db: u.db, minimo: 0.1 }).map(([, e]) => e).filter((e) => e < fin - 0.05); // el fin del archivo no es un inicio de frase
  const out = palabras.map((w) => ({ ...w }));
  let ajustadas = 0;
  out.forEach((w, i) => {
    const prev = out[i - 1];
    if (prev && w.start - prev.end < 0.1 && !/[.,;:?!…]$/.test(prev.word)) return; // no es inicio de frase
    const minimo = prev ? prev.end - 0.05 : 0;
    const o = inicios.filter((t) => Math.abs(t - w.start) <= ventana && t >= minimo && t < w.end - 0.03)
      .sort((a, b) => Math.abs(a - w.start) - Math.abs(b - w.start))[0];
    if (o == null) return;
    w.start = r3(o);
    ajustadas++;
  });
  return { palabras: out, ajustadas };
}

// Tiempo del vídeo cortado donde cae cada corte (lo usa el plan de retención: un corte es un cambio visual).
export function tiemposDeCorte(trozos) {
  const out = [];
  let t = 0;
  for (let i = 0; i < trozos.length - 1; i++) { t += trozos[i][1] - trozos[i][0]; out.push(r3(t)); }
  return out;
}

// Aplica los cortes en un solo paso. Audio con fundido de entrada y salida en cada trozo.
export async function aplicarCortes(entrada, trozos, salida, { carpetaTmp } = {}) {
  if (!trozos.length) throw new Error('SIN_TROZOS: los cortes no dejaron nada (¿el vídeo está en silencio?). Prueba con --sin-cortes.');
  const f = (n) => n.toFixed(3);
  const partes = [];
  trozos.forEach(([s, e], i) => {
    const d = e - s;
    const fd = Math.min(FUNDIDO, d / 3);
    partes.push(`[0:v]trim=start=${f(s)}:end=${f(e)},setpts=PTS-STARTPTS[v${i}]`);
    partes.push(`[0:a]atrim=start=${f(s)}:end=${f(e)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=${f(fd)},afade=t=out:st=${f(Math.max(0, d - fd))}:d=${f(fd)}[a${i}]`);
  });
  partes.push(`${trozos.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${trozos.length}:v=1:a=1[v][a]`);
  const script = path.join(carpetaTmp ?? path.dirname(salida), '_cortes.txt');
  fs.writeFileSync(script, partes.join(';\n'));
  const tmp = `${salida}.tmp.mp4`;
  await ffmpegAsync(['-i', entrada, argFiltroScript(), script, '-map', '[v]', '-map', '[a]', '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, salida);
  fs.rmSync(script, { force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['umbral']);
  const [entrada, pal, salida] = sueltos;
  if (!entrada || !pal || !salida) {
    console.error('uso: node cortar.mjs <vídeo-normalizado> <palabras.json> <salida.mp4> [--umbral 0.35] [--sin-repes] [--sin-silencios]');
    process.exit(2);
  }
  try {
    const palabras = leerJson(pal);
    const plan = planCortes(entrada, palabras, { silencioMin: Number(opciones.umbral ?? SILENCIO_MIN), quitarRepes: !opciones['sin-repes'], quitarSilencios: !opciones['sin-silencios'] });
    await aplicarCortes(entrada, plan.trozos, salida);
    escribirJson(`${salida.replace(/\.[^.]+$/, '')}.cortes.json`, plan);
    for (const r of plan.repes) console.log(`toma repetida: «${r.texto}» → borro ${r.desde}-${r.hasta} s y me quedo la última`);
    console.log(`OK ${plan.duracion} s → ${r3(duracion(salida))} s · ${plan.trozos.length} trozos · ${plan.silencios.length} silencios · umbral ${plan.umbral.db} dB`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
