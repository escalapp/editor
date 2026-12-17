// sfx.mjs — efectos de sonido del banco CC0 (recursos/sfx, ver LICENCIAS.md) mezclados a 0,3-0,5 del volumen de la voz (E6).
// El volumen se calcula: nivel de la voz (RMS típico al hablar) frente al pico de RMS del efecto → ganancia en dB.
import fs from 'node:fs';
import path from 'node:path';
import { RECURSOS, ffmpegAnalisis, r2 } from './util.mjs';

export const CARPETA_SFX = path.join(RECURSOS, 'sfx');
export const SONIDOS = ['pop', 'whoosh', 'thump', 'riser', 'ding', 'swoosh', 'tick'];

export function rutaSfx(nombre) {
  const p = path.join(CARPETA_SFX, `${nombre}.mp3`);
  return fs.existsSync(p) ? p : null;
}

const cache = new Map();
// Pico de RMS (ventanas de 50 ms) en dB: lo «fuerte» que se oye el efecto.
export function nivelPico(archivo) {
  if (cache.has(archivo)) return cache.get(archivo);
  const txt = ffmpegAnalisis(['-i', archivo, '-af', 'aresample=16000,asetnsamples=800,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']);
  const v = [...txt.matchAll(/RMS_level=(-?[\d.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
  const pico = v.length ? Math.max(...v) : -20;
  cache.set(archivo, pico);
  return pico;
}

// Entradas y filtros de ffmpeg para los efectos. `primerIndice` = índice de la primera entrada de efectos.
// Devuelve {entradas:[...args], etiquetas:['[s0]',...], filtros:['...'], detalle:[{t,sfx,ganancia_db,ratio}]}
export function mezclaSfx(efectos, nivelVozDb, primerIndice) {
  const entradas = []; const etiquetas = []; const filtros = []; const detalle = [];
  let i = primerIndice;
  for (const e of efectos) {
    const ruta = rutaSfx(e.sfx);
    if (!ruta) continue;
    const ganancia = r2(nivelVozDb + 20 * Math.log10(e.ratio) - nivelPico(ruta));
    const ms = Math.max(0, Math.round(e.t * 1000));
    entradas.push('-i', ruta);
    const et = `[s${etiquetas.length}]`;
    filtros.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${ganancia}dB,adelay=${ms}|${ms}${et}`);
    etiquetas.push(et);
    detalle.push({ t: e.t, sfx: e.sfx, ratio: e.ratio, ganancia_db: ganancia });
    i++;
  }
  return { entradas, etiquetas, filtros, detalle };
}
