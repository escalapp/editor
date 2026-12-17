// A3 · Mira el ordenador y dice qué hay y qué falta. Salida: un JSON por la salida estándar.
// Nunca saca el valor de una clave (solo sí/no) ni la carpeta personal (sale como ~).
// `transcripcion` dice qué motores hay: whisper-cli y Parakeet (gratis, en el ordenador) y Scribe (con clave de ElevenLabs).
// Sin ningún motor gratis falta «transcripcion» (instalar.mjs --si pone whisper-cli o, si no se puede, Parakeet).
// Uso: node herramientas/instalar/comprobar.mjs
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { TRABAJO, CARPETAS, MARCA_JSON, ENV, REQUISITOS, tieneClave, binario } from '../comun/rutas.mjs';
import {
  ES_WIN, ES_MAC, PLATAFORMA, COMPONENTES, prepararEntorno, infoNode, infoComponente, infoChrome, infoParakeet, rutasQueRompenWhisper, carpetaAsciiWhisper,
  discoLibreGB, gestorWinget, gestorBrew, ocultarRuta, existeDir, esPrincipal, compararVersiones,
} from './entorno.mjs';
import { leerMarca } from './marca.mjs';
import { IDIOMAS_PARAKEET } from '../montaje/transcribir.mjs';

export const CLAVES = ['ELEVENLABS_API_KEY', 'PEXELS_API_KEY', 'PIXABAY_API_KEY', 'MUAPI_API_KEY'];
export const DISCO_MINIMO_GB = 5;

// yt-dlp cambia a menudo y YouTube rechaza las versiones viejas: la versión (AAAA.MM.DD) tiene que ser ≥ yt_dlp_min.
export function ytDlpDesactualizado(info) {
  const min = REQUISITOS.yt_dlp_min;
  return Boolean(min && info?.ok && info.version && compararVersiones(info.version, min) < 0);
}

// ¿Trae este ffmpeg el filtro zscale? Lo usa el paso de HDR (iPhone) a SDR; sin él, el color es aproximado.
export function ffmpegTieneZscale() {
  const ff = binario('ffmpeg');
  if (!ff) return null;
  const r = spawnSync(ff, ['-hide_banner', '-filters'], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 24, timeout: 30000 });
  if (r.status !== 0) return null;
  return (r.stdout || '').split(/\r?\n/).some((l) => l.trim().split(/\s+/)[1] === 'zscale');
}

// Motores de transcripción. whisper = whisper-cli (multilingüe). parakeet = motor de HyperFrames (25 idiomas europeos,
// sin euskera, catalán ni gallego). scribe = ElevenLabs, solo con clave (el audio sale del ordenador).
// En Windows, whisper-cli no vale con tildes o ñ en sus carpetas, salvo que haya una carpeta sin tildes donde trabajar.
export function infoTranscripcion({ whisper = null, marca = undefined } = {}) {
  const instalado = whisper || infoComponente(COMPONENTES.find((c) => c.id === 'whisper-cli'));
  const rompen = rutasQueRompenWhisper();
  // Con tildes o ñ (Windows), whisper-cli vale si hay una carpeta sin tildes donde trabajar.
  const ascii = rompen.length ? carpetaAsciiWhisper() : null;
  const rutasOk = rompen.length === 0 || Boolean(ascii);
  const w = { ok: instalado.ok && rutasOk, ruta: instalado.ruta };
  const parakeet = infoParakeet();
  const scribe = tieneClave('ELEVENLABS_API_KEY');
  const m = marca === undefined ? leerMarca() : marca;
  const idioma = m?.idioma ? String(m.idioma).slice(0, 2).toLowerCase() : null;
  const gratis = [...(w.ok ? ['whisper'] : []), ...(parakeet.ok ? ['parakeet'] : [])];
  const parakeetEntiende = !idioma || IDIOMAS_PARAKEET.includes(idioma);
  const gratisCubre = w.ok || (parakeet.ok && parakeetEntiende);
  let aviso = null;
  if (gratis.length && !gratisCubre && !scribe) {
    // whisper-cli se puede poner con el portable (Windows) o con Homebrew (Mac, solo si ya está).
    const whisperPosible = rutasOk
      && (Boolean(REQUISITOS.portables?.['whisper-cli']?.[PLATAFORMA]) || Boolean(ES_MAC && gestorBrew()));
    aviso = `Tus vídeos son en «${idioma}» y el motor gratis que hay (Parakeet) no entiende ese idioma. `
      + (whisperPosible
        ? 'Hace falta whisper-cli (vuelve a lanzar instalar.mjs --si) o la clave de ElevenLabs.'
        : !rutasOk
          ? 'whisper-cli no funciona en este Windows porque la carpeta del usuario lleva tildes o ñ: hace falta la clave de ElevenLabs (de pago).'
          : 'En este ordenador whisper-cli no se puede poner sin Homebrew: hace falta la clave de ElevenLabs (de pago).');
  } else if (gratis.length && !gratisCubre && scribe) {
    aviso = `El idioma «${idioma}» se transcribirá con ElevenLabs (de pago): el motor gratis que hay no lo entiende.`;
  }
  return {
    whisper: {
      ok: w.ok,
      ...(w.ruta ? { ruta: w.ruta } : {}),
      ...(instalado.ok && rompen.length && ascii ? { carpeta_sin_tildes: ocultarRuta(ascii), motivo: `tildes o ñ en: ${rompen.join(', ')}; el modelo y el audio van a la carpeta sin tildes` } : {}),
      ...(instalado.ok && rompen.length && !ascii ? { instalado: true, motivo: `en Windows whisper-cli no funciona con tildes o ñ en: ${rompen.join(', ')}` } : {}),
    },
    parakeet,
    scribe,
    gratis,
    gratis_ok: gratis.length > 0,
    idioma,
    idioma_ok: gratisCubre || scribe,
    aviso,
  };
}

