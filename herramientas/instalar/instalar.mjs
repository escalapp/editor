// A4 · Instala lo que falte para editar: ffmpeg + ffprobe, yt-dlp, gallery-dl (opcional), whisper-cli (opcional)
// y el Chrome de render que trae HyperFrames. Node solo si el que hay es más viejo que node_min.
// Transcripción: siempre deja al menos un motor gratis. whisper-cli donde se pueda (portable en Windows, brew en Mac);
// si no se puede, no arranca o (Windows) la carpeta del usuario lleva tildes o ñ, Parakeet
// (`hyperframes models install parakeet`, ~640 MB, sin compilar nada).
//   · Windows: winget en modo usuario (sin administrador) si existe; si no, portables.
//   · Mac: brew SOLO si ya está instalado (Homebrew nunca se instala); si no, portables. ffmpeg y ffprobe, siempre
//     portables: el ffmpeg de Homebrew no trae zscale (HDR → SDR). Un ffmpeg que ya haya sin zscale se cambia por el portable.
//   · yt-dlp: si el que hay es más viejo que yt_dlp_min (requisitos.json), se pone el portable fijado en .bin (va delante del PATH).
//   · Portables: a ~/EscalappEditor/.bin, bajados de su web oficial y comprobados con su suma SHA-256.
//   · Nunca sudo, nunca scripts remotos (curl | sh), nunca contraseñas.
// Se puede repetir (A6): lo que ya está no se toca y, si no falta nada, dice «ya estaba todo listo».
// Uso:
//   node herramientas/instalar/instalar.mjs            → solo dice qué instalaría (no toca nada)
//   node herramientas/instalar/instalar.mjs --si       → instala sin preguntar (Claude ya pidió permiso)
//   ... --portable   fuerza los portables (sin winget ni brew)
//   ... --forzar     instala en .bin aunque ya exista en el sistema (para pruebas y CI)
// Salida: progreso por stderr y un JSON final por stdout.
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, rmSync, renameSync, copyFileSync, chmodSync, linkSync, symlinkSync,
  createWriteStream, readdirSync, writeFileSync, readFileSync,
} from 'node:fs';
import { CARPETAS, REQUISITOS, crearCarpetas, hyperframes } from '../comun/rutas.mjs';
import {
  ES_WIN, ES_MAC, EXE, PLATAFORMA, DIR_NODE, NODE_PORTABLE, NAVEGADOR_TXT, COMPONENTES,
  prepararEntorno, infoNode, infoComponente, infoChrome, gestorWinget, gestorBrew, buscarEnWinget,
  buscarArchivo, ocultarRuta, limpiarTexto, apuntarError, compararVersiones, discoLibreGB, esPrincipal, chromeDelSistema, copiarCarpeta,
  rutaComponente, enPathOriginal, infoParakeet, rutasQueRompenWhisper, carpetaAsciiWhisper,
} from './entorno.mjs';
import { infoTranscripcion, ffmpegTieneZscale, ytDlpDesactualizado } from './comprobar.mjs';

const ARGS = new Set(process.argv.slice(2));
const SI = ARGS.has('--si');
const PORTABLE = ARGS.has('--portable');
const FORZAR = ARGS.has('--forzar');
const DESCARGAS = path.join(CARPETAS.bin, '.descargas');
// Opcionales que ya fallaron en este ordenador: no se reintentan en cada repetición (A6) salvo con --forzar
// o si cambia la forma de instalar (por ejemplo, el cliente instala brew).
const NO_DISPONIBLE = path.join(CARPETAS.bin, 'no-disponible.json');
// ffmpeg que ya hay pero sin zscale (por ejemplo, el de Homebrew): se cambia por el portable, que sí lo trae.
const CAMBIAR_POR_PORTABLE = new Set();

function leerNoDisponible() {
  try { return JSON.parse(readFileSync(NO_DISPONIBLE, 'utf8')); } catch { return {}; }
}
function huellaMetodos(id) { return metodosPara(id).join('+') || 'ninguno'; }

const log = (m) => process.stderr.write(`${m}\n`);

