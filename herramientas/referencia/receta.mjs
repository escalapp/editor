import '../comun/arranque.mjs';
// receta.mjs — la receta de «hazme uno como este» (D4): lo que se copia del FORMATO del reel de referencia.
//
//   medir <carpeta-de-la-referencia> [--salida receta.json]
//       Rellena lo MEDIBLE desde partes.json y palabras.json: duración, partes (y su papel), cortes por segundo,
//       silencio máximo, qué pasa en 0-2 s, estructura gancho/desarrollo/CTA por tiempos y lo que se dice en cada
//       tramo. Escribe <carpeta>/receta.json y dice qué falta: lo visual lo completa Claude mirando las hojas, también
//       las CAPAS de cada parte (partes[].capa: cara / recurso / pantalla-partida / tarjeta) y el gancho grande.
//   capas <receta.json> "1:cara 2:recurso 3-4:cara 12-41:partida 42:tarjeta *:cara"
//       Atajo para poner la capa de muchas partes a la vez (números de contact-sheet.jpg). «*:cara» = las que falten.
//   validar <receta.json> [--parcial]
//       Contra receta.schema.json + que esté completa (D4) + que no copie textos literales del reel ajeno (D6).
//       --parcial = solo el esquema (para revisar a medias). Sale con código 1 si hay errores.
//   comparar <receta.json> <carpeta-de-la-pieza | video.mp4>
//       El vídeo montado frente a la receta: cortes por segundo (mismo detector y umbral que el original, ±20 %),
//       estructura (gancho y CTA en su sitio), estilo de subtítulos (posición, mayúsculas, palabras por golpe), capas
//       visuales (gancho grande, recursos, pantalla partida, tarjetas en sus partes, ±1 parte) y QA.
//       Sale con código 1 si algo no cumple.
import fs from 'node:fs';
import path from 'node:path';
import { argumentos, leerJson, escribirJson, r3, RAIZ_PLUGIN } from '../montaje/util.mjs';
import { normal } from '../montaje/cortar.mjs';
import { medirRitmo } from './analisis.mjs';
import { capaDe, CAPAS } from '../montaje/capas.mjs';

export const ESQUEMA = path.join(RAIZ_PLUGIN, 'herramientas', 'montaje', 'receta.schema.json');
const ALTO = 1920;
const r2 = (n) => Math.round(n * 100) / 100;
const recorta = (t, n = 220) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

// Llamadas a la acción típicas (español e inglés): comenta, sígueme, link en la bio, te lo mando…
const RE_CTA = /\b(coment[aáe]n?|comentad|escr[ií]beme|escribe|m[aá]ndame|s[ií]gueme|s[ií]guenos|suscr[ií]bete|link|enlace|bio|privado|dm|md|guarda(lo|la)?|comparte(lo)?|desc[aá]rga(lo|te)?|ap[uú]ntate|reserva|pincha|clic|click|te\s+lo\s+(env[ií]o|mando|paso)|comment|follow|subscribe|save\s+this|share\s+this)\b/i;