export function comprobar() {
  prepararEntorno();
  const so = ES_WIN ? 'windows' : ES_MAC ? 'mac' : process.platform;
  const sistema = {
    so,
    version: os.release(),
    arquitectura: process.arch,
    // Windows 10 y 11 dicen los dos «10.0.x»: a partir de la compilación 22000 es Windows 11.
    nombre: ES_WIN
      ? (parseInt(os.release().split('.')[2] || '0', 10) >= 22000 ? 'Windows 11' : 'Windows 10')
      : ES_MAC ? `macOS (Darwin ${os.release()})` : os.type(),
    memoria_gb: Math.round(os.totalmem() / 1e8) / 10,
    nucleos: os.cpus().length,
  };

  const node = infoNode();
  const programas = {};
  for (const c of COMPONENTES) programas[c.id] = infoComponente(c);
  const chrome = infoChrome();
  const libre = discoLibreGB();
  const yt = programas['yt-dlp'];
  if (yt.ok) {
    yt.minimo = REQUISITOS.yt_dlp_min;
    if (ytDlpDesactualizado(yt)) { yt.desactualizado = true; yt.ok = false; }
  }
  if (programas.ffmpeg.ok) programas.ffmpeg.zscale = ffmpegTieneZscale();
  const transcripcion = infoTranscripcion({ whisper: programas['whisper-cli'] });

  const claves = {};
  for (const k of CLAVES) claves[k] = tieneClave(k);

  const faltanCarpetas = Object.entries(CARPETAS).filter(([, p]) => !existeDir(p)).map(([n]) => n);
  const falta = [];
  if (!node.ok) falta.push('node');
  for (const c of COMPONENTES) if (c.requerido && !programas[c.id].ok) falta.push(c.id);
  if (!chrome.ok) falta.push('chrome');
  if (!transcripcion.gratis_ok) falta.push('transcripcion');
  // ffmpeg sin zscale (p. ej. el de Homebrew) y hay portable que lo trae: instalar.mjs lo cambia.
  if (programas.ffmpeg.zscale === false && REQUISITOS.portables?.ffmpeg?.[PLATAFORMA] && !falta.includes('ffmpeg')) falta.push('ffmpeg');
  const opcionalesQueFaltan = COMPONENTES.filter((c) => !c.requerido && !programas[c.id].ok).map((c) => c.id);

  return {
    sistema,
    node,
    ...programas,
    chrome,
    transcripcion,
    hyperframes: { version_fija: REQUISITOS.hyperframes },
    gestores: { winget: Boolean(gestorWinget()), brew: Boolean(gestorBrew()) },
    disco: { libre_gb: libre, minimo_gb: DISCO_MINIMO_GB, ok: libre === null ? null : libre >= DISCO_MINIMO_GB },
    carpeta_trabajo: {
      ruta: ocultarRuta(TRABAJO),
      existe: existeDir(TRABAJO),
      faltan: faltanCarpetas,
      marca: existsSync(MARCA_JSON),
      env: existsSync(ENV),
    },
    claves,
    falta,
    opcionales_que_faltan: opcionalesQueFaltan,
    avisos: [
      ...(yt.desactualizado ? [`yt-dlp ${yt.version} está desactualizado (hace falta ${REQUISITOS.yt_dlp_min} o más): instalar.mjs --si pone el portable.`] : []),
      ...(programas.ffmpeg.zscale === false ? ['Este ffmpeg no trae zscale: los vídeos HDR del iPhone saldrán con un color aproximado.'] : []),
      ...(transcripcion.aviso ? [transcripcion.aviso] : []),
    ],
    listo: falta.length === 0 && faltanCarpetas.length === 0,
  };
}

if (esPrincipal(import.meta.url)) {
  console.log(JSON.stringify(comprobar(), null, 2));
}
