// A8 · Actualizaciones automáticas del editor: así las mejoras que sube Escalapp llegan solas (H1).
// Claude Code decide si un marketplace se actualiza solo por el campo `autoUpdate` de su entrada, en este orden:
//   1) `extraKnownMarketplaces.<nombre>.autoUpdate` en settings.json;
//   2) `<nombre>.autoUpdate` en plugins/known_marketplaces.json (lo que escribe el interruptor de /plugin → Marketplaces).
// Para marketplaces de terceros viene apagado. Esta herramienta lo enciende en los de Escalapp (escalapp y
// escalapp-editor-pruebas) que YA existan: no crea entradas ni archivos, no toca nada más y guarda una copia
// de cada archivo antes de cambiarlo (<archivo>.copia-escalapp-<fecha>).
// Carpeta de configuración: CLAUDE_CONFIG_DIR o ~/.claude. known_marketplaces.json: CLAUDE_CODE_PLUGIN_CACHE_DIR o <config>/plugins.
// Uso:
//   node herramientas/instalar/actualizaciones.mjs estado    → JSON (no cambia nada)
//   node herramientas/instalar/actualizaciones.mjs activar   → JSON (enciende y lo vuelve a leer para comprobarlo)
import os from 'node:os';
import path from 'node:path';
import { existsSync, readFileSync, writeFileSync, renameSync, copyFileSync, rmSync } from 'node:fs';
import { ocultarRuta, limpiarTexto, esPrincipal } from './entorno.mjs';

export const MARKETPLACES = ['escalapp', 'escalapp-editor-pruebas'];
// Variables que apagan toda la actualización automática de Claude Code (salvo FORCE_AUTOUPDATE_PLUGINS=1).
const APAGAN = ['DISABLE_UPDATES', 'DISABLE_AUTOUPDATER', 'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC'];

export const GUIA_A_MANO = [
  'Escribe /plugin en el chat de Claude y pulsa Intro.',
  'Pasa a la pestaña «Marketplaces» (con las flechas del teclado).',
  'Elige «escalapp» y pulsa Intro.',
  'Elige «Enable auto-update» (activar la actualización automática) y pulsa Intro.',
];

function expandir(p) {
  return p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p;
}

export function rutasConfig() {
  const config = process.env.CLAUDE_CONFIG_DIR
    ? path.resolve(expandir(process.env.CLAUDE_CONFIG_DIR))
    : path.join(os.homedir(), '.claude');
  const plugins = process.env.CLAUDE_CODE_PLUGIN_CACHE_DIR
    ? path.resolve(expandir(process.env.CLAUDE_CODE_PLUGIN_CACHE_DIR))
    : path.join(config, 'plugins');
  return { config, settings: path.join(config, 'settings.json'), known: path.join(plugins, 'known_marketplaces.json') };
}

const esObjeto = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