// ---------- frases de la transcripción ----------
function frases(palabras) {
  const out = [];
  let act = [];
  const cerrar = () => { if (act.length) out.push({ inicio: act[0].start, fin: act.at(-1).end, texto: act.map((w) => w.word).join(' ') }); act = []; };
  palabras.forEach((w, i) => {
    if (act.length && w.start - act.at(-1).end >= 0.6) cerrar();
    act.push(w);
    if (/[.?!…]["»”)]*$/u.test(w.word) || i === palabras.length - 1) cerrar();
  });
  return out;
}
const dicho = (palabras, a, b) => palabras.filter((w) => w.start >= a - 0.05 && w.start < b).map((w) => w.word).join(' ').trim();
const percentil = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };

// ---------- medir ----------
export function medir(carpeta) {
  const pj = path.join(carpeta, 'partes.json');
  if (!fs.existsSync(pj)) throw new Error(`SIN_PARTES: no hay partes.json en ${carpeta}. Lanza antes descomponer.mjs.`);
  const p = leerJson(pj);
  const palabras = p.palabras ? leerJson(path.join(carpeta, p.palabras), []) : [];
  const origen = leerJson(path.join(carpeta, 'origen.json'), {});
  const textoPost = fs.existsSync(path.join(carpeta, 'texto-del-post.txt')) ? fs.readFileSync(path.join(carpeta, 'texto-del-post.txt'), 'utf8').trim() : '';
  const D = p.duracion;
  const cortes = p.partes.slice(1).map((x) => x.inicio);
  const fr = frases(palabras);

  // gancho: fin de la primera frase (si llega antes de 4 s); si no, el primer plano; si no, 2 s
  const primera = fr[0];
  let g = primera && primera.fin <= 4 ? primera.fin : p.partes[0].fin >= 1 && p.partes[0].fin <= 4 ? p.partes[0].fin : 2;
  g = Math.min(4, Math.max(1, g));
  // CTA: la primera frase con pinta de llamada a la acción en el último 40 %
  const ctaFrase = fr.find((f) => f.inicio >= 0.6 * D && RE_CTA.test(f.texto));
  const c = ctaFrase ? Math.max(g + 0.5, ctaFrase.inicio) : null;
  const ctaEnPie = !ctaFrase && RE_CTA.test(textoPost);

  const estructura = [
    { rol: 'gancho', desde: 0, hasta: r3(g / D), segundos: [0, r2(g)], dice: recorta(dicho(palabras, 0, g)) },
    { rol: 'desarrollo', desde: r3(g / D), hasta: r3((c ?? D) / D), segundos: [r2(g), r2(c ?? D)], dice: recorta(dicho(palabras, g, c ?? D)) },
    ...(c != null ? [{ rol: 'cta', desde: r3(c / D), hasta: 1, segundos: [r2(c), r2(D)], dice: recorta(dicho(palabras, c, D)) }] : []),
  ];
  const rolDe = (t) => (t < g ? 'gancho' : c != null && t >= c ? 'cta' : 'desarrollo');
  const huecos = [];
  for (let i = 1; i < palabras.length; i++) {
    const h = palabras[i].start - palabras[i - 1].end;
    if (h > 0.05 && h < 2) huecos.push(h);
  }
  const p90 = percentil(huecos, 0.9);
  let silencioMax = p90 == null ? null : Math.min(0.8, Math.max(0.25, Math.round(p90 * 20) / 20));
  // formato de pocos cortes (< 0,5/s): el original habla seguido; quitar todas las pausas cortas del cliente
  // metería más cortes que el original. Se dejan las pausas de hasta 0,6 s.
  if (cortes.length / D < 0.5) silencioMax = Math.max(silencioMax ?? 0, 0.6);

  const receta = {
    version: 1,
    referencia: {
      origen: ['instagram', 'tiktok', 'youtube'].includes(origen.origen) ? origen.origen : 'archivo',
      ...(/^https?:/i.test(origen.entrada ?? '') ? { enlace: origen.entrada } : { archivo: path.basename(p.video) }),
      carpeta,
    },
    duracion_total: r3(D),
    partes: p.partes.map((x) => ({ inicio: x.inicio, fin: x.fin, duracion: x.dura, rol: rolDe(x.inicio + x.dura / 2), corte: x.corte, nota: recorta(x.dice ?? '', 120), capa: null })),
    ritmo: {
      cortes_por_segundo: r3(Math.max(0.05, cortes.length / D)),
      duracion_media_plano: r3(D / p.partes.length),
      ...(silencioMax != null ? { silencio_max: silencioMax } : {}),
      cortes: cortes.length, cortes_plano: p.cortes_plano ?? null, cortes_salto: p.cortes_salto ?? null,
      umbral_deteccion: p.umbral,
    },
    gancho: {
      segundos: r2(g),
      dice_0_2: dicho(palabras, 0, 2),
      cortes_0_2: cortes.filter((t) => t <= 2).length,
      primer_corte: cortes[0] ?? null,
    },
    gancho_grande: null,
    estructura,
    subtitulos: {},
    cta: ctaFrase ? { dice: recorta(ctaFrase.texto, 160) } : ctaEnPie ? { dice: null, nota: 'la llamada a la acción solo está en el pie del post' } : { dice: null, nota: 'el original no pide nada al final' },
  };
  return { receta, falta: queFalta(receta) };
}

// Al volver a medir, lo que ya completó Claude (lo visual y los textos del cliente) se conserva.
const VISUAL = ['subtitulos', 'zooms', 'transiciones', 'texto_pantalla', 'broll', 'sfx', 'musica', 'estilo_base', 'pantalla_partida'];
const DE_PARTE = ['capa', 'recurso', 'busqueda', 'ia', 'proporcion', 'tarjeta'];
export function conservar(receta, previa) {
  for (const k of VISUAL) if (previa?.[k] !== undefined && !(k === 'subtitulos' && !Object.keys(previa[k]).length)) receta[k] = previa[k];
  if (previa?.gancho_grande !== undefined && previa.gancho_grande !== null) receta.gancho_grande = previa.gancho_grande;
  // capas de cada parte: se conservan si la parte es la misma (mismo inicio)
  for (const parte of receta.partes ?? []) {
    const vieja = (previa?.partes ?? []).find((x) => Math.abs(x.inicio - parte.inicio) < 0.05);
    if (vieja) for (const k of DE_PARTE) if (vieja[k] !== undefined && vieja[k] !== null) parte[k] = vieja[k];
  }
  for (const k of ['descripcion', 'texto_pantalla']) if (previa?.gancho?.[k] !== undefined) receta.gancho[k] = previa.gancho[k];
  for (const k of ['texto', 'descripcion']) if (previa?.cta?.[k] !== undefined) receta.cta[k] = previa.cta[k];
  // un tramo de CTA que puso Claude a mano (CTA solo visual) se mantiene si la voz no la tiene
  const ctaPrevia = (previa?.estructura ?? []).find((x) => x.rol === 'cta');
  if (ctaPrevia && !receta.estructura.some((x) => x.rol === 'cta')) {
    const ultimo = receta.estructura.at(-1);
    if (ctaPrevia.desde > ultimo.desde) {
      ultimo.hasta = ctaPrevia.desde;
      if (Array.isArray(ultimo.segundos)) ultimo.segundos[1] = r2(ctaPrevia.desde * receta.duracion_total);
      receta.estructura.push(ctaPrevia);
      for (const p of receta.partes) if (p.inicio + p.duracion / 2 >= ctaPrevia.desde * receta.duracion_total) p.rol = 'cta';
    }
  }
  return receta;
}

// ---------- completo (D4): lo visual que tiene que poner Claude ----------
const PISTAS = {
  'subtitulos.visibles': 'estilo.jpg: ¿hay subtítulos? true/false',
  'subtitulos.posicion': 'estilo.jpg: arriba / centro / abajo (dónde cae el texto en el alto del vídeo)',
  'subtitulos.tamano': 'estilo.jpg: pequeno / mediano / grande / enorme (o px a 1080 de ancho)',
  'subtitulos.mayusculas': 'estilo.jpg: true si va TODO EN MAYÚSCULAS',
  'subtitulos.palabras_por_golpe': 'estilo.jpg: cuántas palabras salen a la vez como mucho (1-6)',
  'subtitulos.palabra_activa': 'estilo.jpg: color / fondo / subrayado / escala / ninguna',
  'subtitulos.color': 'acento / secundario / #RRGGBB (por defecto «acento»: la marca del cliente)',
  'gancho.descripcion': 'contact-sheet.jpg (parte 1) + gancho.dice_0_2: qué hace en 0-2 s, en una frase',
  'zooms.activos': 'ritmo.jpg: ¿hay golpes de zoom? true/false (y intensidad suave/media/fuerte)',
  'transiciones.tipo': 'contact-sheet.jpg: corte / flash / barrido / zoom-golpe',
  texto_pantalla: 'rótulos YA ESCRITOS para el cliente con «palabra» o «t» (puede ser [])',
  'broll.tipo': 'contact-sheet.jpg: ninguno / pantalla / producto / stock / gráfico…',
  sfx: 'objeto: { volumen 0.3-0.5, eventos: [...] } (puede ir vacío: {})',
  'musica.ambiente': 'el AMBIENTE en palabras (la música del original nunca se copia)',
  'cta.descripcion': 'cómo pide la acción el original (rótulo, pastilla, palabra a comentar…)',
  gancho_grande: 'contact-sheet.jpg parte 1: ¿texto GIGANTE en 0-1,5 s? { "texto": "…con palabras del CLIENTE, *acento*…", "segundos": 1.2 } o false',
};
// «2-4, 7, 12-41»
const rangos = (ns) => {
  const out = [];
  for (let i = 0; i < ns.length; i++) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    out.push(j > i ? `${ns[i]}-${ns[j]}` : `${ns[i]}`);
    i = j;
  }
  return out.join(', ');
};
const valorEn = (o, ruta) => ruta.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
export function queFalta(receta) {
  const sinSubs = receta.subtitulos?.visibles === false;
  const falta = Object.keys(PISTAS)
    .filter((k) => !(sinSubs && k.startsWith('subtitulos.') && k !== 'subtitulos.visibles'))
    .filter((k) => !(k === 'gancho_grande' && !(receta.partes ?? []).length))
    .filter((k) => { const v = valorEn(receta, k); return v === undefined || v === null || v === ''; })
    .map((k) => ({ campo: k, como: PISTAS[k] }));
  // capas: qué se ve en cada parte (si la receta tiene partes)
  const sinCapa = (receta.partes ?? []).map((x, i) => (capaDe(x.capa) ? null : i + 1)).filter(Boolean);
  if (sinCapa.length) {
    falta.push({ campo: 'partes[].capa', como: `contact-sheet.jpg: qué se ve en cada parte (cara / recurso / pantalla-partida / tarjeta). Faltan las partes ${rangos(sinCapa)}. Atajo: receta.mjs capas <receta> "1:cara 2:recurso 12-41:partida *:cara"` });
  }
  // una tarjeta pedida necesita su texto (o cifra, o lista) del cliente
  const sinTexto = (receta.partes ?? []).map((x, i) => (capaDe(x.capa) === 'tarjeta' && !(x.tarjeta?.texto || Number.isFinite(Number(x.tarjeta?.valor)) || x.tarjeta?.items?.length) && !(i > 0 && capaDe(receta.partes[i - 1].capa) === 'tarjeta') ? i + 1 : null)).filter(Boolean);
  if (sinTexto.length) falta.push({ campo: 'partes[].tarjeta', como: `la tarjeta de las partes ${rangos(sinTexto)} necesita { "tipo": "frase", "texto": "…" } (o numero con "valor", o lista con "items"), con palabras del CLIENTE` });
  return falta;
}

