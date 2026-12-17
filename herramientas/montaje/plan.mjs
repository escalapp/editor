// plan.mjs — el plan de montaje (montaje.json): qué pasa en cada momento del vídeo ya cortado.
//   · Subtítulos palabra a palabra colocados SIN tapar la cara (E5) y dentro de las zonas seguras.
//   · Zooms (punch-in) y transiciones para cumplir la retención (E6): primer cambio ≤ 0,5 s y, en los primeros 5 s,
//     un cambio (corte, zoom o rótulo) cada ≤ 1,5 s. Después, al ritmo del estilo.
//   · Rótulos: gancho, textos en pantalla, llamada a la acción. SFX del banco CC0 a 0,3-0,5 del volumen de la voz.
//   · Capas (F3b): cara · recurso a pantalla completa · pantalla partida (subtítulos en la línea de corte, la persona
//     abajo) · tarjeta con la marca, y el gancho grande (texto gigante de 0 a ~1,5 s sin tapar los ojos).
//     Los zooms solo van sobre la cara o un recurso; los cambios de capa cuentan como cortes para el ritmo.
// Todo es determinista (semilla = nombre de la pieza): el mismo plan da el mismo vídeo.
import { ANCHO, ALTO, r3 } from './util.mjs';
import { luminancia, rgba, sobre, contraste } from './marca.mjs';
import { agruparGolpes, medirGolpe, X0, ANCHO_TEXTO } from '../../plantillas/subtitulos.mjs';
import { anchoTexto } from '../../plantillas/fuentes.mjs';
import { sinMarcas, palabrasConAcento } from '../../plantillas/rotulos.mjs';
import { pasosContador } from '../../plantillas/tarjetas.mjs';
import { tiempoDePalabra, fraseClave, capasPorParte, PROPORCION } from './capas.mjs';

export const ZONAS = { arriba: 220, abajo: 420, derecha: 120 }; // lo que tapa la interfaz de Instagram/TikTok
export const Y_MIN = ZONAS.arriba;
export const Y_MAX = ALTO - ZONAS.abajo; // 1500
export const X_MAX = ANCHO - ZONAS.derecha; // 960
export const RETENCION = { primerCambio: 0.5, hueco: 1.5, ventana: 5 };

