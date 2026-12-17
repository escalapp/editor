// Modo «carpeta»: el editor SIN plugin, para instalarlo pegando un solo texto (megaprompt 20).
// El código vive en ~/EscalappEditor/.editor (bajado con curl + tar, sin git) y sus 3 habilidades se copian a
// <config>/skills/editor-<nombre>/ con las rutas ya escritas: así funcionan en cualquier carpeta de Code.
// Las mejoras llegan solas: `editor-editar` y `editor-como-este` lanzan `actualizar --si-toca` (una vez al día).
// En modo plugin (instalado desde el marketplace) `actualizar` no hace nada: ahí las mejoras llegan por Claude.
// Nunca desinstala nada: si encuentra el editor también como plugin, lo APAGA (enabledPlugins: false) para que no
// salga repetido, con copia del settings.json antes. El plugin `escalapp` (el del negocio) no se toca nunca.
// Uso (todo responde JSON):
//   node herramientas/instalar/carpeta.mjs instalar              copia las habilidades y apunta la versión
//   node herramientas/instalar/carpeta.mjs estado                no cambia nada
//   node herramientas/instalar/carpeta.mjs actualizar [--si-toca | --forzar]
//   node herramientas/instalar/carpeta.mjs quitar                borra solo las copias de habilidades hechas aquí
// Variables: CLAUDE_CONFIG_DIR (carpeta de Claude), ESCALAPP_REPO_URL y ESCALAPP_TAR_URL (solo para pruebas).
import path from 'node:path';
import https from 'node:https';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import {
  existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, unlinkSync, rmdirSync, lstatSync,
} from 'node:fs';
import { RAIZ_PLUGIN } from '../comun/rutas.mjs';
import { rutasConfig, leerJson, escribirJson, sello } from './actualizaciones.mjs';
import { ocultarRuta, limpiarTexto, esPrincipal } from './entorno.mjs';

export const PREFIJO = 'editor-';
export const HABILIDADES = ['empezar', 'editar', 'como-este'];
const ESTADO = path.join(RAIZ_PLUGIN, '.escalapp-carpeta.json');
const MARCA = '<!-- escalapp-editor: copia automática (herramientas/instalar/carpeta.mjs). Se rehace al actualizar: no la edites. -->';
const REPO_URL = process.env.ESCALAPP_REPO_URL || 'https://github.com/escalapp/editor';
const UN_DIA_MENOS = 20 * 60 * 60 * 1000; // «una vez al día» con margen
const raiz = RAIZ_PLUGIN.split(path.sep).join('/');

// Borra un archivo o una carpeta entera. OJO: no usar fs.rmSync: en Node 24.12 para Windows dice que ha borrado
// pero NO borra si la ruta tiene tildes o ñ (probado con «Iñaki Peña»; 24.24 ya va bien). unlink/rmdir sí funcionan.
function borrar(p) {
  let st;
  try { st = lstatSync(p); } catch { return false; }
  try {
    if (st.isDirectory()) {
      for (const n of readdirSync(p)) borrar(path.join(p, n));
      rmdirSync(p);
    } else unlinkSync(p);
    return true;
  } catch { return false; }
}

const esObjeto = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);

function carpetaHabilidades() {
  return path.join(rutasConfig().config, 'skills');
}

function leerEstado() {
  try { return JSON.parse(readFileSync(ESTADO, 'utf8')); } catch { return null; }
}

function guardarEstado(e) {
  writeFileSync(ESTADO, `${JSON.stringify(e, null, 2)}\n`, 'utf8');
}

// Archivos del editor (rutas relativas con /), sin el estado ni carpetas que no son del repo.
function listarArchivos(dir = RAIZ_PLUGIN, base = '') {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!base && (e.name === '.git' || e.name === 'node_modules' || e.name === path.basename(ESTADO))) continue;
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listarArchivos(path.join(dir, e.name), rel));
    else out.push(rel);
  }
  return out.sort();
}

// ---------- habilidades ----------

