// B1-B3 · La marca del cliente: se guarda en ~/EscalappEditor/marca/marca.json (+ marca/logo.<ext>).
// Todas las plantillas leen de aquí; el código no lleva colores, textos ni nombres fijos.
//
// Formato de marca.json (versión 1):
//   {
//     "version": 1,
//     "nombre": "Nombre del negocio",
//     "colores": { "principal": "#RRGGBB", "secundario": "#RRGGBB", "acento": "#RRGGBB" | null },
//     "logo": "logo.png" | null,            // nombre del archivo dentro de marca/
//     "sin_logo": true,                      // solo si el cliente dijo que no tiene logo
//     "fuente": "Montserrat" | "Inter" | "Anton" | "Bebas Neue" | "Poppins",
//     "tono": "cercano" | "serio" | "enérgico",
//     "cta": "Comenta PLAN",
//     "idioma": "es",                        // código corto: es, eu, ca, en, gl, pt…
//     "actualizado": "fecha ISO"
//   }
//
// Uso:
//   node herramientas/instalar/marca.mjs leer
//   node herramientas/instalar/marca.mjs guardar --nombre "…" --colores "#111111,#FFFFFF,#E94560" --logo "<ruta>|ninguno" \
//        --fuente "Montserrat" --tono cercano --cta "Comenta PLAN" --idioma es
//   node herramientas/instalar/marca.mjs cambiar --cta "Escríbeme RETO"      (solo lo que se pasa; el resto se queda)
//   node herramientas/instalar/marca.mjs carpeta                              (abre la carpeta marca/ para dejar el logo)
import path from 'node:path';
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { CARPETAS, MARCA_JSON } from '../comun/rutas.mjs';
import { ES_WIN, ES_MAC, ocultarRuta, esPrincipal } from './entorno.mjs';

export const FUENTES = ['Montserrat', 'Inter', 'Anton', 'Bebas Neue', 'Poppins'];
export const TONOS = ['cercano', 'serio', 'enérgico'];
const EXT_LOGO = ['.png', '.jpg', '.jpeg', '.svg', '.webp'];
const OBLIGATORIOS = ['nombre', 'colores', 'fuente', 'tono', 'cta', 'idioma'];