function azar(semilla) {
  let a = 2166136261;
  for (const c of String(semilla)) { a ^= c.codePointAt(0); a = Math.imul(a, 16777619); }
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Caja de la cara en px del 9:16 final. `cara` = {x0,y0,x1,y1} en fracciones (lo decide Claude mirando encuadre.jpg).
export function cajaCara(cara, { modo = 'recorte', franja = null } = {}) {
  if (cara) return { x0: cara.x0 * ANCHO, y0: cara.y0 * ALTO, x1: cara.x1 * ANCHO, y1: cara.y1 * ALTO, origen: 'claude' };
  if (modo === 'fondo' && franja) {
    const h = franja[1] - franja[0];
    return { x0: 0.3 * ANCHO, y0: franja[0] + 0.05 * h, x1: 0.7 * ANCHO, y1: franja[0] + 0.75 * h, origen: 'supuesta' };
  }
  return { x0: 0.27 * ANCHO, y0: 0.12 * ALTO, x1: 0.73 * ANCHO, y1: 0.47 * ALTO, origen: 'supuesta' };
}

// La cara crece con el zoom (el zoom se centra en ella): se reserva el tamaño máximo más un margen.
function caraConZoom(c, escalaMax, margen = 28) {
  const cx = (c.x0 + c.x1) / 2; const cy = (c.y0 + c.y1) / 2;
  const hw = ((c.x1 - c.x0) / 2) * escalaMax + margen; const hh = ((c.y1 - c.y0) / 2) * escalaMax + margen;
  return { x0: cx - hw, y0: cy - hh, x1: cx + hw, y1: cy + hh };
}
const pisa = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

// Huecos verticales libres entre Y_MIN e Y_MAX quitando las cajas dadas (solo las que tocan la franja de texto 120-960).
function huecosLibres(cajas) {
  let libres = [[Y_MIN, Y_MAX]];
  for (const c of cajas) {
    if (c.x1 <= X0 || c.x0 >= X_MAX) continue;
    const sig = [];
    for (const [a, b] of libres) {
      if (c.y1 <= a || c.y0 >= b) { sig.push([a, b]); continue; }
      if (c.y0 > a) sig.push([a, c.y0]);
      if (c.y1 < b) sig.push([c.y1, b]);
    }
    libres = sig;
  }
  return libres.filter(([a, b]) => b - a > 40);
}

function colorActiva(estilo, marca) {
  const pedido = estilo.colorActiva;
  let c = pedido === 'secundario' ? marca.secundario : /^#/.test(pedido ?? '') ? pedido : marca.acento;
  if (luminancia(c) < 0.1) c = luminancia(marca.secundario) >= 0.1 ? marca.secundario : '#FFD23F';
  const sobreActiva = luminancia(c) > 0.35 ? '#111111' : '#FFFFFF';
  return { c, sobreActiva };
}

const par = (n) => Math.max(2, Math.round(n / 2) * 2);
function mezclar(a, b, f) {
  const c = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [c(a), c(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * f).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

// Parte palabras (con su acento) en líneas que quepan en `ancho` a `tam` px (mayúsculas). null si una palabra no cabe.
function partirLineas(tokens, letra, tam, ancho = ANCHO_TEXTO) {
  const mide = (ws) => anchoTexto(ws.map((p) => p.w).join(' '), letra, tam, { mayus: true }) + tam * (0.16 * ws.length + 0.16);
  const lineas = [];
  let act = [];
  for (const p of tokens) {
    if (mide([p]) > ancho) return null;
    if (act.length && mide([...act, p]) > ancho) { lineas.push(act); act = []; }
    act.push(p);
  }
  if (act.length) lineas.push(act);
  return lineas;
}

// Colores de las tarjetas: el color oscuro de la marca (nunca negro puro: la QA lo tomaría por un fundido a negro),
// letra que contraste y su acento si se lee encima.
function coloresTarjeta(marca, activa) {
  const cands = [marca.secundario, marca.oscuro, ...(marca.colores ?? [])].filter(Boolean);
  let fondo = cands.find((c) => luminancia(c) >= 0.012 && luminancia(c) <= 0.2) ?? cands.find((c) => luminancia(c) < 0.012) ?? '#1A1D24';
  if (luminancia(fondo) < 0.012) fondo = mezclar(fondo, '#FFFFFF', 0.1);
  const texto = sobre(fondo);
  const acento = [activa, marca.acento, marca.secundario, '#FFD23F'].find((c) => c && contraste(c, fondo) >= 3) ?? texto;
  return { fondo, texto, acento, sobreAcento: sobre(acento) };
}

export function planMontaje({
  pieza = 'pieza', duracion: D, palabras = [], cortes = [], estilo, marca, cara = null, encuadre = {},
  subtitulos = true, zooms = true, sfx = true, gancho = null, cta = null, textos = [], receta = null, musica = null,
  capas = null, ganchoGrande = null,
}) {
  const rnd = azar(pieza);
  const letra = estilo.letraForzada ?? marca.fuente ?? estilo.letra;
  const est = { ...estilo, letra };
  const { c: activa, sobreActiva } = colorActiva(est, marca);
  const colores = { claro: '#FFFFFF', oscuro: marca.oscuro ?? '#111111', activa, sobreActiva, caja: rgba(marca.oscuro ?? '#111111', 0.82) };
  const caraPx = cajaCara(cara, encuadre);
  // primer plano (cara grande): zooms más suaves, como haría un editor, y así queda sitio para el texto
  if ((caraPx.y1 - caraPx.y0) / ALTO > 0.3 && est.zoom?.escala) {
    est.zoom = { ...est.zoom, escala: est.zoom.escala.map((e) => r3(1 + Math.min(e - 1, 0.1))) };
  }
  const escalaMax = zooms ? Math.max(1, ...(est.zoom?.escala ?? [1])) : 1;
  const caraReserva = caraConZoom(caraPx, escalaMax);
  const avisos = [];
  if (caraPx.origen === 'supuesta') avisos.push('Cara supuesta (no se pasó --cara): revisa la hoja de contactos.');

  // ---------- capas (F3b) ----------
  let tramos = (capas?.tramos?.length ? capas.tramos : [{ capa: 'cara', ini: 0, fin: D, partes: [], subs: [{ ini: 0, fin: D }] }])
    .map((x) => ({ ...x, subs: (x.subs ?? [{ ini: x.ini, fin: x.fin }]).map((s) => ({ ...s })) }));
  tramos.at(-1).fin = r3(D);
  const tramoEn = (t) => tramos.find((x) => t >= x.ini - 1e-6 && t < x.fin) ?? tramos.at(-1);
  const capaEn = (t) => tramoEn(t).capa;
  const gg = ganchoGrande?.texto ? { ini: 0, fin: r3(Math.min(Math.max(0.6, D - 0.5), Number(ganchoGrande.segundos) || 1.5)), texto: String(ganchoGrande.texto) } : null;
  const tipoTarjeta = (s) => { const d = s.tarjeta ?? {}; return d.tipo ?? (Number.isFinite(Number(d.valor)) ? 'numero' : d.items?.length ? 'lista' : 'frase'); };
  // mientras se ve el gancho grande o una tarjeta de frase, no hay subtítulos (el texto grande ya es lo que se dice).
  // Una tarjeta de relleno (recurso sin recursos, frase sacada sola) sí los lleva: su palabra clave no basta.
  const ocultar = [
    ...(gg ? [[gg.ini, gg.fin]] : []),
    ...tramos.filter((x) => x.capa === 'tarjeta').flatMap((x) => x.subs.filter((s) => tipoTarjeta(s) === 'frase' && !s.auto).map((s) => [s.ini, s.fin])),
  ];

  // ---------- subtítulos ----------
  let golpes = [];
  let banda = null;
  const conSubs = subtitulos && !est.sinSubtitulos && palabras.length > 0;
  if (conSubs) {
    const preferido = { abajo: 1330, centro: 1080, arriba: 440 }[est.posicion] ?? 1330;
    const visiblesSubs = palabras.filter((p) => !ocultar.some(([a, b]) => p.start >= a - 0.02 && p.start < b - 0.02));
    const base = agruparGolpes(visiblesSubs, est, { fin: D }).map((g) => {
      for (const [a] of ocultar) if (g.ini < a && g.fin > a) g.fin = r3(Math.max(g.ini + 0.12, a));
      return g;
    });
    // si el texto no cabe entre la cara y el borde, letra un poco más pequeña (hasta el 60 %) antes de rendirse
    let altoBanda = 0; let libres = []; const tam0 = est.tam;
    for (let f = 1; f >= 0.6 && !libres.length; f -= 0.08) {
      est.tam = Math.round(tam0 * f);
      golpes = base.map((g) => ({ ...g, ...medirGolpe(g, est) }));
      altoBanda = Math.max(...golpes.map((g) => g.alto), est.tam * 1.4);
      const candidatos = [];
      for (let c = Y_MIN + altoBanda / 2; c <= Y_MAX - altoBanda / 2; c += 10) candidatos.push(c);
      libres = candidatos.filter((c) => !pisa({ x0: X0, x1: X0 + ANCHO_TEXTO, y0: c - altoBanda / 2, y1: c + altoBanda / 2 }, caraReserva));
    }
    if (!libres.length) { est.tam = tam0; golpes = base.map((g) => ({ ...g, ...medirGolpe(g, est) })); altoBanda = Math.max(...golpes.map((g) => g.alto), est.tam * 1.4); }
    let centro;
    if (libres.length) centro = libres.sort((a, b) => Math.abs(a - preferido) - Math.abs(b - preferido))[0];
    else {
      const cy = (caraPx.y0 + caraPx.y1) / 2;
      centro = cy > ALTO / 2 ? Y_MIN + altoBanda / 2 : Y_MAX - altoBanda / 2;
      avisos.push('La cara ocupa casi todo el alto: los subtítulos van en el borde con menos cara. Revisa la hoja de contactos.');
    }
    banda = { y0: Math.round(centro - altoBanda / 2), y1: Math.round(centro + altoBanda / 2), centro: Math.round(centro) };
    const zona = centro < 0.42 * ALTO ? 'arriba' : centro > 0.6 * ALTO ? 'abajo' : 'centro';
    if (receta?.subtitulos?.posicion && zona !== receta.subtitulos.posicion) {
      avisos.push(`Los subtítulos van ${zona} y no ${receta.subtitulos.posicion} como en el original: ahí está la cara y nunca se tapa.`);
    }
    golpes = golpes.map((g) => ({ ...g, y0: Math.round(centro - g.alto / 2), y1: Math.round(centro + g.alto / 2) }));
  }

  // ---------- pantalla partida: recurso arriba, persona abajo, subtítulos en la línea de corte ----------
  // El recorte de la persona deja la cara DEBAJO de la banda de subtítulos (E5: nunca se tapa). Si la cara no cabe,
  // la parte de arriba se hace más baja (hasta 0,25 del alto); si aun así no cabe, esa parte va con la cara entera.
  const altoBanda = banda ? banda.y1 - banda.y0 : 0;
  for (const t of tramos.filter((x) => x.capa === 'pantalla-partida')) {
    const pedida = Math.min(0.6, Math.max(0.25, Number(t.proporcion ?? capas?.proporcion ?? PROPORCION)));
    const sobreCorte = Math.round(altoBanda / 2) + 28; // de la línea de corte a la frente
    let hecho = null;
    for (let p = pedida; p >= 0.25 - 1e-6 && !hecho; p -= 0.03) {
      const Ht = par(p * ALTO); const Hb = ALTO - Ht;
      const y = par(Math.min(ALTO - Hb, Math.max(0, caraPx.y0 - sobreCorte - 12)));
      const y0 = Ht + caraPx.y0 - y;
      if (y0 >= Ht + sobreCorte - 1 && Ht - altoBanda / 2 >= Y_MIN) hecho = { Ht, y, y0 };
    }
    if (!hecho) {
      t.pedida = 'pantalla-partida'; t.capa = 'cara'; t.subs = [{ ini: t.ini, fin: t.fin }];
      avisos.push(`Pantalla partida ${r3(t.ini)}-${r3(t.fin)} s con la cara entera: la cara es demasiado grande para la mitad de abajo.`);
      continue;
    }
    t.proporcion = r3(hecho.Ht / ALTO);
    t.corte = { alto: hecho.Ht, y: hecho.y };
    t.cara = { x0: caraPx.x0, y0: hecho.y0, x1: caraPx.x1, y1: Math.min(ALTO, hecho.Ht + caraPx.y1 - hecho.y) };
    t.reserva = { x0: t.cara.x0 - 28, y0: t.cara.y0 - 28, x1: t.cara.x1 + 28, y1: Math.min(ALTO, t.cara.y1 + 28) };
    t.banda = banda ? { y0: Math.round(hecho.Ht - altoBanda / 2), y1: Math.round(hecho.Ht + altoBanda / 2), centro: hecho.Ht } : null;
  }
  // caras seguidas (una pantalla partida que no pudo ser) = un solo tramo
  tramos = tramos.reduce((acc, x) => {
    const prev = acc.at(-1);
    if (prev && prev.capa === 'cara' && x.capa === 'cara') {
      const q = [...(prev.pedidas ?? []), ...(x.pedidas ?? []), ...(x.pedida ? [{ capa: x.pedida, ini: x.ini, fin: x.fin }] : [])];
      prev.fin = x.fin; prev.partes = [...(prev.partes ?? []), ...(x.partes ?? [])]; prev.subs = [{ ini: prev.ini, fin: x.fin }];
      if (q.length) prev.pedidas = q;
    } else acc.push(x);
    return acc;
  }, []);
  const bandaDe = (x) => (x.capa === 'pantalla-partida' ? x.banda : banda);
  if (conSubs && tramos.some((x) => x.capa === 'pantalla-partida')) {
    // un golpe no cruza un cambio de banda: se parte en dos
    const lims = tramos.slice(1).filter((x, i) => bandaDe(x)?.centro !== bandaDe(tramos[i])?.centro).map((x) => x.ini);
    const partidos = [];
    for (const g of golpes) {
      let resto = g;
      for (const l of lims) {
        if (!(l > resto.ini + 0.01 && l < resto.fin - 0.01)) continue;
        const antes = resto.palabras.filter((w) => w.t0 < l);
        const despues = resto.palabras.filter((w) => w.t0 >= l);
        if (antes.length) partidos.push({ ...resto, palabras: antes, fin: r3(l), ...medirGolpe({ palabras: antes }, est) });
        if (!despues.length) { resto = null; break; }
        resto = { ...resto, palabras: despues, ini: r3(Math.max(l, despues[0].t0 - 0.05)), ...medirGolpe({ palabras: despues }, est) };
      }
      if (resto) partidos.push(resto);
    }
    golpes = partidos.map((g) => {
      const b = bandaDe(tramoEn(g.ini + 0.01)) ?? banda;
      return { ...g, y0: Math.round(b.centro - g.alto / 2), y1: Math.round(b.centro + g.alto / 2) };
    });
  }

  // ---------- tarjetas (frase · número · lista), con la marca ----------
  const coloresTj = coloresTarjeta(marca, activa);
  const tarjetas = [];
  for (const t of tramos.filter((x) => x.capa === 'tarjeta')) {
    for (const s of t.subs) {
      const def = s.tarjeta ?? {};
      let tipo = tipoTarjeta(s);
      if (tipo === 'numero' && !Number.isFinite(Number(def.valor))) tipo = 'frase';
      if (tipo === 'lista' && !(def.items ?? []).length) tipo = 'frase';
      const conBanda = conSubs && (tipo !== 'frase' || s.auto) && banda;
      const libres = huecosLibres(conBanda ? [{ x0: X0, x1: X0 + ANCHO_TEXTO, y0: banda.y0 - 30, y1: banda.y1 + 30 }] : [])
        .sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      const [a, b] = libres[0] ?? [Y_MIN, Y_MAX];
      const area = { x0: X0, x1: X0 + ANCHO_TEXTO, y0: Math.round(a + 30), y1: Math.round(b - 30) };
      const altoArea = area.y1 - area.y0;
      const tj = { ini: r3(s.ini), fin: r3(s.fin), tipo, caja: area, auto: !!s.auto };
      if (tipo === 'numero') {
        const valor = Number(def.valor); const desde = Number(def.desde ?? 0);
        const pasos = pasosContador({ desde, valor, duracion: s.fin - s.ini });
        const mayor = `${def.prefijo ?? ''}${pasos.at(-1)?.txt ?? valor}${def.sufijo ?? ''}`;
        let tam = Math.min(520, Math.round(altoArea * 0.6));
        while (tam > 80 && anchoTexto(mayor, letra, tam, { mayus: true }) > ANCHO_TEXTO * 0.94) tam -= 8;
        let tamEtq = 56;
        while (def.etiqueta && tamEtq > 34 && anchoTexto(sinMarcas(def.etiqueta), letra, tamEtq, { mayus: true }) * 1.06 > ANCHO_TEXTO) tamEtq -= 2;
        Object.assign(tj, { valor, desde, prefijo: def.prefijo ?? '', sufijo: def.sufijo ?? '', etiqueta: def.etiqueta ?? null, tam, tamEtiqueta: tamEtq });
      } else if (tipo === 'lista') {
        const items = def.items.slice(0, 4).map(String);
        let tam = 84;
        const cabe = (tm) => items.every((it) => anchoTexto(sinMarcas(it), letra, tm) + tm * 1.9 <= ANCHO_TEXTO) && items.length * tm * 1.75 + (def.etiqueta ? 80 : 0) <= altoArea;
        while (tam > 40 && !cabe(tam)) tam -= 4;
        Object.assign(tj, { items, etiqueta: def.etiqueta ?? null, tam, tamEtiqueta: 50 });
      } else {
        let texto = def.texto || fraseClave(palabras, s.ini, s.fin) || def.etiqueta || marca.nombre || '';
        if (!texto.trim()) texto = '•';
        const tokens = palabrasConAcento(texto);
        let mejor = null;
        for (let tam = 172; tam >= 64 && !mejor; tam -= 6) {
          const lineas = partirLineas(tokens, letra, tam);
          if (lineas && lineas.length <= (tam < 100 ? 4 : 3) && lineas.length * tam + 70 <= altoArea) mejor = { tam, lineas };
        }
        mejor ??= { tam: 64, lineas: partirLineas(tokens, letra, 64) ?? [tokens] };
        Object.assign(tj, { texto, lineas: mejor.lineas, tam: mejor.tam });
      }
      // late cada ~1,3 s si dura (un cambio visual para la retención y para que nunca parezca quieta)
      tj.golpes = [];
      for (let g = s.ini + 1.25; g < s.fin - 0.35; g += 1.3) tj.golpes.push(r3(g));
      tarjetas.push(tj);
    }
  }

  // ---------- rótulos ----------
  // Qué está ocupado entre ini y fin: la cara (o la de la pantalla partida), la banda de subtítulos y las tarjetas.
  const ocupadoEn = (ini, fin) => {
    const cajas = [];
    for (const x of tramos) {
      if (x.fin <= ini + 0.05 || x.ini >= fin - 0.05) continue;
      if (x.capa === 'cara') cajas.push(caraReserva);
      if (x.capa === 'pantalla-partida') cajas.push(x.reserva);
      const b = bandaDe(x);
      if (conSubs && b) cajas.push({ x0: X0, x1: X0 + ANCHO_TEXTO, y0: b.y0 - 20, y1: b.y1 + 20 });
    }
    for (const tj of tarjetas) if (tj.fin > ini + 0.05 && tj.ini < fin - 0.05) cajas.push(tj.caja);
    return cajas;
  };
  const colocar = (texto, tamBase, { lineasMax = 2, preferir = 'arriba', pastilla = 1.0 } = {}, ini = 0, fin = D) => {
    const huecos = huecosLibres(ocupadoEn(ini, fin));
    const bandaAqui = bandaDe(tramoEn(ini));
    const limpio = sinMarcas(texto);
    const ancho = (t) => anchoTexto(limpio, letra, t, { mayus: true }) + t * pastilla;
    // de grande a pequeño hasta que quepa en algún hueco libre (como mucho `lineasMax + 1` líneas)
    let tam = tamBase; let lineas = 1; let alto = 0; let valen = [];
    for (; tam >= 48; tam -= 4) {
      lineas = ancho(tam) <= ANCHO_TEXTO ? 1 : Math.ceil(ancho(tam) / (ANCHO_TEXTO * 0.92));
      if (lineas > lineasMax + (tam < tamBase * 0.75 ? 1 : 0)) continue;
      alto = Math.ceil(lineas * tam * 1.1 + tam * 0.7);
      valen = huecos.filter(([a, b]) => b - a >= alto);
      if (valen.length) break;
    }
    if (!valen.length) return null;
    const [a, b] = preferir === 'arriba' ? valen[0] : preferir === 'cerca-banda' && bandaAqui
      ? valen.sort((x, y) => Math.abs((x[0] + x[1]) / 2 - bandaAqui.centro) - Math.abs((y[0] + y[1]) / 2 - bandaAqui.centro))[0]
      : valen.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]))[0];
    const y0 = preferir === 'arriba' ? a + Math.min(60, (b - a - alto) / 2) : (a + b) / 2 - alto / 2;
    return { tam, lineas, caja: { x0: X0, y0: Math.round(y0), x1: X0 + ANCHO_TEXTO, y1: Math.round(y0 + alto) } };
  };

  const rotulos = [];
  const parteReceta = (rol) => (receta?.estructura ?? []).find((p) => p.rol === rol);
  const finGanchoReceta = parteReceta('gancho') ? Math.min(4, Math.max(1.2, parteReceta('gancho').hasta * D)) : null;
  const iniCtaReceta = parteReceta('cta') ? parteReceta('cta').desde * D : null;
  const finFrase = palabras.find((p) => /[.?!…]$/.test(p.word) && p.end > 1.2)?.end;
  // ojos: de la frente a debajo de la nariz (62 % de la caja de la cara), también con el zoom más fuerte
  const escalar = (v, c) => c + (v - c) * escalaMax;
  const ccx = (caraPx.x0 + caraPx.x1) / 2; const ccy = (caraPx.y0 + caraPx.y1) / 2;
  const ojosY1 = caraPx.y0 + 0.62 * (caraPx.y1 - caraPx.y0);
  const ojos = {
    x0: Math.round(Math.min(caraPx.x0, escalar(caraPx.x0, ccx))), x1: Math.round(Math.max(caraPx.x1, escalar(caraPx.x1, ccx))),
    y0: Math.round(Math.min(caraPx.y0, escalar(caraPx.y0, ccy)) - 16), y1: Math.round(Math.max(ojosY1, escalar(ojosY1, ccy)) + 16),
  };
  if (gg) {
    // gancho grande: lo más grande que quepa (210 → 96 px, hasta 4 líneas) en el hueco libre más grande; primero sin
    // tocar la cara y, si así queda pequeño, sin tapar los ojos (puede pisar la barbilla, como en los reels)
    const t0 = tramoEn(0);
    const colocarGrande = (excl) => {
      const huecos = huecosLibres(excl).filter(([a, b]) => b - a > 120);
      const tokens = palabrasConAcento(gg.texto);
      for (let tam = 210; tam >= 96; tam -= 6) {
        const lineas = partirLineas(tokens, letra, tam);
        if (!lineas || lineas.length > 4) continue;
        const alto = Math.ceil(lineas.length * tam * 1.0 + tam * 0.35);
        const valen = huecos.filter(([a, b]) => b - a >= alto).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]));
        if (!valen.length) continue;
        const [a, b] = valen[0];
        const y0 = Math.round((a + b) / 2 - alto / 2);
        return { tam, lineas, caja: { x0: X0, y0, x1: X0 + ANCHO_TEXTO, y1: y0 + alto } };
      }
      return null;
    };
    const exclCara = t0.capa === 'cara' ? [caraReserva] : t0.capa === 'pantalla-partida' ? [t0.reserva] : [];
    let pos = colocarGrande(exclCara);
    let sobreBarbilla = false;
    if ((!pos || pos.tam < 120) && t0.capa === 'cara') {
      const otra = colocarGrande([ojos]);
      if (otra && (!pos || otra.tam >= pos.tam + 12)) { pos = otra; sobreBarbilla = true; }
    }
    if (pos) rotulos.push({ tipo: 'gancho-grande', ini: 0, fin: gg.fin, texto: gg.texto, ...pos, ...(sobreBarbilla ? { sobre: 'barbilla' } : {}) });
    else avisos.push('No hay hueco para el gancho grande sin tapar los ojos: va sin él.');
  } else if (gancho) {
    const finG = r3(Math.min(D - 0.3, finGanchoReceta ?? Math.max(1.6, Math.min(2.8, (finFrase ?? 2.2) + 0.2))));
    const pos = colocar(gancho, 96, { preferir: 'arriba' }, 0, finG);
    if (pos) rotulos.push({ tipo: 'gancho', ini: 0, fin: finG, texto: gancho, ...pos });
    else avisos.push('No hay hueco libre para el gancho sin tapar la cara: va sin rótulo de gancho.');
  }
  let ultimoAncla = 0;
  for (const t of textos ?? []) {
    const ini = t.t != null ? Number(t.t) : t.palabra ? tiempoDePalabra(palabras, t.palabra, ultimoAncla) : null;
    if (ini == null || ini >= D - 0.3) { avisos.push(`Texto «${t.texto}» sin momento (no encontré «${t.palabra ?? ''}»).`); continue; }
    ultimoAncla = ini + 0.1;
    const pos = colocar(t.texto, Number(t.tam ?? 64), { preferir: 'arriba', lineasMax: 2 }, ini, Math.min(D, ini + Number(t.dur ?? 2.0)));
    if (!pos) { avisos.push(`Texto «${t.texto}» sin hueco libre.`); continue; }
    rotulos.push({ tipo: 'texto', ini: r3(ini), fin: r3(Math.min(D, ini + Number(t.dur ?? 2.0))), texto: t.texto, ...pos });
  }
  // un texto no pisa al siguiente
  const tx = rotulos.filter((r) => r.tipo === 'texto').sort((a, b) => a.ini - b.ini);
  tx.forEach((r, i) => { if (tx[i + 1] && r.fin > tx[i + 1].ini - 0.05) r.fin = r3(Math.max(r.ini + 0.3, tx[i + 1].ini - 0.05)); });
  if (cta && D >= 4) {
    const palabraCta = String(cta).replace(/\*/g, '').split(/\s+/)[0];
    const anclada = tiempoDePalabra(palabras, palabraCta, D * 0.5);
    const ini = r3(iniCtaReceta != null && iniCtaReceta < D - 1.2 ? Math.max(iniCtaReceta, 1)
      : anclada != null && anclada < D - 1.2 ? anclada : Math.max(D * 0.55, D - 2.8));
    const pos = colocar(cta, 64, { preferir: 'cerca-banda', lineasMax: 2, pastilla: 1.4 }, ini, D);
    if (pos) rotulos.push({ tipo: 'cta', ini, fin: r3(D), texto: cta, logo: marca.logo ? 'assets/logo' : null, ...pos });
    else avisos.push('No hay hueco libre para la llamada a la acción sin tapar la cara.');
  }
  // dos rótulos en el mismo sitio a la vez: el anterior se va justo cuando entra el siguiente
  rotulos.sort((a, b) => a.ini - b.ini);
  for (let i = 0; i < rotulos.length; i++) {
    for (let j = i + 1; j < rotulos.length; j++) {
      const a = rotulos[i]; const b = rotulos[j];
      if (a.ini < b.fin && b.ini < a.fin && pisa(a.caja, b.caja)) a.fin = r3(Math.max(a.ini + 0.3, b.ini - 0.02));
    }
  }

  // ---------- transiciones y zooms (retención) ----------
  const inicios = palabras.map((p) => p.start);
  const ajustar = (t, lo, hi) => {
    const c = inicios.filter((s) => s >= lo && s <= hi).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    return r3(c ?? t);
  };
  // Cortes que se ven: un salto de la persona tapado por un recurso o una tarjeta no se ve, y en la mitad de abajo de
  // una pantalla partida apenas (el detector de referencia/analisis.mjs no lo cuenta). Los cambios de capa y de plano
  // dentro de un recurso, una pantalla partida o una tarjeta, sí. Los latidos de las tarjetas cuentan para la
  // retención (un cambio visual) pero no para el ritmo (el detector tampoco los cuenta).
  const cortesVis = cortes.filter((c) => capaEn(c) === 'cara');
  const cpsObjetivo = Number(receta?.ritmo?.cortes_por_segundo) || null;
  const latidos = tarjetas.flatMap((tj) => tj.golpes);
  const calcCambios = () => {
    const out = [];
    tramos.forEach((x, i) => {
      if (i > 0) out.push(x.ini);
      if (x.capa !== 'cara') x.subs.slice(1).forEach((s) => out.push(s.ini));
    });
    return out;
  };
  let cambiosCapa = calcCambios();
  const contarVisibles = (extra = []) => {
    let n = 0; let ult = -9;
    for (const c of [...cortesVis, ...cambiosCapa, ...extra].sort((a, b) => a - b)) if (c >= 0.25 && c <= D - 0.25 && c - ult >= 0.25) { n++; ult = c; }
    return n;
  };
  // Con receta: si los saltos de la persona + los cambios de plano de los recursos dan más cortes que el original, se
  // juntan planos de recurso / pantalla partida (los que caen más cerca de otro corte primero) hasta llegar al ritmo.
  // Nunca un plano de más de 4 s, ni de más de 1,5 s en los primeros 5 s (retención).
  if (cpsObjetivo) {
    const meta = Math.round(cpsObjetivo * D);
    for (let n = 0; n < 400 && contarVisibles() > meta; n++) {
      const resto = [...cortesVis];
      let mejor = null;
      for (const x of tramos) {
        if (x.capa !== 'recurso' && x.capa !== 'pantalla-partida') continue;
        for (let i = 1; i < x.subs.length; i++) {
          const a = x.subs[i - 1]; const b = x.subs[i];
          const largo = b.fin - a.ini;
          if (largo > 4 || (a.ini < RETENCION.ventana && largo > RETENCION.hueco)) continue;
          const vecinos = [...resto, ...cambiosCapa.filter((c) => Math.abs(c - b.ini) > 0.01)];
          const dist = Math.min(...vecinos.map((c) => Math.abs(c - b.ini)), 9);
          if (!mejor || dist < mejor.dist || (dist === mejor.dist && largo < mejor.largo)) mejor = { x, i, dist, largo };
        }
      }
      if (!mejor) break;
      const { x, i } = mejor;
      x.subs[i - 1].fin = x.subs[i].fin;
      x.subs.splice(i, 1);
      cambiosCapa = calcCambios();
    }
  }
  // el zoom solo va sobre la cara o un recurso a pantalla completa, y no pegado a un cambio de capa
  const zoomable = (z) => ['cara', 'recurso'].includes(capaEn(z)) && !cambiosCapa.some((c) => Math.abs(c - z) < 0.25) && z > 0.05 && z < D - 0.2;
  const transiciones = [];
  const cada = est.transicionCada ?? 3;
  if (est.transicion === 'flash' || est.transicion === 'barrido') {
    let ultima = -9;
    cortesVis.forEach((t, i) => {
      if (t < 0.4 || t > D - 0.4 || (i + 1) % cada !== 0 || t - ultima < 1.0) return;
      transiciones.push({ t: r3(t), tipo: est.transicion });
      ultima = t;
    });
  }
  const golpesZoom = [];
  const fijos = [...cortesVis, ...cambiosCapa, ...latidos, ...rotulos.map((r) => r.ini)].filter((t) => t < D - 0.2).sort((a, b) => a - b);
  const todos = () => [...fijos, ...golpesZoom.map((g) => g.t)].sort((a, b) => a - b);
  const escalas = est.zoom?.escala ?? [1, 1.1];
  let idx = 0;
  let actual = 1;
  const nuevoGolpe = (t, motivo) => {
    if (!zoomable(t)) return false;
    let e = escalas[(++idx) % escalas.length];
    if (Math.abs(e - actual) < 0.02) e = escalas[(++idx) % escalas.length];
    actual = e;
    golpesZoom.push({ t: r3(t), escala: e, motivo });
    return true;
  };
  // el primer momento con zoom posible cerca de `t` (entre lo y hi), si lo hay
  const zoomCerca = (t, lo, hi) => {
    const a = ajustar(t, lo, hi);
    if (zoomable(a)) return a;
    for (const d of [0, -0.15, 0.15, -0.3, 0.3, -0.45, 0.45, -0.6, 0.6]) { const z = r3(t + d); if (z >= lo && z <= hi && zoomable(z)) return z; }
    return null;
  };
  const puedeZoom = zooms && (est.zoom?.cada ?? 0) > 0;
  const ventana = Math.min(RETENCION.ventana, D);
  // 1) primer cambio en ≤ 0,5 s
  if (!(todos()[0] <= RETENCION.primerCambio)) { const z = zoomCerca(0.32, 0.12, 0.48); if (z != null) nuevoGolpe(z, 'retención: primer cambio'); }
  // 2) un cambio cada ≤ 1,5 s en los primeros 5 s (zoom aunque el tipo sea tranquilo: es la regla de retención)
  let ultimo = todos()[0];
  while (ultimo < ventana - 0.05) {
    const sig = todos().find((c) => c > ultimo + 0.05);
    if (sig != null && sig - ultimo <= RETENCION.hueco - 0.05) { ultimo = sig; continue; }
    // sin cambio en 1,5 s: si lo que queda hasta el final de la ventana ya cumple, basta
    if (ventana - ultimo <= RETENCION.hueco - 0.1) break;
    const t = zoomCerca(ultimo + 1.15, ultimo + 0.6, ultimo + 1.4);
    if (t == null) { ultimo = sig ?? ventana; continue; } // ni zoom posible (pantalla partida o tarjeta): sigue
    nuevoGolpe(t, 'retención: primeros 5 s');
    ultimo = t;
  }
  // 3) después, al ritmo del estilo; con receta, al ritmo del original (cortes por segundo, ±20 %)
  // Cortes que SE VEN: saltos en la cara + cambios de capa y de plano + golpes de zoom (dos a menos de 0,25 s cuentan
  // como uno). Es lo mismo que mide referencia/analisis.mjs en el reel original; los rótulos no cuentan.
  const visibles = () => {
    const v = [];
    for (const t of [...cortesVis, ...cambiosCapa, ...golpesZoom.map((g) => g.t)].sort((a, b) => a - b)) {
      if (t >= 0.25 && t <= D - 0.25 && (!v.length || t - v.at(-1) >= 0.25)) v.push(t);
    }
    return v;
  };
  const cadencia = est.zoom?.cada ?? 0;
  if (cpsObjetivo) {
    // con receta: un golpe de zoom en el hueco más largo (después de la ventana de retención) hasta llegar al ritmo
    const meta = Math.round(cpsObjetivo * D);
    const desde = Math.max(ultimo, RETENCION.ventana);
    const vetados = new Set(); // huecos sin sitio para un zoom (pantalla partida o tarjeta)
    for (let n = 0; n < 500 && visibles().length < meta; n++) {
      const v = [desde, ...visibles().filter((t) => t > desde + 0.05), D - 0.8];
      let mejor = null;
      for (let i = 1; i < v.length; i++) {
        if (v[i] - v[i - 1] >= 0.9 && !vetados.has(`${v[i - 1]}`) && (!mejor || v[i] - v[i - 1] > mejor[1] - mejor[0])) mejor = [v[i - 1], v[i]];
      }
      if (!mejor) break;
      const medio = (mejor[0] + mejor[1]) / 2;
      const hw = Math.max(0.3, (mejor[1] - mejor[0]) / 2 - 0.3);
      const z = zoomCerca(medio, medio - hw, medio + hw);
      if (z == null) { vetados.add(`${mejor[0]}`); continue; }
      nuevoGolpe(z, 'ritmo de la receta');
    }
  } else if (puedeZoom && cadencia > 0) {
    let t = Math.max(ultimo, RETENCION.ventana);
    for (;;) {
      const objetivo = t + cadencia * (cpsObjetivo ? 1 : 0.8 + 0.4 * rnd());
      if (objetivo > D - 0.8) break;
      const margen = Math.min(0.7, cadencia * 0.55);
      const cerca = todos().find((c) => Math.abs(c - objetivo) < margen);
      if (cerca != null) { t = Math.max(t + 0.3, cerca); continue; }
      const g = ajustar(objetivo, objetivo - Math.min(0.4, margen), objetivo + Math.min(0.4, margen));
      nuevoGolpe(g, 'ritmo');
      t = g;
    }
  }
  if (est.transicion === 'zoom-golpe') {
    cortesVis.filter((t, i) => (i + 1) % cada === 0 && t > 0.4 && t < D - 0.4 && !golpesZoom.some((g) => Math.abs(g.t - t) < 0.3))
      .forEach((t) => nuevoGolpe(t, 'transición'));
  }
  golpesZoom.sort((a, b) => a.t - b.t);
  // reparar la secuencia de escalas tras ordenar: nunca dos iguales seguidas
  let prev = 1;
  let k = 0;
  for (const g of golpesZoom) {
    let e = escalas[(++k) % escalas.length];
    if (Math.abs(e - prev) < 0.02) e = escalas[(++k) % escalas.length];
    g.escala = e;
    prev = e;
  }
  const ox = r3(((caraPx.x0 + caraPx.x1) / 2) / ANCHO);
  const oy = r3(((caraPx.y0 + caraPx.y1) / 2) / ALTO);
  const zoomsPlan = golpesZoom.map((g) => ({ ...g, ox, oy }));

  // ---------- SFX ----------
  const efectos = [];
  if (sfx) {
    const ratio = Math.min(0.5, Math.max(0.3, est.sfx ?? 0.4));
    const poner = (t, sonido, r = ratio, minimo = 0.9) => {
      if (t < 0 || t > D - 0.15) return;
      if (efectos.some((e) => Math.abs(e.t - t) < minimo)) return;
      efectos.push({ t: r3(t), sfx: sonido, ratio: r3(r) });
    };
    const ctaR = rotulos.find((r) => r.tipo === 'cta');
    if (ctaR) { poner(ctaR.ini, 'ding', Math.min(0.5, ratio + 0.05), 0.3); if (ctaR.ini > 3.6) poner(ctaR.ini - 3.0, 'riser', 0.3, 0.3); }
    for (const r of rotulos.filter((x) => x.tipo === 'gancho' || x.tipo === 'gancho-grande')) poner(r.ini + 0.02, 'whoosh');
    // entrar en un recurso, una pantalla partida o una tarjeta: un golpe de sonido (volver a la cara, no)
    for (const x of tramos.slice(1)) if (x.capa !== 'cara') poner(x.ini - 0.02, x.capa === 'tarjeta' ? 'thump' : 'whoosh', Math.max(0.3, ratio - 0.05));
    for (const r of rotulos.filter((x) => x.tipo === 'texto')) poner(r.ini, 'tick');
    for (const t of transiciones) poner(t.t - 0.05, t.tipo === 'flash' ? 'swoosh' : 'whoosh');
    let n = 0;
    for (const g of zoomsPlan) if (g.escala >= 1.12 && n++ % 2 === 0) poner(g.t, n % 4 === 1 ? 'thump' : 'whoosh');
    // receta: sonidos pedidos por momento
    for (const ev of receta?.sfx?.eventos ?? []) {
      const s = ev.sonido;
      if (ev.t != null) poner(Number(ev.t), s, ratio, 0.3);
      else if (ev.momento === 'cortes') cortesVis.forEach((t) => poner(t, s));
      else if (ev.momento === 'zooms') zoomsPlan.forEach((g) => poner(g.t, s));
    }
    efectos.sort((a, b) => a.t - b.t);
  }

  // ---------- retención ----------
  const cambios = [...new Set([...fijos, ...zoomsPlan.map((g) => g.t)].map(r3))].sort((a, b) => a - b);
  const primero = cambios[0] ?? null;
  let maxHueco = 0;
  if (primero != null) {
    for (let i = 0; i < cambios.length && cambios[i] < ventana; i++) {
      const sig = Math.min(cambios[i + 1] ?? D, ventana);
      maxHueco = Math.max(maxHueco, sig - cambios[i]);
    }
  }
  const retencion = {
    primer_cambio: primero, max_hueco_primeros_5s: r3(maxHueco), ventana: r3(ventana),
    ok: primero != null && primero <= RETENCION.primerCambio && maxHueco <= RETENCION.hueco + 1e-6,
  };
  const cpsVisibles = r3(visibles().length / D);
  if (cpsObjetivo && cpsVisibles > 1.2 * cpsObjetivo) {
    avisos.push(`Con estas pausas sale más rápido que el original (${cpsVisibles} cortes/s frente a ${cpsObjetivo}): sube --umbral (p. ej. 0.6) para quitar menos pausas.`);
  }

  const conCapas = tramos.some((x) => x.capa !== 'cara') || !!gg;
  const resumenCapas = conCapas ? {
    tramos: tramos.map((x) => ({
      capa: x.capa, ini: r3(x.ini), fin: r3(x.fin), partes: x.partes ?? [],
      ...(x.pedida ? { pedida: x.pedida } : {}), ...(x.pedidas ? { pedidas: x.pedidas } : {}),
      ...(x.corte ? { corte: x.corte, cara: x.cara, reserva: x.reserva, banda: x.banda, proporcion: x.proporcion } : {}),
      subs: x.subs.map((s) => ({ ini: r3(s.ini), fin: r3(s.fin), ...(s.parte != null ? { parte: s.parte } : {}), ...(s.recurso?.archivo ? { recurso: s.recurso } : {}) })),
    })),
    partes: capas?.mapa?.length ? capasPorParte(capas.mapa, tramos) : [],
    sustituidas: capas?.sustituidas ?? [],
    cuenta: Object.fromEntries(['recurso', 'pantalla-partida', 'tarjeta'].map((c) => [c, r3(tramos.filter((x) => x.capa === c).reduce((s, x) => s + x.fin - x.ini, 0))])),
  } : null;

  return {
    version: 1, pieza, duracion: r3(D), fps: 30, lienzo: [ANCHO, ALTO],
    estilo: est, letra, colores: { ...colores, ...(tarjetas.length ? { tarjeta: coloresTj } : {}) },
    cara: { ...caraPx, reserva: caraReserva, ojos }, zonas: { ...ZONAS, y_min: Y_MIN, y_max: Y_MAX, x_max: X_MAX },
    ...(resumenCapas ? { capas: resumenCapas } : {}), tarjetas,
    cortes: cortes.map(r3), transiciones, zooms: zoomsPlan,
    subtitulos: { activos: conSubs, animacion: est.animacion, banda, golpes },
    ritmo: { cambios_por_segundo: r3(cambios.length / D), cortes_por_segundo: cpsVisibles, objetivo: cpsObjetivo, dentro_20: cpsObjetivo ? Math.abs(cpsVisibles - cpsObjetivo) <= 0.2 * cpsObjetivo : null },
    rotulos, sfx: efectos, musica, cambios, retencion, avisos,
  };
}