// «1:cara 2:recurso 3-4:cara 12-41:partida *:cara» → pone la capa de esas partes (números de contact-sheet.jpg)
export function ponerCapas(receta, orden) {
  const partes = receta.partes ?? [];
  const errores = [];
  let resto = null;
  for (const trozo of String(orden).split(/[\s,;]+/).filter(Boolean)) {
    const m = trozo.match(/^(\*|\d+)(?:-(\d+))?:(.+)$/);
    const capa = m ? capaDe(m[3]) : null;
    if (!m || !capa) { errores.push(`«${trozo}» no se entiende (formato 3-5:recurso; capas: ${CAPAS.join(', ')})`); continue; }
    if (m[1] === '*') { resto = capa; continue; }
    const a = Number(m[1]); const b = Number(m[2] ?? m[1]);
    if (a < 1 || b > partes.length || b < a) { errores.push(`«${trozo}»: hay ${partes.length} partes`); continue; }
    for (let i = a; i <= b; i++) partes[i - 1].capa = capa;
  }
  if (resto) for (const x of partes) if (!capaDe(x.capa)) x.capa = resto;
  const cuenta = Object.fromEntries(CAPAS.map((c) => [c, partes.filter((x) => capaDe(x.capa) === c).length]));
  return { errores, cuenta, sin_capa: partes.map((x, i) => (capaDe(x.capa) ? null : i + 1)).filter(Boolean) };
}

