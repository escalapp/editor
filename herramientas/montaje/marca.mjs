// marca.mjs — lee marca/marca.json del cliente (B2) y lo deja listo para las plantillas: colores con contraste,
// letra incluida, llamada a la acción, tono, idioma y logo. Si falta algo, valores neutros (el código no lleva marca fija).
// Formato esperado (lo escribe «empezar»; ver plantillas/marca.ejemplo.json):
//   { "version": 1, "nombre": "...", "colores": {"principal","secundario","acento"|null} (o una lista de #hex),
//     "fuente": "Montserrat|Inter|Poppins|Anton|Bebas Neue", "tono": "cercano|serio|enérgico",
//     "cta": "Comenta PLAN", "idioma": "es", "logo": "logo.png" | null, "sin_logo": true }
import fs from 'node:fs';
import path from 'node:path';
import { MARCA_JSON, CARPETAS } from '../comun/rutas.mjs';
import { fuenteIncluida } from '../../plantillas/fuentes.mjs';

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
export function hexNormal(h) {
  if (!h || !HEX.test(String(h).trim())) return null;
  let s = String(h).trim().replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  return `#${s.toUpperCase()}`;
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function luminancia(h) {
  const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
export const sobre = (fondo) => (contraste(fondo, '#FFFFFF') >= contraste(fondo, '#111111') ? '#FFFFFF' : '#111111');
export function rgba(h, a) { const [r, g, b] = rgb(h); return `rgba(${r},${g},${b},${a})`; }

export const NEUTRA = { nombre: '', colores: ['#FFD23F', '#2D6CDF', '#111111'], fuente: 'Montserrat', tono: 'cercano', cta: '', idioma: 'es' };

export function leerMarca(ruta = MARCA_JSON) {
  let m = {};
  let existe = false;
  if (fs.existsSync(ruta)) {
    try { m = JSON.parse(fs.readFileSync(ruta, 'utf8').replace(/^﻿/, '')); existe = true; } catch { m = {}; }
  }
  const lista = Array.isArray(m.colores) ? m.colores
    // formato de «empezar» (v1): {principal, secundario, acento|null}. El acento, si lo hay, es el color que resalta.
    : m.colores && typeof m.colores === 'object' ? [m.colores.acento, m.colores.principal, m.colores.secundario, ...Object.values(m.colores)]
      : [];
  const colores = [...new Set(lista.map(hexNormal).filter(Boolean))];
  while (colores.length < 2) colores.push(NEUTRA.colores[colores.length]);
  // acento = el color de marca con más presencia que se lea sobre vídeo: el primero que no sea casi negro ni casi blanco
  const vivo = colores.find((c) => luminancia(c) > 0.04 && luminancia(c) < 0.9) ?? colores[0];
  const otro = colores.find((c) => c !== vivo) ?? NEUTRA.colores[1];
  const oscuro = colores.find((c) => luminancia(c) < 0.03) ?? '#111111';
  const fuente = fuenteIncluida(m.fuente ?? m.letra ?? m.tipografia) ?? null;
  let logo = null;
  if (m.logo) {
    const p = path.isAbsolute(m.logo) ? m.logo : path.join(path.dirname(ruta), m.logo);
    if (fs.existsSync(p)) logo = p;
  }
  if (!logo && fs.existsSync(CARPETAS.marca)) {
    const f = fs.readdirSync(CARPETAS.marca).find((x) => /^logo\.(png|jpe?g|webp|svg)$/i.test(x));
    if (f) logo = path.join(CARPETAS.marca, f);
  }
  return {
    existe,
    nombre: String(m.nombre ?? m.negocio ?? '').trim(),
    colores,
    acento: vivo,
    sobreAcento: sobre(vivo),
    secundario: otro,
    sobreSecundario: sobre(otro),
    oscuro,
    claro: '#FFFFFF',
    fuente, // null = la elige el estilo
    tono: ['cercano', 'serio', 'enérgico', 'energico'].includes(String(m.tono ?? '').toLowerCase()) ? String(m.tono).toLowerCase().replace('energico', 'enérgico') : 'cercano',
    cta: String(m.cta ?? m.llamada ?? '').trim(),
    idioma: String(m.idioma ?? 'es').slice(0, 2).toLowerCase() || 'es',
    logo,
  };
}