function textoActualizar(nombre) {
  const propia = `${carpetaHabilidades().split(path.sep).join('/')}/${PREFIJO}${nombre}/SKILL.md`;
  return [
    '**Antes de nada (como mucho una vez al día):** lanza',
    `\`NODE "${raiz}/herramientas/instalar/carpeta.mjs" actualizar --si-toca\` (NODE como en \`${PREFIJO}empezar\`).`,
    `Si responde \`actualizado: true\`, di solo «He puesto la versión nueva del editor.» y vuelve a leer \`${propia}\` antes de seguir.`,
    'Si falla o no hay internet, sigue sin decir nada.',
  ].join(' ');
}

// Convierte la habilidad del plugin en la copia del modo carpeta. Devuelve { texto, avisos }.
export function transformar(original, nombre) {
  const avisos = [];
  let t = original.replace(/\r\n/g, '\n');
  const cambiar = (de, a, que) => {
    const antes = t;
    t = t.replace(de, a);
    if (t === antes) avisos.push(`${nombre}: no encuentro ${que}`);
  };
  t = t.replaceAll('${CLAUDE_PLUGIN_ROOT}', raiz);
  cambiar(/^name:[ \t]*.+$/m, `name: ${PREFIJO}${nombre}`, 'el nombre');
  cambiar(/^(---\n[\s\S]*?\n---\n)/, `$1\n${MARCA}\n`, 'la cabecera');
  if (nombre === 'editar') {
    cambiar('Las órdenes se lanzan desde la carpeta del plugin.', `Las órdenes se lanzan desde la carpeta del editor: \`${raiz}\`.`, 'la carpeta del plugin');
  }
  if (nombre === 'editar' || nombre === 'como-este') {
    cambiar(/^(# .+\n)/m, `$1\n${textoActualizar(nombre)}\n`, 'el título');
  }
  if (nombre === 'empezar') {
    cambiar(
      /## 6 · Actualizaciones automáticas\n[\s\S]*?(?=\n## 7 )/,
      `## 6 · Actualizaciones automáticas\n\nYa están encendidas: \`${PREFIJO}editar\` y \`${PREFIJO}como-este\` miran una vez al día si hay versión nueva y la ponen solas. Di «Las mejoras del editor te llegarán solas.»\n`,
      'la sección 6',
    );
  }
  // Las habilidades se llaman entre ellas por su nombre corto: en esta copia llevan el prefijo.
  for (const h of HABILIDADES) t = t.replaceAll(`habilidad \`${h}\``, `habilidad \`${PREFIJO}${h}\``);
  if (t.includes('${CLAUDE_PLUGIN')) avisos.push(`${nombre}: queda una variable del plugin sin cambiar`);
  return { texto: t, avisos };
}

// Copias del editor instaladas como plugin (nunca el plugin `escalapp` del negocio).
function copiasPlugin() {
  const { config } = rutasConfig();
  const ruta = path.join(config, 'plugins', 'installed_plugins.json');
  const info = leerJson(ruta);
  const lista = esObjeto(info.datos?.plugins) ? info.datos.plugins : {};
  const out = [];
  for (const [clave, instalaciones] of Object.entries(lista)) {
    const [nombre, market = ''] = clave.split('@');
    if (nombre !== 'editor') continue;
    let nuestro = market.startsWith('escalapp');
    for (const i of Array.isArray(instalaciones) ? instalaciones : []) {
      try {
        const pj = JSON.parse(readFileSync(path.join(i.installPath, '.claude-plugin', 'plugin.json'), 'utf8'));
        if (`${pj.homepage || ''} ${pj.repository || ''}`.includes('escalapp/editor')) nuestro = true;
      } catch { /* sin plugin.json: se decide por el marketplace */ }
    }
    if (nuestro) out.push(clave);
  }
  return out;
}

function apagarPlugins(claves) {
  if (!claves.length) return { apagados: [], errores: [] };
  const { settings } = rutasConfig();
  let info = leerJson(settings);
  if (info.existe && !info.datos) return { apagados: [], errores: [`settings.json: ${limpiarTexto(info.error)}`] };
  if (!info.existe) info = { ruta: settings, existe: false, datos: {}, sangria: '  ', finalNl: true };
  const enabled = esObjeto(info.datos.enabledPlugins) ? info.datos.enabledPlugins : {};
  const apagar = claves.filter((c) => enabled[c] !== false);
  if (!apagar.length) return { apagados: [], ya_apagados: claves, errores: [] };
  try {
    let copia = null;
    if (info.existe) {
      copia = `${settings}.copia-escalapp-${sello()}`;
      copyFileSync(settings, copia);
    }
    for (const c of apagar) enabled[c] = false;
    info.datos.enabledPlugins = enabled;
    mkdirSync(path.dirname(settings), { recursive: true });
    escribirJson(info, info.datos);
    return { apagados: apagar, ...(copia ? { copia: ocultarRuta(copia) } : {}), errores: [] };
  } catch (e) {
    return { apagados: [], errores: [`settings.json: ${limpiarTexto(e.message)}`] };
  }
}

export async function instalar() {
  const destino = carpetaHabilidades();
  const avisos = [];
  const copiadas = [];
  for (const h of HABILIDADES) {
    const origen = path.join(RAIZ_PLUGIN, 'skills', h, 'SKILL.md');
    if (!existsSync(origen)) { avisos.push(`falta skills/${h}/SKILL.md`); continue; }
    const r = transformar(readFileSync(origen, 'utf8'), h);
    avisos.push(...r.avisos);
    const dir = path.join(destino, PREFIJO + h);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'SKILL.md'), r.texto, 'utf8');
    copiadas.push(PREFIJO + h);
  }
  // Copias viejas de una habilidad que ya no existe (hechas por aquí: llevan la marca).
  const borradas = [];
  if (existsSync(destino)) {
    for (const d of readdirSync(destino)) {
      if (!d.startsWith(PREFIJO) || copiadas.includes(d)) continue;
      const f = path.join(destino, d, 'SKILL.md');
      try {
        if (readFileSync(f, 'utf8').includes(MARCA)) { borrar(path.join(destino, d)); borradas.push(d); }
      } catch { /* no es nuestra */ }
    }
  }
  const plugins = apagarPlugins(copiasPlugin());
  // Versión: si es la primera vez, la de ahora en GitHub (se acaba de bajar) y la lista de archivos.
  let estado = leerEstado();
  if (!estado?.archivos) {
    const sha = await versionRemota().catch(() => null);
    estado = { sha, comprobado: sha ? new Date().toISOString() : null, archivos: listarArchivos() };
    guardarEstado(estado);
  }
  const ok = copiadas.length === HABILIDADES.length && avisos.length === 0 && plugins.errores.length === 0;
  return {
    ok,
    modo: 'carpeta',
    carpeta_editor: ocultarRuta(RAIZ_PLUGIN),
    carpeta_habilidades: ocultarRuta(destino),
    habilidades: copiadas,
    empezar: ocultarRuta(path.join(destino, `${PREFIJO}empezar`, 'SKILL.md')),
    version: estado.sha ? estado.sha.slice(0, 12) : null,
    ...(borradas.length ? { borradas } : {}),
    ...(plugins.apagados.length ? { plugin_apagado: plugins.apagados } : {}),
    ...(plugins.copia ? { copia_settings: plugins.copia } : {}),
    ...(avisos.length ? { avisos } : {}),
    ...(plugins.errores.length ? { errores: plugins.errores } : {}),
  };
}