// ---------- esquema (subconjunto de JSON Schema que usa receta.schema.json; sin npm) ----------
const tipoDe = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
function validarEsquema(v, e, ruta, errores) {
  const donde = ruta || '(receta)';
  if (e.const !== undefined && v !== e.const) errores.push(`${donde}: tiene que ser ${JSON.stringify(e.const)}`);
  if (e.enum && !e.enum.includes(v)) errores.push(`${donde}: «${v}» no vale; opciones: ${e.enum.join(', ')}`);
  if (e.oneOf) {
    const valen = e.oneOf.filter((s) => { const x = []; validarEsquema(v, s, ruta, x); return !x.length; }).length;
    if (valen !== 1) errores.push(`${donde}: valor no válido (${JSON.stringify(v)})`);
  }
  if (e.type) {
    const tipos = [].concat(e.type);
    const t = tipoDe(v);
    const ok = tipos.some((x) => x === t || (x === 'integer' && t === 'number' && Number.isInteger(v)) || (x === 'number' && t === 'number'));
    if (!ok) { errores.push(`${donde}: tiene que ser ${tipos.join(' o ')} (es ${t})`); return; }
  }
  if (typeof v === 'number') {
    if (e.minimum != null && v < e.minimum) errores.push(`${donde}: ${v} es menor que ${e.minimum}`);
    if (e.maximum != null && v > e.maximum) errores.push(`${donde}: ${v} es mayor que ${e.maximum}`);
  }
  if (tipoDe(v) === 'object') {
    for (const k of e.required ?? []) if (v[k] === undefined) errores.push(`${ruta ? `${ruta}.` : ''}${k}: falta`);
    for (const [k, s] of Object.entries(e.properties ?? {})) if (v[k] !== undefined) validarEsquema(v[k], s, ruta ? `${ruta}.${k}` : k, errores);
    if (e.additionalProperties === false) for (const k of Object.keys(v)) if (!(k in (e.properties ?? {}))) errores.push(`${ruta}.${k}: no se admite`);
  }
  if (Array.isArray(v)) {
    if (e.minItems != null && v.length < e.minItems) errores.push(`${donde}: necesita al menos ${e.minItems}`);
    if (e.items) v.forEach((x, i) => validarEsquema(x, e.items, `${ruta}[${i}]`, errores));
  }
}

