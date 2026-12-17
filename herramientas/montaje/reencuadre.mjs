import '../comun/arranque.mjs';
// reencuadre.mjs — color (HDR → SDR, E2) y encuadre a 9:16 (E4) de cada clip, más las fotos para que Claude decida.
//   · Vertical: escala a 1920 de alto y recorta a 1080 de ancho (centrado o en --x).
//   · Horizontal con --x (0-1 = dónde centrar el recorte, lo decide Claude mirando 3 fotogramas): recorte 9:16.
//   · Horizontal sin --x, o --modo fondo (la persona se mueve o no hay cara clara): el vídeo entero sobre un fondo desenfocado.
// Uso para mirar antes de montar:
//   node herramientas/montaje/reencuadre.mjs mirar <vídeo> [carpeta-salida] [--x 0.5] [--modo recorte|fondo]
//   → origen.jpg (principio · mitad · final, con rejilla cada 10 % de ancho para elegir --x)
//   → encuadre.jpg (cómo quedará en 9:16, con rejilla cada 10 % para leer la caja de la cara → --cara x0,y0,x1,y1)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANCHO, ALTO, FPS, ffmpeg, sondear, tieneFiltro, argumentos } from './util.mjs';

const par = (n) => Math.max(2, Math.round(n / 2) * 2);

// Cadena de color: de HDR (HLG/PQ del iPhone, Dolby Vision) a SDR bt709 8 bits. Sin esto el vídeo sale lavado.
export function filtroColor(info) {
  if (!info.hdr) return { filtro: '', metodo: 'sdr' };
  if (tieneFiltro('zscale') && tieneFiltro('tonemap')) {
    return {
      filtro: 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv',
      metodo: 'zscale+tonemap(hable)',
    };
  }
  // ffmpeg sin zimg: aproximación con el filtro colorspace (mejor que lavado, peor que el tonemap de verdad).
  return { filtro: 'colorspace=all=bt709:iall=bt2020:itrc=bt2020-10:fast=1:format=yuv420p,eq=saturation=1.12:contrast=1.04', metodo: 'colorspace(aproximado)' };
}

// Modo efectivo: vertical → recorte; horizontal → recorte si hay --x, si no fondo desenfocado.
export function modoDe(info, { modo = 'auto', x = null } = {}) {
  if (modo === 'recorte' || modo === 'fondo') return modo;
  if (info.vertical) return 'recorte';
  return x != null ? 'recorte' : 'fondo';
}

// Grafo completo [0:v] → [v] (1080×1920, 30 fps, SDR yuv420p). Devuelve {grafo, modo, color, recorte}.
export function grafoVideo(info, { modo = 'auto', x = null } = {}) {
  const m = modoDe(info, { modo, x });
  const color = filtroColor(info);
  const c = color.filtro ? `,${color.filtro}` : '';
  const a = info.ancho / info.alto;
  if (m === 'recorte') {
    let w; let h; let cx; let cy;
    if (a > ANCHO / ALTO) { h = ALTO; w = par(ALTO * a); } else { w = ANCHO; h = par(ANCHO / a); }
    const fx = x == null ? 0.5 : Math.min(1, Math.max(0, Number(x)));
    cx = Math.round(Math.min(w - ANCHO, Math.max(0, fx * w - ANCHO / 2)) / 2) * 2;
    cy = Math.round(Math.min(h - ALTO, Math.max(0, 0.45 * h - ALTO / 2)) / 2) * 2;
    return {
      grafo: `[0:v]fps=${FPS},scale=${w}:${h}:flags=lanczos${c},crop=${ANCHO}:${ALTO}:${cx}:${cy},setsar=1,format=yuv420p[v]`,
      modo: m, color: color.metodo, recorte: { escala: [w, h], desde: [cx, cy], x: fx },
    };
  }
  // fondo desenfocado: el vídeo entero a 1080 de ancho, centrado, sobre una copia ampliada y desenfocada.
  const fh = par(ANCHO / a);
  return {
    grafo: `[0:v]fps=${FPS},scale=${ANCHO}:${fh}:flags=lanczos${c},format=yuv420p,split=2[f][b];`
      + `[b]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=sigma=14,eq=brightness=-0.07:saturation=1.08,scale=${ANCHO}:${ALTO}[bg];`
      + `[bg][f]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p[v]`,
    modo: m, color: color.metodo, recorte: { franja: [Math.round((ALTO - fh) / 2), Math.round((ALTO + fh) / 2)] },
  };
}