export function quitar() {
  const destino = carpetaHabilidades();
  const borradas = [];
  for (const h of HABILIDADES) {
    const dir = path.join(destino, PREFIJO + h);
    try {
      if (readFileSync(path.join(dir, 'SKILL.md'), 'utf8').includes(MARCA)) { borrar(dir); borradas.push(PREFIJO + h); }
    } catch { /* no está */ }
  }
  return { ok: true, borradas };
}

export function estado() {
  const destino = carpetaHabilidades();
  const e = leerEstado();
  const habilidades = HABILIDADES.map((h) => {
    const f = path.join(destino, PREFIJO + h, 'SKILL.md');
    let copia = false;
    try { copia = readFileSync(f, 'utf8').includes(MARCA); } catch { /* no está */ }
    return { nombre: PREFIJO + h, copiada: copia };
  });
  return {
    ok: Boolean(e) && habilidades.every((h) => h.copiada),
    modo: e ? 'carpeta' : 'plugin',
    carpeta_editor: ocultarRuta(RAIZ_PLUGIN),
    version: e?.sha ? e.sha.slice(0, 12) : null,
    comprobado: e?.comprobado ?? null,
    habilidades,
    plugin_tambien: copiasPlugin(),
  };
}

// ---------- actualizar ----------

// Descarga con https y SIN conexiones abiertas al acabar. OJO: con fetch, en Node 24 para Windows,
// process.exit() justo después rompe el proceso (aserción de libuv «UV_HANDLE_CLOSING», código 127).
const sinEspera = new https.Agent({ keepAlive: false });
export function bajar(url, ms, saltos = 5) {
  return new Promise((resolver, fallar) => {
    const pet = https.get(url, { agent: sinEspera, headers: { 'User-Agent': 'escalapp-editor' } }, (r) => {
      if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && saltos > 0) {
        r.resume();
        resolver(bajar(new URL(r.headers.location, url).href, ms, saltos - 1));
        return;
      }
      if (r.statusCode !== 200) { r.resume(); fallar(new Error(`GitHub respondió ${r.statusCode}`)); return; }
      const trozos = [];
      r.on('data', (c) => trozos.push(c));
      r.on('end', () => resolver(Buffer.concat(trozos)));
      r.on('error', fallar);
    });
    pet.setTimeout(ms, () => pet.destroy(new Error('se acabó el tiempo')));
    pet.on('error', fallar);
  });
}

