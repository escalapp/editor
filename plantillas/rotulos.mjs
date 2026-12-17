// rotulos.mjs — rótulos (gancho, texto en pantalla, llamada a la acción) y transiciones sobre los cortes, con la marca.
// Dirección de arte (ver skills/editar/SKILL.md): contraste alto, una sola idea por rótulo, un acento, golpe de
// entrada en el primer fotograma, salida limpia y nada fuera de las zonas seguras ni encima de la cara.
// Marcado: *palabra* en el texto = va en color de acento.
import { FUENTES } from './fuentes.mjs';

const r3 = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const conAcento = (t) => esc(t).replace(/\*(.+?)\*/g, '<em>$1</em>');
export const sinMarcas = (t) => String(t).replace(/\*/g, '');

// Palabras de un texto con su marca de acento: «Compito *y salgo* a cenar» → [{w:'Compito',a:false}, {w:'y',a:true}…]
export function palabrasConAcento(texto) {
  const out = [];
  String(texto).split(/(\*[^*]+\*)/).forEach((trozo) => {
    const a = /^\*[^*]+\*$/.test(trozo);
    for (const w of trozo.replace(/\*/g, '').split(/\s+/).filter(Boolean)) out.push({ w, a });
  });
  return out;
}

// rotulos: [{tipo:'gancho'|'gancho-grande'|'texto'|'cta', ini, fin, texto, caja:{x0,y0,x1,y1}, tam, lineas?}]
// gancho-grande: texto GIGANTE de los primeros 0-1,5 s; `lineas` = [[{w,a}…]…] ya partidas por plan.mjs.
export function htmlRotulos(rotulos, { letraTitulo, colores }, { pista = 30 } = {}) {
  const def = FUENTES[letraTitulo] ?? FUENTES.Montserrat;
  const css = `
.rot { position: absolute; right: auto; bottom: auto; z-index: 300; pointer-events: none; display: flex; align-items: center; justify-content: center; text-align: center; }
.rot .t { font-family: '${letraTitulo}', sans-serif; font-weight: ${def.pesoTitulo}; line-height: 1.04; letter-spacing: 0; }
.rot em { font-style: normal; color: ${colores.activa}; }
.rot-gancho .t { color: ${colores.claro}; text-transform: uppercase; -webkit-text-stroke: 0.1em ${colores.oscuro}; paint-order: stroke fill; text-shadow: 0 0.06em 0.4em rgba(0,0,0,0.6); }
.rot-texto .t { display: inline-block; padding: 0.18em 0.5em 0.22em; border-radius: 0.3em; background: ${colores.caja}; color: ${colores.claro}; box-shadow: 0 0.12em 0.5em rgba(0,0,0,0.35); }
.rot-texto em { color: ${colores.activa}; }
.rot-gancho-grande .t { color: ${colores.claro}; text-transform: uppercase; line-height: 0.98; -webkit-text-stroke: 0.07em ${colores.oscuro}; paint-order: stroke fill; text-shadow: 0 0.05em 0.35em rgba(0,0,0,0.55); }
.rot-gancho-grande .l { display: block; white-space: nowrap; }
.rot-gancho-grande .w { display: inline-block; margin: 0 0.08em; }
.rot-cta .t { display: inline-block; padding: 0.22em 0.6em 0.26em; border-radius: 999px; background: ${colores.activa}; color: ${colores.sobreActiva}; box-shadow: 0 0.14em 0.6em rgba(0,0,0,0.4); }
.rot-cta em { color: ${colores.sobreActiva}; text-decoration: underline; text-decoration-thickness: 0.08em; text-underline-offset: 0.12em; }
.rot-cta img { height: 1.1em; margin-right: 0.35em; vertical-align: -0.2em; }
`;
  const html = [];
  const js = [];
  rotulos.forEach((r, k) => {
    const id = `rot${k}`;
    const c = r.caja;
    const dur = r3(r.fin - r.ini);
    const logo = r.tipo === 'cta' && r.logo ? `<img src="${r.logo}" alt="">` : '';
    const palabras = [];
    const contenido = r.tipo === 'gancho-grande' && r.lineas
      ? r.lineas.map((l) => `<span class="l">${l.map((p) => { const wid = `${id}w${palabras.length}`; palabras.push(wid); return `<span id="${wid}" class="w">${p.a ? `<em>${esc(p.w)}</em>` : esc(p.w)}</span>`; }).join(' ')}</span>`).join('')
      : `${logo}${conAcento(r.texto)}`;
    html.push(`<div id="${id}" class="rot rot-${r.tipo} clip" data-start="${r3(r.ini)}" data-duration="${dur}" data-track-index="${pista + (r.tipo === 'cta' ? 2 : r.tipo === 'texto' ? 1 : r.tipo === 'gancho-grande' ? 3 : 0)}" style="left:${c.x0}px;top:${c.y0}px;width:${c.x1 - c.x0}px;height:${c.y1 - c.y0}px;font-size:${r.tam}px"><div id="${id}t" class="t">${contenido}</div></div>`);
    if (r.tipo === 'gancho-grande') {
      // visible desde el primer fotograma (el gancho ES el primer fotograma): cada palabra da un golpe de escala, una
      // tras otra, y sale seca al final
      const st = Math.min(0.06, ((r.fin - r.ini) * 0.3) / Math.max(1, palabras.length));
      js.push(`tl.fromTo([${palabras.map((w) => `'#${w}'`).join(',')}], { scale: 1.12 }, { scale: 1, duration: 0.16, stagger: ${r3(st)}, ease: 'power3.out' }, ${r3(r.ini)});`);
      js.push(`tl.fromTo('#${id}t', { scale: 1 }, { scale: 1.04, duration: ${r3(Math.max(0.2, r.fin - r.ini - 0.1))}, ease: 'none' }, ${r3(r.ini)});`);
      js.push(`tl.to('#${id}t', { opacity: 0, duration: 0.08, ease: 'power2.in' }, ${r3(Math.max(r.ini + 0.3, r.fin - 0.08))});`);
    } else if (r.tipo === 'gancho') {
      js.push(`tl.fromTo('#${id}t', { opacity: 0, scale: 0.7, y: 30 }, { opacity: 1, scale: 1, y: 0, duration: 0.22, ease: 'back.out(2.2)' }, ${r3(r.ini)});`);
      js.push(`tl.to('#${id}t', { opacity: 0, y: -24, duration: 0.18, ease: 'power2.in' }, ${r3(Math.max(r.ini + 0.3, r.fin - 0.2))});`);
    } else if (r.tipo === 'texto') {
      js.push(`tl.fromTo('#${id}t', { opacity: 0, x: -60 }, { opacity: 1, x: 0, duration: 0.2, ease: 'power3.out' }, ${r3(r.ini)});`);
      js.push(`tl.to('#${id}t', { opacity: 0, x: 40, duration: 0.15, ease: 'power2.in' }, ${r3(Math.max(r.ini + 0.3, r.fin - 0.16))});`);
    } else {
      js.push(`tl.fromTo('#${id}t', { opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1, duration: 0.28, ease: 'back.out(2.6)' }, ${r3(r.ini)});`);
      js.push(`tl.to('#${id}t', { scale: 1.06, duration: 0.18, yoyo: true, repeat: 1, ease: 'sine.inOut' }, ${r3(r.ini + 0.9)});`);
    }
  });
  return { css, html: html.join('\n'), js: js.join('\n') };
}

