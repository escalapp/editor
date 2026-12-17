import '../comun/arranque.mjs';
// descomponer.mjs — reel de REFERENCIA (enlace, archivo o carpeta) → partes con sus tiempos + hojas para mirarlo (D1-D3).
// Solo sirve para estudiar el FORMATO: nunca se usa la imagen, la voz, los textos ni la música del reel ajeno.
//
// Uso: node herramientas/referencia/descomponer.mjs <enlace | archivo | carpeta> [--nombre slug]
//        [--umbral 0.3] [--sin-voz] [--idioma es] [--motor auto|gratis|scribe]
//
// Deja en referencias/<fecha>-<nombre>/:
//   video.<ext>            el reel (copia local, solo para estudiarlo)
//   texto-del-post.txt     el pie del post, si la descarga lo trae
//   partes.json            duración, cortes (plano / salto), cortes por segundo y cada parte con lo que se dice
//   contact-sheet.jpg      un fotograma por parte (con su número y sus tiempos)
//   ritmo.jpg              fotogramas a paso fijo (0,5 s o duración/48)
//   estilo.jpg             6 fotogramas grandes mientras se habla: para leer el estilo de los subtítulos
//   palabras.json · transcripcion.txt   la voz, palabra a palabra (motor gratis en local, o Scribe si hay clave)
// Carrusel (imágenes): laminas/ + contact-sheet-carrusel.jpg y «tipo: carrusel» (en la v1 aún no se monta, D8).
// Si no baja: sale con código 3 y un JSON con «NO_DESCARGA» y el mensaje para el cliente (D2).
// Descarga: gallery-dl y, si falla, yt-dlp. SIEMPRE sin sesión ni cookies (nunca la cuenta de Instagram del cliente).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CARPETAS, binario, crearCarpetas } from '../comun/rutas.mjs';
import { argumentos, slug, fechaHoy, sondear, escribirJson, leerJson, ffmpegBin, r3 } from '../montaje/util.mjs';
import { transcribir } from '../montaje/transcribir.mjs';
import { leerMarca } from '../montaje/marca.mjs';
import { puntuarEscenas, detectarCortes, hojaDePartes, hojaDeRitmo, hojaDeEstilo, fotograma, hoja } from './analisis.mjs';

export const MENSAJE_NO_BAJA = 'Este no baja: guárdalo en el móvil y pásamelo';
export const MENSAJE_CARRUSEL = 'Los carruseles llegan pronto: de momento copio el formato de reels en vídeo. Si quieres, pásame un reel.';
const VIDEO_EXT = /\.(mp4|mov|webm|mkv|m4v)$/i;
const IMG_EXT = /\.(jpe?g|png|webp|heic)$/i;
const SEG_DESCARGA = 240000; // ms por intento

// (los consejos de «usa tus cookies» de las herramientas se quitan: aquí nunca se usa la sesión del cliente)
const ultimas = (txt, n = 3) => String(txt || '').trim().split(/\r?\n/).filter(Boolean).slice(-n).join(' | ')
  .replace(/If it is not, then use --cookies[\s\S]*$/i, '(pide iniciar sesión: no se usa nunca)');
const conMaterial = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => VIDEO_EXT.test(f) || IMG_EXT.test(f)) : []);