// Último commit de main sin git ni API con límite: el «info/refs» de HTTP de git (texto plano).
export async function versionRemota() {
  const texto = (await bajar(`${REPO_URL}.git/info/refs?service=git-upload-pack`, 10000)).toString('utf8');
  const m = texto.match(/([0-9a-f]{40}) refs\/heads\/main/);
  if (!m) throw new Error('no encuentro la versión de main');
  return m[1];
}

// Lee un .tar (ya descomprimido). Quita la primera carpeta (la que pone GitHub). Solo archivos normales.
export function leerTar(buf) {
  const archivos = new Map();
  let i = 0;
  let nombreLargo = null;
  const texto = (a, b) => buf.toString('utf8', a, b).replace(/\0.*$/s, '');
  while (i + 512 <= buf.length) {
    if (buf.subarray(i, i + 512).every((b) => b === 0)) break;
    const tam = parseInt(texto(i + 124, i + 136).trim() || '0', 8);
    const tipo = String.fromCharCode(buf[i + 156] || 48);
    const prefijo = texto(i + 257, i + 262) === 'ustar' ? texto(i + 345, i + 500) : '';
    let nombre = nombreLargo ?? (prefijo ? `${prefijo}/${texto(i, i + 100)}` : texto(i, i + 100));
    const datos = buf.subarray(i + 512, i + 512 + tam);
    i += 512 + Math.ceil(tam / 512) * 512;
    if (tipo === 'x') { // cabecera pax: puede traer el nombre largo
      nombreLargo = datos.toString('utf8').match(/^\d+ path=(.*)$/m)?.[1] ?? null;
      continue;
    }
    nombreLargo = null;
    if (tipo === 'g' || tipo === '5') continue;
    if (tipo !== '0' && tipo !== '\0') continue; // enlaces y raros: fuera
    const partes = nombre.split('/').slice(1);
    if (!partes.length || partes.some((p) => p === '..' || p === '' || p.includes(':') || p.includes('\\'))) continue;
    archivos.set(partes.join('/'), Buffer.from(datos));
  }
  return archivos;
}

function escribirSiCambia(rel, datos) {
  const f = path.join(RAIZ_PLUGIN, ...rel.split('/'));
  try { if (readFileSync(f).equals(datos)) return false; } catch { /* nuevo */ }
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, datos);
  return true;
}

function borrarVacias(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      const d = path.join(dir, e.name);
      borrarVacias(d);
      try { if (!readdirSync(d).length) rmdirSync(d); } catch { /* sigue */ }
    }
  }
}

