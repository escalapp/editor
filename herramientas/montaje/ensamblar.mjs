// ensamblar.mjs — del plan (montaje.json) al vídeo final.
//   1) componer(): composición de HyperFrames con UN solo vídeo (el ya cortado, o base-capas.mp4 si hay capas: los
//      recursos y la pantalla partida ya van compuestos con ffmpeg en capas.mjs) + zooms + subtítulos + rótulos +
//      tarjetas + transiciones. Nunca dos vídeos solapados dentro de HyperFrames (E10: el render se cuelga).
//   2) renderizar(): `hyperframes render` local, de uno en uno (HyperFrames espera si ya hay otro render en marcha).
//   3) mezclarAudio(): voz limpia + SFX + música con ducking (solo si hay archivo) → −14 LUFS, pico ≤ −1 dBTP.
//   4) finalizar(): H.264 main + faststart + bt709, 1080×1920, 30 fps (Q1).
import fs from 'node:fs';
import path from 'node:path';
import { CARPETAS } from '../comun/rutas.mjs';
import { ANCHO, ALTO, FPS, ffmpeg, ffmpegAsync, ffmpegAnalisis, hf, hfAsync, r3, argFiltroScript } from './util.mjs';
import { prepararFuente } from '../../plantillas/fuentes.mjs';
import { htmlSubtitulos } from '../../plantillas/subtitulos.mjs';
import { htmlRotulos, htmlTransiciones } from '../../plantillas/rotulos.mjs';
import { htmlTarjetas } from '../../plantillas/tarjetas.mjs';
import { filtroVozLimpia } from './voz-limpia.mjs';
import { mezclaSfx } from './sfx.mjs';
import { filtroMusica } from './musica.mjs';
import { umbralSilencio } from './cortar.mjs';

export const GSAP_VERSION = '3.15.0'; // la misma que trae la plantilla de HyperFrames 0.10.46
const GSAP_CDN = `https://cdn.jsdelivr.net/npm/gsap@${GSAP_VERSION}/dist/gsap.min.js`;
export const LUFS = -14;
export const PICO = -2; // objetivo con margen: el AAC sube ~0,5 dB el pico (la QA exige ≤ −1 dBTP)

// GSAP en local: se descarga una vez a ~/EscalappEditor/.bin y se copia a cada composición (el render no depende de la red).
async function asegurarGsap(carpetaAssets) {
  const cache = path.join(CARPETAS.bin, `gsap-${GSAP_VERSION}.min.js`);
  if (!fs.existsSync(cache)) {
    try {
      const r = await fetch(GSAP_CDN, { signal: AbortSignal.timeout(30000) });
      if (r.ok) { fs.mkdirSync(CARPETAS.bin, { recursive: true }); fs.writeFileSync(cache, Buffer.from(await r.arrayBuffer())); }
    } catch { /* sin red: se usa la dirección de internet */ }
  }
  if (fs.existsSync(cache)) { fs.copyFileSync(cache, path.join(carpetaAssets, 'gsap.min.js')); return 'assets/gsap.min.js'; }
  return GSAP_CDN;
}

