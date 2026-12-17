import '../comun/arranque.mjs';
// build-thumbnail.mjs — portada 9:16 (G1): un fotograma del vídeo + un titular con la marca del cliente → portada.jpg.
// El titular va donde no está la cara (si hay montaje.json, usa su caja de la cara) y dentro de las zonas seguras.
// *palabra* = en color de acento. Se dibuja con HyperFrames (snapshot) y se pasa a JPG con ffmpeg.
// Uso: node herramientas/portada/build-thumbnail.mjs <vídeo> <salida.jpg> --titular "Texto con *acento*"
//        [--en <segundo>] [--montaje montaje.json]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpeg, duracion, hf, argumentos, leerJson } from '../montaje/util.mjs';
import { leerMarca, luminancia } from '../montaje/marca.mjs';
import { prepararFuente, anchoTexto, FUENTES } from '../../plantillas/fuentes.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function portada({ video, salida, titular, en = null, montaje = null, marca = leerMarca() }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'escalapp-portada-'));
  try {
    fs.mkdirSync(path.join(tmp, 'assets'), { recursive: true });
    const D = duracion(video);
    const t = en != null ? Math.min(Math.max(0, Number(en)), Math.max(0, D - 0.1)) : Math.min(D * 0.3, Math.max(0, D - 0.1));
    ffmpeg(['-ss', t.toFixed(2), '-i', video, '-frames:v', '1', '-vf', 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920', '-q:v', '2', path.join(tmp, 'assets', 'fondo.jpg')]);
    const letra = montaje?.letra ?? marca.fuente ?? 'Montserrat';
    const css = prepararFuente(letra, tmp);
    const acento = luminancia(marca.acento) >= 0.1 ? marca.acento : (luminancia(marca.secundario) >= 0.1 ? marca.secundario : '#FFD23F');
    // dónde va el titular: abajo salvo que la cara esté abajo
    const cara = montaje?.cara;
    const caraAbajo = cara ? (cara.y0 + cara.y1) / 2 > 1000 : false;
    const limpio = String(titular).replace(/\*/g, '');
    let tam = 118;
    while (tam > 64 && anchoTexto(limpio, letra, tam, { mayus: true }) > 840 * 3) tam -= 6;
    const peso = FUENTES[letra]?.pesoTitulo ?? 900;
    const logo = marca.logo ? (fs.copyFileSync(marca.logo, path.join(tmp, 'assets', `logo${path.extname(marca.logo)}`)), `assets/logo${path.extname(marca.logo)}`) : null;
    const html = `<!doctype html>
<html lang="es" data-resolution="portrait"><head><meta charset="UTF-8" /><meta name="viewport" content="width=1080, height=1920" />
<style>
${css}
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { width: 1080px; height: 1920px; overflow: hidden; background: #000; }
#root { position: relative; width: 1080px; height: 1920px; overflow: hidden; }
.fondo { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; background: url('assets/fondo.jpg') center/cover no-repeat; filter: contrast(1.05) saturate(1.08); }
.velo { position: absolute; left: 0; top: 0; width: 1080px; height: 1920px; background: linear-gradient(${caraAbajo ? 'to bottom' : 'to top'}, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.55) 34%, rgba(0,0,0,0) 62%); }
.bloque { position: absolute; left: 120px; width: 840px; ${caraAbajo ? 'top: 250px;' : 'bottom: 440px;'} }
.titular { font-family: '${letra}', sans-serif; font-weight: ${peso}; font-size: ${tam}px; line-height: 1.0; color: #FFFFFF; text-transform: uppercase; text-shadow: 0 6px 30px rgba(0,0,0,0.55); letter-spacing: 0; }
.titular em { font-style: normal; color: ${acento}; }
.marca { display: flex; align-items: center; gap: 16px; margin-${caraAbajo ? 'top' : 'bottom'}: 28px; font-family: '${letra}', sans-serif; font-weight: 700; font-size: 34px; color: rgba(255,255,255,0.9); text-transform: uppercase; letter-spacing: 0.08em; }
.marca i { display: block; width: 64px; height: 8px; border-radius: 4px; background: ${acento}; }
.marca img { height: 56px; }
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="1" data-width="1080" data-height="1920">
  <div class="fondo"></div><div class="velo"></div>
  <div class="bloque">
    ${caraAbajo ? '' : `<div class="marca">${logo ? `<img src="${logo}" alt="">` : '<i></i>'}${esc(marca.nombre)}</div>`}
    <div class="titular">${esc(titular).replace(/\*(.+?)\*/g, '<em>$1</em>')}</div>
    ${caraAbajo ? `<div class="marca">${logo ? `<img src="${logo}" alt="">` : '<i></i>'}${esc(marca.nombre)}</div>` : ''}
  </div>
</div>
<script>window.__timelines = window.__timelines || {}; window.__timelines['main'] = (window.gsap ? gsap.timeline({ paused: true }) : null);</script>
</body></html>`;
    fs.writeFileSync(path.join(tmp, 'index.html'), html);
    const r = hf(['snapshot', '.', '--at', '0.5', '--no-end', '--keep', '-o', 'fotos'], { cwd: tmp });
    const png = path.join(tmp, 'fotos', 'at-0.5s.png');
    if (!fs.existsSync(png)) throw new Error(`PORTADA_FALLA: ${(r.stderr || r.stdout || '').trim().split(/\r?\n/).slice(-4).join(' | ')}`);
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    ffmpeg(['-i', png, '-vf', 'scale=1080:1920', '-q:v', '2', salida]);
    return { salida, fotograma: +t.toFixed(2), titular };
  } finally {
    // en Windows el navegador puede tardar un momento en soltar los archivos: se reintenta y, si no, se deja
    try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); } catch { /* se borra en la próxima limpieza */ }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { opciones, sueltos } = argumentos(process.argv.slice(2), ['titular', 'en', 'montaje']);
  const [video, salida] = sueltos;
  if (!video || !salida || !opciones.titular) {
    console.error('uso: node build-thumbnail.mjs <vídeo> <salida.jpg> --titular "Texto con *acento*" [--en 1.2] [--montaje montaje.json]');
    process.exit(2);
  }
  try {
    const r = await portada({ video, salida, titular: opciones.titular, en: opciones.en, montaje: opciones.montaje ? leerJson(opciones.montaje) : null });
    console.log(`OK portada → ${r.salida} (fotograma del segundo ${r.fotograma})`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