function origenDe(entrada) {
  if (!/^https?:\/\//i.test(entrada)) return 'archivo';
  const h = new URL(entrada).hostname;
  if (/instagram\.com$/i.test(h)) return 'instagram';
  if (/tiktok\.com$/i.test(h)) return 'tiktok';
  if (/youtube\.com$|youtu\.be$/i.test(h)) return 'youtube';
  return 'otro';
}

// ---------- 1. descargar (sin sesión) ----------
function descargar(url, bruto) {
  fs.rmSync(bruto, { recursive: true, force: true });
  fs.mkdirSync(bruto, { recursive: true });
  const intentos = [];
  const gdl = binario('gallery-dl');
  if (gdl) {
    // --config-ignore: no lee ningún archivo de configuración (ni usuarios ni cookies guardados)
    const r = spawnSync(gdl, ['--config-ignore', '--write-metadata', '-D', bruto, url], { encoding: 'utf8', timeout: SEG_DESCARGA, windowsHide: true, maxBuffer: 1 << 26 });
    intentos.push({ programa: 'gallery-dl', ok: conMaterial(bruto).length > 0, detalle: ultimas(r.stderr || r.stdout || r.error?.message) });
  } else intentos.push({ programa: 'gallery-dl', ok: false, detalle: 'no está instalado' });
  if (!conMaterial(bruto).length) {
    const ytdlp = binario('yt-dlp');
    if (ytdlp) {
      // Sin Deno: el Node que está corriendo resuelve el JavaScript de YouTube. Sin configuración ni cookies.
      const args = [
        '--ignore-config', '--no-cookies', '--no-cookies-from-browser', '--no-js-runtimes', '--js-runtimes', `node:${process.execPath}`,
        '--no-playlist', '--no-progress', '--write-info-json', '--ffmpeg-location', ffmpegBin(),
        '-f', 'bv*[height<=1920]+ba/b[height<=1920]/bv*+ba/b', '--merge-output-format', 'mp4',
        '-o', path.join(bruto, '%(id)s.%(ext)s'), url,
      ];
      const r = spawnSync(ytdlp, args, { encoding: 'utf8', timeout: SEG_DESCARGA, windowsHide: true, maxBuffer: 1 << 26 });
      const detalle = ultimas(r.stderr || r.stdout || r.error?.message);
      intentos.push({ programa: 'yt-dlp', ok: conMaterial(bruto).length > 0, detalle, error403: /HTTP Error 403/i.test(`${r.stderr}`) });
    } else intentos.push({ programa: 'yt-dlp', ok: false, detalle: 'no está instalado' });
  }
  // los temporales a medias (.part, .ytdl) no cuentan
  const archivos = conMaterial(bruto).filter((f) => !/\.(part|ytdl|temp)$/i.test(f)).sort().map((f) => path.join(bruto, f));
  let textoPost = null;
  for (const f of fs.readdirSync(bruto).filter((x) => x.endsWith('.json'))) {
    try {
      const m = leerJson(path.join(bruto, f));
      const t = m.description || m.caption || m.content || m.desc || m.title;
      if (t && String(t).trim()) { textoPost = String(t).trim(); break; }
    } catch { /* metadatos ilegibles: se ignoran */ }
  }
  return { archivos, textoPost, intentos };
}

// ---------- 2. carrusel ----------
function carrusel(imagenes, salida) {
  const dir = path.join(salida, 'laminas');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let minis = 0;
  imagenes.forEach((f, i) => {
    const n = String(i + 1).padStart(2, '0');
    fs.copyFileSync(f, path.join(dir, `${n}${path.extname(f).toLowerCase()}`));
    // una imagen que ffmpeg no sabe leer (p. ej. algún HEIC) se copia igual, pero no sale en la hoja
    try { fotograma(f, 0, path.join(dir, `mini-${String(minis + 1).padStart(2, '0')}.jpg`), { n, texto: `lámina ${i + 1} de ${imagenes.length}` }); minis += 1; } catch { /* sin miniatura */ }
  });
  if (minis) hoja(dir, 'mini-%02d.jpg', minis, path.join(salida, 'contact-sheet-carrusel.jpg'));
  return { laminas: imagenes.length, hoja: minis ? 'contact-sheet-carrusel.jpg' : null };
}

// ---------- 3. vídeo ----------
export async function descomponerVideo(video, salida, { umbral = null, sinVoz = false, idioma = 'es', motor = 'auto' } = {}) {
  const info = sondear(video);
  const D = info.duracion;
  const avisos = [];
  const det = detectarCortes(puntuarEscenas(video, info), D, { umbral });
  const bordes = [0, ...det.cortes.map((c) => c.t), D];
  const partes = bordes.slice(0, -1).map((ini, i) => ({
    n: i + 1, inicio: r3(ini), fin: r3(bordes[i + 1]), dura: r3(bordes[i + 1] - ini), corte: i === 0 ? 'inicio' : det.cortes[i - 1].tipo,
  }));

  // voz → palabras, repartidas por partes
  let palabras = [];
  if (info.audio && !sinVoz) {
    try {
      const r = await transcribir(video, { idioma, motor, tmp: path.join(salida, 'tmp') });
      palabras = r.palabras;
      if (r.aviso) avisos.push(r.aviso);
      if (r.pago) avisos.push(`Transcripción con ElevenLabs: ${r.pago.segundos} s de audio de tu plan.`);
      escribirJson(path.join(salida, 'palabras.json'), palabras);
      fs.writeFileSync(path.join(salida, 'transcripcion.txt'), `${palabras.map((w) => w.word).join(' ')}\n`);
      if (palabras.length < 3) avisos.push('Casi no se oye voz (solo música o sonidos): el formato se lee de la imagen.');
    } catch (e) {
      avisos.push(`Sin transcripción: ${e.message}`);
    } finally {
      fs.rmSync(path.join(salida, 'tmp'), { recursive: true, force: true });
    }
  } else if (!info.audio) avisos.push('El reel no tiene sonido.');
  for (const p of partes) {
    p.dice = palabras.filter((w) => w.start >= p.inicio - 0.05 && w.start < p.fin).map((w) => w.word).join(' ').trim();
  }

  const hp = hojaDePartes(video, partes, path.join(salida, 'partes'), path.join(salida, 'contact-sheet.jpg'), { info });
  if (hp.una_de_cada > 1) avisos.push(`Hay ${partes.length} partes: la hoja de contactos enseña una de cada ${hp.una_de_cada}.`);
  const hr = hojaDeRitmo(video, path.join(salida, 'ritmo'), path.join(salida, 'ritmo.jpg'), { info });
  hojaDeEstilo(video, path.join(salida, 'estilo'), path.join(salida, 'estilo.jpg'), { info, palabras });

  const datos = {
    video: path.basename(video), duracion: r3(D), ancho: info.ancho, alto: info.alto, fps: r3(info.fps), audio: info.audio,
    umbral: det.umbral, cortes: det.cortes.length, cortes_plano: det.planos, cortes_salto: det.saltos,
    cortes_por_segundo: r3(det.cortes.length / D), duracion_media_parte: r3(D / partes.length), paso_ritmo: hr.paso,
    palabras: palabras.length ? 'palabras.json' : null, partes,
  };
  escribirJson(path.join(salida, 'partes.json'), datos);
  return { datos, avisos };
}

// ---------- todo junto ----------
export async function descomponer(entrada, op = {}) {
  crearCarpetas();
  const esUrl = /^https?:\/\//i.test(entrada);
  if (!esUrl && !fs.existsSync(entrada)) throw new Error(`NO_EXISTE: ${entrada}`);
  const origen = origenDe(entrada);
  const base = esUrl ? new URL(entrada).pathname.split('/').filter(Boolean).pop() ?? 'reel' : path.parse(entrada).name;
  const nombre = slug(op.nombre ?? base);
  const salida = path.join(CARPETAS.referencias, `${fechaHoy()}-${nombre}`);
  fs.mkdirSync(salida, { recursive: true });
  const avisos = [];
  const marcaOrigen = path.join(salida, 'origen.json');
  const previo = leerJson(marcaOrigen, null);

  // material: lo ya bajado (misma entrada), la descarga, o el archivo/carpeta del cliente
  let archivos;
  let textoPost = null;
  const yaEsta = previo?.entrada === entrada ? fs.readdirSync(salida).filter((f) => /^video\./.test(f) && VIDEO_EXT.test(f)) : [];
  if (yaEsta.length) archivos = [path.join(salida, yaEsta[0])];
  else if (esUrl) {
    const d = descargar(entrada, path.join(salida, 'descarga'));
    if (!d.archivos.length) {
      fs.rmSync(salida, { recursive: true, force: true });
      const yt403 = d.intentos.some((i) => i.error403);
      return {
        ok: false, codigo: 'NO_DESCARGA', origen, mensaje: MENSAJE_NO_BAJA,
        nota: yt403 ? 'YouTube ha dado error 403: suele arreglarse actualizando yt-dlp (lanza la habilidad «empezar»).' : null,
        intentos: d.intentos,
      };
    }
    archivos = d.archivos;
    textoPost = d.textoPost;
  } else if (fs.statSync(entrada).isDirectory()) {
    archivos = fs.readdirSync(entrada).filter((f) => VIDEO_EXT.test(f) || IMG_EXT.test(f)).sort((a, b) => a.localeCompare(b, 'es', { numeric: true })).map((f) => path.join(entrada, f));
    if (!archivos.length) throw new Error(`SIN_MATERIAL: no hay vídeos ni imágenes en ${entrada}`);
  } else archivos = [path.resolve(entrada)];

  const videos = archivos.filter((f) => VIDEO_EXT.test(f));
  const imagenes = archivos.filter((f) => IMG_EXT.test(f));
  if (!videos.length && !imagenes.length) throw new Error(`NO_ES_VIDEO: ${path.basename(archivos[0] ?? entrada)} no es un vídeo ni una imagen.`);
  if (textoPost) fs.writeFileSync(path.join(salida, 'texto-del-post.txt'), `${textoPost}\n`);
  escribirJson(marcaOrigen, { entrada, origen, fecha: new Date().toISOString() });

  // solo imágenes → carrusel (D8: en la v1, solo se avisa)
  if (!videos.length) {
    const c = carrusel(imagenes, salida);
    fs.rmSync(path.join(salida, 'descarga'), { recursive: true, force: true });
    return { ok: true, tipo: 'carrusel', origen, carpeta: salida, ...c, mensaje: MENSAJE_CARRUSEL };
  }
  if (videos.length > 1) avisos.push(`Hay ${videos.length} vídeos: he descompuesto el primero (${path.basename(videos[0])}). Para otro, pásamelo suelto.`);
  if (imagenes.length) avisos.push(`También trae ${imagenes.length} imagen(es) (carrusel mixto): solo estudio el vídeo.`);

  // el vídeo, dentro de la carpeta de la referencia
  const elegido = videos[0];
  const video = path.join(salida, `video${path.extname(elegido).toLowerCase()}`);
  if (path.resolve(elegido) !== path.resolve(video)) {
    for (const f of fs.readdirSync(salida).filter((x) => /^video\./.test(x))) fs.rmSync(path.join(salida, f), { force: true });
    if (esUrl) fs.renameSync(elegido, video);
    else fs.copyFileSync(elegido, video);
  }
  fs.rmSync(path.join(salida, 'descarga'), { recursive: true, force: true });
  if (origen === 'tiktok') avisos.push('TikTok lleva su marca de agua: el reel solo se estudia, su imagen no se usa.');

  const idioma = op.idioma ?? leerMarca().idioma ?? 'es';
  const r = await descomponerVideo(video, salida, { umbral: op.umbral != null ? Number(op.umbral) : null, sinVoz: !!op['sin-voz'], idioma, motor: op.motor ?? 'auto' });
  avisos.push(...r.avisos);
  const d = r.datos;
  const resumen = {
    ok: true, tipo: 'video', origen, carpeta: salida, video: path.basename(video),
    duracion: d.duracion, partes: d.partes.length, cortes: d.cortes, cortes_plano: d.cortes_plano, cortes_salto: d.cortes_salto,
    cortes_por_segundo: d.cortes_por_segundo, umbral: d.umbral,
    hojas: { contactos: path.join(salida, 'contact-sheet.jpg'), ritmo: path.join(salida, 'ritmo.jpg'), estilo: path.join(salida, 'estilo.jpg') },
    partes_json: path.join(salida, 'partes.json'),
    texto_del_post: fs.existsSync(path.join(salida, 'texto-del-post.txt')) ? path.join(salida, 'texto-del-post.txt') : null,
    transcripcion: d.palabras ? path.join(salida, 'transcripcion.txt') : null,
    avisos,
  };
  escribirJson(path.join(salida, 'resumen.json'), resumen);
  return resumen;
}

// ---------- línea de órdenes ----------
if (process.argv[1] && /descomponer\.mjs$/.test(process.argv[1])) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['nombre', 'umbral', 'idioma', 'motor']);
  if (!sueltos[0] || opciones.ayuda || opciones.help) {
    console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split(/\r?\n/).filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
    process.exit(sueltos[0] ? 0 : 2);
  }
  try {
    const r = await descomponer(sueltos[0], opciones);
    console.log(JSON.stringify(r, null, 2));
    if (!r.ok) process.exitCode = 3;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