export async function actualizar({ siToca = false, forzar = false } = {}) {
  const e = leerEstado();
  if (!e) return { ok: true, modo: 'plugin', actualizado: false, mensaje: 'Instalado como plugin: las mejoras llegan por Claude.' };
  if (siToca && !forzar && e.comprobado && Date.now() - Date.parse(e.comprobado) < UN_DIA_MENOS) {
    return { ok: true, modo: 'carpeta', actualizado: false, mirado: false, version: e.sha?.slice(0, 12) ?? null, mensaje: 'Hoy ya se miró.' };
  }
  let sha;
  try { sha = await versionRemota(); } catch (err) {
    return { ok: true, modo: 'carpeta', actualizado: false, sin_conexion: true, mensaje: `No se pudo mirar si hay versión nueva: ${limpiarTexto(err.message)}` };
  }
  if (sha === e.sha && !forzar) {
    guardarEstado({ ...e, comprobado: new Date().toISOString() });
    return { ok: true, modo: 'carpeta', actualizado: false, version: sha.slice(0, 12), mensaje: 'Ya tienes la última versión.' };
  }
  let nuevos;
  try {
    const url = process.env.ESCALAPP_TAR_URL || `https://codeload.github.com/escalapp/editor/tar.gz/${sha}`;
    nuevos = leerTar(gunzipSync(await bajar(url, 120000)));
    if (!nuevos.has('skills/empezar/SKILL.md') || !nuevos.has('herramientas/instalar/carpeta.mjs')) throw new Error('la descarga no trae el editor completo');
  } catch (err) {
    return { ok: false, modo: 'carpeta', actualizado: false, error: `No se pudo bajar la versión nueva: ${limpiarTexto(err.message)}` };
  }
  let cambiados = 0;
  let borrados = 0;
  for (const [rel, datos] of nuevos) if (escribirSiCambia(rel, datos)) cambiados++;
  // Solo se borra lo que era del editor (lista de la versión anterior) y ya no está: nada del cliente.
  for (const rel of e.archivos || []) {
    if (nuevos.has(rel)) continue;
    if (borrar(path.join(RAIZ_PLUGIN, ...rel.split('/')))) borrados++;
  }
  borrarVacias(RAIZ_PLUGIN);
  guardarEstado({ sha, comprobado: new Date().toISOString(), archivos: [...nuevos.keys()].sort() });
  // Las habilidades se rehacen con el carpeta.mjs NUEVO (el que hay en memoria es el viejo).
  const h = spawnSync(process.execPath, [path.join(RAIZ_PLUGIN, 'herramientas', 'instalar', 'carpeta.mjs'), 'instalar'], { encoding: 'utf8' });
  let habilidades = null;
  try { habilidades = JSON.parse(h.stdout); } catch { /* abajo */ }
  return {
    ok: Boolean(habilidades?.ok),
    modo: 'carpeta',
    actualizado: true,
    version_antes: e.sha?.slice(0, 12) ?? null,
    version: sha.slice(0, 12),
    cambiados,
    borrados,
    ...(habilidades?.ok ? {} : { error: 'Versión nueva puesta, pero no se pudieron copiar las habilidades', detalle: limpiarTexto((h.stderr || h.stdout || '').slice(0, 400)) }),
  };
}

if (esPrincipal(import.meta.url)) {
  const [orden, ...resto] = process.argv.slice(2);
  let r;
  if (orden === 'instalar') r = await instalar();
  else if (orden === 'estado') r = estado();
  else if (orden === 'quitar') r = quitar();
  else if (orden === 'actualizar') r = await actualizar({ siToca: resto.includes('--si-toca'), forzar: resto.includes('--forzar') });
  else {
    console.error('uso: node carpeta.mjs instalar | estado | quitar | actualizar [--si-toca | --forzar]');
    process.exit(2);
  }
  console.log(JSON.stringify(r, null, 2));
  process.exitCode = r.ok ? 0 : 1; // sin process.exit(): deja cerrar las conexiones (ver bajar())
}
