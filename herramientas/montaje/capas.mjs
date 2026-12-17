// capas.mjs — las capas visuales del montaje (F3b): qué se ve en cada tramo del vídeo ya cortado.
//   cara              la persona (el vídeo cortado), con sus zooms.
//   recurso           un plano a pantalla completa con la voz debajo: clip, imagen o captura del cliente, stock o IA.
//   pantalla-partida  recurso arriba y la persona abajo; los subtítulos van en la línea de corte.
//   tarjeta           frase, número o lista a pantalla completa con la marca (HTML dentro de HyperFrames).
// El gancho grande (texto gigante de 0 a ~1,5 s) lo coloca plan.mjs.
//
// Los tramos salen de la receta (partes[].capa, escaladas a la duración del cliente), de una lista (--capas) o, con
// solo una carpeta de recursos, de un reparto automático (editar sin referencia). Si faltan planos (D7): recursos del
// cliente → stock con clave → tarjeta con la marca → vídeo IA solo con clave y el «sí» del cliente.
// Lo que lleva dos imágenes a la vez (pantalla partida, recurso) se compone aquí con ffmpeg ANTES de HyperFrames
// (E10: el render se cuelga con vídeos solapados): HyperFrames recibe UN solo vídeo, base-capas.mp4.
import fs from 'node:fs';
import path from 'node:path';
import { ANCHO, ALTO, FPS, r3, sondear, ffmpegAsync, EXT_VIDEO } from './util.mjs';
import { filtroColor } from './reencuadre.mjs';
import { normal } from './cortar.mjs';

export const CAPAS = ['cara', 'recurso', 'pantalla-partida', 'tarjeta'];
const ALIAS = {
  cara: 'cara', persona: 'cara', recurso: 'recurso', broll: 'recurso', 'b-roll': 'recurso', plano: 'recurso',
  partida: 'pantalla-partida', 'pantalla-partida': 'pantalla-partida', split: 'pantalla-partida',
  tarjeta: 'tarjeta', card: 'tarjeta', grafico: 'tarjeta', 'gráfico': 'tarjeta',
};
export const capaDe = (c) => ALIAS[String(c ?? '').toLowerCase().trim()] ?? null;
export const EXT_IMAGEN = /\.(jpe?g|png|webp|bmp)$/i;
export const PROPORCION = 0.4; // pantalla partida: alto de la parte de arriba
const TRAMO_MIN = 0.3; // s: un tramo más corto no se ve
const PLANO_MAX = 4; // s: nunca un plano de recurso quieto más de esto (se parte con otro recurso)
const par = (n) => Math.max(2, Math.round(n / 2) * 2);

// ¿La receta pide capas? (si no, se monta como antes: todo con la cara)
export function recetaConCapas(receta) {
  return !!receta && ((receta.partes ?? []).some((p) => { const c = capaDe(p.capa); return c && c !== 'cara'; }) || !!receta.gancho_grande?.texto);
}

// Ancla un texto a una palabra del vídeo cortado (primera aparición desde `desde`).
export function tiempoDePalabra(palabras, palabra, desde = 0) {
  const n = normal(String(palabra).split(/\s+/)[0]);
  const w = palabras.find((p) => p.start >= desde - 0.01 && normal(p.word) === n) ?? palabras.find((p) => p.start >= desde - 0.01 && normal(p.word).startsWith(n));
  return w ? w.start : null;
}