export async function componer(carpetaPieza, montaje, { videoCortado, videoBase = null, marca }) {
  const comp = path.join(carpetaPieza, 'composicion');
  fs.rmSync(comp, { recursive: true, force: true });
  fs.mkdirSync(path.join(comp, 'assets'), { recursive: true });
  // el vídeo, sin audio (el audio se mezcla aparte con ffmpeg)
  ffmpeg(['-i', videoBase ?? videoCortado, '-an', '-c:v', 'copy', '-movflags', '+faststart', path.join(comp, 'assets', 'base.mp4')]);
  const gsap = await asegurarGsap(path.join(comp, 'assets'));
  const fuentes = prepararFuente(montaje.letra, comp);
  if (marca?.logo && montaje.rotulos.some((r) => r.logo)) fs.copyFileSync(marca.logo, path.join(comp, 'assets', 'logo'));
  const D = montaje.duracion;
  const col = montaje.colores;
  const sub = montaje.subtitulos.activos ? htmlSubtitulos(montaje.subtitulos.golpes, montaje.estilo, col) : { css: '', html: '', js: '' };
  const rot = htmlRotulos(montaje.rotulos, { letraTitulo: montaje.letra, colores: col });
  const tr = htmlTransiciones(montaje.transiciones, col);
  const tj = htmlTarjetas(montaje.tarjetas ?? [], { letra: montaje.letra, colores: col.tarjeta ?? { fondo: col.oscuro, texto: col.claro, acento: col.activa, sobreAcento: col.sobreActiva } });
  const z = montaje.zooms;
  const ox = `${Math.round((z[0]?.ox ?? 0.5) * 100)}% ${Math.round((z[0]?.oy ?? 0.4) * 100)}%`;
  // zoom: cada golpe es un salto de escala (punch-in) y entre golpes un empuje lento (+2,5 %) para que el plano viva.
  // Con capas: cada tramo empieza a escala 1; en una pantalla partida o una tarjeta el vídeo no se mueve (la línea de
  // corte y los subtítulos tienen que quedar donde los puso el plan).
  const zjs = [];
  const capas = montaje.capas?.tramos ?? [{ capa: 'cara', ini: 0, fin: D }];
  const quieto = (t) => { const c = capas.find((x) => t >= x.ini - 1e-6 && t < x.fin) ?? capas.at(-1); return c.capa === 'pantalla-partida' || c.capa === 'tarjeta'; };
  const eventos = [...capas.map((x) => ({ t: x.ini, escala: 1 })), ...z.map((g) => ({ t: g.t, escala: g.escala }))]
    .sort((a, b) => a.t - b.t || (a.escala === 1 ? -1 : 1))
    .filter((e, i, l) => !(l[i + 1] && Math.abs(l[i + 1].t - e.t) < 0.02)); // en el mismo instante manda el último (el golpe)
  eventos.forEach((g, i) => {
    const fin = i + 1 < eventos.length ? eventos[i + 1].t : D;
    const dur = Math.max(0.05, r3(fin - g.t));
    if (quieto(g.t + 0.01)) zjs.push(`tl.set('#marco', { scale: 1 }, ${r3(g.t)});`);
    else zjs.push(`tl.fromTo('#marco', { scale: ${g.escala} }, { scale: ${r3(g.escala * 1.025)}, duration: ${dur}, ease: 'none', immediateRender: ${i === 0} }, ${r3(g.t)});`);
  });
  const html = `<!doctype html>
<html lang="es" data-resolution="portrait">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${ANCHO}, height=${ALTO}" />
<script src="${gsap}"></script>
<style>
${fuentes}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: ${ANCHO}px; height: ${ALTO}px; overflow: hidden; background: #000; }
#root { position: relative; width: ${ANCHO}px; height: ${ALTO}px; overflow: hidden; background: #000; }
#marco { position: absolute; left: 0; top: 0; width: ${ANCHO}px; height: ${ALTO}px; transform-origin: ${ox}; }
#marco video { position: absolute; left: 0; top: 0; right: auto; bottom: auto; width: ${ANCHO}px; height: ${ALTO}px; object-fit: cover; }
${tr.css}
${tj.css}
${rot.css}
${sub.css}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${D}" data-width="${ANCHO}" data-height="${ALTO}">
<div id="marco"><video id="base" class="clip" data-start="0" data-duration="${D}" data-track-index="1" src="assets/base.mp4" muted playsinline></video></div>
${tj.html}
${tr.html}
${rot.html}
${sub.html}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${zjs.join('\n')}
${tr.js}
${tj.js}
${rot.js}
${sub.js}
window.__timelines['main'] = tl;
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(comp, 'index.html'), html);
  return comp;
}

// Lint de HyperFrames: los errores paran (mejor que un render roto); los avisos se guardan.
export function lint(comp) {
  const r = hf(['lint', '.', '--json'], { cwd: comp });
  let j = null;
  try { j = JSON.parse((r.stdout || '').trim().split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop() ?? ''); } catch { /* abajo */ }
  if (!j) {
    try { j = JSON.parse(r.stdout); } catch { j = null; }
  }
  const hallazgos = j?.findings ?? [];
  const errores = hallazgos.filter((f) => f.severity === 'error');
  return { ok: !!j && !errores.length, errores: errores.map((f) => `${f.code}: ${f.message}`), avisos: hallazgos.filter((f) => f.severity === 'warning').map((f) => `${f.code}: ${f.message}`).slice(0, 15), crudo: j ? null : (r.stdout || r.stderr || '').slice(0, 600) };
}

export async function renderizar(comp, salida) {
  fs.rmSync(path.join(comp, 'render.mp4'), { force: true });
  const t0 = Date.now();
  const r = await hfAsync(['render', '.', '-o', 'render.mp4', '--fps', String(FPS), '--sdr', '--quality', 'looks', '--quiet'], { cwd: comp });
  const seg = r3((Date.now() - t0) / 1000);
  const hecho = path.join(comp, 'render.mp4');
  if (r.status !== 0 || !fs.existsSync(hecho)) {
    throw new Error(`RENDER_FALLA (código ${r.status}) tras ${seg} s: ${r.salida.trim().split(/\r?\n/).slice(-12).join(' | ')}`);
  }
  fs.renameSync(hecho, salida);
  return { segundos: seg };
}

// Loudnorm en dos pasadas (lineal y exacto). Devuelve lo medido.
async function normalizar(entrada, salida) {
  const medir = ffmpegAnalisis(['-i', entrada, '-af', `loudnorm=I=${LUFS}:TP=${PICO}:LRA=11:print_format=json`, '-f', 'null', '-']);
  const j = JSON.parse(medir.slice(medir.lastIndexOf('{'), medir.lastIndexOf('}') + 1));
  // + limitador a −3 dB sobre la señal ×4 (≈ pico real): loudnorm se pasa a veces unas décimas y el AAC sube ~1 dB los
  // golpes secos (tick, pop). Solo toca los picos: la sonoridad no cambia.
  const af = `loudnorm=I=${LUFS}:TP=${PICO}:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=192000,alimiter=limit=0.708:attack=1:release=50:level=0,aresample=48000`;
  await ffmpegAsync(['-i', entrada, '-af', af, '-c:a', 'pcm_s16le', '-ar', '48000', salida]);
  return { entrada_lufs: Number(j.input_i), entrada_pico: Number(j.input_tp) };
}

export async function mezclarAudio(videoCortado, montaje, salida, { musica = null, limpieza = 'ligera' } = {}) {
  const dir = path.dirname(salida);
  const voz = filtroVozLimpia({ intensidad: limpieza });
  const nivelVoz = umbralSilencio(videoCortado).voz ?? -24;
  const sfx = mezclaSfx(montaje.sfx ?? [], nivelVoz, 1);
  const entradas = ['-i', videoCortado, ...sfx.entradas];
  const filtros = [`[0:a]aresample=48000,aformat=channel_layouts=stereo,${voz.filtro}[voz]`, ...sfx.filtros];
  let etiquetaVoz = '[voz]';
  const capas = [];
  if (musica) {
    const idx = 1 + sfx.etiquetas.length;
    entradas.push('-i', musica);
    const m = filtroMusica(idx, '[voz]');
    filtros.push(...m.filtros);
    etiquetaVoz = m.voz;
    capas.push(m.musica);
  }
  const todas = [etiquetaVoz, ...sfx.etiquetas, ...capas];
  filtros.push(todas.length > 1 ? `${todas.join('')}amix=inputs=${todas.length}:duration=first:normalize=0:dropout_transition=0[mix]` : `${etiquetaVoz}anull[mix]`);
  const script = path.join(dir, '_mezcla.txt');
  fs.writeFileSync(script, filtros.join(';\n'));
  const crudo = path.join(dir, '_mezcla.wav');
  await ffmpegAsync([...entradas, argFiltroScript(), script, '-map', '[mix]', '-c:a', 'pcm_s16le', '-ar', '48000', crudo]);
  const medido = await normalizar(crudo, salida);
  fs.rmSync(crudo, { force: true });
  fs.rmSync(script, { force: true });
  return { limpieza: voz.metodo, nivel_voz_db: nivelVoz, sfx: sfx.detalle, musica: musica ? path.basename(musica) : null, ...medido };
}

export async function finalizar(render, audio, salida, duracionS) {
  const tmp = `${salida}.tmp.mp4`;
  await ffmpegAsync(['-i', render, '-i', audio, '-map', '0:v:0', '-map', '1:a:0', '-t', String(duracionS),
    '-vf', `scale=${ANCHO}:${ALTO}:flags=lanczos,fps=${FPS},format=yuv420p`,
    '-c:v', 'libx264', '-profile:v', 'main', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-g', String(FPS * 2),
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, salida);
}
