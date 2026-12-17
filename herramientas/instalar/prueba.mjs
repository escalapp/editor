// A7 · Prueba final de que el editor funciona en este ordenador: monta de verdad la muestra de 8 s
// (recursos/muestra/muestra.mp4: cortes de silencios, transcripción gratis, subtítulos palabra a palabra, render,
// sonido y QA) con `montar.mjs --prueba`. Solo da ok: true si la QA da PASS. No entrega nada en listos/
// ni cuenta en el historial de estilos. Siempre con el motor GRATIS: no gasta claves ni saca el audio del ordenador.
// Se rehace entera cada vez (1-2 minutos; la primera vez, más si baja el modelo de voz de whisper).
// Uso: node herramientas/instalar/prueba.mjs      → JSON con cada paso; código 0 si todo bien.
import path from 'node:path';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { CARPETAS, RAIZ_PLUGIN, crearCarpetas } from '../comun/rutas.mjs';
import { prepararEntorno, apuntarError, limpiarTexto, ocultarRuta, esPrincipal } from './entorno.mjs';
import { infoTranscripcion } from './comprobar.mjs';

const PIEZA = 'prueba-instalacion';
const DIR = path.join(CARPETAS.trabajo, PIEZA);
const MUESTRA = path.join(RAIZ_PLUGIN, 'recursos', 'muestra', 'muestra.mp4');
const MONTAR = path.join(RAIZ_PLUGIN, 'herramientas', 'montaje', 'montar.mjs');

function leer(ruta) {
  try { return JSON.parse(readFileSync(ruta, 'utf8').replace(/^﻿/, '')); } catch { return null; }
}

function paso(nombre, fn) {
  const inicio = Date.now();
  try {
    const detalle = fn();
    return { paso: nombre, ok: true, segundos: Math.round((Date.now() - inicio) / 100) / 10, ...detalle };
  } catch (e) {
    return { paso: nombre, ok: false, segundos: Math.round((Date.now() - inicio) / 100) / 10, error: limpiarTexto(e.message) };
  }
}

export function prueba() {
  prepararEntorno();
  crearCarpetas();
  rmSync(DIR, { recursive: true, force: true });
  const pasos = [];

  pasos.push(paso('motor de transcripción gratis', () => {
    const t = infoTranscripcion({ marca: null });
    if (!t.gratis_ok) throw new Error('no hay motor de transcripción gratis (whisper-cli o Parakeet): ejecuta instalar.mjs --si');
    return { motores: t.gratis };
  }));

  if (pasos[0].ok) {
    pasos.push(paso('montaje de la muestra (cortes, subtítulos y QA)', () => {
      if (!existsSync(MUESTRA)) throw new Error('falta la muestra recursos/muestra/muestra.mp4 (reinstala el plugin)');
      // La muestra habla en español: se fija el idioma aunque la marca diga otro.
      const r = spawnSync(process.execPath, [
        MONTAR, MUESTRA, '--tipo', 'hablando', '--nombre', PIEZA, '--prueba', '--idioma', 'es', '--motor', 'gratis',
      ], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26, timeout: 45 * 60 * 1000 });
      const qa = leer(path.join(DIR, 'qa.json'));
      const estado = leer(path.join(DIR, 'estado.json'));
      if (r.status !== 0 || qa?.resultado !== 'PASS') {
        const fallos = (qa?.checks || []).filter((c) => !c.ok).map((c) => `${c.nombre}: ${c.detalle}`);
        const salida = `${r.error ? r.error.message : ''} ${(r.stderr || '').trim()}`.trim();
        throw new Error(fallos.length
          ? `la QA no pasó: ${fallos.join(' · ')}`
          : `el montaje falló (código ${r.status}): ${salida.split(/\r?\n/).slice(-8).join(' | ').slice(-900) || 'sin detalle'}`);
      }
      return {
        qa: 'PASS',
        motor: estado?.pasos?.transcribir?.datos?.motor ?? null,
        estilo: estado?.estiloElegido ?? null,
        duracion: estado?.pasos?.cortar?.datos?.despues ?? null,
        video: ocultarRuta(path.join(DIR, 'video.mp4')),
        contactos: ocultarRuta(path.join(DIR, 'contactos.jpg')),
      };
    }));
  }

  const ok = pasos.every((p) => p.ok);
  if (!ok) {
    const mal = pasos.find((p) => !p.ok);
    apuntarError('prueba', mal.paso, mal.error);
  }
  return { ok, pasos, carpeta: ocultarRuta(DIR) };
}

if (esPrincipal(import.meta.url)) {
  const r = prueba();
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 1);
}