function sinTildes(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function normalizarColor(c) {
  let s = String(c).trim();
  if (!s.startsWith('#')) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/i.test(s)) s = `#${s.slice(1).split('').map((x) => x + x).join('')}`;
  if (!/^#[0-9a-f]{6}$/i.test(s)) throw new Error(`«${c}» no es un color válido (usa el formato #RRGGBB, por ejemplo #E94560)`);
  return s.toUpperCase();
}

function normalizarFuente(f) {
  const x = FUENTES.find((n) => sinTildes(n).replace(/\s+/g, '') === sinTildes(f).replace(/\s+/g, ''));
  if (!x) throw new Error(`La letra tiene que ser una de estas: ${FUENTES.join(', ')}`);
  return x;
}

function normalizarTono(t) {
  const x = TONOS.find((n) => sinTildes(n) === sinTildes(t));
  if (!x) throw new Error(`El tono tiene que ser uno de estos: ${TONOS.join(', ')}`);
  return x;
}

function normalizarIdioma(i) {
  const s = sinTildes(i);
  const nombres = { espanol: 'es', castellano: 'es', euskera: 'eu', euskara: 'eu', catalan: 'ca', catala: 'ca', ingles: 'en', english: 'en', gallego: 'gl', galego: 'gl', portugues: 'pt', frances: 'fr', italiano: 'it', aleman: 'de' };
  const codigo = nombres[s] || s;
  if (!/^[a-z]{2,3}(-[a-z]{2})?$/.test(codigo)) throw new Error(`«${i}» no es un idioma que entienda (usa es, eu, ca, en…)`);
  return codigo;
}

export function leerMarca() {
  if (!existsSync(MARCA_JSON)) return null;
  try { return JSON.parse(readFileSync(MARCA_JSON, 'utf8')); } catch { return null; }
}

export function faltanDatos(m) {
  if (!m) return [...OBLIGATORIOS, 'logo'];
  const f = OBLIGATORIOS.filter((k) => m[k] === undefined || m[k] === null || m[k] === '');
  if (m.colores && (!m.colores.principal || !m.colores.secundario)) f.push('colores');
  if (!m.sin_logo && (!m.logo || !existsSync(path.join(CARPETAS.marca, m.logo)))) f.push('logo');
  return [...new Set(f)];
}

function copiarLogo(origen) {
  const ruta = path.resolve(origen);
  if (!existsSync(ruta) || !statSync(ruta).isFile()) throw new Error('No encuentro el archivo del logo en esa ruta');
  const ext = path.extname(ruta).toLowerCase();
  if (!EXT_LOGO.includes(ext)) throw new Error(`El logo tiene que ser una imagen (${EXT_LOGO.join(', ')})`);
  mkdirSync(CARPETAS.marca, { recursive: true });
  const destino = path.join(CARPETAS.marca, `logo${ext === '.jpeg' ? '.jpg' : ext}`);
  if (path.resolve(destino) !== ruta) {
    const tmp = `${destino}.nuevo`;
    copyFileSync(ruta, tmp);
    // Fuera los logos viejos (de otra extensión) para que no haya dos.
    for (const n of readdirSync(CARPETAS.marca)) {
      if (/^logo\.(png|jpe?g|svg|webp)$/i.test(n)) rmSync(path.join(CARPETAS.marca, n), { force: true });
    }
    copyFileSync(tmp, destino);
    rmSync(tmp, { force: true });
  }
  return path.basename(destino);
}

function leerArgs(lista) {
  const out = {};
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (!a.startsWith('--')) continue;
    const [k, v] = a.includes('=') ? [a.slice(2, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a.slice(2), lista[i + 1]];
    if (!a.includes('=')) i++;
    out[k] = v;
  }
  return out;
}

export function aplicarCambios(base, datos) {
  const m = { version: 1, nombre: null, colores: null, logo: null, fuente: null, tono: null, cta: null, idioma: null, ...(base || {}) };
  if (datos.nombre !== undefined) {
    const n = String(datos.nombre).trim();
    if (!n) throw new Error('El nombre del negocio no puede estar vacío');
    m.nombre = n;
  }
  if (datos.colores !== undefined) {
    const lista = String(datos.colores).split(/[,\s;]+/).filter(Boolean).map(normalizarColor);
    if (lista.length < 2 || lista.length > 3) throw new Error('Hacen falta 2 o 3 colores');
    m.colores = { principal: lista[0], secundario: lista[1], acento: lista[2] || null };
  }
  for (const papel of ['principal', 'secundario', 'acento']) {
    if (datos[papel] !== undefined) {
      m.colores = { principal: null, secundario: null, acento: null, ...(m.colores || {}) };
      m.colores[papel] = datos[papel] === '' || datos[papel] === 'ninguno' ? null : normalizarColor(datos[papel]);
    }
  }
  if (datos.logo !== undefined) {
    if (['ninguno', 'sin logo', 'no'].includes(sinTildes(datos.logo))) {
      m.logo = null;
      m.sin_logo = true;
    } else {
      m.logo = copiarLogo(datos.logo);
      delete m.sin_logo;
    }
  }
  if (datos.fuente !== undefined) m.fuente = normalizarFuente(datos.fuente);
  if (datos.tono !== undefined) m.tono = normalizarTono(datos.tono);
  if (datos.cta !== undefined) {
    const c = String(datos.cta).trim();
    if (!c) throw new Error('La llamada a la acción no puede estar vacía');
    m.cta = c;
  }
  if (datos.idioma !== undefined) m.idioma = normalizarIdioma(datos.idioma);
  m.version = 1;
  m.actualizado = new Date().toISOString();
  return m;
}

function guardar(m) {
  mkdirSync(CARPETAS.marca, { recursive: true });
  writeFileSync(MARCA_JSON, `${JSON.stringify(m, null, 2)}\n`, 'utf8');
}

function abrirCarpeta() {
  mkdirSync(CARPETAS.marca, { recursive: true });
  const [cmd, args] = ES_WIN ? ['explorer.exe', [CARPETAS.marca]] : ES_MAC ? ['open', [CARPETAS.marca]] : ['xdg-open', [CARPETAS.marca]];
  const h = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  h.on('error', () => {});
  h.unref();
}

function principal() {
  const [orden, ...resto] = process.argv.slice(2);
  if (orden === 'leer') {
    const m = leerMarca();
    return { ok: true, existe: Boolean(m), marca: m, faltan: faltanDatos(m), ruta: ocultarRuta(MARCA_JSON) };
  }
  if (orden === 'carpeta') {
    abrirCarpeta();
    const imagenes = existsSync(CARPETAS.marca)
      ? readdirSync(CARPETAS.marca).filter((n) => EXT_LOGO.includes(path.extname(n).toLowerCase()))
      : [];
    return { ok: true, carpeta: ocultarRuta(CARPETAS.marca), imagenes };
  }
  if (orden === 'guardar' || orden === 'cambiar') {
    const datos = leerArgs(resto);
    if (!Object.keys(datos).length) return { ok: false, mensaje: 'No me has dado ningún dato de la marca.' };
    const base = orden === 'cambiar' ? leerMarca() : null;
    if (orden === 'cambiar' && !base) return { ok: false, mensaje: 'Todavía no hay marca guardada: usa «guardar».' };
    const m = aplicarCambios(base || leerMarca(), datos);
    guardar(m);
    return { ok: true, marca: m, faltan: faltanDatos(m), ruta: ocultarRuta(MARCA_JSON) };
  }
  return { ok: false, mensaje: 'Uso: marca.mjs leer | guardar --nombre … | cambiar --cta … | carpeta' };
}

if (esPrincipal(import.meta.url)) {
  try {
    const r = principal();
    console.log(JSON.stringify(r, null, 2));
    process.exit(r.ok ? 0 : 1);
  } catch (e) {
    console.log(JSON.stringify({ ok: false, mensaje: e.message }, null, 2));
    process.exit(1);
  }
}
