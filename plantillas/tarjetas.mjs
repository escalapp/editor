// tarjetas.mjs — tarjetas a pantalla completa con la marca (capa «tarjeta» de F3b), dentro de la composición de
// HyperFrames: frase grande · número que cuenta · lista corta. Son HTML (no vídeo): no hay vídeos solapados (E10).
// Dirección de arte (las 6 reglas de skills/editar/SKILL.md):
//   1 contraste: letra clara sobre el color oscuro de la marca (o al revés), acento solo en la palabra clave;
//   2 jerarquía: una idea por tarjeta, la cifra o la palabra clave manda;
//   3 acabado: márgenes iguales, nada pegado al borde, esquinas redondeadas;
//   4 color: solo la paleta de la marca + su acento;
//   5 encaje: el contenido dentro de las zonas seguras y fuera de la banda de subtítulos;
//   6 coreografía: entra con golpe en su momento, late en cada «golpe» y el fondo se mueve (nunca un plano congelado).
import { FUENTES } from './fuentes.mjs';
import { palabrasConAcento } from './rotulos.mjs';

const r3 = (n) => Math.round(n * 1000) / 1000;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
const conAcento = (t) => palabrasConAcento(t).map((p) => (p.a ? `<em>${esc(p.w)}</em>` : esc(p.w))).join(' ');

