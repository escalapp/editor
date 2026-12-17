// subtitulos.mjs — subtítulos palabra a palabra (E5) para HyperFrames, con la marca del cliente.
// 1) agruparGolpes(): parte las palabras en «golpes» (lo que se ve a la vez) según el estilo.
// 2) medirGolpe(): tamaño de letra y líneas para que quepa entre x 120 y 960 (zona segura de la derecha libre).
// 3) htmlSubtitulos(): HTML + CSS + tweens GSAP. Los estados («on» = la palabra que suena, «dicha» = ya dicha) se
//    cambian con tl.set(attr class): todo depende del tiempo de la línea, nada de transiciones CSS ni azar.
import { anchoTexto, FUENTES } from './fuentes.mjs';

export const X0 = 120; // borde izquierdo del texto
export const ANCHO_TEXTO = 840; // hasta x = 960: los 120 px de la derecha los tapa la interfaz de las redes
const r3 = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Lo que se ve de una palabra: sin el punto o la coma del final (se quedan ¿? ¡!) ni comillas.
export const limpiar = (w) => String(w).replace(/^[«"“'(]+/u, '').replace(/[»"”')]+$/u, '').replace(/[.,;:…]+$/u, '');
const terminaFrase = (w) => /[.?!…]["»”)]*$/u.test(String(w));
const terminaPausa = (w) => /[,;:]["»”)]*$/u.test(String(w));

export function agruparGolpes(palabras, { palabras: porGolpe = 3, mayus = false } = {}, { fin = Infinity } = {}) {
  const golpes = [];
  let actual = [];
  const cerrar = () => { if (actual.length) golpes.push(actual); actual = []; };
  palabras.forEach((p, i) => {
    const texto = mayus ? limpiar(p.word).toLocaleUpperCase('es') : limpiar(p.word);
    if (!texto) return;
    const previa = actual.at(-1);
    if (previa && (p.start - previa.t1 >= 0.3)) cerrar();
    actual.push({ w: texto, t0: r3(p.start), t1: r3(p.end) });
    const sig = palabras[i + 1];
    if (actual.length >= porGolpe || terminaFrase(p.word) || (terminaPausa(p.word) && actual.length >= Math.min(2, porGolpe)) || !sig) cerrar();
  });
  cerrar();
  return golpes.map((ws, i) => {
    const sig = golpes[i + 1];
    const ini = Math.max(0, ws[0].t0 - 0.05);
    let hasta = Math.min(fin, ws.at(-1).t1 + 0.35);
    if (sig) hasta = Math.min(hasta, Math.max(ini + 0.12, sig[0].t0 - 0.05));
    return { ini: r3(ini), fin: r3(Math.max(ini + 0.12, hasta)), palabras: ws };
  }).filter((g) => g.fin > g.ini);
}

// Tamaño y líneas de un golpe: cabe en una línea si puede; si no, dos; si aún no, letra más pequeña (mínimo 60 %).
export function medirGolpe(golpe, { letra, tam, mayus }) {
  const texto = golpe.palabras.map((p) => p.w).join(' ');
  const relleno = 0.4; // margen por el contorno y la palabra activa (pastilla, escala)
  const ancho = (t) => anchoTexto(texto, letra, t, { mayus }) + relleno * t * golpe.palabras.length * 0.5;
  let t = tam;
  let lineas = 1;
  if (ancho(t) > ANCHO_TEXTO) {
    lineas = 2;
    while (ancho(t) > ANCHO_TEXTO * 1.7 && t > tam * 0.6) t -= 2;
  }
  return { tam: t, lineas, alto: Math.ceil(lineas * t * 1.16 + t * 0.3) };
}

// CSS + HTML + JS de todos los golpes. `colores` = {claro, oscuro, activa, sobreActiva}.
export function htmlSubtitulos(golpes, estilo, colores, { pista = 40 } = {}) {
  const def = FUENTES[estilo.letra] ?? FUENTES.Montserrat;
  const peso = def.pesoTexto;
  const a = estilo.animacion;
  const activa = estilo.activa !== false;
  const trazo = ['caja', 'suave'].includes(a) ? '' : `-webkit-text-stroke: 0.13em ${colores.oscuro}; paint-order: stroke fill;`;
  const css = `
.sub { position: absolute; left: ${X0}px; right: auto; bottom: auto; width: ${ANCHO_TEXTO}px; text-align: center; z-index: 400; pointer-events: none;
  font-family: '${estilo.letra}', sans-serif; font-weight: ${peso}; line-height: 1.12; color: ${estilo.colorTodo ? colores.activa : colores.claro}; letter-spacing: 0; ${estilo.mayus ? 'text-transform: uppercase;' : ''} }
.sub .w { display: inline-block; position: relative; margin: 0 0.11em; transform-origin: 50% 80%; ${trazo}
  text-shadow: 0 0.04em 0.28em rgba(0,0,0,0.55); }
${a === 'karaoke' ? `.sub .w { color: rgba(255,255,255,0.5); } .sub .w.dicha { color: ${colores.claro}; }` : ''}
${activa && ['pop', 'karaoke', 'una', 'caja'].includes(a) ? `.sub .w.on { color: ${colores.activa}; }` : ''}
${a === 'barra' ? `.sub .w { padding: 0.02em 0.16em; border-radius: 0.16em; } .sub .w.on { background: ${colores.activa}; color: ${colores.sobreActiva}; -webkit-text-stroke: 0; text-shadow: none; }` : ''}
${a === 'subrayado' ? `.sub .w .u { position: absolute; left: 0.04em; right: 0.04em; bottom: -0.06em; height: 0.11em; border-radius: 0.06em; background: ${colores.activa}; transform: scaleX(0); transform-origin: 0 50%; box-shadow: 0 0 0 0.03em ${colores.oscuro}; } .sub .w.on .u { transform: scaleX(1); }` : ''}
${a === 'caja' ? `.sub .caja { display: inline-block; padding: 0.14em 0.38em 0.18em; border-radius: 0.28em; background: ${colores.caja}; box-shadow: 0 0.12em 0.5em rgba(0,0,0,0.35); } .sub .w { text-shadow: none; }` : ''}
${a === 'suave' ? `.sub .w { text-shadow: 0 0.05em 0.35em rgba(0,0,0,0.75), 0 0 0.1em rgba(0,0,0,0.5); } .sub .w.on { color: ${colores.activa}; }` : ''}
${a === 'contorno' ? `.sub .w { color: transparent; -webkit-text-stroke: 0.05em ${colores.claro}; text-shadow: none; filter: drop-shadow(0 0 0.05em rgba(0,0,0,0.95)) drop-shadow(0 0.04em 0.2em rgba(0,0,0,0.7)); } .sub .w.on { color: ${colores.activa}; -webkit-text-stroke-color: ${colores.activa}; }` : ''}
`;
  const html = [];
  const js = [];
  const t3 = (n) => r3(n).toString();
  golpes.forEach((g, k) => {
    const id = `g${k}`;
    const spans = g.palabras.map((p, j) => `<span id="${id}w${j}" class="w">${esc(p.w)}${a === 'subrayado' ? '<i class="u"></i>' : ''}</span>`).join(' ');
    const dentro = a === 'caja' ? `<span id="${id}c" class="caja">${spans}</span>` : spans;
    html.push(`<div id="${id}" class="sub clip" data-start="${t3(g.ini)}" data-duration="${t3(g.fin - g.ini)}" data-track-index="${pista}" data-subtitulo style="top:${Math.round(g.y0)}px;height:${Math.round(g.y1 - g.y0)}px;font-size:${g.tam}px">${dentro}</div>`);
    const sel = g.palabras.map((_, j) => `'#${id}w${j}'`).join(',');
    // entrada
    if (a === 'pop') {
      g.palabras.forEach((p, j) => {
        const t = Math.max(g.ini, p.t0 - 0.03);
        const d = Math.max(0.06, Math.min(0.2, g.fin - t - 0.01));
        js.push(`tl.fromTo('#${id}w${j}', { opacity: 0, scale: 0.55, y: ${Math.round(g.tam * 0.2)} }, { opacity: 1, scale: 1, y: 0, duration: ${r3(d)}, ease: 'back.out(2.4)' }, ${t3(t)});`);
      });
    } else if (a === 'una') {
      js.push(`tl.fromTo([${sel}], { opacity: 0, scale: 1.35 }, { opacity: 1, scale: 1, duration: 0.16, ease: 'power3.out' }, ${t3(g.ini)});`);
    } else if (a === 'caja') {
      js.push(`tl.fromTo('#${id}c', { opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1, duration: 0.16, ease: 'back.out(1.8)' }, ${t3(g.ini)});`);
    } else if (a === 'suave') {
      js.push(`tl.fromTo([${sel}], { opacity: 0, y: ${Math.round(g.tam * 0.25)} }, { opacity: 1, y: 0, duration: 0.22, stagger: 0.03, ease: 'power2.out' }, ${t3(g.ini)});`);
    } else {
      js.push(`tl.fromTo([${sel}], { opacity: 0, y: ${Math.round(g.tam * 0.18)} }, { opacity: 1, y: 0, duration: 0.14, stagger: 0.02, ease: 'power3.out' }, ${t3(g.ini)});`);
    }
    // palabra que suena
    if (!activa) return;
    g.palabras.forEach((p, j) => {
      const t = Math.max(g.ini, p.t0 - 0.02);
      const sig = j + 1 < g.palabras.length ? Math.max(g.ini, g.palabras[j + 1].t0 - 0.02) : null;
      js.push(`tl.set('#${id}w${j}', { attr: { class: 'w on' } }, ${t3(t)});`);
      if (a === 'suave') js.push(`tl.fromTo('#${id}w${j}', { scale: 1 }, { scale: 1.06, duration: 0.12, ease: 'power2.out', immediateRender: false }, ${t3(t)});`);
      if (sig != null) {
        js.push(`tl.set('#${id}w${j}', { attr: { class: '${a === 'karaoke' ? 'w dicha' : 'w'}' } }, ${t3(sig)});`);
        if (a === 'suave') js.push(`tl.to('#${id}w${j}', { scale: 1, duration: 0.1, ease: 'power2.out' }, ${t3(sig)});`);
      }
    });
  });
  return { css, html: html.join('\n'), js: js.join('\n') };
}