// Lee un JSON recordando su forma (BOM, sangría, fin de línea) para escribirlo igual.
export function leerJson(ruta) {
  if (!existsSync(ruta)) return { ruta, existe: false, datos: null };
  let texto;
  try { texto = readFileSync(ruta, 'utf8'); } catch (e) { return { ruta, existe: true, datos: null, error: `no se puede leer: ${e.message}` }; }
  const bom = texto.startsWith('﻿');
  if (bom) texto = texto.slice(1);
  let datos;
  try { datos = JSON.parse(texto); } catch (e) { return { ruta, existe: true, datos: null, error: `no es un JSON válido (${e.message}): no se toca` }; }
  if (!esObjeto(datos)) return { ruta, existe: true, datos: null, error: 'no tiene la forma esperada: no se toca' };
  const sangria = texto.match(/\n([ \t]+)"/)?.[1] ?? '  ';
  return { ruta, existe: true, datos, bom, sangria, crlf: texto.includes('\r\n'), finalNl: /\n$/.test(texto) };
}

function esperar(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Escritura atómica (temporal + renombrar) con la misma forma que tenía. Reintenta si Claude tiene el archivo abierto.
export function escribirJson(info, datos) {
  let texto = JSON.stringify(datos, null, info.sangria);
  if (info.finalNl) texto += '\n';
  if (info.crlf) texto = texto.replace(/\n/g, '\r\n');
  if (info.bom) texto = `﻿${texto}`;
  const tmp = `${info.ruta}.escalapp-tmp-${process.pid}`;
  writeFileSync(tmp, texto, 'utf8');
  let ultimo;
  for (let i = 0; i < 5; i++) {
    try { renameSync(tmp, info.ruta); return; } catch (e) { ultimo = e; esperar(200 * (i + 1)); }
  }
  rmSync(tmp, { force: true });
  throw ultimo;
}

export function sello() {
  return new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
}

function activa(valor) {
  return valor !== undefined && valor !== null && !['', '0', 'false', 'no'].includes(String(valor).trim().toLowerCase());
}

function variablesQueApagan(settings) {
  const env = esObjeto(settings?.env) ? settings.env : {};
  if (activa(process.env.FORCE_AUTOUPDATE_PLUGINS) || activa(env.FORCE_AUTOUPDATE_PLUGINS)) return [];
  return APAGAN.filter((v) => activa(process.env[v]) || activa(env[v]));
}

export function estado() {
  const r = rutasConfig();
  const known = leerJson(r.known);
  const settings = leerJson(r.settings);
  const marketplaces = [];
  for (const nombre of MARKETPLACES) {
    const k = known.datos?.[nombre];
    const s = settings.datos?.extraKnownMarketplaces?.[nombre];
    if (!esObjeto(k) && !esObjeto(s)) continue;
    const autoKnown = esObjeto(k) && typeof k.autoUpdate === 'boolean' ? k.autoUpdate : null;
    const autoSettings = esObjeto(s) && typeof s.autoUpdate === 'boolean' ? s.autoUpdate : null;
    marketplaces.push({
      nombre,
      en_known_marketplaces: esObjeto(k),
      en_settings: esObjeto(s),
      auto_known_marketplaces: autoKnown,
      auto_settings: autoSettings,
      // Manda settings.json; si no lo dice, known_marketplaces.json; si tampoco, apagado (terceros).
      activo: autoSettings ?? autoKnown ?? false,
    });
  }
  const errores = [known, settings].filter((x) => x.error).map((x) => `${path.basename(x.ruta)}: ${limpiarTexto(x.error)}`);
  const apagan = variablesQueApagan(settings.datos);
  const ok = marketplaces.length > 0 && marketplaces.every((m) => m.activo) && apagan.length === 0;
  let mensaje;
  if (ok) mensaje = 'Actualizaciones automáticas encendidas: las mejoras llegan solas al cerrar y abrir Claude.';
  else if (!marketplaces.length) mensaje = 'No encuentro el marketplace de Escalapp en esta configuración de Claude: hay que encenderlo a mano.';
  else if (apagan.length) mensaje = `Un ajuste de este ordenador (${apagan.join(', ')}) apaga todas las actualizaciones automáticas de Claude.`;
  else mensaje = 'Las actualizaciones automáticas del editor están apagadas.';
  return {
    ok,
    carpeta_config: ocultarRuta(r.config),
    archivos: {
      known_marketplaces: known.existe ? ocultarRuta(r.known) : null,
      settings: settings.existe ? ocultarRuta(r.settings) : null,
    },
    marketplaces,
    ...(apagan.length ? { apagado_por: apagan } : {}),
    ...(errores.length ? { errores } : {}),
    mensaje,
    ...(ok || apagan.length ? {} : { guia_a_mano: GUIA_A_MANO }),
  };
}

export function activar() {
  const r = rutasConfig();
  const cambios = [];
  const copias = [];
  const errores = [];
  const archivos = [
    { info: leerJson(r.known), entradas: (d) => d },
    { info: leerJson(r.settings), entradas: (d) => (esObjeto(d.extraKnownMarketplaces) ? d.extraKnownMarketplaces : null) },
  ];
  for (const { info, entradas } of archivos) {
    if (!info.existe || !info.datos) continue; // no existe (no se crea) o no se puede leer (no se toca)
    const lista = entradas(info.datos);
    if (!lista) continue;
    const aqui = [];
    for (const nombre of MARKETPLACES) {
      if (esObjeto(lista[nombre]) && lista[nombre].autoUpdate !== true) {
        lista[nombre].autoUpdate = true;
        aqui.push(nombre);
      }
    }
    if (!aqui.length) continue;
    try {
      const copia = `${info.ruta}.copia-escalapp-${sello()}`;
      copyFileSync(info.ruta, copia);
      copias.push(ocultarRuta(copia));
      escribirJson(info, info.datos);
      for (const nombre of aqui) cambios.push({ archivo: path.basename(info.ruta), marketplace: nombre });
    } catch (e) {
      errores.push(`${path.basename(info.ruta)}: ${limpiarTexto(e.message)}`);
    }
  }
  const e = estado();
  return {
    ...e,
    cambios,
    ...(copias.length ? { copias } : {}),
    ...(errores.length ? { errores: [...(e.errores || []), ...errores] } : {}),
  };
}

if (esPrincipal(import.meta.url)) {
  const orden = process.argv[2];
  if (orden !== 'estado' && orden !== 'activar') {
    console.error('uso: node actualizaciones.mjs estado|activar');
    process.exit(2);
  }
  const r = orden === 'activar' ? activar() : estado();
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 1);
}