// Normaliza un clip: color + encuadre + 30 fps + audio 48 kHz estéreo (silencio si no tiene). Salida intermedia de calidad.
export function argsNormalizar(info, salida, opciones = {}) {
  const g = grafoVideo(info, opciones);
  const args = ['-i', info.archivo];
  if (!info.audio) args.push('-f', 'lavfi', '-t', String(info.duracion || 1), '-i', 'anullsrc=r=48000:cl=stereo');
  args.push('-filter_complex', g.grafo, '-map', '[v]', '-map', info.audio ? '0:a:0' : '1:a:0',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', salida);
  return { args, ...g };
}

// ---------- mirar: fotos para que Claude decida --x y --cara ----------
export function mirar(video, carpeta, opciones = {}) {
  const info = sondear(video);
  fs.mkdirSync(carpeta, { recursive: true });
  const tiempos = [0.1, 0.5, 0.9].map((f) => Math.max(0, info.duracion * f));
  const color = filtroColor(info).filtro;
  const c = color ? `${color},` : '';
  const origenes = [];
  const encuadres = [];
  tiempos.forEach((t, i) => {
    const o = path.join(carpeta, `_o${i}.png`);
    ffmpeg(['-ss', t.toFixed(2), '-i', video, '-frames:v', '1', '-vf', `scale=-2:540,${c}format=yuv420p,drawgrid=w=iw/10:h=ih:t=2:c=yellow@0.8,drawbox=x=iw/2-2:y=0:w=4:h=ih:c=red@0.9:t=fill`, o]);
    origenes.push(o);
    const g = grafoVideo(info, opciones).grafo.replace(`fps=${FPS},`, '');
    const e = path.join(carpeta, `_e${i}.png`);
    ffmpeg(['-ss', t.toFixed(2), '-i', video, '-frames:v', '1', '-filter_complex', `${g};[v]scale=360:640,drawgrid=w=iw/10:h=ih/10:t=1:c=yellow@0.7[o]`, '-map', '[o]', e]);
    encuadres.push(e);
  });
  const juntar = (lista, destino) => {
    ffmpeg([...lista.flatMap((f) => ['-i', f]), '-filter_complex', `${lista.map((_, i) => `[${i}:v]`).join('')}hstack=inputs=${lista.length}[o]`, '-map', '[o]', '-q:v', '3', destino]);
    for (const f of lista) fs.rmSync(f, { force: true });
  };
  juntar(origenes, path.join(carpeta, 'origen.jpg'));
  juntar(encuadres, path.join(carpeta, 'encuadre.jpg'));
  return { info, modo: modoDe(info, opciones), origen: path.join(carpeta, 'origen.jpg'), encuadre: path.join(carpeta, 'encuadre.jpg'), tiempos };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['x', 'modo']);
  const [orden, video, carpeta] = sueltos;
  if (orden !== 'mirar' || !video || !fs.existsSync(video)) {
    console.error('uso: node reencuadre.mjs mirar <vídeo> [carpeta-salida] [--x 0-1] [--modo recorte|fondo]');
    process.exit(2);
  }
  try {
    const r = mirar(video, carpeta ?? path.join(path.dirname(video), 'mirar'), { x: opciones.x != null ? Number(opciones.x) : null, modo: opciones.modo ?? 'auto' });
    console.log(JSON.stringify({ ancho: r.info.ancho, alto: r.info.alto, vertical: r.info.vertical, hdr: r.info.hdr, modo: r.modo, origen: r.origen, encuadre: r.encuadre }, null, 2));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