// ---------- recursos de una carpeta ----------
export function recogerRecursos(carpeta, { origen = 'cliente', excluir = [], max = 80 } = {}) {
  if (!carpeta || !fs.existsSync(carpeta) || !fs.statSync(carpeta).isDirectory()) return [];
  const fuera = new Set(excluir.map((e) => path.resolve(e).toLowerCase()));
  const out = [];
  const visitar = (dir, nivel) => {
    const nombres = fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    for (const f of nombres) {
      if (out.length >= max || f.startsWith('.') || f.startsWith('_')) continue;
      const p = path.join(dir, f);
      let st;
      try { st = fs.statSync(p); } catch { continue; }
      if (st.isDirectory()) { if (nivel < 2) visitar(p, nivel + 1); continue; }
      const img = EXT_IMAGEN.test(f);
      if ((!img && !EXT_VIDEO.test(f)) || fuera.has(path.resolve(p).toLowerCase())) continue;
      try {
        const i = sondear(p);
        if (i.ancho < 240 || i.alto < 240 || (!img && i.duracion < 0.8)) continue;
        out.push({ archivo: p, nombre: f, tipo: img ? 'imagen' : 'video', ancho: i.ancho, alto: i.alto, duracion: img ? null : r3(i.duracion), hdr: !!i.hdr, origen });
      } catch { /* ilegible: se salta */ }
    }
  };
  visitar(carpeta, 0);
  return out;
}

// ---------- frase clave (tarjeta sin texto: lo que se dice en ese momento) ----------
const VACIAS = new Set(('el la los las lo un una unos unas y o u e ni de del a al en con por para que qué se me te le les nos os mi mis tu tus su sus '
  + 'es son era fue ser soy eres muy más pero como cuando si no ya yo tú él ella esto esta este eso esa ese hay ha he han hago '
  + 'the a an and or of to in on for is are it this that i you my your we').split(/\s+/));