// 4 palabras seguidas del rótulo que están tal cual en la voz o en el pie del original = copia literal (D6)
function copiaLiteral(texto, original) {
  const a = String(texto).replace(/\*/g, '').split(/\s+/).map(normal).filter(Boolean);
  const b = ` ${String(original).split(/\s+/).map(normal).filter(Boolean).join(' ')} `;
  for (let i = 0; i + 4 <= a.length; i++) if (b.includes(` ${a.slice(i, i + 4).join(' ')} `)) return a.slice(i, i + 4).join(' ');
  return null;
}

export function validar(receta, { parcial = false } = {}) {
  const errores = [];
  const avisos = [];
  validarEsquema(receta, leerJson(ESQUEMA), '', errores);
  const est = receta.estructura ?? [];
  est.forEach((x, i) => {
    if (x.hasta <= x.desde) errores.push(`estructura[${i}]: «hasta» tiene que ser mayor que «desde»`);
    if (i && Math.abs(x.desde - est[i - 1].hasta) > 0.02) avisos.push(`estructura[${i}]: no empieza donde acaba el tramo anterior`);
  });
  if (est.length && est[0].rol !== 'gancho') avisos.push('estructura: lo normal es empezar por el gancho');
  for (const [i, x] of (receta.partes ?? []).entries()) if (x.fin <= x.inicio) errores.push(`partes[${i}]: «fin» tiene que ser mayor que «inicio»`);
  if (receta.musica?.archivo) errores.push('musica.archivo: la música del reel ajeno nunca se copia (solo su ambiente)');
  if (!parcial) {
    for (const f of queFalta(receta)) errores.push(`${f.campo}: falta (${f.como})`);
    const carpeta = receta.referencia?.carpeta;
    if (carpeta && fs.existsSync(carpeta)) {
      const leer = (n) => (fs.existsSync(path.join(carpeta, n)) ? fs.readFileSync(path.join(carpeta, n), 'utf8') : '');
      const original = `${leer('transcripcion.txt')} ${leer('texto-del-post.txt')}`;
      const textos = [
        ['gancho.texto_pantalla', receta.gancho?.texto_pantalla], ['gancho_grande.texto', receta.gancho_grande?.texto],
        ...(receta.texto_pantalla ?? []).map((t, i) => [`texto_pantalla[${i}]`, t.texto]),
        ...(receta.partes ?? []).flatMap((x, i) => [x.tarjeta?.texto, x.tarjeta?.etiqueta, ...(x.tarjeta?.items ?? [])].map((v) => [`partes[${i}].tarjeta`, v])),
      ];
      for (const [donde, t] of textos) {
        const c = t ? copiaLiteral(t, original) : null;
        if (c) errores.push(`${donde}: copia literal del reel ajeno («${c}…»). Escríbelo con las palabras del cliente.`);
      }
    } else avisos.push('No encuentro la carpeta de la referencia: no he podido comprobar que no copie textos literales.');
  }
  return { ok: !errores.length, errores, avisos };
}

