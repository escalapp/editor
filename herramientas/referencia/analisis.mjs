// analisis.mjs — medir el FORMATO de un vídeo: dónde corta, cuántos cortes por segundo y hojas para mirarlo.
// Lo usan descomponer.mjs (el reel de referencia) y receta.mjs comparar (el vídeo montado): el MISMO detector en los
// dos, así «cortes por segundo dentro de ±20 %» compara lo mismo con lo mismo.
//
// Cortes = unión de dos detectores sobre la puntuación de escena de ffmpeg (una sola pasada, a 360 px de ancho):
//   · plano: cambio de plano claro (puntuación > umbral; 0,3 y, si salen pocos, 0,18 — requisito D3).
//   · salto: corte seco dentro del mismo plano (jump cut o golpe de zoom). Es un pico de un solo fotograma muy por
//     encima de los de alrededor. Sin esto, un reel de alguien hablando a cámara parece no tener cortes.
// Dos cortes a menos de 0,25 s cuentan como uno (un flash o un zoom justo en el corte no son dos cortes).
import fs from 'node:fs';
import path from 'node:path';
import { ffmpeg, ffmpegAnalisis, sondear, tieneFiltro, rutaFiltro, r3, RECURSOS } from '../montaje/util.mjs';
import { filtroColor } from '../montaje/reencuadre.mjs';

export const UMBRAL = 0.3;
export const UMBRAL_FINO = 0.18;
export const PARTE_MIN = 0.25; // s
const SALTO_MIN = 0.03; // puntuación mínima de un salto
const SALTO_VECES = 4; // veces por encima de la mediana de alrededor
const FUENTE = path.join(RECURSOS, 'fuentes', 'inter', 'Inter-Variable.ttf');

// Puntuación de escena de cada fotograma: [[t, puntuación], …]
export function puntuarEscenas(video, info = sondear(video)) {
  const color = filtroColor(info).filtro;
  const vf = `${color ? `${color},` : ''}scale=360:-2,select='gte(scene\\,0)',metadata=print:key=lavfi.scene_score`;
  const err = ffmpegAnalisis(['-i', video, '-an', '-sn', '-dn', '-vf', vf, '-f', 'null', '-']);
  const out = [];
  let t = null;
  for (const l of err.split(/\r?\n/)) {
    const m = l.match(/pts_time:(-?[\d.]+)/);
    if (m) t = Number(m[1]);
    const s = l.match(/lavfi\.scene_score=([\d.]+)/);
    if (s && t != null) { out.push([t, Number(s[1])]); t = null; }
  }
  if (!out.length) throw new Error(`SIN_FOTOGRAMAS: ffmpeg no pudo leer la imagen de ${path.basename(video)}.`);
  return out;
}

const mediana = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };

// De las puntuaciones a los cortes. `umbral` = null → 0,3 y, si salen pocos (menos de 1 cada 4 s), 0,18.
export function detectarCortes(fotogramas, duracion, { umbral = null } = {}) {
  const s = fotogramas.map((f) => f[1]);
  const planosCon = (u) => fotogramas.filter(([, v]) => v > u).map(([t]) => t);
  let u = umbral ?? UMBRAL;
  let planos = planosCon(u);
  if (umbral == null && planos.length + 1 < duracion / 4) { u = UMBRAL_FINO; planos = planosCon(u); }
  const picos = [];
  for (let i = 1; i < s.length; i++) {
    const alrededor = [];
    for (let j = i - 8; j <= i + 8; j++) if (j >= 1 && j < s.length && Math.abs(j - i) > 1) alrededor.push(s[j]);
    const vecinos = Math.max(s[i - 1] ?? 0, s[i + 1] ?? 0);
    if (s[i] >= SALTO_MIN && s[i] >= SALTO_VECES * mediana(alrededor) + 0.01 && s[i] > vecinos && s[i] >= 2 * vecinos) picos.push(fotogramas[i][0]);
  }
  // 4 o más picos seguidos a menos de 0,45 s y a intervalos casi iguales = un gráfico animado, no cortes (los jump
  // cuts rápidos de verdad van a intervalos irregulares): cuentan solo el primero y el último (entrada y salida)
  const saltos = [];
  for (let i = 0; i < picos.length;) {
    let j = i;
    while (j + 1 < picos.length && picos[j + 1] - picos[j] < 0.45) j++;
    const iv = picos.slice(i + 1, j + 1).map((t, k) => t - picos[i + k]);
    const media = iv.reduce((a, b) => a + b, 0) / (iv.length || 1);
    const cv = iv.length ? Math.sqrt(iv.reduce((a, b) => a + (b - media) ** 2, 0) / iv.length) / media : 1;
    if (j - i + 1 >= 4 && cv < 0.2) saltos.push(picos[i], picos[j]);
    else for (let k = i; k <= j; k++) saltos.push(picos[k]);
    i = j + 1;
  }
  const todos = [...planos.map((t) => ({ t, tipo: 'plano' })), ...saltos.map((t) => ({ t, tipo: 'salto' }))].sort((a, b) => a.t - b.t);
  const cortes = [];
  for (const c of todos) {
    if (c.t < PARTE_MIN || duracion - c.t < PARTE_MIN) continue;
    const prev = cortes.at(-1);
    if (prev && c.t - prev.t < PARTE_MIN) { if (c.tipo === 'plano') prev.tipo = 'plano'; continue; }
    cortes.push({ t: r3(c.t), tipo: c.tipo });
  }
  return { umbral: u, cortes, planos: cortes.filter((c) => c.tipo === 'plano').length, saltos: cortes.filter((c) => c.tipo === 'salto').length };
}