const limpia = (w) => String(w).replace(/^[«"“'(¿¡]+/u, '').replace(/[»"”')]+$/u, '').replace(/[.,;:…!?]+$/u, '');
export function fraseClave(palabras, ini, fin, max = 3) {
  const ws = palabras.filter((p) => p.start >= ini - 0.05 && p.start < fin).map((p) => limpia(p.word)).filter(Boolean);
  if (!ws.length) return null;
  const vacia = (w) => VACIAS.has(normal(w)) || normal(w).length < 3;
  // la tira de 1-3 palabras con más contenido; puede empezar por «mis», «una»… (se lee natural) pero no acabar así
  let mejor = null;
  for (let len = max; len >= 1; len--) {
    for (let s = 0; s + len <= ws.length; s++) {
      const v = ws.slice(s, s + len);
      if (vacia(v.at(-1))) continue;
      const llenas = v.filter((w) => !vacia(w)).length;
      const nota = llenas * 10 + (len >= 2 ? 4 : 0) - (len - llenas) * 2 + v.join('').length / 100;
      if (!mejor || nota > mejor.nota) mejor = { v, nota };
    }
  }
  const v = mejor?.v ?? ws.slice(0, max);
  const larga = v.reduce((a, w) => (w.length > a.length ? w : a), '');
  return v.map((w) => (w === larga ? `*${w}*` : w)).join(' ');
}

// ---------- tramos ----------
// Junta segmentos [{ini, fin, capa, ...sub}] en tramos: los seguidos con la misma capa forman un tramo con varios
// planos (subs). En una tarjeta, un plano nuevo solo si la parte trae su propia tarjeta.
function agrupar(segs) {
  const tramos = [];
  for (const s of segs) {
    const prev = tramos.at(-1);
    const sub = { ini: s.ini, fin: s.fin, parte: s.parte ?? null, recurso: s.recurso ?? null, busqueda: s.busqueda ?? null, ia: s.ia ?? null, tarjeta: s.tarjeta ?? null };
    if (prev && prev.capa === s.capa && Math.abs(prev.fin - s.ini) < 0.01) {
      prev.fin = s.fin;
      if (s.parte != null) prev.partes.push(s.parte);
      if (s.capa === 'cara' || (s.capa === 'tarjeta' && !s.tarjeta)) prev.subs.at(-1).fin = s.fin;
      else prev.subs.push(sub);
    } else {
      tramos.push({ capa: s.capa, ini: s.ini, fin: s.fin, partes: s.parte != null ? [s.parte] : [], proporcion: s.proporcion ?? null, subs: [sub] });
    }
  }
  return tramos;
}

// Rellena los huecos con cara y recorta solapes: segmentos que cubren [0, D] sin huecos.
function cubrir(items, D) {
  const out = [];
  let t = 0;
  for (const it of [...items].sort((a, b) => a.ini - b.ini)) {
    const ini = Math.max(it.ini, t);
    const fin = Math.min(it.fin, D);
    if (fin - ini < TRAMO_MIN) continue;
    if (ini - t >= 0.01) out.push({ capa: 'cara', ini: r3(t), fin: r3(ini) });
    out.push({ ...it, ini: r3(ini), fin: r3(fin) });
    t = fin;
  }
  if (D - t >= 0.01) out.push({ capa: 'cara', ini: r3(t), fin: r3(D) });
  // un trozo de cara de menos de TRAMO_MIN entre dos capas se lo queda la anterior
  for (let i = out.length - 1; i > 0; i--) {
    if (out[i].fin - out[i].ini < TRAMO_MIN) { out[i - 1].fin = out[i].fin; out.splice(i, 1); }
  }
  return out;
}

// Un límite de capa cae en un corte cercano (≤ 0,3 s: así el cambio de capa y el corte son UN corte) o al empezar
// una palabra (≤ 0,25 s).
function ajustarLimite(t, cortes, palabras) {
  const c = cortes.filter((x) => Math.abs(x - t) <= 0.3).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
  if (c != null) return c;
  const w = palabras.map((p) => p.start).filter((s) => Math.abs(s - t) <= 0.25).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
  return w ?? t;
}

// De la receta (partes con capa, tiempos del original) al vídeo del cliente (fracciones de su duración).
export function tramosDeReceta(receta, D, { palabras = [], cortes = [] } = {}) {
  const partes = (receta?.partes ?? []).map((p, i) => ({ ...p, n: i + 1, capa: capaDe(p.capa) ?? 'cara' }));
  if (!partes.length) return { tramos: [{ capa: 'cara', ini: 0, fin: r3(D), partes: [], subs: [{ ini: 0, fin: r3(D) }] }], mapa: [] };
  const Dref = Number(receta.duracion_total) || partes.at(-1).fin || D;
  const k = D / Dref;
  const lim = [0];
  for (let i = 1; i < partes.length; i++) lim.push(r3(Math.min(D, Math.max(lim[i - 1], ajustarLimite(partes[i].inicio * k, cortes, palabras)))));
  lim.push(r3(D));
  const segs = [];
  partes.forEach((p, i) => {
    const s = { capa: p.capa, ini: lim[i], fin: lim[i + 1], parte: p.n, recurso: p.recurso, busqueda: p.busqueda, ia: p.ia, tarjeta: p.tarjeta, proporcion: p.proporcion ?? receta.pantalla_partida?.proporcion ?? null };
    // una parte que tras escalar dura < 0,3 s se funde con la anterior (o con la siguiente si es la primera)
    if (s.fin - s.ini < TRAMO_MIN && segs.length) { segs.at(-1).fin = s.fin; return; }
    segs.push(s);
  });
  if (segs.length > 1 && segs[0].fin - segs[0].ini < TRAMO_MIN) { segs[1].ini = 0; segs.shift(); }
  const mapa = partes.map((p, i) => ({ n: p.n, pedida: p.capa, ini: lim[i], fin: lim[i + 1] }));
  return { tramos: agrupar(segs), mapa };
}

// Lista de capas en tiempos del vídeo CORTADO (montar --capas capas.json; también para editar sin referencia):
//   [{ "capa": "recurso", "palabra": "proteína" | "t": 12.5, "dur": 2, "recurso": "batido.mp4", "tarjeta": {...} }]
export function tramosDeLista(lista, D, palabras = []) {
  const items = [];
  let ancla = 0;
  for (const e of lista ?? []) {
    const capa = capaDe(e.capa);
    if (!capa) continue;
    const ini = e.t != null ? Number(e.t) : e.palabra ? tiempoDePalabra(palabras, e.palabra, ancla) : null;
    if (ini == null || !Number.isFinite(ini) || ini >= D - TRAMO_MIN) continue;
    ancla = ini + 0.1;
    items.push({ capa, ini, fin: Math.min(D, ini + Math.max(TRAMO_MIN, Number(e.dur ?? 2))), recurso: e.recurso, busqueda: e.busqueda, ia: e.ia, tarjeta: e.tarjeta, proporcion: e.proporcion ?? null });
  }
  const segs = cubrir(items, D);
  // cada entrada de la lista es un plano propio aunque vaya pegada a otra de la misma capa
  return { tramos: agrupar(segs.map((s, i) => ({ ...s, parte: s.capa === 'cara' ? null : i + 1 }))), mapa: [] };
}

// Editar sin referencia, con una carpeta de recursos: planos de apoyo repartidos solos.
//   lista con puntos → pantalla partida mientras explica cada punto · resto → un recurso de ~2 s cada ~7 s.
export function tramosAuto({ tipo, D, palabras = [], anclas = [] }) {
  if (D < 8) return { tramos: [{ capa: 'cara', ini: 0, fin: r3(D), partes: [], subs: [{ ini: 0, fin: r3(D) }] }], mapa: [] };
  const lista = [];
  const finUtil = D * 0.85; // el final es de la llamada a la acción: con la cara
  if (tipo === 'lista' && anclas.length) {
    anclas.forEach((t, i) => {
      const sig = Math.min(anclas[i + 1] ?? finUtil, finUtil);
      const dur = Math.min(5, sig - t - 0.5);
      if (dur >= 1.5) lista.push({ capa: 'pantalla-partida', t: t + 0.25, dur });
    });
  } else {
    const dur = tipo === 'historia' ? 2.4 : 1.8;
    for (let t = 3; t + dur < finUtil; t += 7) lista.push({ capa: 'recurso', t, dur });
  }
  return tramosDeLista(lista, D, palabras);
}

// Parte los planos largos de recurso y pantalla partida (con otro recurso): un cambio cada ≤ 1,5 s en los primeros
// 5 s (retención, E6) y nunca un plano quieto de más de 4 s.
export function partirLargos(tramos, { ventana = 5, hueco = 1.4 } = {}) {
  for (const t of tramos) {
    if (t.capa !== 'recurso' && t.capa !== 'pantalla-partida') continue;
    const subs = [];
    for (const s of t.subs) {
      let ini = s.ini;
      const trozos = [];
      while (s.fin - ini > (ini < ventana ? hueco : PLANO_MAX)) {
        const largo = ini < ventana ? hueco : Math.min(2.6, (s.fin - ini) / Math.ceil((s.fin - ini) / 2.6));
        if (s.fin - ini - largo < 0.5) break;
        trozos.push([ini, ini + largo]);
        ini += largo;
      }
      trozos.push([ini, s.fin]);
      // el primer trozo se queda el recurso pedido; los siguientes cogen otro (si no, el cambio no se vería)
      trozos.forEach(([a, b], i) => subs.push({ ...s, ini: r3(a), fin: r3(b), ...(i ? { recurso: null, partido: true } : {}) }));
    }
    t.subs = subs;
  }
  return tramos;
}

// ---------- asignar recursos (D7) ----------
// Cada plano de recurso o pantalla partida recibe un archivo: el que diga la parte (`recurso`), uno de stock o de IA
// si la parte lo pidió y lo hay, o el siguiente de la carpeta del cliente (vídeos primero a pantalla completa,
// imágenes y capturas primero arriba de la pantalla partida). Sin ningún recurso: recurso → tarjeta con la marca
// (frase de lo que se dice) y pantalla partida → cara.
export function asignarRecursos(tramos, recursos, { palabras = [], porBusqueda = {}, porIa = {} } = {}) {
  const cliente = recursos.filter((r) => r.origen === 'cliente');
  const todos = recursos;
  // vídeos e imágenes alternados (dos planos seguidos muy distintos se notan más): a pantalla completa empieza por
  // un vídeo; arriba de la pantalla partida, por una imagen o captura
  const alternar = (a, b) => { const out = []; for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) out.push(a[i]); if (b[i]) out.push(b[i]); } return out; };
  const orden = (capa, lista) => (capa === 'recurso'
    ? alternar(lista.filter((r) => r.tipo === 'video'), lista.filter((r) => r.tipo === 'imagen'))
    : alternar(lista.filter((r) => r.tipo === 'imagen'), lista.filter((r) => r.tipo === 'video')));
  const base = cliente.length ? cliente : todos;
  const listas = { recurso: orden('recurso', base), 'pantalla-partida': orden('pantalla-partida', base) };
  const idx = { recurso: 0, 'pantalla-partida': 0 };
  const usos = new Map();
  const buscar = (n) => {
    if (!n) return null;
    const b = path.basename(String(n)).toLowerCase();
    const sinExt = b.replace(/\.[^.]+$/, '');
    return todos.find((r) => r.nombre.toLowerCase() === b || path.resolve(r.archivo).toLowerCase() === path.resolve(String(n)).toLowerCase())
      ?? todos.find((r) => r.nombre.toLowerCase().replace(/\.[^.]+$/, '') === sinExt) ?? null;
  };
  const sustituidas = [];
  const out = [];
  let ultimo = null;
  for (const t of tramos) {
    if (t.capa !== 'recurso' && t.capa !== 'pantalla-partida') { out.push(t); continue; }
    if (!todos.length) {
      sustituidas.push({ capa: t.capa, ini: t.ini, fin: t.fin, por: t.capa === 'recurso' ? 'tarjeta' : 'cara' });
      if (t.capa === 'recurso') {
        out.push({ ...t, capa: 'tarjeta', pedida: 'recurso', subs: t.subs.map((s) => ({ ...s, tarjeta: s.tarjeta ?? { tipo: 'frase', texto: fraseClave(palabras, s.ini, s.fin) ?? '' }, auto: !s.tarjeta })) });
      } else out.push({ ...t, capa: 'cara', pedida: 'pantalla-partida', subs: [{ ini: t.ini, fin: t.fin }] });
      continue;
    }
    for (const s of t.subs) {
      let r = buscar(s.recurso) ?? (s.ia && porIa[s.ia] ? buscar(porIa[s.ia]) : null) ?? (s.busqueda && porBusqueda[s.busqueda]?.length ? buscar(porBusqueda[s.busqueda][(usos.get(`b:${s.busqueda}`) ?? 0) % porBusqueda[s.busqueda].length]) : null);
      if (s.busqueda) usos.set(`b:${s.busqueda}`, (usos.get(`b:${s.busqueda}`) ?? 0) + 1);
      if (!r) {
        const lista = listas[t.capa];
        r = lista[idx[t.capa]++ % lista.length];
        if (ultimo && r.archivo === ultimo.archivo && lista.length > 1) r = lista[idx[t.capa]++ % lista.length];
      }
      const n = usos.get(r.archivo) ?? 0;
      usos.set(r.archivo, n + 1);
      s.recurso = { archivo: r.archivo, nombre: r.nombre, tipo: r.tipo, ancho: r.ancho, alto: r.alto, duracion: r.duracion, hdr: r.hdr, origen: r.origen, uso: n };
      ultimo = r;
    }
    out.push(t);
  }
  // caras seguidas = un solo tramo (un cambio de capa que no se ve no es un corte)
  const juntos = [];
  for (const t of out) {
    const prev = juntos.at(-1);
    if (prev && prev.capa === 'cara' && t.capa === 'cara') {
      prev.fin = t.fin; prev.partes.push(...t.partes); prev.subs = [{ ini: prev.ini, fin: t.fin }];
      if (t.pedida) prev.pedidas = [...(prev.pedidas ?? []), { capa: t.pedida, ini: t.ini, fin: t.fin }];
    } else juntos.push(t.pedida && t.capa === 'cara' ? { ...t, pedidas: [{ capa: t.pedida, ini: t.ini, fin: t.fin }] } : t);
  }
  return { tramos: juntos, sustituidas };
}