// ---------- comparar el montado con la receta ----------
const activaDe = (estilo) => (estilo.activa === false ? 'ninguna' : { barra: 'fondo', subrayado: 'subrayado', suave: 'escala' }[estilo.animacion] ?? 'color');
const zonaDe = (y) => (y < 0.42 * ALTO ? 'arriba' : y > 0.6 * ALTO ? 'abajo' : 'centro');

export function comparar(receta, destino) {
  const esCarpeta = fs.statSync(destino).isDirectory();
  const dir = esCarpeta ? destino : path.dirname(destino);
  const video = esCarpeta ? path.join(dir, 'video.mp4') : destino;
  if (!fs.existsSync(video)) throw new Error(`NO_EXISTE: ${video}`);
  const montaje = leerJson(path.join(dir, 'montaje.json'), null);
  const qa = leerJson(path.join(dir, 'qa.json'), null);
  const checks = [];
  const add = (nombre, ok, detalle, pista = null) => checks.push({ nombre, ok, detalle, ...(ok || !pista ? {} : { pista }) });
  const sinHueco = (montaje?.avisos ?? []).some((a) => /hueco libre/.test(a));
  const pistaHueco = 'no cupo sin tapar la cara: ajusta --cara a la cara de verdad (de la frente a la barbilla, sin el pelo)';

  // 1) ritmo: mismo detector y mismo umbral que el original
  const objetivo = receta.ritmo.cortes_por_segundo;
  const m = medirRitmo(video, { umbral: receta.ritmo.umbral_deteccion ?? null });
  const dif = (m.cortes_por_segundo - objetivo) / objetivo;
  add('cortes por segundo (±20 %)', Math.abs(dif) <= 0.2,
    `original ${objetivo} · montado ${m.cortes_por_segundo} (${m.cortes.length} cortes en ${m.duracion} s; ${dif >= 0 ? '+' : ''}${Math.round(dif * 100)} %)`,
    dif > 0 ? 'va más rápido que el original: sube --umbral (p. ej. 0.6) para quitar menos pausas, o desactiva zooms en la receta'
      : 'va más lento: sube ritmo.cortes_por_segundo un 10-20 % en la receta (más golpes de zoom) y relanza con --rehacer plan');

  // 2) estructura: gancho y CTA donde dice la receta (escalado a la duración del montado)
  if (montaje) {
    const D = montaje.duracion;
    const tol = Math.max(1, 0.05 * D);
    const tramo = (rol) => (receta.estructura ?? []).find((x) => x.rol === rol);
    const g = tramo('gancho');
    const rg = montaje.rotulos.find((r) => r.tipo === 'gancho');
    const rgg = montaje.rotulos.find((r) => r.tipo === 'gancho-grande');
    if (receta.gancho_grande?.texto) {
      const seg = Number(receta.gancho_grande.segundos) || 1.5;
      add('capas: gancho grande', !!rgg && rgg.ini <= 0.1 && Math.abs(rgg.fin - seg) <= 0.5, rgg ? `texto gigante 0-${rgg.fin} s a ${rgg.tam} px (receta 0-${seg} s)` : 'no hay gancho grande', sinHueco ? pistaHueco : 'pon gancho_grande.texto en la receta');
    } else if (g && receta.gancho?.texto_pantalla) {
      const esperado = Math.min(4, Math.max(1.2, g.hasta * D));
      add('estructura: gancho', !!rg && Math.abs(rg.fin - esperado) <= tol, rg ? `rótulo de gancho 0-${rg.fin} s (receta ${r2(esperado)} s)` : 'no hay rótulo de gancho', sinHueco ? pistaHueco : 'pon gancho.texto_pantalla en la receta o --gancho');
    } else add('estructura: gancho', true, g ? `gancho hablado 0-${r2(g.hasta * D)} s (el original no lleva rótulo de gancho)` : 'sin gancho en la receta');
    // capas visuales: cada parte de la receta con recurso, pantalla partida o tarjeta la tiene en el montado (el plan
    // reparte por partes, así que ±1 parte); sin recursos, una sustitución (recurso → tarjeta, partida → cara) cuenta
    // como hecha pero se dice
    const partes = montaje.capas?.partes ?? [];
    for (const capa of ['recurso', 'pantalla-partida', 'tarjeta']) {
      const pedidas = (receta.partes ?? []).map((x, i) => ({ n: i + 1, capa: capaDe(x.capa) })).filter((x) => x.capa === capa);
      if (!pedidas.length) continue;
      const bien = []; const sust = []; const mal = [];
      for (const q of pedidas) {
        const reales = partes.filter((x) => Math.abs(x.n - q.n) <= 1).map((x) => x.real);
        const esta = partes.find((x) => x.n === q.n);
        if (reales.includes(capa)) bien.push(q.n);
        else if (esta?.sustituida) sust.push(q.n);
        else mal.push(q.n);
      }
      add(`capas: ${capa}`, !mal.length, `${bien.length} de ${pedidas.length} partes con ${capa}${sust.length ? ` · ${sust.length} sin recursos (${capa === 'recurso' ? 'tarjeta' : 'cara'} en su lugar)` : ''}${mal.length ? ` · faltan en las partes ${mal.join(', ')}` : ''}`,
        partes.length ? 'mira los avisos del montaje (cara demasiado grande para la pantalla partida, recursos que no se leen)' : 'el montaje no lleva capas: relanza montar con --receta y --rehacer plan');
    }
    const c = tramo('cta');
    const rc = montaje.rotulos.find((r) => r.tipo === 'cta');
    if (c) add('estructura: CTA', !!rc && Math.abs(rc.ini - c.desde * D) <= tol, rc ? `CTA desde ${rc.ini} s (receta ${r2(c.desde * D)} s)` : 'no hay rótulo de CTA', sinHueco ? pistaHueco : 'la CTA sale de la marca: pon cta.texto en la receta o --cta');
    else add('estructura: CTA', !rc, rc ? `el montado lleva CTA (${rc.ini} s) y el original no` : 'sin CTA, como el original', 'relanza con --sin-cta, o dile al cliente que la dejas a propósito');

    // 3) estilo de subtítulos
    const s = receta.subtitulos ?? {};
    const st = montaje.subtitulos;
    if (s.visibles === false) add('subtítulos', !st.activos, st.activos ? 'el montado lleva subtítulos y el original no' : 'sin subtítulos, como el original');
    else if (!st.activos) add('subtítulos', false, 'el montado no lleva subtítulos', 'revisa que haya voz y que no se pasó --sin-subtitulos');
    else {
      const golpes = st.golpes.map((x) => x.palabras.length);
      const maxG = Math.max(...golpes);
      const media = golpes.reduce((a, b) => a + b, 0) / golpes.length;
      if (s.posicion) add('subtítulos: posición', zonaDe(st.banda.centro) === s.posicion, `${zonaDe(st.banda.centro)} (y ${st.banda.centro} de ${ALTO}); receta ${s.posicion}`, 'la cara no deja sitio: corrige --cara o elige otra posición');
      if (typeof s.mayusculas === 'boolean') add('subtítulos: mayúsculas', !!montaje.estilo.mayus === s.mayusculas, `${montaje.estilo.mayus ? 'sí' : 'no'}; receta ${s.mayusculas ? 'sí' : 'no'}`);
      if (s.palabras_por_golpe) add('subtítulos: palabras por golpe', montaje.estilo.palabras === s.palabras_por_golpe && maxG <= s.palabras_por_golpe, `máx. ${maxG}, media ${r2(media)}; receta ${s.palabras_por_golpe}`);
      if (s.palabra_activa) add('subtítulos: palabra activa', activaDe(montaje.estilo) === s.palabra_activa, `${activaDe(montaje.estilo)} (animación ${montaje.estilo.animacion}); receta ${s.palabra_activa}`);
    }
  } else add('montaje.json', false, 'no encuentro montaje.json junto al vídeo', 'compara la carpeta trabajo/<pieza>');

  // 4) QA
  add('QA', qa?.resultado === 'PASS', qa ? qa.resultado : 'sin qa.json', 'mira qa.json: lo que falla y vuelve a lanzar montar');
  return { resultado: checks.every((x) => x.ok) ? 'PASS' : 'FAIL', checks, ritmo_medido: { cortes: m.cortes.length, planos: m.planos, saltos: m.saltos, umbral: m.umbral } };
}