// transiciones: [{t, tipo:'flash'|'barrido'}] sobre un solo vídeo (no hay vídeos solapados: E10).
export function htmlTransiciones(transiciones, colores, { pista = 20 } = {}) {
  const css = `
.tr-flash { position: absolute; left: 0; top: 0; right: auto; bottom: auto; width: 1080px; height: 1920px; background: #FFFFFF; opacity: 0; z-index: 250; pointer-events: none; }
.tr-barrido { position: absolute; left: 0; top: -100px; right: auto; bottom: auto; width: 360px; height: 2120px; background: ${colores.activa}; opacity: 0.9; z-index: 250; pointer-events: none; }
`;
  const html = [];
  const js = [];
  transiciones.forEach((t, k) => {
    const id = `tr${k}`;
    if (t.tipo === 'flash') {
      const ini = Math.max(0, t.t - 0.04);
      html.push(`<div id="${id}" class="tr-flash clip" data-start="${r3(ini)}" data-duration="0.2" data-track-index="${pista}"></div>`);
      js.push(`tl.fromTo('#${id}', { opacity: 0.55 }, { opacity: 0, duration: 0.18, ease: 'power2.out' }, ${r3(ini)});`);
    } else if (t.tipo === 'barrido') {
      const ini = Math.max(0, t.t - 0.14);
      html.push(`<div id="${id}" class="tr-barrido clip" data-start="${r3(ini)}" data-duration="0.3" data-track-index="${pista}"></div>`);
      js.push(`tl.fromTo('#${id}', { x: -500, skewX: -12 }, { x: 1300, skewX: -12, duration: 0.28, ease: 'power2.inOut' }, ${r3(ini)});`);
    }
  });
  return { css, html: html.join('\n'), js: js.join('\n') };
}