// Qué capa real tiene cada parte de la receta (para comparar).
export function capasPorParte(mapa, tramos) {
  return mapa.map((p) => {
    const medio = (p.ini + p.fin) / 2;
    const t = tramos.find((x) => medio >= x.ini && medio < x.fin) ?? tramos.at(-1);
    return { ...p, real: t?.capa ?? 'cara', sustituida: !!(t && t.capa !== p.pedida && (t.pedida === p.pedida || (t.pedidas ?? []).some((q) => q.capa === p.pedida))) };
  });
}

// ---------- composición con ffmpeg: base-capas.mp4 ----------
const F = (t) => Math.round(t * FPS);

// Cadena de un recurso a un recuadro w×h. Imágenes: barrido lento (Ken Burns) para que no se congele (QA: congelado
// ≥ 2 s = FAIL). Vídeo vertical o casi: a pantalla completa. Horizontal a pantalla completa: entero sobre su copia
// desenfocada. Arriba de una pantalla partida: siempre lleno (recorte).
function cadenaRecurso(entrada, r, w, h, dur, k, { lleno = false } = {}) {
  const color = r.tipo === 'video' ? filtroColor({ hdr: r.hdr }).filtro : '';
  const pre = `${entrada}${color ? `${color},` : ''}fps=${FPS},setsar=1`;
  const aspecto = r.ancho / r.alto;
  const encaja = lleno || aspecto <= (w / h) * 1.35; // casi de la misma forma: se recorta; muy distinto: entero sobre desenfocado
  if (r.tipo === 'video') {
    if (encaja) return `${pre},scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}`;
    return `${pre},split=2[ra${k}][rb${k}];[rb${k}]scale=${par(w / 4)}:${par(h / 4)}:force_original_aspect_ratio=increase,crop=${par(w / 4)}:${par(h / 4)},gblur=sigma=12,eq=brightness=-0.08,scale=${w}:${h}[rbg${k}];`
      + `[ra${k}]scale=${w}:-2:flags=lanczos[rfg${k}];[rbg${k}][rfg${k}]overlay=(W-w)/2:(H-h)/2`;
  }
  const d = Math.max(0.5, dur);
  if (encaja) {
    // un 12 % más grande que el recuadro y un barrido que alterna dirección
    const W = par(w * 1.12); const H = par(h * 1.12);
    const mov = [
      `x='(iw-${w})/2':y='(ih-${h})*min(1,t/${r3(d)})'`,
      `x='(iw-${w})/2':y='(ih-${h})*(1-min(1,t/${r3(d)}))'`,
      `x='(iw-${w})*min(1,t/${r3(d)})':y='(ih-${h})/2'`,
      `x='(iw-${w})*(1-min(1,t/${r3(d)}))':y='(ih-${h})/2'`,
    ][k % 4];
    // imagen muy alta arriba de una pantalla partida (captura de móvil): se ve una franja que baja, como al hacer scroll
    if (lleno && aspecto < (w / h) * 0.7) {
      const ini = [0.04, 0.3, 0.55][k % 3];
      return `${entrada}fps=${FPS},setsar=1,scale=${W}:-2:flags=lanczos,crop=${w}:${h}:x='(iw-${w})/2':y='min(ih-${h},(ih-${h})*${ini}+70*t)'`;
    }
    return `${entrada}fps=${FPS},setsar=1,scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:${mov}`;
  }
  // imagen horizontal a pantalla completa: entera, deslizándose despacio, sobre su copia desenfocada (el tamaño de un
  // fotograma no puede cambiar a mitad de un grafo de ffmpeg: se mueve la posición, no la escala)
  const sube = k % 2 ? -1 : 1;
  return `${entrada}fps=${FPS},setsar=1,split=2[ra${k}][rb${k}];[rb${k}]scale=${par(w / 4)}:${par(h / 4)}:force_original_aspect_ratio=increase,crop=${par(w / 4)}:${par(h / 4)},gblur=sigma=12,eq=brightness=-0.08,scale=${w}:${h}[rbg${k}];`
    + `[ra${k}]scale=${par(w * 1.04)}:-2:flags=lanczos[rfg${k}];[rbg${k}][rfg${k}]overlay=x='(W-w)/2':y='(H-h)/2+${sube * 70}*(min(1,t/${r3(d)})-0.5)'`;
}