// ---------- descargas con suma ----------
async function descargar(url, sha256Esperado) {
  mkdirSync(DESCARGAS, { recursive: true });
  const nombre = `${(sha256Esperado || 'x').slice(0, 12)}-${decodeURIComponent(url.split('/').pop())}`;
  const destino = path.join(DESCARGAS, nombre);
  if (existsSync(destino)) return destino; // ya bajado y comprobado en esta misma instalación
  const parcial = `${destino}.parte`;
  let ultimoError;
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30 * 60 * 1000) });
      if (!res.ok || !res.body) throw new Error(`la descarga respondió ${res.status}`);
      const total = Number(res.headers.get('content-length')) || 0;
      const hash = createHash('sha256');
      const out = createWriteStream(parcial);
      let bajado = 0;
      let siguienteAviso = 0.25;
      for await (const trozo of res.body) {
        hash.update(trozo);
        bajado += trozo.length;
        if (!out.write(trozo)) await new Promise((r) => out.once('drain', r));
        if (total && bajado / total >= siguienteAviso) {
          log(`   … ${Math.round((bajado / total) * 100)} %`);
          siguienteAviso += 0.25;
        }
      }
      await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
      const suma = hash.digest('hex');
      if (sha256Esperado && suma.toLowerCase() !== sha256Esperado.toLowerCase()) {
        rmSync(parcial, { force: true });
        throw new Error('la suma SHA-256 no coincide (descarga dañada o cambiada): no se usa');
      }
      renameSync(parcial, destino);
      return destino;
    } catch (e) {
      ultimoError = e;
      rmSync(parcial, { force: true });
      if (/SHA-256/.test(e.message)) break;
      log(`   intento ${intento} fallido: ${limpiarTexto(e.message)}`);
    }
  }
  throw ultimoError;
}

async function sumaPublicada(urlSumas, nombreArchivo) {
  const res = await fetch(urlSumas, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`no pude leer las sumas publicadas (${res.status})`);
  const linea = (await res.text()).split(/\r?\n/).find((l) => l.trim().endsWith(` ${nombreArchivo}`));
  if (!linea) throw new Error(`las sumas publicadas no incluyen ${nombreArchivo}`);
  return linea.trim().split(/\s+/)[0];
}

// ---------- descomprimir ----------
function correr(cmd, args, opciones = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26, ...opciones });
  if (r.error) throw new Error(`${path.basename(cmd)}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} terminó con código ${r.status}: ${(r.stderr || r.stdout || '').trim().slice(-400)}`);
  return r;
}