// Cifra en español: 1.250 · 3,5
export function formatoNumero(v, decimales = 0) {
  const [ent, dec] = Math.abs(v).toFixed(decimales).split('.');
  const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${v < 0 ? '−' : ''}${miles}${dec ? `,${dec}` : ''}`;
}

// Pasos del contador (deterministas: cada paso es un elemento que se enciende en su momento; nada de callbacks).
export function pasosContador({ desde = 0, valor, duracion }) {
  const dec = Number.isInteger(valor) && Number.isInteger(desde) ? 0 : 1;
  const tCuenta = Math.max(0.4, Math.min(1.6, duracion * 0.7));
  const n = Math.max(4, Math.min(28, Math.round(tCuenta * 16)));
  const pasos = [];
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const e = 1 - (1 - f) ** 3; // sale rápido y frena al llegar
    const v = desde + (valor - desde) * e;
    const txt = formatoNumero(dec ? Math.round(v * 10) / 10 : Math.round(v), dec);
    if (pasos.length && pasos.at(-1).txt === txt) continue;
    pasos.push({ t: r3(f * tCuenta), txt }); // el primero, en el primer fotograma de la tarjeta
  }
  return pasos;
}

// tarjetas: [{ini, fin, tipo, lineas|texto, valor, desde, prefijo, sufijo, etiqueta, items, caja, tam, golpes}]
// colores: {fondo, texto, acento, sobreAcento}
export function htmlTarjetas(tarjetas, { letra, colores }, { pista = 12 } = {}) {
  if (!tarjetas?.length) return { css: '', html: '', js: '' };
  const def = FUENTES[letra] ?? FUENTES.Montserrat;
  const css = `
.tj { position: absolute; left: 0; top: 0; right: auto; bottom: auto; width: 1080px; height: 1920px; z-index: 200; overflow: hidden; pointer-events: none;
  background: ${colores.fondo}; }
.tj .brillo { position: absolute; left: -420px; top: 120px; right: auto; bottom: auto; width: 1920px; height: 1680px;
  background: radial-gradient(closest-side, ${rgba(colores.acento, 0.3)}, ${rgba(colores.acento, 0.1)} 55%, ${rgba(colores.acento, 0)}); }
.tj .veta { position: absolute; left: -200px; top: -200px; right: auto; bottom: auto; width: 1480px; height: 2320px;
  background: repeating-linear-gradient(135deg, rgba(255,255,255,0.035) 0 2px, rgba(255,255,255,0) 2px 46px); }
.tj .zona { position: absolute; right: auto; bottom: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.tj .dentro { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; }
.tj .frase { font-family: '${letra}', sans-serif; font-weight: ${def.pesoTitulo}; line-height: 1.0; color: ${colores.texto}; text-transform: uppercase; letter-spacing: 0; }
.tj .frase .l { display: block; white-space: nowrap; }
.tj .frase .w { display: inline-block; margin: 0 0.1em; }
.tj em { font-style: normal; color: ${colores.acento}; }
.tj .raya { width: 2.2em; height: 0.16em; border-radius: 0.08em; background: ${colores.acento}; margin-top: 0.45em; font-size: 60px; }
.tj .etq { font-family: '${letra}', sans-serif; font-weight: ${def.pesoTexto}; color: ${colores.texto}; opacity: 0.86; text-transform: uppercase; letter-spacing: 0.06em; line-height: 1.1; margin-bottom: 0.25em; }
.tj .num { position: relative; width: 100%; font-family: '${letra}', sans-serif; font-weight: ${def.pesoTitulo}; line-height: 1; color: ${colores.acento}; }
.tj .num .n { position: absolute; left: 0; top: 0; right: auto; bottom: auto; width: 100%; text-align: center; opacity: 0; white-space: nowrap; }
.tj .num .hueco { visibility: hidden; white-space: nowrap; }
.tj .lista { font-family: '${letra}', sans-serif; font-weight: ${def.pesoTexto}; color: ${colores.texto}; text-align: left; line-height: 1.1; }
.tj .lista .it { display: flex; align-items: center; margin: 0.32em 0; }
.tj .lista .bola { flex: none; width: 1.35em; height: 1.35em; border-radius: 50%; background: ${colores.acento}; color: ${colores.sobreAcento}; display: flex; align-items: center; justify-content: center; font-size: 0.72em; font-weight: ${def.pesoTitulo}; margin-right: 0.55em; }
`;
  const html = [];
  const js = [];
  tarjetas.forEach((t, k) => {
    const id = `tj${k}`;
    const c = t.caja;
    const dur = r3(t.fin - t.ini);
    let dentro = '';
    if (t.tipo === 'numero') {
      const pasos = pasosContador({ desde: t.desde ?? 0, valor: t.valor, duracion: dur });
      const pre = t.prefijo ? esc(t.prefijo) : '';
      const suf = t.sufijo ? esc(t.sufijo) : '';
      const ancho = pasos.reduce((a, p) => (p.txt.length > a.length ? p.txt : a), '');
      dentro = `${t.etiqueta ? `<div class="etq" style="font-size:${t.tamEtiqueta}px">${conAcento(t.etiqueta)}</div>` : ''}`
        + `<div class="num" style="font-size:${t.tam}px"><span class="hueco">${pre}${ancho}${suf}</span>${pasos.map((p, i) => `<span id="${id}n${i}" class="n">${pre}${p.txt}${suf}</span>`).join('')}</div>`;
      pasos.forEach((p, i) => {
        js.push(`tl.set('#${id}n${i}', { opacity: 1 }, ${r3(t.ini + p.t)});`);
        if (i + 1 < pasos.length) js.push(`tl.set('#${id}n${i}', { opacity: 0 }, ${r3(t.ini + pasos[i + 1].t)});`);
      });
      js.push(`tl.fromTo('#${id}d', { scale: 0.82 }, { scale: 1, duration: 0.24, ease: 'back.out(2.2)' }, ${r3(t.ini)});`);
    } else if (t.tipo === 'lista') {
      dentro = `${t.etiqueta ? `<div class="etq" style="font-size:${t.tamEtiqueta}px">${conAcento(t.etiqueta)}</div>` : ''}<div class="lista" style="font-size:${t.tam}px">`
        + t.items.map((it, i) => `<div id="${id}i${i}" class="it"><span class="bola">${i + 1}</span><span>${conAcento(it)}</span></div>`).join('') + '</div>';
      const paso = Math.min(0.6, (dur * 0.65) / Math.max(1, t.items.length));
      // la primera línea ya está en el primer fotograma; las demás entran una a una
      t.items.forEach((_, i) => js.push(i === 0
        ? `tl.fromTo('#${id}i0', { x: -30 }, { x: 0, duration: 0.2, ease: 'power3.out' }, ${r3(t.ini)});`
        : `tl.fromTo('#${id}i${i}', { opacity: 0, x: -60 }, { opacity: 1, x: 0, duration: 0.2, ease: 'power3.out' }, ${r3(t.ini + i * paso)});`));
    } else {
      const ws = [];
      dentro = `<div class="frase" style="font-size:${t.tam}px">${t.lineas.map((l) => `<span class="l">${l.map((p) => { const wid = `${id}w${ws.length}`; ws.push(wid); return `<span id="${wid}" class="w">${p.a ? `<em>${esc(p.w)}</em>` : esc(p.w)}</span>`; }).join(' ')}</span>`).join('')}</div><div id="${id}r" class="raya"></div>`;
      const st = Math.min(0.09, 0.45 / Math.max(1, ws.length));
      // visible desde el primer fotograma: cada palabra da un golpe de escala, una tras otra
      js.push(`tl.fromTo([${ws.map((w) => `'#${w}'`).join(',')}], { scale: 1.16, y: 18 }, { scale: 1, y: 0, duration: 0.2, stagger: ${r3(st)}, ease: 'back.out(2)' }, ${r3(t.ini)});`);
      js.push(`tl.fromTo('#${id}r', { scaleX: 0 }, { scaleX: 1, duration: 0.25, ease: 'power3.out' }, ${r3(t.ini + 0.1 + st * ws.length)});`);
    }
    html.push(`<div id="${id}" class="tj clip" data-start="${r3(t.ini)}" data-duration="${dur}" data-track-index="${pista}">`
      + `<div id="${id}b" class="brillo"></div><div class="veta"></div>`
      + `<div id="${id}z" class="zona" style="left:${c.x0}px;top:${c.y0}px;width:${c.x1 - c.x0}px;height:${c.y1 - c.y0}px"><div id="${id}d" class="dentro">${dentro}</div></div></div>`);
    // el fondo se mueve todo el rato (la QA da FAIL a un plano congelado de 2 s) y el contenido se acerca despacio
    js.push(`tl.fromTo('#${id}b', { x: -140, y: -90 }, { x: 170, y: 110, duration: ${dur}, ease: 'none' }, ${r3(t.ini)});`);
    js.push(`tl.fromTo('#${id}z', { scale: 1 }, { scale: 1.05, duration: ${dur}, ease: 'none' }, ${r3(t.ini)});`);
    // late en cada golpe (cuenta como cambio visual para la retención)
    for (const g of t.golpes ?? []) js.push(`tl.fromTo('#${id}d', { scale: 1.08 }, { scale: 1, duration: 0.22, ease: 'power2.out', immediateRender: false }, ${r3(g)});`);
  });
  return { css, html: html.join('\n'), js: js.join('\n') };
}