function entradaRecurso(r, dur) {
  if (r.tipo === 'imagen') return ['-loop', '1', '-framerate', String(FPS), '-t', String(r3(dur + 1)), '-i', r.archivo];
  // un clip usado varias veces empieza cada vez en otro punto; si es corto, se repite
  const libre = (r.duracion ?? 0) - dur - 0.2;
  const desde = libre > 0.5 ? r3(((r.uso ?? 0) * 2.7 + 0.3) % libre) : 0;
  return [...(desde > 0 ? ['-ss', String(desde)] : []), ...(libre > 0 ? [] : ['-stream_loop', '-1']), '-i', r.archivo];
}

// tramos (de montaje.capas.tramos) → base-capas.mp4 con el mismo número de fotogramas que el vídeo cortado.
export async function componerBase(tramos, { cortado, salida, carpetaTmp, duracion: D }) {
  const total = Math.max(1, Math.round(D * FPS));
  const segs = [];
  for (const t of tramos) {
    if (t.capa === 'cara' || t.capa === 'tarjeta') {
      // la tarjeta tapa el vídeo entero (HTML opaco): debajo va la cara, que no se ve
      const prev = segs.at(-1);
      if (prev?.tipo === 'cara') prev.f1 = F(t.fin);
      else segs.push({ tipo: 'cara', f0: F(t.ini), f1: F(t.fin) });
      continue;
    }
    for (const s of t.subs) segs.push({ tipo: t.capa, f0: F(s.ini), f1: F(s.fin), recurso: s.recurso, corte: t.corte });
  }
  if (!segs.length || segs.every((s) => s.tipo === 'cara')) return { base: null, segmentos: 0 };
  segs[0].f0 = 0;
  segs.at(-1).f1 = total;
  for (let i = 1; i < segs.length; i++) segs[i].f0 = segs[i - 1].f1;
  const tmp = path.join(carpetaTmp, 'capas');
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const hechos = [];
  for (const [k, s] of segs.entries()) {
    const n = s.f1 - s.f0;
    if (n <= 0) continue;
    const dur = n / FPS;
    const t0 = r3(s.f0 / FPS);
    const out = path.join(tmp, `${String(k).padStart(3, '0')}.mp4`);
    const salidaSeg = ['-an', '-frames:v', String(n), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(FPS),
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', '-video_track_timescale', '15360', out];
    const cola = `tpad=stop_mode=clone:stop_duration=3,format=yuv420p[v]`;
    let args;
    if (s.tipo === 'cara') {
      args = ['-ss', String(t0), '-i', cortado, '-filter_complex', `[0:v]fps=${FPS},setsar=1,${cola}`, '-map', '[v]', ...salidaSeg];
    } else if (s.tipo === 'recurso') {
      args = [...entradaRecurso(s.recurso, dur), '-filter_complex', `${cadenaRecurso('[0:v]', s.recurso, ANCHO, ALTO, dur, k)},${cola}`, '-map', '[v]', ...salidaSeg];
    } else {
      // pantalla partida: el recurso arriba (alto Ht) y la persona abajo (recorte de alto Hb que deja la cara debajo
      // de la línea de corte, donde van los subtítulos)
      const Ht = s.corte.alto; const Hb = ALTO - Ht;
      const arriba = cadenaRecurso('[1:v]', s.recurso, ANCHO, Ht, dur, k, { lleno: true });
      args = ['-ss', String(t0), '-i', cortado, ...entradaRecurso(s.recurso, dur), '-filter_complex',
        `${arriba}[top${k}];[0:v]fps=${FPS},setsar=1,crop=${ANCHO}:${Hb}:0:${s.corte.y}[bot${k}];[top${k}][bot${k}]vstack=inputs=2,${cola}`, '-map', '[v]', ...salidaSeg];
    }
    await ffmpegAsync(args);
    hechos.push(out);
  }
  const lista = path.join(tmp, 'lista.txt');
  fs.writeFileSync(lista, hechos.map((h) => `file '${h.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  await ffmpegAsync(['-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', `${salida}.tmp.mp4`]);
  fs.renameSync(`${salida}.tmp.mp4`, salida);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { base: salida, segmentos: hechos.length };
}