function descomprimir(archivo, carpeta) {
  rmSync(carpeta, { recursive: true, force: true });
  mkdirSync(carpeta, { recursive: true });
  const esZip = /\.zip$/i.test(archivo);
  if (ES_WIN) {
    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    try {
      if (!existsSync(tar)) throw new Error('sin tar.exe');
      correr(tar, ['-xf', archivo, '-C', carpeta]);
      return;
    } catch (e) {
      if (!esZip) throw e;
      // Plan B: PowerShell (Windows 10 antiguo sin tar.exe).
      const q = (s) => `'${s.replace(/'/g, "''")}'`;
      correr('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        `$ProgressPreference='SilentlyContinue'; Expand-Archive -LiteralPath ${q(archivo)} -DestinationPath ${q(carpeta)} -Force`]);
      return;
    }
  }
  if (esZip) correr('/usr/bin/ditto', ['-x', '-k', archivo, carpeta]);
  else correr('/usr/bin/tar', ['-xzf', archivo, '-C', carpeta]);
}

// ---------- dejar el programa en .bin ----------
function ponerEnBin(origen, nombre, { enlazar = false } = {}) {
  mkdirSync(CARPETAS.bin, { recursive: true });
  const destino = path.join(CARPETAS.bin, nombre + EXE);
  if (path.resolve(origen) === path.resolve(destino)) return destino;
  rmSync(destino, { force: true });
  if (enlazar) {
    try {
      // Windows: enlace duro (no pide administrador). Mac: enlace simbólico.
      if (ES_WIN) linkSync(origen, destino); else symlinkSync(origen, destino);
      return destino;
    } catch { /* si no se puede enlazar, se copia */ }
  }
  copyFileSync(origen, destino);
  if (!ES_WIN) chmodSync(destino, 0o755);
  return destino;
}

// ---------- métodos ----------
function porWinget(id, comp) {
  const winget = gestorWinget();
  const paquete = REQUISITOS.winget?.[id];
  if (!winget || !paquete) throw new Error('winget no disponible para este programa');
  log(`   winget: ${paquete} (modo usuario)…`);
  const r = spawnSync(winget, [
    'install', '--id', paquete, '--exact', '--scope', 'user', '--silent',
    '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity', '--skip-dependencies',
  ], { encoding: 'utf8', windowsHide: true, timeout: 30 * 60 * 1000, maxBuffer: 1 << 26 });
  const ruta = buscarEnWinget(paquete, comp.exe + EXE);
  if (!ruta) {
    const salida = `${r.stdout || ''}${r.stderr || ''}`.split(/\r?\n/).filter((l) => /\w/.test(l)).slice(-3).join(' | ');
    throw new Error(`winget terminó (código ${r.status}) y no encuentro ${comp.exe}: ${salida}`);
  }
  ponerEnBin(ruta, comp.exe, { enlazar: true });
}

function porBrew(id, comp) {
  const brew = gestorBrew();
  const formula = REQUISITOS.brew?.[id];
  if (!brew || !formula) throw new Error('brew no disponible para este programa');
  log(`   brew: ${formula}…`);
  const env = {
    ...process.env, HOMEBREW_NO_AUTO_UPDATE: '1', HOMEBREW_NO_INSTALL_CLEANUP: '1',
    HOMEBREW_NO_ENV_HINTS: '1', HOMEBREW_NO_ANALYTICS: '1', NONINTERACTIVE: '1',
  };
  correr(brew, ['install', formula], { env, timeout: 30 * 60 * 1000 });
  const prefijo = correr(brew, ['--prefix'], { env }).stdout.trim();
  const ruta = path.join(prefijo, 'bin', comp.exe);
  if (!existsSync(ruta)) throw new Error(`brew instaló ${formula} pero no encuentro ${comp.exe}`);
  ponerEnBin(ruta, comp.exe, { enlazar: true });
}

async function porPortable(id, comp) {
  const d = REQUISITOS.portables?.[id]?.[PLATAFORMA];
  if (!d) throw new Error(`no hay portable oficial de ${id} para ${PLATAFORMA}`);
  log(`   descargando ${id} (portable oficial)…`);
  const archivo = await descargar(d.url, d.sha256);
  if (!/\.zip$/i.test(d.url)) {
    ponerEnBin(archivo, comp.exe);
    return;
  }
  const carpeta = path.join(DESCARGAS, `x-${d.sha256.slice(0, 12)}`);
  if (!existsSync(carpeta) || !buscarArchivo(carpeta, d.dentro, 6)) descomprimir(archivo, carpeta);
  const exe = buscarArchivo(carpeta, d.dentro, 6);
  if (!exe) throw new Error(`el paquete de ${id} no trae ${d.dentro}`);
  if (d.carpeta) {
    // Programas que necesitan sus librerías al lado (whisper-cli): se copia su carpeta entera.
    const destino = path.join(CARPETAS.bin, d.carpeta);
    rmSync(destino, { recursive: true, force: true });
    copiarCarpeta(path.dirname(exe), destino);
    if (!ES_WIN) chmodSync(path.join(destino, d.dentro), 0o755);
    return;
  }
  ponerEnBin(exe, comp.exe);
}

async function nodePortable() {
  const np = REQUISITOS.node_portable;
  const plat = `${ES_WIN ? 'win' : 'darwin'}-${process.arch === 'arm64' ? 'arm64' : 'x64'}`;
  const ext = ES_WIN ? 'zip' : 'tar.gz';
  const nombre = `node-v${np.version}-${plat}.${ext}`;
  const url = np.url.replace(/\{version\}/g, np.version).replace('{plataforma}', plat).replace('{ext}', ext);
  const suma = np.sha256?.[plat] || await sumaPublicada(np.sumas.replace(/\{version\}/g, np.version), nombre);
  log(`   descargando Node ${np.version} (portable oficial de nodejs.org)…`);
  const archivo = await descargar(url, suma);
  const carpeta = path.join(DESCARGAS, `x-node-${np.version}`);
  descomprimir(archivo, carpeta);
  const dentro = readdirSync(carpeta).find((n) => n.startsWith('node-v'));
  if (!dentro) throw new Error('el paquete de Node no tiene la carpeta esperada');
  if (process.execPath.startsWith(DIR_NODE)) throw new Error('no puedo cambiar el Node portable mientras se está usando');
  rmSync(DIR_NODE, { recursive: true, force: true });
  renameSync(path.join(carpeta, dentro), DIR_NODE);
}

// ---------- plan ----------
function enBin(comp) {
  if (comp.id === 'whisper-cli') {
    return Boolean(buscarArchivo(path.join(CARPETAS.bin, 'whisper'), `whisper-cli${EXE}`, 2)) ||
      existsSync(path.join(CARPETAS.bin, `whisper-cli${EXE}`));
  }
  return existsSync(path.join(CARPETAS.bin, comp.exe + EXE));
}

function hacePlan() {
  prepararEntorno();
  const plan = [];
  const ya = [];
  const node = infoNode();
  const nodeFalta = !node.ok || (FORZAR && !existsSync(NODE_PORTABLE));
  if (nodeFalta) plan.push('node'); else ya.push('node');
  const noDisponible = leerNoDisponible();
  const saltados = [];
  for (const c of COMPONENTES) {
    const info = infoComponente(c);
    const sinZscale = c.id === 'ffmpeg' && info.ok && Boolean(REQUISITOS.portables?.ffmpeg?.[PLATAFORMA]) && ffmpegTieneZscale() === false;
    // yt-dlp viejo (winget/brew/PATH): YouTube lo rechaza. Se pone el portable fijado en .bin, que va delante del PATH.
    const ytViejo = c.id === 'yt-dlp' && ytDlpDesactualizado(info) && Boolean(REQUISITOS.portables?.['yt-dlp']?.[PLATAFORMA]);
    if (sinZscale || ytViejo) CAMBIAR_POR_PORTABLE.add(c.id);
    const falta = !info.ok || (FORZAR && !enBin(c)) || sinZscale || ytViejo;
    if (falta && !c.requerido && !FORZAR && noDisponible[c.id] === huellaMetodos(c.id)) saltados.push(c.id);
    else if (falta) plan.push(c.id);
    else ya.push(c.id);
  }
  if (!infoChrome().ok) plan.push('chrome'); else ya.push('chrome');
  // Va al final: si whisper-cli se instala en esta vuelta, ya no hace falta Parakeet.
  if (!infoTranscripcion().gratis_ok) plan.push('transcripcion'); else ya.push('transcripcion');
  return { plan, ya, saltados };
}

function metodosPara(id) {
  const m = [];
  if (!PORTABLE) {
    if (ES_WIN && gestorWinget() && REQUISITOS.winget?.[id]) m.push('winget');
    if (ES_MAC && gestorBrew() && REQUISITOS.brew?.[id]) m.push('brew');
  }
  if (id === 'node' || REQUISITOS.portables?.[id]?.[PLATAFORMA]) m.push('portable');
  return m;
}

async function instalarNode() {
  const errores = [];
  for (const m of metodosPara('node')) {
    try {
      if (m === 'brew') porBrew('node', { exe: 'node' });
      else await nodePortable();
      prepararEntorno();
      const n = infoNode();
      if (n.ok && (!FORZAR || existsSync(NODE_PORTABLE) || m === 'brew')) return { ok: true, metodo: m };
      errores.push(`${m}: instalado pero la versión no llega a ${REQUISITOS.node_min}`);
    } catch (e) {
      errores.push(`${m}: ${e.message}`);
    }
  }
  return { ok: false, errores };
}

async function instalarComponente(comp) {
  const errores = [];
  const metodos = CAMBIAR_POR_PORTABLE.has(comp.id) ? ['portable'] : metodosPara(comp.id);
  for (const m of metodos) {
    try {
      if (m === 'winget') porWinget(comp.id, comp);
      else if (m === 'brew') porBrew(comp.id, comp);
      else await porPortable(comp.id, comp);
      prepararEntorno();
      const info = infoComponente(comp);
      if (info.ok && !(comp.id === 'yt-dlp' && ytDlpDesactualizado(info))) return { ok: true, metodo: m, version: info.version };
      errores.push(`${m}: se instaló pero no arranca (${info.error || 'sin detalle'})`);
      // Un portable que no arranca (p. ej. falta una librería de Windows) no se deja a medias.
      if (m === 'portable') {
        rmSync(path.join(CARPETAS.bin, comp.exe + EXE), { force: true });
        const d = REQUISITOS.portables?.[comp.id]?.[PLATAFORMA];
        if (d?.carpeta) rmSync(path.join(CARPETAS.bin, d.carpeta), { recursive: true, force: true });
      }
    } catch (e) {
      errores.push(`${m}: ${e.message}`);
    }
  }
  if (!errores.length) errores.push(`no hay forma de instalarlo en ${PLATAFORMA} sin brew`);
  return { ok: false, errores };
}

function instalarChrome() {
  // HyperFrames baja y comprueba su propio chrome-headless-shell (versión fija dentro del paquete).
  prepararEntorno();
  log('   preparando el navegador de render de HyperFrames (la primera vez baja unos 150 MB)…');
  const r = hyperframes(['browser', 'ensure'], { timeout: 30 * 60 * 1000 });
  prepararEntorno();
  const info = infoChrome();
  if (info.ok) return { ok: true, metodo: 'hyperframes' };
  const detalle = limpiarTexto(`${r.error ? r.error.message : ''} ${(r.stderr || r.stdout || '').trim().slice(-500)}`.trim());
  // Plan B: el Chrome normal del ordenador (HyperFrames lo acepta, algo más lento).
  const sistema = chromeDelSistema();
  if (sistema) {
    writeFileSync(NAVEGADOR_TXT, sistema);
    prepararEntorno();
    if (infoChrome().ok) return { ok: true, metodo: 'chrome-del-sistema', aviso: 'Se usará el Chrome del ordenador para el render.' };
  }
  return { ok: false, errores: [`hyperframes browser ensure: ${detalle || `código ${r.status}`}`] };
}

// Motor gratis de transcripción: si whisper-cli no quedó puesto (no hay forma en este ordenador o no arranca),
// Parakeet. HyperFrames lo baja y lo comprueba (modelo con su suma y runtime sherpa-onnx de npm).
function instalarMotorGratis() {
  prepararEntorno();
  if (infoTranscripcion().gratis_ok) return { ok: true, ya: true };
  const p = infoParakeet();
  if (!p.soportado) return { ok: false, errores: [`no hay un whisper-cli que funcione aquí y ${p.motivo}`] };
  log('   preparando Parakeet, el motor gratis de transcripción (descarga única de unos 640 MB)…');
  const r = hyperframes(['models', 'install', 'parakeet', '--json'], { timeout: 45 * 60 * 1000 });
  prepararEntorno();
  if (infoParakeet().ok) return { ok: true, metodo: 'parakeet', aviso: 'Para transcribir se usa Parakeet (gratis y en tu ordenador).' };
  const salida = `${r.error ? r.error.message : ''} ${(r.stdout || '').trim().slice(-300)} ${(r.stderr || '').trim().slice(-300)}`.trim();
  return { ok: false, errores: [`hyperframes models install parakeet: ${salida || `código ${r.status}`}`] };
}

// Lo instalado con winget o brew (en esta vuelta o en otra) se enlaza en .bin si la terminal de Claude
// no lo ve todavía: así todas las herramientas lo encuentran sin reiniciar la app.
function asegurarEnBin() {
  const enlazados = [];
  for (const c of COMPONENTES) {
    if (existsSync(path.join(CARPETAS.bin, c.exe + EXE))) continue;
    if (c.id === 'whisper-cli' && buscarArchivo(path.join(CARPETAS.bin, 'whisper'), `whisper-cli${EXE}`, 2)) continue;
    if (enPathOriginal(c.exe)) continue;
    const ruta = rutaComponente(c);
    if (ruta && infoComponente(c).ok) {
      try { ponerEnBin(ruta, c.exe, { enlazar: true }); enlazados.push(c.id); } catch { /* se queda como está */ }
    }
  }
  return enlazados;
}

// ---------- principal ----------
async function principal() {
  const inicio = Date.now();
  if (compararVersiones(process.version, '18.17.0') < 0) {
    return { ok: false, mensaje: `Este Node (${process.version}) es demasiado viejo para el instalador: usa el arranque de la skill empezar.` };
  }
  const { plan, ya, saltados } = hacePlan();
  const requeridos = new Set(['node', 'chrome', 'transcripcion', ...COMPONENTES.filter((c) => c.requerido).map((c) => c.id)]);
  const libre = discoLibreGB();
  const avisos = [];
  if (libre !== null && libre < 5) avisos.push(`Queda poco disco (${libre} GB). Hacen falta unos 5 GB.`);

  if (!SI) {
    const t = infoTranscripcion();
    if (t.aviso) avisos.push(t.aviso);
    const metodo = Object.fromEntries(plan.filter((p) => p !== 'chrome' && p !== 'transcripcion')
      .map((p) => [p, CAMBIAR_POR_PORTABLE.has(p) ? (p === 'yt-dlp' ? 'portable (el que hay está desactualizado)' : 'portable (el que hay no trae zscale)') : (metodosPara(p)[0] || 'ninguno')]));
    if (plan.includes('transcripcion')) {
      metodo.transcripcion = plan.includes('whisper-cli') && (!rutasQueRompenWhisper().length || carpetaAsciiWhisper()) ? 'whisper-cli (si no se puede, parakeet)' : 'parakeet';
    }
    return {
      ok: true,
      simulacion: true,
      instalaria: plan,
      ya_estaba: ya,
      ...(saltados.length ? { opcionales_no_disponibles: saltados } : {}),
      metodo,
      avisos,
      mensaje: plan.length ? `Faltan: ${plan.join(', ')}. Repite con --si para instalarlo.` : 'ya estaba todo listo',
    };
  }

  crearCarpetas();
  const noDisponible = leerNoDisponible();
  const instalado = [];
  const fallos = [];
  for (const id of plan) {
    log(`→ ${id}`);
    let r;
    if (id === 'node') r = await instalarNode();
    else if (id === 'chrome') r = instalarChrome();
    else if (id === 'transcripcion') {
      r = instalarMotorGratis();
      if (r.ya) { ya.push(id); continue; }
    } else {
      const comp = COMPONENTES.find((c) => c.id === id);
      // ffprobe suele llegar con ffmpeg: si ya está, no se repite.
      if (!FORZAR && !CAMBIAR_POR_PORTABLE.has(id) && infoComponente(comp).ok) { ya.push(id); continue; }
      if (FORZAR && enBin(comp) && infoComponente(comp).ok) { ya.push(id); continue; }
      r = await instalarComponente(comp);
    }
    if (r.ok) {
      instalado.push({ id, metodo: r.metodo, ...(r.version ? { version: r.version } : {}) });
      if (r.aviso) avisos.push(r.aviso);
    } else {
      const requerido = requeridos.has(id);
      fallos.push({ id, requerido, errores: r.errores.map(limpiarTexto) });
      if (!requerido) {
        noDisponible[id] = huellaMetodos(id);
        avisos.push(id === 'gallery-dl'
          ? 'gallery-dl no se pudo poner (es opcional: para bajar reels se usará yt-dlp).'
          : `${id} no se pudo poner (opcional).`);
      }
    }
  }
  rmSync(DESCARGAS, { recursive: true, force: true });
  for (const x of instalado) delete noDisponible[x.id];
  try { writeFileSync(NO_DISPONIBLE, JSON.stringify(noDisponible, null, 2)); } catch { /* no es grave */ }
  const enlazados = asegurarEnBin();
  if (enlazados.length) log(`   enlazados en .bin: ${enlazados.join(', ')}`);

  const transcripcion = infoTranscripcion();
  if (transcripcion.aviso) avisos.push(transcripcion.aviso);
  const graves = fallos.filter((f) => f.requerido);
  if (graves.length) apuntarError('instalar', graves.map((f) => f.id).join(', '), graves.map((f) => `${f.id}: ${f.errores.join(' / ')}`).join('\n'));
  const node = infoNode();
  return {
    ok: graves.length === 0,
    instalado,
    ya_estaba: ya,
    ...(saltados.length ? { opcionales_no_disponibles: saltados } : {}),
    fallos,
    avisos,
    node_llamar: node.llamar,
    transcripcion: { gratis: transcripcion.gratis, scribe: transcripcion.scribe },
    carpeta_trabajo: ocultarRuta(CARPETAS.bin.replace(/[\\/]\.bin$/, '')),
    segundos: Math.round((Date.now() - inicio) / 1000),
    mensaje: graves.length
      ? `No se pudo instalar: ${graves.map((f) => f.id).join(', ')}.`
      : instalado.length ? `Instalado: ${instalado.map((i) => i.id).join(', ')}.` : 'ya estaba todo listo',
  };
}

if (esPrincipal(import.meta.url)) {
  principal()
    .then((r) => {
      console.log(JSON.stringify(r, null, 2));
      process.exit(r.ok ? 0 : 1);
    })
    .catch((e) => {
      apuntarError('instalar', 'general', e);
      console.log(JSON.stringify({ ok: false, mensaje: limpiarTexto(e.message) }, null, 2));
      process.exit(1);
    });
}