// ---------- línea de órdenes ----------
if (process.argv[1] && /receta\.mjs$/.test(process.argv[1])) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['salida']);
  const [orden, a, b] = sueltos;
  try {
    if (orden === 'medir' && a) {
      const { receta } = medir(path.resolve(a));
      const salida = path.resolve(opciones.salida ?? path.join(a, 'receta.json'));
      conservar(receta, leerJson(salida, null));
      const falta = queFalta(receta);
      escribirJson(salida, receta);
      console.log(JSON.stringify({
        receta: salida, duracion: receta.duracion_total, partes: receta.partes.length, cortes_por_segundo: receta.ritmo.cortes_por_segundo,
        estructura: receta.estructura.map((x) => `${x.rol} ${x.segundos[0]}-${x.segundos[1]} s`), completar: falta,
      }, null, 2));
    } else if (orden === 'capas' && a && b) {
      const ruta = path.resolve(a);
      const receta = leerJson(ruta);
      const r = ponerCapas(receta, b);
      if (!r.errores.length) escribirJson(ruta, receta);
      console.log(JSON.stringify({ receta: ruta, ...r, completar: queFalta(receta).filter((f) => f.campo.startsWith('partes')) }, null, 2));
      if (r.errores.length) process.exitCode = 1;
    } else if (orden === 'validar' && a) {
      const r = validar(leerJson(path.resolve(a)), { parcial: !!opciones.parcial });
      console.log(JSON.stringify(r, null, 2));
      if (!r.ok) process.exitCode = 1;
    } else if (orden === 'comparar' && a && b) {
      const r = comparar(leerJson(path.resolve(a)), path.resolve(b));
      console.log(JSON.stringify(r, null, 2));
      if (r.resultado !== 'PASS') process.exitCode = 1;
    } else {
      console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