// Cortes por segundo de cualquier vídeo (para comparar el montado con el original con el mismo umbral).
export function medirRitmo(video, { umbral = null } = {}) {
  const info = sondear(video);
  const det = detectarCortes(puntuarEscenas(video, info), info.duracion, { umbral });
  return { duracion: r3(info.duracion), ...det, cortes_por_segundo: r3(det.cortes.length / info.duracion) };
}

// ---------- hojas para mirar ----------
const conRotulos = () => fs.existsSync(FUENTE) && tieneFiltro('drawtext');
const textoFiltro = (t) => String(t).replace(/\\/g, '\\\\').replace(/'/g, '’').replace(/:/g, '\\:').replace(/%/g, '\\%');

// Un fotograma en `t` con su rótulo debajo (número + texto), `ancho` px.
export function fotograma(video, t, destino, { ancho = 360, n = '', texto = '', color = '' } = {}) {
  const rot = conRotulos()
    ? `,pad=iw:ih+44:0:0:color=0x14181F,drawtext=fontfile='${rutaFiltro(FUENTE)}':text='${textoFiltro(`${n}${n && texto ? '  ·  ' : ''}${texto}`)}':x=10:y=h-34:fontsize=24:fontcolor=white`
    : '';
  // sin -ss en t = 0: con una imagen (carrusel), «-ss 0» deja la salida vacía
  // (cerca del final, un salto puede pasarse del último fotograma: se reintenta un poco antes)
  for (const tt of [t, t - 0.3, t - 1]) {
    fs.rmSync(destino, { force: true });
    ffmpeg([...(tt > 0 ? ['-ss', String(r3(tt))] : []), '-i', video, '-frames:v', '1', '-vf', `${color ? `${color},` : ''}scale=${ancho}:-2${rot}`, '-q:v', '3', destino]);
    if (fs.existsSync(destino) || tt <= 0) break;
  }
  if (!fs.existsSync(destino)) throw new Error(`SIN_FOTOGRAMA: no salió el fotograma de ${t} s de ${path.basename(video)}.`);
}

// Rejilla con los fotogramas de una carpeta (patrón tipo %02d.jpg), en `columnas`.
export function hoja(carpeta, patron, total, destino, { columnas = 6 } = {}) {
  const cols = Math.max(1, Math.min(columnas, total));
  const filas = Math.max(1, Math.ceil(total / cols));
  ffmpeg(['-framerate', '1', '-i', path.join(carpeta, patron), '-vf', `tile=${cols}x${filas}:margin=8:padding=8:color=0xF4F1EA`, '-frames:v', '1', '-q:v', '3', destino]);
}

// Hoja de partes: un fotograma en la mitad de cada parte. Más de `max` partes → una de cada k (se dice en el JSON).
export function hojaDePartes(video, partes, carpeta, destino, { info = sondear(video), max = 60 } = {}) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  const color = filtroColor(info).filtro;
  const paso = Math.max(1, Math.ceil(partes.length / max));
  const elegidas = partes.filter((_, i) => i % paso === 0);
  elegidas.forEach((p, i) => {
    const t = Math.min(p.inicio + p.dura / 2, info.duracion - 0.05);
    fotograma(video, t, path.join(carpeta, `${String(i + 1).padStart(2, '0')}.jpg`), { n: String(p.n), texto: `${p.inicio.toFixed(1)}–${p.fin.toFixed(1)} s`, color });
  });
  hoja(carpeta, '%02d.jpg', elegidas.length, destino);
  return { fotogramas: elegidas.length, una_de_cada: paso };
}

// Hoja de ritmo: fotogramas a paso fijo (sirve aunque no haya cortes). `paso` = max(0,5 s, duración/48).
export function hojaDeRitmo(video, carpeta, destino, { info = sondear(video) } = {}) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  const color = filtroColor(info).filtro;
  const paso = Math.max(0.5, r3(info.duracion / 48));
  let k = 0;
  for (let t = 0; t < info.duracion - 0.05; t += paso) {
    k += 1;
    fotograma(video, t, path.join(carpeta, `${String(k).padStart(3, '0')}.jpg`), { ancho: 240, n: String(k), texto: `${t.toFixed(1)} s`, color });
  }
  hoja(carpeta, '%03d.jpg', k, destino, { columnas: 8 });
  return { paso, fotogramas: k };
}

// Hoja de estilo: 6 fotogramas GRANDES (540 px) en momentos en que se habla, para leer bien los subtítulos
// (posición, tamaño, mayúsculas, palabras por golpe, color de la palabra activa).
export function hojaDeEstilo(video, carpeta, destino, { info = sondear(video), palabras = [] } = {}) {
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  const color = filtroColor(info).filtro;
  const D = info.duracion;
  let tiempos;
  const dentro = palabras.filter((p) => p.start > 0.3 && p.start < D - 0.5);
  if (dentro.length >= 6) tiempos = [0, 1, 2, 3, 4, 5].map((i) => dentro[Math.floor(((i + 0.5) / 6) * dentro.length)].end - 0.04);
  else tiempos = [0.12, 0.27, 0.42, 0.57, 0.72, 0.87].map((f) => f * D);
  tiempos.forEach((t, i) => fotograma(video, t, path.join(carpeta, `${String(i + 1).padStart(2, '0')}.jpg`), { ancho: 540, n: String(i + 1), texto: `${t.toFixed(1)} s`, color }));
  hoja(carpeta, '%02d.jpg', tiempos.length, destino, { columnas: 3 });
  return { fotogramas: tiempos.length, tiempos: tiempos.map(r3) };
}
